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
} from "@/lib/scenarios/lineMath";
import { countWorkingDaysBetween, shiftWorkingDays } from "@/lib/schedule/dates";
import { findEffectiveEntry, normalizeToLocalMidnight } from "@/lib/dateUtils";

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
  taskIdsByLineId: Map<string, string[]>;
};

type ScenarioCalcLookups = {
  taskTypeById: Map<string, TaskType>;
  primaryNormByTaskTypeId: Map<string, WorkNorm>;
  workNormById: Map<string, WorkNorm>;
  resourceById: Map<string, Resource>;
  defaultResourceIdByTaskTypeId: Map<string, string>;
  resourceCalendarByResourceId: Map<string, ResourceCalendar>;
  resourceLoadEntriesByResourceId: Map<string, ResourceLoadEntry[]>;
  calendarCache: Map<string, ResourceCalendar>;
};

const HOURS_PER_DAY_DEFAULT = 8;
const DEFAULT_SCENARIO_LOAD_HOURS_PER_WEEK = 40;

const normalizeDate = normalizeToLocalMidnight;

const buildScenarioCalcLookups = (context: ScenarioCalcContext): ScenarioCalcLookups => {
  const taskTypeById = new Map<string, TaskType>();
  context.taskTypes.forEach(taskType => {
    taskTypeById.set(taskType.id, taskType);
  });

  const primaryNormByTaskTypeId = new Map<string, WorkNorm>();
  const workNormById = new Map<string, WorkNorm>();
  context.workNorms.forEach(norm => {
    workNormById.set(norm.id, norm);
    if (!primaryNormByTaskTypeId.has(norm.taskTypeId)) {
      primaryNormByTaskTypeId.set(norm.taskTypeId, norm);
    }
  });

  const resourceById = new Map<string, Resource>();
  context.resources.forEach(resource => {
    resourceById.set(resource.id, resource);
  });

  const defaultResourceIdByTaskTypeId = new Map<string, string>();
  context.taskTypes.forEach(taskType => {
    const preferredRoleId = taskType.preferredRoleIds[0];
    if (!preferredRoleId) return;
    const resource = context.resources.find(item => item.roleId === preferredRoleId && item.isActive);
    if (resource) {
      defaultResourceIdByTaskTypeId.set(taskType.id, resource.id);
    }
  });

  const resourceCalendarByResourceId = new Map<string, ResourceCalendar>();
  context.resourceCalendars.forEach(calendar => {
    resourceCalendarByResourceId.set(calendar.resourceId, calendar);
  });

  const resourceLoadEntriesByResourceId = new Map<string, ResourceLoadEntry[]>();
  context.resourceLoads.forEach(entry => {
    const items = resourceLoadEntriesByResourceId.get(entry.resourceId);
    if (items) {
      items.push(entry);
      return;
    }
    resourceLoadEntriesByResourceId.set(entry.resourceId, [entry]);
  });
  resourceLoadEntriesByResourceId.forEach(entries => {
    entries.sort((left, right) => left.effectiveDate.getTime() - right.effectiveDate.getTime());
  });

  return {
    taskTypeById,
    primaryNormByTaskTypeId,
    workNormById,
    resourceById,
    defaultResourceIdByTaskTypeId,
    resourceCalendarByResourceId,
    resourceLoadEntriesByResourceId,
    calendarCache: new Map<string, ResourceCalendar>(),
  };
};

const getScenarioLineNorm = (
  line: ScenarioLine,
  lookups: Pick<ScenarioCalcLookups, "primaryNormByTaskTypeId" | "workNormById">
): WorkNorm | null => {
  if (line.workNormId) {
    return lookups.workNormById.get(line.workNormId) ?? null;
  }
  if (!line.taskTypeId) return null;
  return lookups.primaryNormByTaskTypeId.get(line.taskTypeId) ?? null;
};

const getScenarioLineRateFromLookups = (
  line: ScenarioLine,
  taskType: TaskType | null,
  lookups: Pick<ScenarioCalcLookups, "resourceById" | "defaultResourceIdByTaskTypeId">
): number => {
  const explicitResourceId = line.assignments?.[0]?.resourceId;
  const defaultResourceId = taskType ? (lookups.defaultResourceIdByTaskTypeId.get(taskType.id) ?? null) : null;
  const resourceId = explicitResourceId ?? defaultResourceId;
  if (!resourceId) return 0;
  const resource = lookups.resourceById.get(resourceId);
  if (!resource || resource.isActive === false) return 0;
  return resource.hourlyRate ?? 0;
};

