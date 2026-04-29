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
import {
  getScenarioLineHoursPerUnit,
  getScenarioLineUnits,
} from "@/lib/scenarios/lineMath";
import { alignToWorkingDayForward, countWorkingDaysBetween, shiftWorkingDays } from "@/lib/schedule/dates";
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

type ScenarioCalcIndexes = {
  taskTypeById: Map<string, TaskType>;
  normByTaskTypeId: Map<string, WorkNorm>;
  resourceById: Map<string, Resource>;
  calendarByResourceId: Map<string, ResourceCalendar>;
  loadsByResourceId: Map<string, ResourceLoadEntry[]>;
  defaultActiveResourceIdByRoleId: Map<string, string>;
};

const HOURS_PER_DAY_DEFAULT = 8;
const DEFAULT_SCENARIO_LOAD_HOURS_PER_WEEK = 40;

const normalizeDate = normalizeToLocalMidnight;
const scenarioCalcIndexesCache = new WeakMap<ScenarioCalcContext, ScenarioCalcIndexes>();

const calculateScenarioForecastFinishExclusive = (tasks: Task[], projectStartDate: Date): Date => {
  if (tasks.length === 0) {
    return new Date(projectStartDate);
  }

  const projectStart = alignToWorkingDayForward(
    new Date(projectStartDate.getFullYear(), projectStartDate.getMonth(), projectStartDate.getDate())
  );
  const taskById = new Map(tasks.map(task => [task.id, task]));
  const finishByTaskId = new Map<string, Date>();

  const getFinishForTask = (taskId: string): Date => {
    const cached = finishByTaskId.get(taskId);
    if (cached) {
      return cached;
    }

    const task = taskById.get(taskId);
    if (!task) {
      throw new Error(`Task ${taskId} not found`);
    }

    let earliestStart = new Date(projectStart);
    for (const dep of task.dependencies) {
      const predecessor = taskById.get(dep.predecessorId);
      if (!predecessor) {
        continue;
      }
      const predecessorFinish = getFinishForTask(dep.predecessorId);
      const predecessorStart = shiftWorkingDays(predecessorFinish, -predecessor.duration);
      const lagDays = dep.lag || 0;

      let requiredStart: Date;
      switch (dep.type) {
        case "FS":
          requiredStart = shiftWorkingDays(predecessorFinish, lagDays - 1);
          break;
        case "SS":
          requiredStart = shiftWorkingDays(predecessorStart, lagDays);
          break;
        case "FF": {
          const finishConstraint = shiftWorkingDays(predecessorFinish, lagDays);
          requiredStart = shiftWorkingDays(finishConstraint, -task.duration);
          break;
        }
        case "SF": {
          const finishConstraint = shiftWorkingDays(predecessorStart, lagDays);
          requiredStart = shiftWorkingDays(finishConstraint, -task.duration);
          break;
        }
        default:
          requiredStart = shiftWorkingDays(predecessorFinish, lagDays - 1);
          break;
      }

      if (requiredStart.getTime() > earliestStart.getTime()) {
        earliestStart = requiredStart;
      }
    }

    const alignedStart = alignToWorkingDayForward(earliestStart);
    const finish = shiftWorkingDays(alignedStart, task.duration);
    finishByTaskId.set(taskId, finish);
    return finish;
  };

  return tasks.reduce((latest, task) => {
    const finish = getFinishForTask(task.id);
    return finish.getTime() > latest.getTime() ? finish : latest;
  }, new Date(projectStart));
};

const buildScenarioCalcIndexes = (context: ScenarioCalcContext): ScenarioCalcIndexes => {
  const cached = scenarioCalcIndexesCache.get(context);
  if (cached) {
    return cached;
  }

  const indexes: ScenarioCalcIndexes = {
    taskTypeById: new Map(context.taskTypes.map(taskType => [taskType.id, taskType])),
    normByTaskTypeId: new Map(context.workNorms.map(norm => [norm.taskTypeId, norm])),
    resourceById: new Map(context.resources.map(resource => [resource.id, resource])),
    calendarByResourceId: new Map(context.resourceCalendars.map(calendar => [calendar.resourceId, calendar])),
    loadsByResourceId: context.resourceLoads.reduce<Map<string, ResourceLoadEntry[]>>((acc, entry) => {
      const list = acc.get(entry.resourceId) ?? [];
      list.push(entry);
      acc.set(entry.resourceId, list);
      return acc;
    }, new Map()),
    defaultActiveResourceIdByRoleId: context.resources.reduce<Map<string, string>>((acc, resource) => {
      if (!resource.isActive || !resource.roleId || acc.has(resource.roleId)) {
        return acc;
      }
      acc.set(resource.roleId, resource.id);
      return acc;
    }, new Map()),
  };

  scenarioCalcIndexesCache.set(context, indexes);
  return indexes;
};

