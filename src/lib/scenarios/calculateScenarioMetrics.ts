import type {
  DependencyType,
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ScenarioLine,
  Task,
  TaskType,
  WorkNorm,
} from "@/lib/types";
import { calculateSchedule } from "@/lib/schedule/calculateSchedule";
import {
  getScenarioLineHoursPerUnit,
  getScenarioLineTotalHours,
  getScenarioLineUnits,
  getScenarioLineRate,
} from "@/lib/scenarios/lineMath";
import { countWorkingDaysBetween, shiftWorkingDays } from "@/lib/schedule/dates";

export type ScenarioMetrics = {
  totalHours: number;
  totalCost: number;
  hoursByRole: Record<string, number>;
  costByRole: Record<string, number>;
  forecastStart: Date;
  forecastFinish: Date;
  forecastDurationDays: number;
  forecastCalendarDurationDays: number;
};

export type ScenarioCalcContext = {
  projectStartDate: Date;
  groups: { id: string }[];
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
  resources: Resource[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
};

type ScenarioPreviewAssignment = {
  taskId: string;
  resourceId: string;
  loadHoursPerWeek: number;
};

type ScenarioCalcBuilt = {
  tasks: Task[];
  assignments: ScenarioPreviewAssignment[];
};

const HOURS_PER_DAY_DEFAULT = 8;
const DEFAULT_SCENARIO_LOAD_HOURS_PER_WEEK = 40;

const normalizeDate = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const getResourceCalendarForCalc = (
  resourceId: string,
  date: Date,
  context: Pick<ScenarioCalcContext, "resourceCalendars" | "resources" | "resourceLoads">
): ResourceCalendar => {
  const { resourceCalendars, resources, resourceLoads } = context;
  const existing = resourceCalendars.find(calendar => calendar.resourceId === resourceId);
  const resource = resources.find(item => item.id === resourceId);
  const workingDays = existing?.workingDays || [1, 2, 3, 4, 5];
  const targetTime = normalizeDate(date).getTime();
  let weeklyHours = resource?.maxUnits ?? HOURS_PER_DAY_DEFAULT * workingDays.length;
  let matchedTime = -Infinity;
  resourceLoads.forEach(entry => {
    if (entry.resourceId !== resourceId) return;
    const entryTime = normalizeDate(new Date(entry.effectiveDate)).getTime();
    if (entryTime <= targetTime && entryTime >= matchedTime) {
      matchedTime = entryTime;
      weeklyHours = entry.maxUnits ?? weeklyHours;
    }
  });
  const workingHoursPerDay = workingDays.length > 0 ? weeklyHours / workingDays.length : 0;
  return {
    resourceId,
    workingDays,
    workingHoursPerDay,
    exceptions: existing?.exceptions || [],
  };
};

const clampNonNegative = (value: unknown, fallback: number) => {
  const parsed = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, parsed);
};

const buildScenarioPreview = (lines: ScenarioLine[], context: ScenarioCalcContext): ScenarioCalcBuilt => {
  const { taskTypes, workNorms, resources, groups, projectStartDate } = context;
  const assignments: ScenarioPreviewAssignment[] = [];
  const tasks: Task[] = [];

  const taskIdByLineId = new Map<string, string>();
  lines.forEach(line => {
    taskIdByLineId.set(line.id, `scenario-task-${line.id}`);
  });

  const getDefaultResourceId = (taskType: TaskType | null): string | null => {
    if (!taskType) return null;
    if (!taskType.preferredRoleIds.length) return null;
    const preferredRole = taskType.preferredRoleIds[0];
    return resources.find(r => r.roleId === preferredRole && r.isActive)?.id ?? null;
  };

  const groupId = groups[0]?.id || "group-scenario-preview";

  lines.forEach((line, index) => {
    const taskType = taskTypes.find(tt => tt.id === line.taskTypeId) ?? null;
    const norm = taskType ? workNorms.find(wn => wn.taskTypeId === taskType.id) || null : null;

    const units = getScenarioLineUnits(line);
    const hoursPerUnit = getScenarioLineHoursPerUnit(line, norm);
    const totalHours = units > 0 && hoursPerUnit > 0 ? units * hoursPerUnit : 0;
    if (totalHours <= 0) return;

    const taskId = taskIdByLineId.get(line.id) || `scenario-task-${index}`;

    // Dependencies
    const deps = (line.dependencies || [])
      .filter(dep => dep.predecessorLineId && taskIdByLineId.has(dep.predecessorLineId))
      .map(dep => ({
        predecessorId: taskIdByLineId.get(dep.predecessorLineId)!,
        type: dep.type as DependencyType,
        lag: 0,
      }));

    // Assignments
    const explicitAssignment = line.assignments?.[0] ?? null;
    const explicitResourceId = explicitAssignment?.resourceId ?? null;
    const explicitUnits = typeof explicitAssignment?.units === "number" ? explicitAssignment.units : 100;
    const defaultResourceId = getDefaultResourceId(taskType);
    const resolvedResourceId = explicitResourceId || defaultResourceId;
    const resolvedUnits = explicitResourceId ? explicitUnits : 100;

    const title = (line.title || "").trim();
    const name = title || taskType?.name || line.taskTypeId || "Задача";

    tasks.push({
      id: taskId,
      name,
      startDate: new Date(projectStartDate),
      duration: 1,
      dependencies: deps,
      status: "todo",
      groupId,
      parentId: null,
      isParent: false,
      isCollapsed: false,
      level: 0,
      order: index,
      taskTypeId: taskType?.id ?? null,
      workUnits: units,
      work: totalHours,
      assignedResources: resolvedResourceId ? [resolvedResourceId] : [],
      constraintType: "ASAP",
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
      manualWorkingDates: [],
    });

    if (resolvedResourceId) {
      const calendar = getResourceCalendarForCalc(resolvedResourceId, projectStartDate, context);
      const weeklyCapacity = Math.max(0, calendar.workingHoursPerDay) * (calendar.workingDays?.length ?? 0);

      const assignment = line.assignments?.[0] ?? null;
      const explicitLoadHours =
        assignment && typeof assignment.loadHours === "number" ? assignment.loadHours : null;
      const legacyPercent =
        assignment && typeof assignment.units === "number" ? assignment.units : null;

      const loadHoursFromLegacy =
        legacyPercent !== null && weeklyCapacity > 0 ? (legacyPercent / 100) * weeklyCapacity : null;

      const resolvedLoadHoursPerWeek = explicitResourceId
        ? clampNonNegative(
            explicitLoadHours ?? loadHoursFromLegacy ?? DEFAULT_SCENARIO_LOAD_HOURS_PER_WEEK,
            DEFAULT_SCENARIO_LOAD_HOURS_PER_WEEK
          )
        : // If user didn't explicitly select an assignee, default to full capacity of the chosen default resource.
          weeklyCapacity > 0
          ? weeklyCapacity
          : DEFAULT_SCENARIO_LOAD_HOURS_PER_WEEK;

      assignments.push({
        taskId,
        resourceId: resolvedResourceId,
        loadHoursPerWeek: resolvedLoadHoursPerWeek,
      });
    }
  });

  return { tasks, assignments };
};