const getResourceCalendarForCalc = (
  resourceId: string,
  date: Date,
  context: Pick<ScenarioCalcContext, "resourceCalendars" | "resources" | "resourceLoads">,
  lookups?: ScenarioCalcLookups
): ResourceCalendar => {
  const dateKey = date.toISOString().slice(0, 10);
  const cached = lookups?.calendarCache.get(`${resourceId}:${dateKey}`);
  if (cached) {
    return cached;
  }

  const { resourceCalendars, resources, resourceLoads } = context;
  const existing = lookups?.resourceCalendarByResourceId.get(resourceId)
    ?? resourceCalendars.find(calendar => calendar.resourceId === resourceId);
  const resource = lookups?.resourceById.get(resourceId) ?? resources.find(item => item.id === resourceId);
  const workingDays = existing?.workingDays || [1, 2, 3, 4, 5];
  let weeklyHours = resource?.maxUnits ?? HOURS_PER_DAY_DEFAULT * workingDays.length;
  const loadsForResource = lookups?.resourceLoadEntriesByResourceId.get(resourceId)
    ?? resourceLoads.filter(entry => entry.resourceId === resourceId);
  const matchedLoad = findEffectiveEntry(loadsForResource, date, entry => entry.effectiveDate);
  if (matchedLoad && typeof matchedLoad.maxUnits === "number") {
    weeklyHours = matchedLoad.maxUnits;
  }
  const workingHoursPerDay = workingDays.length > 0 ? weeklyHours / workingDays.length : 0;
  const calendar = {
    resourceId,
    workingDays,
    workingHoursPerDay,
    exceptions: existing?.exceptions || [],
  };
  lookups?.calendarCache.set(`${resourceId}:${dateKey}`, calendar);
  return calendar;
};