const getResourceCalendarForCalc = (
  resourceId: string,
  date: Date,
  indexes: Pick<ScenarioCalcIndexes, "calendarByResourceId" | "resourceById" | "loadsByResourceId">
): ResourceCalendar => {
  const existing = indexes.calendarByResourceId.get(resourceId);
  const resource = indexes.resourceById.get(resourceId);
  const workingDays = existing?.workingDays || [1, 2, 3, 4, 5];
  let weeklyHours = resource?.maxUnits ?? HOURS_PER_DAY_DEFAULT * workingDays.length;
  const loadsForResource = indexes.loadsByResourceId.get(resourceId) ?? [];
  const matchedLoad = findEffectiveEntry(loadsForResource, date, entry => entry.effectiveDate);
  if (matchedLoad && typeof matchedLoad.maxUnits === "number") {
    weeklyHours = matchedLoad.maxUnits;
  }
  const workingHoursPerDay = workingDays.length > 0 ? weeklyHours / workingDays.length : 0;
  return {
    resourceId,
    workingDays,
    workingHoursPerDay,
    exceptions: existing?.exceptions || [],
  };
};

const buildScenarioPreview = (
  lines: ScenarioLine[],
  context: ScenarioCalcContext,
  indexes: ScenarioCalcIndexes
): ScenarioCalcBuilt => {
  const { resources, groups, projectStartDate, workNorms } = context;
  const assignments: ScenarioPreviewAssignment[] = [];
  const tasks: Task[] = [];

  const taskIdsByLineId = new Map<string, string[]>();
  lines.forEach(line => {
    const unitsRaw = getScenarioLineUnits(line);
    const unitCount = Number.isFinite(unitsRaw) ? Math.max(0, Math.round(unitsRaw)) : 0;
    const ids = unitCount > 0 ? Array.from({ length: unitCount }, (_, idx) => `scenario-task-${line.id}-${idx + 1}`) : [];
    taskIdsByLineId.set(line.id, ids);
  });

  const getDefaultResourceId = (taskType: TaskType | null, roleId?: string | null): string | null => {
    const preferredRole = roleId ?? taskType?.preferredRoleIds?.[0] ?? null;
    if (!preferredRole) return null;
    return indexes.defaultActiveResourceIdByRoleId.get(preferredRole) ?? null;
  };

  const groupId = groups[0]?.id || "group-scenario-preview";

  lines.forEach((line, lineIndex) => {
    const taskType = (line.taskTypeId ? indexes.taskTypeById.get(line.taskTypeId) : null) ?? null;
    const norm = taskType ? indexes.normByTaskTypeId.get(taskType.id) ?? null : null;

    const unitTaskIds = taskIdsByLineId.get(line.id) || [];
    if (unitTaskIds.length === 0) return;

    const unitsRaw = getScenarioLineUnits(line);
    const unitCount = Number.isFinite(unitsRaw) ? Math.max(0, Math.round(unitsRaw)) : 0;
    const hoursPerUnit = getScenarioLineHoursPerUnit(line, norm, workNorms);
    const totalHours = unitCount > 0 && hoursPerUnit > 0 ? unitCount * hoursPerUnit : 0;
    if (totalHours <= 0) return;

    // Assignments
    const explicitAssignment = line.assignments?.[0] ?? null;
    const explicitResourceId = explicitAssignment?.resourceId ?? null;
    const defaultResourceId = getDefaultResourceId(taskType, line.roleId);
    const resolvedResourceId = explicitResourceId || defaultResourceId;

    let resolvedLoadHoursPerWeek = DEFAULT_SCENARIO_LOAD_HOURS_PER_WEEK;
    if (resolvedResourceId) {
      const calendar = getResourceCalendarForCalc(resolvedResourceId, projectStartDate, indexes);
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
  const { taskTypes, workNorms, resources, projectStartDate } = context;
  const indexes = buildScenarioCalcIndexes(context);

  let totalHours = 0;
  let totalCost = 0;
  const hoursByRole: Record<string, number> = {};
  const costByRole: Record<string, number> = {};
  const hoursPerUnitByLineId = new Map<string, number>();

  // Cost/Hours rollup (respect overrides + selected assignee if present)
  lines.forEach(line => {
    const taskType = (line.taskTypeId ? indexes.taskTypeById.get(line.taskTypeId) : null) ?? null;
    const norm = taskType ? indexes.normByTaskTypeId.get(taskType.id) ?? null : null;
    const hoursPerUnit = getScenarioLineHoursPerUnit(line, norm, workNorms);
    hoursPerUnitByLineId.set(line.id, hoursPerUnit);
    const units = getScenarioLineUnits(line);
    const hours = units > 0 && hoursPerUnit > 0 ? units * hoursPerUnit : 0;
    if (hours <= 0) return;
    const assignedResourceId = line.assignments?.[0]?.resourceId ?? null;
    const assignedResource = assignedResourceId ? indexes.resourceById.get(assignedResourceId) ?? null : null;
    const defaultRoleId = line.roleId ?? taskType?.preferredRoleIds?.[0] ?? null;
    const defaultResourceId = defaultRoleId
      ? indexes.defaultActiveResourceIdByRoleId.get(defaultRoleId) ?? null
      : null;
    const resourceId = assignedResourceId || defaultResourceId;
    const rate = resourceId ? indexes.resourceById.get(resourceId)?.hourlyRate ?? 0 : 0;
    const cost = hours > 0 && rate > 0 ? hours * rate : 0;

    totalHours += hours;
    totalCost += cost;

    const roleId = assignedResource?.roleId || defaultRoleId || "unassigned";
    hoursByRole[roleId] = (hoursByRole[roleId] || 0) + hours;
    costByRole[roleId] = (costByRole[roleId] || 0) + cost;
  });

  const built = buildScenarioPreview(lines, context, indexes);
  const assignmentsByTaskId = built.assignments.reduce<Map<string, ScenarioPreviewAssignment[]>>((acc, assignment) => {
    const list = acc.get(assignment.taskId) ?? [];
    list.push(assignment);
    acc.set(assignment.taskId, list);
    return acc;
  }, new Map());
  const dailyCapacityByTaskAndDate = new Map<string, number>();

  const getScenarioTaskDailyCapacityHours = (taskId: string, date: Date) => {
    const cacheKey = `${taskId}:${date.getTime()}`;
    const cached = dailyCapacityByTaskAndDate.get(cacheKey);
    if (typeof cached === "number") {
      return cached;
    }
    const taskAssignments = assignmentsByTaskId.get(taskId) ?? [];
    if (taskAssignments.length === 0) {
      dailyCapacityByTaskAndDate.set(cacheKey, 0);
      return 0;
    }
    const total = taskAssignments.reduce((sum, assignment) => {
      const resource = indexes.resourceById.get(assignment.resourceId);
      if (!resource || resource.isActive === false) return sum;
      const calendar = getResourceCalendarForCalc(resource.id, date, indexes);
      const days = calendar.workingDays?.length ?? 0;
      if (days <= 0) return sum;
      const perDay = assignment.loadHoursPerWeek / days;
      const cappedPerDay = Math.min(Math.max(0, calendar.workingHoursPerDay), Math.max(0, perDay));
      return sum + cappedPerDay;
    }, 0);
    dailyCapacityByTaskAndDate.set(cacheKey, total);
    return total;
  };

  const durationsByTaskId = new Map<string, number>();
  lines.forEach(line => {
    const taskIds = built.taskIdsByLineId.get(line.id) || [];
    if (taskIds.length === 0) return;
    const hoursPerUnit = hoursPerUnitByLineId.get(line.id) ?? 0;
    const totalHoursForLine = hoursPerUnit > 0 ? taskIds.length * hoursPerUnit : 0;
    if (totalHoursForLine <= 0) return;
    const dailyCapacity = getScenarioTaskDailyCapacityHours(taskIds[0], projectStartDate);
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
    const dailyCapacity = getScenarioTaskDailyCapacityHours(task.id, task.startDate);
    if (dailyCapacity <= 0) {
      return { ...task, duration: Math.max(1, task.duration || 1), work: workHours };
    }
    const computedDuration = Math.max(1, Math.ceil(workHours / dailyCapacity));
    return { ...task, duration: computedDuration, work: workHours };
  });

  const finishExclusive =
    tasksWithDurations.length > 0
      ? calculateScenarioForecastFinishExclusive(tasksWithDurations, projectStartDate)
      : new Date(projectStartDate);

  const forecastStart = new Date(projectStartDate);

  // earlyFinish in our CPM model is an end boundary (exclusive).
  // For UI we need "deadline" as the last working day (inclusive).
  const hasWork = tasksWithDurations.length > 0;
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