export const calculateScenarioMetrics = (lines: ScenarioLine[], context: ScenarioCalcContext): ScenarioMetrics => {
  const { taskTypes, workNorms, resources, projectStartDate } = context;

  let totalHours = 0;
  let totalCost = 0;
  const hoursByRole: Record<string, number> = {};
  const costByRole: Record<string, number> = {};

  // Cost/Hours rollup (respect overrides + selected assignee if present)
  lines.forEach(line => {
    const taskType = taskTypes.find(tt => tt.id === line.taskTypeId) ?? null;
    const norm = taskType ? workNorms.find(wn => wn.taskTypeId === taskType.id) || null : null;

    const hours = getScenarioLineTotalHours(line, norm);
    if (hours <= 0) return;
    const rate = getScenarioLineRate(line, taskType, resources);
    const cost = hours > 0 && rate > 0 ? hours * rate : 0;

    totalHours += hours;
    totalCost += cost;

    const roleId = taskType?.preferredRoleIds?.[0] || "unassigned";
    hoursByRole[roleId] = (hoursByRole[roleId] || 0) + hours;
    costByRole[roleId] = (costByRole[roleId] || 0) + cost;
  });

  const built = buildScenarioPreview(lines, context);

  const getScenarioTaskDailyCapacityHours = (taskId: string, date: Date) => {
    const taskAssignments = built.assignments.filter(a => a.taskId === taskId);
    if (taskAssignments.length === 0) return 0;
    return taskAssignments.reduce((sum, assignment) => {
      const resource = resources.find(item => item.id === assignment.resourceId);
      if (!resource || resource.isActive === false) return sum;
      const calendar = getResourceCalendarForCalc(resource.id, date, context);
      const days = calendar.workingDays?.length ?? 0;
      if (days <= 0) return sum;
      const perDay = assignment.loadHoursPerWeek / days;
      const cappedPerDay = Math.min(Math.max(0, calendar.workingHoursPerDay), Math.max(0, perDay));
      return sum + cappedPerDay;
    }, 0);
  };

  const tasksWithDurations = built.tasks.map(task => {
    if (task.isParent) return task;
    const workHours = typeof task.work === "number" ? task.work : 0;
    if (workHours <= 0) return task;
    const dailyCapacity = getScenarioTaskDailyCapacityHours(task.id, task.startDate);
    if (dailyCapacity <= 0) {
      return { ...task, duration: Math.max(1, task.duration || 1), work: workHours };
    }
    const computedDuration = Math.max(1, Math.ceil(workHours / dailyCapacity));
    return { ...task, duration: computedDuration, work: workHours };
  });

  const scheduled = tasksWithDurations.length > 0 ? calculateSchedule(tasksWithDurations, projectStartDate) : [];
  const finishExclusive =
    scheduled.length > 0
      ? scheduled
          .map(task => task.earlyFinish || new Date(task.startDate))
          .reduce((max, date) => (date.getTime() > max.getTime() ? date : max), new Date(projectStartDate))
      : new Date(projectStartDate);

  const forecastStart = new Date(projectStartDate);

  // earlyFinish in our CPM model is an end boundary (exclusive).
  // For UI we need "deadline" as the last working day (inclusive).
  const hasWork = scheduled.length > 0;
  const forecastFinish = hasWork ? shiftWorkingDays(finishExclusive, -1) : new Date(projectStartDate);

  // Workdays in [start, finishExclusive) (end-exclusive) — matches the expectation:
  // 40h at 40h/week => 5 working days, not 8 calendar days.
  const forecastDurationDays = Math.max(1, countWorkingDaysBetween(forecastStart, finishExclusive));

  // Calendar span between start and deadline, inclusive.
  const dayMs = 24 * 60 * 60 * 1000;
  const normalizedFinish = normalizeDate(forecastFinish).getTime();
  const normalizedStart = normalizeDate(forecastStart).getTime();
  const forecastCalendarDurationDays = Math.max(1, Math.round((normalizedFinish - normalizedStart) / dayMs) + 1);

  return {
    totalHours,
    totalCost,
    hoursByRole,
    costByRole,
    forecastStart,
    forecastFinish,
    forecastDurationDays,
    forecastCalendarDurationDays,
  };
};

