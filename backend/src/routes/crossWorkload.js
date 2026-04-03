const express = require("express");
const { listProjects, loadProjectState } = require("../db");
const taskLoadModel = require("../../../src/lib/schedule/taskLoadModel");

const { resolveTaskLoadModel } = taskLoadModel;

const router = express.Router();

const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];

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
    const y = value.getFullYear();
    const mo = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${mo}-${d}`;
  }
  return null;
};

/**
 * Enumerate all dates between from and to (inclusive) as YYYY-MM-DD strings.
 */
const enumerateDays = (from, to) => {
  const days = [];
  const d = new Date(from);
  const end = new Date(to);
  while (d <= end) {
    days.push(toDateKey(d));
    d.setDate(d.getDate() + 1);
  }
  return days;
};

/**
 * Find the effective entry from a sorted-by-date list for a given date.
 */
const findEffectiveEntry = (entries, dateKey) => {
  let best = null;
  for (const entry of entries) {
    const ed = toDateKey(entry.effectiveDate);
    if (ed && ed <= dateKey) {
      if (!best || ed > toDateKey(best.effectiveDate)) {
        best = entry;
      }
    }
  }
  return best;
};

/**
 * Resolve daily capacity (hours) for a resource on a specific date.
 */
const resolveCapacity = (resource, dateKey, resourceLoads, resourceCalendars) => {
  const calendar = resourceCalendars.find((c) => c.resourceId === resource.id);
  const workingDays = calendar?.workingDays || DEFAULT_WORKING_DAYS;

  // Check if this date's day-of-week is a working day
  const date = new Date(dateKey + "T00:00:00");
  const dow = date.getDay(); // 0=Sun, 1=Mon, ...
  const isWorkingDay = workingDays.includes(dow);

  // Check exceptions
  const exceptions = calendar?.exceptions || [];
  for (const ex of exceptions) {
    const exDate = toDateKey(ex.date);
    if (exDate === dateKey) {
      if (ex.type === "vacation" || ex.type === "sick" || ex.type === "dayoff") {
        return 0;
      }
      if (ex.type === "workday" && !isWorkingDay) {
        // Override non-working day as working
        break;
      }
    }
  }

  if (!isWorkingDay) return 0;

  // Weekly hours from resource or load override
  let weeklyHours = resource.maxUnits ?? 40;
  const loadsForResource = (resourceLoads || []).filter((e) => e.resourceId === resource.id);
  const matched = findEffectiveEntry(loadsForResource, dateKey);
  if (matched && typeof matched.maxUnits === "number") {
    weeklyHours = matched.maxUnits;
  }

  return workingDays.length > 0 ? weeklyHours / workingDays.length : 0;
};

/**
 * Compute task end date from startDate + duration + breakDates + manualWorkingDates.
 */
const computeTaskEndDate = (task) => {
  if (!task.startDate || !task.duration) return null;
  const start = new Date(typeof task.startDate === "string" ? task.startDate : task.startDate);
  if (isNaN(start.getTime())) return null;

  const breakSet = new Set(task.breakDates || []);
  const manualSet = new Set(task.manualWorkingDates || []);
  let remaining = task.duration;
  const d = new Date(start);
  let lastWorkDay = toDateKey(d);

  while (remaining > 0) {
    const dk = toDateKey(d);
    const dow = d.getDay();
    const isWeekday = dow >= 1 && dow <= 5;
    const isBreak = breakSet.has(dk);
    const isManual = manualSet.has(dk);
    if ((isWeekday && !isBreak) || isManual) {
      remaining--;
      lastWorkDay = dk;
    }
    if (remaining > 0) d.setDate(d.getDate() + 1);
  }
  return lastWorkDay;
};

const collectTaskWorkingDateKeys = (taskLike) => {
  if (!taskLike.startDate || !taskLike.duration) return [];
  const startDate = new Date(typeof taskLike.startDate === "string" ? taskLike.startDate : taskLike.startDate);
  if (Number.isNaN(startDate.getTime())) return [];

  const breakSet = new Set(taskLike.breakDates || []);
  const manualSet = new Set(taskLike.manualWorkingDates || []);
  const duration = Math.max(1, Math.floor(Number(taskLike.duration) || 1));
  const cursor = new Date(startDate);
  const dates = [];
  let safety = 0;

  while (dates.length < duration && safety < 20000) {
    safety += 1;
    const dateKey = toDateKey(cursor);
    const dow = cursor.getDay();
    const isWeekday = dow >= 1 && dow <= 5;
    const isBreak = breakSet.has(dateKey);
    const isManual = manualSet.has(dateKey);
    if ((isWeekday && !isBreak) || isManual) {
      dates.push(dateKey);
    }
    cursor.setDate(cursor.getDate() + 1);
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
      const workNormByTaskTypeId = new Map((state.workNorms || []).map((norm) => [norm.taskTypeId, norm]));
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
          const cap = resolveCapacity(resource, dateKey, resourceLoads, resourceCalendars);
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
          const totalAssignmentUnits = resourceAssignments
            .filter((a) => a.taskId === task.id)
            .reduce((sum, a) => sum + (a.units || 0), 0);
          const unitShare = totalAssignmentUnits > 0 ? (assignment.units || 0) / totalAssignmentUnits : 1;

          for (const [dk, hours] of Object.entries(taskLoadModel.dailyHoursByDate)) {
            if (dk < from || dk > to || dk < taskStartKey || dk > taskEndKey) continue;
            const sharedHours = (hours || 0) * unitShare;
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
    console.error("cross-workload error:", error);
    res.status(500).json({ error: error?.message || "Internal server error." });
  }
});

module.exports = router;
