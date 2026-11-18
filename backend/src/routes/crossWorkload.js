const { captureError } = require("../diagnostics/http");
const express = require("express");
const { listProjects, loadProjectState } = require("../db");
const taskLoadModel = require("../lib/taskLoadModel");
const { createResourceDailyCapacityResolver } = require("../lib/resourceCapacity");
const { createPlannedAssignmentAllocator } = require("../lib/plannedAssignmentAllocation");
const {
  addProjectCalendarDays,
  formatProjectDateKey,
  normalizeProjectDate,
} = require("../lib/projectTimeZone");

const { resolveTaskLoadModel } = taskLoadModel;

const router = express.Router();

/**
 * Build a deterministic match key for a resource across projects.
 * Priority: telegramTag (if non-empty) > normalized firstName + lastName.
 */
const buildMatchKey = (firstName, lastName, telegramTag) => {
  const tag = (telegramTag || "").trim().replace(/^@/, "").toLowerCase();
  if (tag) return `tg:${tag}`;
  const name = `${(firstName || "").trim()} ${(lastName || "").trim()}`.trim().toLowerCase();
  return name || "";
};

/**
 * Format a Date or date-string as YYYY-MM-DD.
 */
const toDateKey = (value) => {
  if (!value) return null;
  if (typeof value === "string") {
    const m = value.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : null;
  }
  if (value instanceof Date) {
    return formatProjectDateKey(value) || null;
  }
  return null;
};

/**
 * Enumerate all dates between from and to (inclusive) as YYYY-MM-DD strings.
 */
const enumerateDays = (from, to) => {
  const days = [];
  let d = normalizeProjectDate(from);
  const end = normalizeProjectDate(to);
  if (!d || !end) return days;
  while (d <= end) {
    days.push(toDateKey(d));
    d = addProjectCalendarDays(d, 1);
  }
  return days;
};

/**
 * Compute task end date from startDate + duration + breakDates + manualWorkingDates.
 */
const computeTaskEndDate = (task) => {
  if (!task.startDate || !task.duration) return null;
  const start = normalizeProjectDate(task.startDate);
  if (isNaN(start.getTime())) return null;

  const breakSet = new Set(task.breakDates || []);
  const manualSet = new Set(task.manualWorkingDates || []);
  let remaining = task.duration;
  let d = new Date(start);
  let lastWorkDay = toDateKey(d);

  while (remaining > 0) {
    const dk = toDateKey(d);
    const dow = d.getUTCDay();
    const isWeekday = dow >= 1 && dow <= 5;
    const isBreak = breakSet.has(dk);
    const isManual = manualSet.has(dk);
    if ((isWeekday && !isBreak) || isManual) {
      remaining--;
      lastWorkDay = dk;
    }
    if (remaining > 0) d = addProjectCalendarDays(d, 1);
  }
  return lastWorkDay;
};

const collectTaskWorkingDateKeys = (taskLike) => {
  if (!taskLike.startDate || !taskLike.duration) return [];
  const startDate = normalizeProjectDate(taskLike.startDate);
  if (Number.isNaN(startDate.getTime())) return [];

  const breakSet = new Set(taskLike.breakDates || []);
  const manualSet = new Set(taskLike.manualWorkingDates || []);
  const duration = Math.max(1, Math.floor(Number(taskLike.duration) || 1));
  let cursor = new Date(startDate);
  const dates = [];
  let safety = 0;

  while (dates.length < duration && safety < 20000) {
    safety += 1;
    const dateKey = toDateKey(cursor);
    const dow = cursor.getUTCDay();
    const isWeekday = dow >= 1 && dow <= 5;
    const isBreak = breakSet.has(dateKey);
    const isManual = manualSet.has(dateKey);
    if ((isWeekday && !isBreak) || isManual) {
      dates.push(dateKey);
    }
    cursor = addProjectCalendarDays(cursor, 1);
  }

  return dates;
};

const collectTaskSegmentWorkingDateKeys = (taskLike, segment) =>
  collectTaskWorkingDateKeys({
    startDate: segment.startDate,
    duration: segment.duration,
    breakDates: [],
    manualWorkingDates: taskLike.manualWorkingDates,
  });

/**
 * Build group path for a task (group name + parent names).
 */
const buildGroupPath = (task, groups, allTasks) => {
  const group = groups.find((g) => g.id === task.groupId);
  const parts = [];
  if (group) parts.push(group.name);
  if (task.parentId) {
    const parent = allTasks.find((t) => t.id === task.parentId);
    if (parent) parts.push(parent.name);
  }
  return parts.join(" / ");
};