const buildScenarioPreview = (
  lines: ScenarioLine[],
  context: ScenarioCalcContext,
  lookups: ScenarioCalcLookups
): ScenarioCalcBuilt => {
  const { groups, projectStartDate } = context;
  const assignments: ScenarioPreviewAssignment[] = [];
  const tasks: Task[] = [];

  const taskIdsByLineId = new Map<string, string[]>();
  lines.forEach(line => {
    const unitsRaw = getScenarioLineUnits(line);
    const unitCount = Number.isFinite(unitsRaw) ? Math.max(0, Math.round(unitsRaw)) : 0;
    const ids = unitCount > 0 ? Array.from({ length: unitCount }, (_, idx) => `scenario-task-${line.id}-${idx + 1}`) : [];
    taskIdsByLineId.set(line.id, ids);
  });

  const groupId = groups[0]?.id || "group-scenario-preview";

  lines.forEach((line, lineIndex) => {
    const taskType = (line.taskTypeId ? lookups.taskTypeById.get(line.taskTypeId) : null) ?? null;
    const norm = getScenarioLineNorm(line, lookups);

    const unitTaskIds = taskIdsByLineId.get(line.id) || [];
    if (unitTaskIds.length === 0) return;

    const unitsRaw = getScenarioLineUnits(line);
    const unitCount = Number.isFinite(unitsRaw) ? Math.max(0, Math.round(unitsRaw)) : 0;
    const hoursPerUnit = getScenarioLineHoursPerUnit(line, norm);
    const totalHours = unitCount > 0 && hoursPerUnit > 0 ? unitCount * hoursPerUnit : 0;
    if (totalHours <= 0) return;

    // Assignments
    const explicitAssignment = line.assignments?.[0] ?? null;
    const explicitResourceId = explicitAssignment?.resourceId ?? null;
    const defaultResourceId = taskType ? (lookups.defaultResourceIdByTaskTypeId.get(taskType.id) ?? null) : null;
    const resolvedResourceId = explicitResourceId || defaultResourceId;

    let resolvedLoadHoursPerWeek = DEFAULT_SCENARIO_LOAD_HOURS_PER_WEEK;
    if (resolvedResourceId) {
      const calendar = getResourceCalendarForCalc(resolvedResourceId, projectStartDate, context, lookups);
      const weeklyCapacity = Math.max(0, calendar.workingHoursPerDay) * (calendar.workingDays?.length ?? 0);

      // Загрузка берется из каталога (resourceLoads), а не из assignment
      // Если пользователь не выбрал ресурс явно - используем полную загрузку ресурса по умолчанию
      resolvedLoadHoursPerWeek = weeklyCapacity > 0 ? weeklyCapacity : DEFAULT_SCENARIO_LOAD_HOURS_PER_WEEK;
    }

    const title = (line.title || "").trim();
    const baseName = title || taskType?.name || line.taskTypeId || "Задача";

    unitTaskIds.forEach((taskId, unitIndex) => {
      const lineDeps = (line.dependencies || [])
        .filter(dep => dep.predecessorLineId && taskIdsByLineId.has(dep.predecessorLineId))
        .map(dep => {
          const predecessorTasks = taskIdsByLineId.get(dep.predecessorLineId) || [];
          if (predecessorTasks.length === 0) return null;
          const predIndex = Math.min(unitIndex, predecessorTasks.length - 1);
          return {
            predecessorId: predecessorTasks[predIndex],
            type: dep.type as DependencyType,
            lag: 0,
          };
        })
        .filter(Boolean) as Array<{ predecessorId: string; type: DependencyType; lag: number }>;

      const deps = [
        ...(unitIndex > 0
          ? [
              {
                predecessorId: unitTaskIds[unitIndex - 1],
                type: "FS" as DependencyType,
                // Scenario preview units are synthetic slices of one line.
                // Keep them serialized by day so global FS same-day behavior does not collapse forecast.
                lag: 1,
              },
            ]
          : []),
        ...lineDeps,
      ];

      tasks.push({
        id: taskId,
        name: unitTaskIds.length > 1 ? `${baseName} #${unitIndex + 1}` : baseName,
        startDate: new Date(projectStartDate),
        duration: 1,
        dependencies: deps,
        status: "todo",
        groupId,
        parentId: null,
        isParent: false,
        isCollapsed: false,
        level: 0,
        order: lineIndex + unitIndex / 1000,
        taskTypeId: taskType?.id ?? null,
        workUnits: 1,
        work: hoursPerUnit,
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
        assignments.push({
          taskId,
          resourceId: resolvedResourceId,
          loadHoursPerWeek: resolvedLoadHoursPerWeek,
        });
      }
    });
  });

  return { tasks, assignments, taskIdsByLineId };
};

export const calculateScenarioMetrics = (lines: ScenarioLine[], context: ScenarioCalcContext): ScenarioMetrics => {
  const { projectStartDate } = context;
  const lookups = buildScenarioCalcLookups(context);

  let totalHours = 0;
  let totalCost = 0;
  const hoursByRole: Record<string, number> = {};
  const costByRole: Record<string, number> = {};

  // Cost/Hours rollup (respect overrides + selected assignee if present)
  lines.forEach(line => {
    const taskType = (line.taskTypeId ? lookups.taskTypeById.get(line.taskTypeId) : null) ?? null;
    const norm = getScenarioLineNorm(line, lookups);

    const hours = getScenarioLineTotalHours(line, norm);
    if (hours <= 0) return;
    const rate = getScenarioLineRateFromLookups(line, taskType, lookups);
    const cost = hours > 0 && rate > 0 ? hours * rate : 0;

    totalHours += hours;
    totalCost += cost;

    const roleId = taskType?.preferredRoleIds?.[0] || "unassigned";
    hoursByRole[roleId] = (hoursByRole[roleId] || 0) + hours;
    costByRole[roleId] = (costByRole[roleId] || 0) + cost;
  });

  const built = buildScenarioPreview(lines, context, lookups);

  const dailyCapacityByTaskId = new Map<string, number>();
  built.assignments.forEach(assignment => {
    const resource = lookups.resourceById.get(assignment.resourceId);
    if (!resource || resource.isActive === false) return;
    const calendar = getResourceCalendarForCalc(resource.id, projectStartDate, context, lookups);
    const days = calendar.workingDays?.length ?? 0;
    if (days <= 0) return;
    const perDay = assignment.loadHoursPerWeek / days;
    const cappedPerDay = Math.min(Math.max(0, calendar.workingHoursPerDay), Math.max(0, perDay));
    dailyCapacityByTaskId.set(assignment.taskId, (dailyCapacityByTaskId.get(assignment.taskId) ?? 0) + cappedPerDay);
  });

  const durationsByTaskId = new Map<string, number>();
  lines.forEach(line => {
    const taskIds = built.taskIdsByLineId.get(line.id) || [];
    if (taskIds.length === 0) return;
    const norm = getScenarioLineNorm(line, lookups);
    const hoursPerUnit = getScenarioLineHoursPerUnit(line, norm);
    const totalHoursForLine = hoursPerUnit > 0 ? taskIds.length * hoursPerUnit : 0;
    if (totalHoursForLine <= 0) return;
    const dailyCapacity = dailyCapacityByTaskId.get(taskIds[0]) ?? 0;
    const totalDuration =
      dailyCapacity > 0
        ? Math.max(1, Math.ceil(totalHoursForLine / dailyCapacity))
        : Math.max(1, Math.ceil(totalHoursForLine / HOURS_PER_DAY_DEFAULT));
    const baseDuration = Math.floor(totalDuration / taskIds.length);
    const remainder = totalDuration % taskIds.length;
    taskIds.forEach((taskId, index) => {
      durationsByTaskId.set(taskId, baseDuration + (index < remainder ? 1 : 0));
    });
  });

  const tasksWithDurations = built.tasks.map(task => {
    if (task.isParent) return task;
    const workHours = typeof task.work === "number" ? task.work : 0;
    if (workHours <= 0) return task;
    const forcedDuration = durationsByTaskId.get(task.id);
    if (typeof forcedDuration === "number") {
      return { ...task, duration: forcedDuration, work: workHours };
    }
    const dailyCapacity = dailyCapacityByTaskId.get(task.id) ?? 0;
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