// GET /api/cross-workload?from=YYYY-MM-DD&to=YYYY-MM-DD
router.get("/", (req, res) => {
  try {
    const { from, to } = req.query;
    if (!from || !to) {
      res.status(400).json({ error: "Missing from/to query params (YYYY-MM-DD)." });
      return;
    }

    const allDays = enumerateDays(from, to);
    if (allDays.length === 0 || allDays.length > 400) {
      res.status(400).json({ error: "Date range must be 1-400 days." });
      return;
    }

    const projects = listProjects().filter((p) => !p.archivedAt);
    const employeeMap = new Map();
    const projectList = [];

    for (const project of projects) {
      const state = loadProjectState(project.id);
      if (!state) continue;

      projectList.push({ id: project.id, name: state.projectName || project.name });

      const { resources, assignments, tasksData, resourceCalendars, resourceLoads, groups } = state;
      const resolveCapacity = createResourceDailyCapacityResolver({
        resources,
        resourceLoads,
        resourceCalendars,
      });
      const workNormByTaskTypeId = new Map((state.workNorms || []).map((norm) => [norm.taskTypeId, norm]));
      const allocate = createPlannedAssignmentAllocator(state);
      const assignmentsByTask = new Map();
      for (const assignment of assignments) {
        const list = assignmentsByTask.get(assignment.taskId) || [];
        list.push(assignment);
        assignmentsByTask.set(assignment.taskId, list);
      }
      const taskById = new Map();
      for (const task of tasksData) {
        taskById.set(task.id, task);
      }

      for (const resource of resources) {
        if (!resource.isActive) continue;
        const matchKey = buildMatchKey(resource.firstName, resource.lastName, resource.telegramTag);
        if (!matchKey) continue;

        // Find assignments for this resource
        const resourceAssignments = assignments.filter((a) => a.resourceId === resource.id);
        if (resourceAssignments.length === 0) continue;

        // Initialize global employee entry
        if (!employeeMap.has(matchKey)) {
          employeeMap.set(matchKey, {
            matchKey,
            firstName: resource.firstName,
            lastName: resource.lastName,
            telegramTag: resource.telegramTag || undefined,
            color: resource.color,
            dailyLoad: {},
            dailyCapacity: {},
            projectBreakdown: [],
          });
        }

        const employee = employeeMap.get(matchKey);

        // Build capacity for each day (use max capacity across projects)
        for (const dateKey of allDays) {
          const cap = resolveCapacity(resource.id, dateKey);
          employee.dailyCapacity[dateKey] = Math.max(employee.dailyCapacity[dateKey] || 0, cap);
        }

        // Build project entry
        const projectEntry = {
          projectId: project.id,
          projectName: state.projectName || project.name,
          resourceId: resource.id,
          dailyLoad: {},
          tasks: [],
        };

        for (const assignment of resourceAssignments) {
          const task = taskById.get(assignment.taskId);
          if (!task) continue;
          if (task.isParent) continue;
          if (task.status === "done") continue;

          const taskStartKey = toDateKey(task.startDate);
          if (!taskStartKey) continue;
          const taskEndKey = computeTaskEndDate(task);
          if (!taskEndKey) continue;

          const taskLoadModel = resolveTaskLoadModel(task, {
            norm: task.taskTypeId ? workNormByTaskTypeId.get(task.taskTypeId) ?? null : null,
            getWorkingDateKeys: collectTaskWorkingDateKeys,
            getSegmentWorkingDateKeys: collectTaskSegmentWorkingDateKeys,
          });

          const taskDailyLoad = {};
          const taskAssignments = assignmentsByTask.get(task.id) || [];
          const assignmentIndex = taskAssignments.indexOf(assignment);

          for (const [dk, hours] of Object.entries(taskLoadModel.dailyHoursByDate)) {
            if (dk < from || dk > to) continue;
            const sharedHours = allocate(hours || 0, taskAssignments, dk)[assignmentIndex] || 0;
            if (sharedHours > 0) {
              taskDailyLoad[dk] = sharedHours;
            }
          }

          // Only include task if it has any load in the date range
          if (Object.keys(taskDailyLoad).length > 0) {
            projectEntry.tasks.push({
              taskId: task.id,
              taskName: task.name,
              groupPath: buildGroupPath(task, groups, tasksData),
              startDate: taskStartKey,
              endDate: taskEndKey,
              progress: task.progress || 0,
              status: task.status || "todo",
              dailyLoad: taskDailyLoad,
            });

            // Accumulate into project entry
            for (const [dk, h] of Object.entries(taskDailyLoad)) {
              projectEntry.dailyLoad[dk] = (projectEntry.dailyLoad[dk] || 0) + h;
            }
          }
        }

        if (projectEntry.tasks.length > 0) {
          employee.projectBreakdown.push(projectEntry);

          // Accumulate into employee total
          for (const [dk, h] of Object.entries(projectEntry.dailyLoad)) {
            employee.dailyLoad[dk] = (employee.dailyLoad[dk] || 0) + h;
          }
        }
      }
    }

    // Sort employees by last name
    const employees = Array.from(employeeMap.values())
      .filter((e) => e.projectBreakdown.length > 0)
      .sort((a, b) => a.lastName.localeCompare(b.lastName, "ru"));

    res.json({
      employees,
      projects: projectList,
      dateRange: { from, to },
    });
  } catch (error) {
    captureError(error);
    res.status(500).json({ error: error?.message || "Internal server error." });
  }
});

module.exports = router;
