import workHours from "../../../backend/src/lib/taskWorkEstimate";
import { getScenarioDependencyEarliestStart } from "./dependencyPolicy";
import { buildSemanticHash } from "@/lib/planning-optimization/stableHash";
import type {
  Resource,
  AdministrativeWorkloadNorm,
  ResourceCalendar,
  ResourceLoadEntry,
  ScenarioLine,
  TaskType,
  WorkNorm,
  ScenarioCalculatedSchedule,
  ScenarioCalculatedSlot,
  DependencyType,
} from "@/lib/types";
import {
  getScenarioLineHoursPerUnit,
  getScenarioLineUnits,
} from "@/lib/scenarios/lineMath";
import { summarizeScenarioSchedule } from "@/lib/scenarios/scheduleSummary";
import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import { formatDateKey, parseDateKey } from "@/lib/schedule/dates";
import { getProjectCalendarDayOfWeek } from "@/lib/schedule/projectTimeZone";
import { resolveResourceCalendarForDate } from "@/lib/resources/resourceCalendar";
import {
  buildScenarioUnitOrderPlan,
  getScenarioUnitKey,
  normalizeScenarioActiveBlockLimit,
  normalizeScenarioInterchangeableRoleIds,
  type ScenarioSchedulingPolicy,
} from "@/lib/scenarios/scenarioSchedulingOrder";

export type ResourceBasedScheduleContext = {
  projectStartDate: Date;
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
  resources: Resource[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
  administrativeWorkloadNorms?: AdministrativeWorkloadNorm[];
  resourceRates?: import("@/lib/types").ResourceRateEntry[];
  schedulingPolicy?: ScenarioSchedulingPolicy | null;
};

type TaskUnit = {
  lineId: string;
  unitIndex: number;
  taskTypeId: string;
  resourceId: string | null;
  totalHours: number;
  earliestStartDate: Date | null;
  dependencies: Array<{ predecessorLineId: string; type: DependencyType; lag: number }>;
  blockKey: string | null;
  blockOrder: number | null;
  lineOrder: number; // Порядок линии в сценарии
  sequenceOrder: number | null;
};

// Состояние ресурса: когда он освобождается и сколько часов осталось в текущем дне
type ResourceState = {
  // Дата, когда ресурс последний раз работал
  currentDate: Date;
  // Оставшиеся часы в текущем дне
  remainingHoursInDay: number;
  // ID текущей незавершённой задачи (если задача растянулась на несколько дней)
  currentTaskKey: string | null;
};

const normalizeDate = normalizeToLocalMidnight;
const UNORDERED_SEQUENCE_ORDER = Number.MAX_SAFE_INTEGER;
const NO_RESOURCE_KEY = "__no_resource__";

const addDays = (date: Date, days: number): Date => {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
};

const getResourceCalendarForDate = (
  resourceId: string,
  date: Date,
  context: Pick<ResourceBasedScheduleContext, "resourceCalendars" | "resources" | "resourceLoads" | "administrativeWorkloadNorms">
): { workingDays: number[]; workingHoursPerDay: number; weeklyHours: number; exceptions: Array<{ startDate: Date; endDate: Date }> } => {
  const calendar = resolveResourceCalendarForDate(resourceId, date, {
    resourceCalendars: context.resourceCalendars,
    resources: context.resources,
    resourceLoads: context.resourceLoads,
    administrativeWorkloadNorms: context.administrativeWorkloadNorms ?? [],
  });
  return {
    workingDays: calendar.workingDays,
    workingHoursPerDay: calendar.workingHoursPerDay,
    weeklyHours: calendar.workingHoursPerDay * calendar.workingDays.length,
    exceptions: calendar.exceptions,
  };
};

const getDefaultResourceId = (
  taskType: TaskType | null,
  resources: Resource[],
  roleId?: string | null
): string | null => {
  const preferredRole = roleId ?? taskType?.preferredRoleIds?.[0] ?? null;
  if (!preferredRole) return null;
  return resources.find(r => r.roleId === preferredRole && r.isActive)?.id ?? null;
};

const isWorkingDayForResource = (
  date: Date,
  workingDays: number[]
): boolean => {
  const dayOfWeek = getProjectCalendarDayOfWeek(date);
  return dayOfWeek !== null && workingDays.includes(dayOfWeek);
};

const isDateInRange = (date: Date, start: Date, end: Date) => {
  const t = normalizeDate(date).getTime();
  return t >= normalizeDate(start).getTime() && t <= normalizeDate(end).getTime();
};

const isWorkingDateForResource = (
  date: Date,
  calendar: { workingDays: number[]; exceptions: Array<{ startDate: Date; endDate: Date }> }
): boolean => {
  if (!isWorkingDayForResource(date, calendar.workingDays)) return false;
  return !calendar.exceptions.some(exception => isDateInRange(date, exception.startDate, exception.endDate));
};

const getNextWorkingDay = (
  date: Date,
  calendar: { workingDays: number[]; exceptions: Array<{ startDate: Date; endDate: Date }> }
): Date => {
  let current = normalizeDate(date);
  let maxIterations = 370;
  while (!isWorkingDateForResource(current, calendar) && maxIterations > 0) {
    current = addDays(current, 1);
    maxIterations--;
  }
  return current;
};

// Создаёт hash от входных данных для определения устаревания расчёта
export const createScheduleInputHash = (
  lines: ScenarioLine[],
  startDate: Date,
  context?: Pick<ResourceBasedScheduleContext, "taskTypes" | "workNorms" | "resources" | "resourceLoads" | "resourceCalendars" | "administrativeWorkloadNorms" | "schedulingPolicy" | "resourceRates">,
  extra?: unknown
): string => {
  const linesData = lines.map(line => ({
    id: line.id,
    taskTypeId: line.taskTypeId,
    units: line.units,
    workNormId: line.workNormId,
    roleId: line.roleId ?? null,
    earliestStartDate: line.earliestStartDate ?? null,
    isMilestone: line.isMilestone === true,
    customHoursPerUnit: line.customHoursPerUnit,
    assignments: line.assignments,
    dependencies: line.dependencies,
    epicId: line.epicId,
    epicName: line.epicName,
    epicGroupId: line.epicGroupId,
    epicGroupName: line.epicGroupName,
    epicGroupOrder: line.epicGroupOrder,
    epicTypeOrder: line.epicTypeOrder,
  }));
  
  const contextData = context ? {
    taskTypes: context.taskTypes.map(tt => ({
      id: tt.id,
      preferredRoleIds: tt.preferredRoleIds,
    })),
    workNorms: context.workNorms.map(wn => ({
      id: wn.id,
      taskTypeId: wn.taskTypeId,
      unitCount: wn.unitCount,
      minutesPerUnit: wn.minutesPerUnit,
    })),
    resources: context.resources.map(r => ({
      id: r.id,
      roleId: r.roleId,
      isActive: r.isActive,
      maxUnits: r.maxUnits,
      hourlyRate: r.hourlyRate,
    })),
    resourceLoads: context.resourceLoads.map(rl => ({
      resourceId: rl.resourceId,
      effectiveDate: rl.effectiveDate instanceof Date ? rl.effectiveDate.toISOString() : rl.effectiveDate,
      maxUnits: rl.maxUnits,
    })),
    resourceCalendars: context.resourceCalendars.map(rc => ({
      resourceId: rc.resourceId,
      workingDays: rc.workingDays,
      workingHoursPerDay: rc.workingHoursPerDay,
      exceptions: rc.exceptions,
    })),
    resourceRates: context.resourceRates ?? [],
    administrativeWorkloadNorms: (context.administrativeWorkloadNorms ?? []).map(norm => ({
      ...norm,
      effectiveDate: norm.effectiveDate instanceof Date ? norm.effectiveDate.toISOString() : norm.effectiveDate,
    })),
    schedulingPolicy: context.schedulingPolicy ? {
      activeBlockLimitPerResource: normalizeScenarioActiveBlockLimit(
        context.schedulingPolicy.activeBlockLimitPerResource
      ),
      interchangeableRoleIds: normalizeScenarioInterchangeableRoleIds(
        context.schedulingPolicy.interchangeableRoleIds
      ),
    } : undefined,
  } : undefined;
  
  return buildSemanticHash({
    method: "scenario-project-parity-v1",
    lines: linesData, 
    startDate: formatDateKey(startDate),
    context: contextData,
    extra,
  });
  
};

/**
 * Рассчитывает распределение задач сценария по дням с учётом:
 * - Ежедневной загрузки сотрудников (weeklyHours / workingDays)
 * - Сотрудник должен закончить текущую задачу, прежде чем начать новую
 * - Несколько мелких задач могут быть в одном дне, если помещаются
 * - FS-зависимости: successor начинается сразу после predecessor
 */
export const calculateResourceBasedSchedule = (
  lines: ScenarioLine[],
  context: ResourceBasedScheduleContext
): ScenarioCalculatedSchedule => {
  const { taskTypes, workNorms, resources, projectStartDate } = context;
  const activeBlockLimitPerResource = normalizeScenarioActiveBlockLimit(
    context.schedulingPolicy?.activeBlockLimitPerResource
  );
  const interchangeableRoleIds = new Set(
    normalizeScenarioInterchangeableRoleIds(context.schedulingPolicy?.interchangeableRoleIds)
  );
  const slots: ScenarioCalculatedSlot[] = [];

  // 1. Создаём список всех task units из линий
  const taskUnits: TaskUnit[] = [];
  const taskUnitsByLineId = new Map<string, TaskUnit[]>();
  const unitCountByLineId = new Map<string, number>();

  lines.forEach((line) => {
    const unitsRaw = getScenarioLineUnits(line);
    const unitCount = Number.isFinite(unitsRaw) ? Math.max(0, Math.round(unitsRaw)) : 0;
    unitCountByLineId.set(line.id, unitCount);
  });

  const unitOrderPlan = buildScenarioUnitOrderPlan(
    lines,
    (line) => unitCountByLineId.get(line.id) ?? 0
  );

  lines.forEach((line, lineIndex) => {
    const unitCount = unitCountByLineId.get(line.id) ?? 0;
    if (unitCount === 0) return;
    
    const taskType = taskTypes.find(tt => tt.id === line.taskTypeId) ?? null;
    const norm = taskType ? workNorms.find(wn => wn.taskTypeId === taskType.id) || null : null;
    const hoursPerUnit = getScenarioLineHoursPerUnit(line, norm, workNorms);
    if (hoursPerUnit <= 0 && !line.isMilestone) return;
    
    const explicitResourceId = line.assignments?.[0]?.resourceId ?? null;
    const explicitResource = explicitResourceId
      ? resources.find(resource => resource.id === explicitResourceId && resource.isActive !== false) ?? null
      : null;
    const roleId = explicitResource?.roleId ?? line.roleId ?? taskType?.preferredRoleIds?.[0] ?? null;
    const shouldUseRolePool = Boolean(roleId && interchangeableRoleIds.has(roleId));
    const defaultResourceId = getDefaultResourceId(taskType, resources, roleId);
    const resolvedResourceId = explicitResourceId || defaultResourceId;
    
    const lineUnits: TaskUnit[] = [];
    
    for (let unitIndex = 0; unitIndex < unitCount; unitIndex++) {
      const unitKey = getScenarioUnitKey(line.id, unitIndex);
      const orderMetadata = unitOrderPlan.metadataByUnitKey.get(unitKey);
      const unit: TaskUnit = {
        lineId: line.id,
        unitIndex,
        taskTypeId: line.taskTypeId,
        resourceId: shouldUseRolePool ? defaultResourceId : resolvedResourceId,
        totalHours: line.isMilestone ? 0 : hoursPerUnit,
        earliestStartDate: line.earliestStartDate ? parseDateKey(line.earliestStartDate) : null,
        dependencies: (line.dependencies || []).map(dep => ({
          predecessorLineId: dep.predecessorLineId,
          type: dep.type,
          lag: dep.lag || 0,
        })),
        blockKey: orderMetadata?.blockKey ?? null,
        blockOrder: orderMetadata?.blockOrder ?? null,
        lineOrder: lineIndex,
        sequenceOrder: orderMetadata?.sequenceOrder ?? null,
      };
      taskUnits.push(unit);
      lineUnits.push(unit);
    }
    
    taskUnitsByLineId.set(line.id, lineUnits);
  });
  
  if (taskUnits.length === 0) {
    return {
      calculatedAt: new Date().toISOString(),
      inputHash: createScheduleInputHash(lines, projectStartDate, context),
      slots: [],
      totalDurationDays: 0,
      totalCalendarDays: 0,
      forecastStart: formatDateKey(projectStartDate),
      forecastFinish: formatDateKey(projectStartDate),
    };
  }
  
  const dependencyKeysByUnitKey = buildTaskUnitDependencyKeys(taskUnits, taskUnitsByLineId);

  // 2. Состояние каждого ресурса
  const resourceStates = new Map<string, ResourceState>();
  
  // Даты завершения каждого task unit для зависимостей
  const unitFinishDates = new Map<string, Date>();
  const unitStartDates = new Map<string, Date>();
  
  const getUnitKey = (lineId: string, unitIndex: number) => `${lineId}-${unitIndex}`;

  const getCalendarForUnitAt = (unit: TaskUnit, date: Date) => {
    return unit.resourceId
      ? getResourceCalendarForDate(unit.resourceId, date, context)
      : { workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, weeklyHours: 40, exceptions: [] as Array<{ startDate: Date; endDate: Date }> };
  };

  const calculateEarliestStartFromDependencies = (unit: TaskUnit): Date => {
    const getCalendarAt = (date: Date) => getCalendarForUnitAt(unit, date);
    let earliestStartFromDeps = unit.earliestStartDate
      ? normalizeDate(unit.earliestStartDate)
      : normalizeDate(projectStartDate);
    if (earliestStartFromDeps.getTime() < normalizeDate(projectStartDate).getTime()) {
      earliestStartFromDeps = normalizeDate(projectStartDate);
    }
    
    for (const dep of unit.dependencies) {
      const predUnits = taskUnitsByLineId.get(dep.predecessorLineId);
      if (!predUnits || predUnits.length === 0) continue;
      
      const predUnitIndex = Math.min(unit.unitIndex, predUnits.length - 1);
      const predKey = getUnitKey(dep.predecessorLineId, predUnitIndex);
      const predFinish = unitFinishDates.get(predKey);
      
      if (predFinish) {
        const constraintDate = getScenarioDependencyEarliestStart(dep, {
          startDate: formatDateKey(unitStartDates.get(predKey) ?? predFinish), endDate: formatDateKey(predFinish),
        }, unit.totalHours, date => {
          const calendar = getCalendarAt(date);
          return isWorkingDateForResource(date, calendar) ? calendar.workingHoursPerDay : 0;
        });
        if (constraintDate.getTime() > earliestStartFromDeps.getTime()) {
          earliestStartFromDeps = constraintDate;
        }
      }
    }

    if (unit.unitIndex > 0) {
      const prevKey = getUnitKey(unit.lineId, unit.unitIndex - 1);
      const prevFinish = unitFinishDates.get(prevKey);
      if (prevFinish && prevFinish.getTime() > earliestStartFromDeps.getTime()) {
        earliestStartFromDeps = new Date(prevFinish);
      }
    }

    return earliestStartFromDeps;
  };

  const getResourceCurrentDateForPriority = (unit: TaskUnit): Date => {
    const resourceKey = unit.resourceId || NO_RESOURCE_KEY;
    const state = resourceStates.get(resourceKey);
    if (state) return normalizeDate(state.currentDate);
    return getNextWorkingDay(projectStartDate, getCalendarForUnitAt(unit, projectStartDate));
  };

  const buildActiveBlocksByResource = (): Map<string, Set<string>> => {
    const blockStatsByResource = new Map<string, Map<string, { scheduled: number; total: number }>>();
    for (const unit of taskUnits) {
      if (!unit.blockKey) continue;
      const resourceKey = unit.resourceId || NO_RESOURCE_KEY;
      let blockStats = blockStatsByResource.get(resourceKey);
      if (!blockStats) {
        blockStats = new Map();
        blockStatsByResource.set(resourceKey, blockStats);
      }
      const stats = blockStats.get(unit.blockKey) ?? { scheduled: 0, total: 0 };
      stats.total += 1;
      if (unitFinishDates.has(getUnitKey(unit.lineId, unit.unitIndex))) {
        stats.scheduled += 1;
      }
      blockStats.set(unit.blockKey, stats);
    }

    const activeBlocksByResource = new Map<string, Set<string>>();
    blockStatsByResource.forEach((blockStats, resourceKey) => {
      const activeBlocks = new Set<string>();
      blockStats.forEach((stats, blockKey) => {
        if (stats.scheduled > 0 && stats.scheduled < stats.total) {
          activeBlocks.add(blockKey);
        }
      });
      activeBlocksByResource.set(resourceKey, activeBlocks);
    });
    return activeBlocksByResource;
  };

  const buildReadyCandidatePriority = (readyUnits: TaskUnit[]) => {
    const activeBlocksByResource = buildActiveBlocksByResource();
    const activeAvailableResourceKeys = new Set<string>();
    const earliestStartByUnitKey = new Map<string, Date>();

    for (const unit of readyUnits) {
      const unitKey = getUnitKey(unit.lineId, unit.unitIndex);
      const earliestStart = calculateEarliestStartFromDependencies(unit);
      earliestStartByUnitKey.set(unitKey, earliestStart);
      if (!unit.blockKey) continue;
      const resourceKey = unit.resourceId || NO_RESOURCE_KEY;
      const activeBlocks = activeBlocksByResource.get(resourceKey) ?? new Set<string>();
      if (!activeBlocks.has(unit.blockKey)) continue;
      const resourceCurrentDate = getResourceCurrentDateForPriority(unit);
      if (earliestStart.getTime() <= resourceCurrentDate.getTime()) {
        activeAvailableResourceKeys.add(resourceKey);
      }
    }

    return readyUnits.map((unit) => {
      const unitKey = getUnitKey(unit.lineId, unit.unitIndex);
      const earliestStart = earliestStartByUnitKey.get(unitKey) ?? calculateEarliestStartFromDependencies(unit);
      const resourceKey = unit.resourceId || NO_RESOURCE_KEY;
      const activeBlocks = activeBlocksByResource.get(resourceKey) ?? new Set<string>();
      const isActiveBlock = Boolean(unit.blockKey && activeBlocks.has(unit.blockKey));
      const resourceCurrentDate = getResourceCurrentDateForPriority(unit);
      const availableNow = earliestStart.getTime() <= resourceCurrentDate.getTime();
      const activeBlockCount = activeBlocks.size;
      let priorityClass: number;
      let blockedByWip = false;

      if (!unit.blockKey) {
        priorityClass = availableNow ? 1 : 3;
      } else if (isActiveBlock) {
        priorityClass = availableNow ? 0 : 2;
      } else if (activeAvailableResourceKeys.has(resourceKey)) {
        priorityClass = 4;
        blockedByWip = true;
      } else if (activeBlockCount >= activeBlockLimitPerResource) {
        priorityClass = 4;
        blockedByWip = true;
      } else {
        priorityClass = availableNow ? 1 : 3;
      }

      return {
        unit,
        earliestStart,
        blockedByWip,
        priority: [
          priorityClass,
          unit.blockOrder ?? UNORDERED_SEQUENCE_ORDER,
          unit.sequenceOrder ?? UNORDERED_SEQUENCE_ORDER,
          earliestStart.getTime(),
          unit.lineOrder,
          unit.unitIndex,
        ],
      };
    });
  };

  const scheduleUnit = (unit: TaskUnit, earliestStartFromDeps: Date): void => {
    const resourceKey = unit.resourceId || NO_RESOURCE_KEY;

    const getCalendarAt = (date: Date) => getCalendarForUnitAt(unit, date);
    
    // Получаем текущее состояние ресурса
    let state = resourceStates.get(resourceKey);
    const taskKey = getUnitKey(unit.lineId, unit.unitIndex);
    
    if (!state) {
      // Ресурс ещё не работал - начинаем с даты старта или earliest от зависимостей
      const startCalendar = getCalendarAt(earliestStartFromDeps);
      const startDay = getNextWorkingDay(earliestStartFromDeps, startCalendar);
      state = {
        currentDate: startDay,
        remainingHoursInDay: Math.max(0, startCalendar.workingHoursPerDay),
        currentTaskKey: null,
      };
      resourceStates.set(resourceKey, state);
    }
    
    // КЛЮЧЕВОЕ ПРАВИЛО: Сотрудник должен закончить текущую задачу, 
    // прежде чем начать новую (если текущая задача растянулась на несколько дней)
    // Исключение: если мы продолжаем ту же задачу
    if (state.currentTaskKey !== null && state.currentTaskKey !== taskKey) {
      // Ресурс работает над другой задачей
      // Нужно начать новую задачу с нового дня
      const baseNext = addDays(state.currentDate, 1);
      const nextDay = getNextWorkingDay(baseNext, getCalendarAt(baseNext));
      state.currentDate = nextDay;
      state.remainingHoursInDay = Math.max(0, getCalendarAt(nextDay).workingHoursPerDay);
      state.currentTaskKey = null;
    }
    
    // Учитываем earliest start от зависимостей
    if (earliestStartFromDeps.getTime() > state.currentDate.getTime()) {
      // Зависимость требует более позднего старта
      const newDay = getNextWorkingDay(earliestStartFromDeps, getCalendarAt(earliestStartFromDeps));
      state.currentDate = newDay;
      state.remainingHoursInDay = Math.max(0, getCalendarAt(newDay).workingHoursPerDay);
      state.currentTaskKey = null;
    }
    
    // Если текущий день - не рабочий/исключение, переходим на следующий рабочий
    {
      const calendarAtCurrent = getCalendarAt(state.currentDate);
      if (!isWorkingDateForResource(state.currentDate, calendarAtCurrent)) {
        const nextDay = getNextWorkingDay(state.currentDate, calendarAtCurrent);
        state.currentDate = nextDay;
        state.remainingHoursInDay = Math.max(0, getCalendarAt(nextDay).workingHoursPerDay);
      }
    }
    
    // Распределяем часы задачи по дням
    const hoursPerDay: Record<string, number> = {};
    let remainingTaskHours = unit.totalHours;
    
    // Если задача НЕ помещается в остаток текущего дня И у нас уже есть другие задачи сегодня,
    // начинаем с нового дня (чтобы не разбивать задачу)
    // ИСКЛЮЧЕНИЕ: если задача сама по себе больше дневной загрузки - её придётся разбивать
    const currentDayCapacity = Math.max(0, getCalendarAt(state.currentDate).workingHoursPerDay);
    if (currentDayCapacity <= 0 && unit.totalHours > 0) return;
    if (state.remainingHoursInDay > currentDayCapacity) {
      state.remainingHoursInDay = currentDayCapacity;
    }
    const taskFitsInRemainingTime = remainingTaskHours <= state.remainingHoursInDay;
    const taskBiggerThanDay = remainingTaskHours > currentDayCapacity;
    const dayAlreadyUsed = state.remainingHoursInDay < currentDayCapacity;
    
    // КРИТИЧЕСКОЕ ИСПРАВЛЕНИЕ: Если осталось 0 часов в дне, переходим на следующий день
    if (state.remainingHoursInDay <= 0 && remainingTaskHours > 0) {
      const baseNext = addDays(state.currentDate, 1);
      const nextDay = getNextWorkingDay(baseNext, getCalendarAt(baseNext));
      state.currentDate = nextDay;
      state.remainingHoursInDay = Math.max(0, getCalendarAt(nextDay).workingHoursPerDay);
    } else if (!taskFitsInRemainingTime && !taskBiggerThanDay && dayAlreadyUsed) {
      // Задача не помещается в остаток дня, но могла бы поместиться в полный день
      // Начинаем с нового дня
      const baseNext = addDays(state.currentDate, 1);
      const nextDay = getNextWorkingDay(baseNext, getCalendarAt(baseNext));
      state.currentDate = nextDay;
      state.remainingHoursInDay = Math.max(0, getCalendarAt(nextDay).workingHoursPerDay);
    }
    
    // Closed blocks still occupy their inclusive finishing day. A completed
    // short block must not free a daily WIP slot in the middle of that day.
    if (unit.blockKey && unit.totalHours > 0) {
      const activeBlocks = buildActiveBlocksByResource().get(resourceKey) ?? new Set<string>();
      while (true) {
        const blocksToday = new Set(activeBlocks);
        const day = formatDateKey(state.currentDate);
        for (const slot of slots) {
          if (slot.resourceId !== unit.resourceId || slot.totalHours <= 0 || slot.startDate > day || slot.endDate < day) continue;
          const block = unitOrderPlan.metadataByUnitKey.get(getUnitKey(slot.lineId, slot.unitIndex))?.blockKey;
          if (block) blocksToday.add(block);
        }
        if (blocksToday.has(unit.blockKey) || blocksToday.size < activeBlockLimitPerResource) break;
        const next = addDays(state.currentDate, 1);
        state.currentDate = getNextWorkingDay(next, getCalendarAt(next));
        state.remainingHoursInDay = Math.max(0, getCalendarAt(state.currentDate).workingHoursPerDay);
      }
    }

    // Захватываем дату начала ПОСЛЕ возможного переноса на следующий день
    const taskStartDate = state.currentDate;
    let taskEndDate = state.currentDate;
    
    // Теперь распределяем часы
    while (remainingTaskHours > 0) {
      const calendarAtCurrent = getCalendarAt(state.currentDate);
      const dailyCapacityAtCurrent = Math.max(0, calendarAtCurrent.workingHoursPerDay);
      if (dailyCapacityAtCurrent <= 0) {
        const baseNext = addDays(state.currentDate, 1);
        state.currentDate = getNextWorkingDay(baseNext, getCalendarAt(baseNext));
        state.remainingHoursInDay = Math.max(0, getCalendarAt(state.currentDate).workingHoursPerDay);
        continue;
      }
      if (state.remainingHoursInDay > dailyCapacityAtCurrent) {
        state.remainingHoursInDay = dailyCapacityAtCurrent;
      }
      if (!isWorkingDateForResource(state.currentDate, calendarAtCurrent)) {
        state.currentDate = getNextWorkingDay(state.currentDate, calendarAtCurrent);
        state.remainingHoursInDay = Math.max(0, getCalendarAt(state.currentDate).workingHoursPerDay);
      }
      
      const hoursToAssign = Math.min(remainingTaskHours, state.remainingHoursInDay);
      
      if (hoursToAssign > 0) {
        const dateKey = formatDateKey(state.currentDate);
        hoursPerDay[dateKey] = (hoursPerDay[dateKey] || 0) + hoursToAssign;
        remainingTaskHours -= hoursToAssign;
        if (workHours.sameHours(unit.totalHours, unit.totalHours - remainingTaskHours)) remainingTaskHours = 0;
        state.remainingHoursInDay -= hoursToAssign;
        taskEndDate = state.currentDate;
      }
      
      // Если день заполнен и ещё есть часы - переходим на следующий день
      if (state.remainingHoursInDay <= 0 && remainingTaskHours > 0) {
        const baseNext = addDays(state.currentDate, 1);
        const nextDay = getNextWorkingDay(baseNext, getCalendarAt(baseNext));
        state.currentDate = nextDay;
        state.remainingHoursInDay = Math.max(0, getCalendarAt(nextDay).workingHoursPerDay);
      }
    }
    
    // Обновляем состояние ресурса
    // Если задача заняла несколько дней или остались незаполненные часы в последнем дне
    const taskSpansMultipleDays = Object.keys(hoursPerDay).length > 1;
    if (taskSpansMultipleDays || state.remainingHoursInDay <= 0) {
      // Задача завершена, ресурс может начать новую задачу
      state.currentTaskKey = null;
    } else {
      // Задача завершена в том же дне, где начата
      // Ресурс может взять другую задачу в этот же день
      state.currentTaskKey = null;
    }
    
    // Вычисляем реальную дату начала из первого дня работы
    const sortedDateKeys = Object.keys(hoursPerDay).sort();
    const actualStartDate = sortedDateKeys.length > 0 ? sortedDateKeys[0] : formatDateKey(taskStartDate);
    const actualEndDate = sortedDateKeys.length > 0 ? sortedDateKeys[sortedDateKeys.length - 1] : formatDateKey(taskEndDate);
    
    // Записываем результат
    slots.push({
      lineId: unit.lineId,
      unitIndex: unit.unitIndex,
      resourceId: unit.resourceId,
      startDate: actualStartDate,
      endDate: actualEndDate,
      hoursPerDay,
      totalHours: unit.totalHours,
    });
    
    // Сохраняем дату завершения для зависимостей
    // ВАЖНО: для FS-зависимости successor должен начать ПОСЛЕ predecessor
    // Используем последний день работы из hoursPerDay
    const finishDateForDeps = sortedDateKeys.length > 0 ? parseDateKey(sortedDateKeys[sortedDateKeys.length - 1]) : taskEndDate;
    unitFinishDates.set(taskKey, finishDateForDeps);
    unitStartDates.set(taskKey, parseDateKey(actualStartDate));
  };

  // 3. Динамически выбираем готовую работу: сначала закрываем активные блоки, затем открываем новые.
  const remainingUnits = [...taskUnits];
  while (remainingUnits.length > 0) {
    const readyUnits = remainingUnits.filter((unit) => {
      const dependencyKeys = dependencyKeysByUnitKey.get(getUnitKey(unit.lineId, unit.unitIndex)) ?? new Set<string>();
      return [...dependencyKeys].every((dependencyKey) => unitFinishDates.has(dependencyKey));
    });

    const selectableUnits = readyUnits.length > 0 ? readyUnits : [...remainingUnits].sort(compareTaskUnitsByStructuralOrder);
    const candidates = buildReadyCandidatePriority(selectableUnits).sort((left, right) =>
      compareNumberArrays(left.priority, right.priority)
    );
    const selectedCandidate = candidates.find((candidate) => !candidate.blockedByWip);
    if (!selectedCandidate) break;

    scheduleUnit(selectedCandidate.unit, selectedCandidate.earliestStart);

    const selectedKey = getUnitKey(selectedCandidate.unit.lineId, selectedCandidate.unit.unitIndex);
    const selectedIndex = remainingUnits.findIndex((unit) => getUnitKey(unit.lineId, unit.unitIndex) === selectedKey);
    if (selectedIndex !== -1) {
      remainingUnits.splice(selectedIndex, 1);
    } else {
      break;
    }
  }
  
  // 4. Вычисляем итоговые метрики
  const scheduleSummary = summarizeScenarioSchedule({
    startDate: projectStartDate,
    slots,
  });
  
  return {
    calculatedAt: new Date().toISOString(),
    inputHash: createScheduleInputHash(lines, projectStartDate, context),
    slots,
    totalDurationDays: scheduleSummary.totalDurationDays,
    totalCalendarDays: scheduleSummary.totalCalendarDays,
    forecastStart: scheduleSummary.forecastStart,
    forecastFinish: scheduleSummary.forecastFinish,
  };
};

function compareNumberArrays(left: number[], right: number[]): number {
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const delta = (left[index] ?? 0) - (right[index] ?? 0);
    if (Math.abs(delta) > 0.001) return delta;
  }
  return 0;
}

function compareTaskUnitsByStructuralOrder(left: TaskUnit, right: TaskUnit): number {
  if (left.blockOrder !== null || right.blockOrder !== null) {
    const blockDelta = (left.blockOrder ?? UNORDERED_SEQUENCE_ORDER) - (right.blockOrder ?? UNORDERED_SEQUENCE_ORDER);
    if (blockDelta !== 0) return blockDelta;
  }
  if (left.sequenceOrder !== null || right.sequenceOrder !== null) {
    const sequenceDelta = (left.sequenceOrder ?? UNORDERED_SEQUENCE_ORDER) - (right.sequenceOrder ?? UNORDERED_SEQUENCE_ORDER);
    if (sequenceDelta !== 0) return sequenceDelta;
  }
  if (left.lineOrder !== right.lineOrder) return left.lineOrder - right.lineOrder;
  return left.unitIndex - right.unitIndex;
}

function buildTaskUnitDependencyKeys(
  units: TaskUnit[],
  unitsByLineId: Map<string, TaskUnit[]>
): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  const getKey = (unit: TaskUnit) => getScenarioUnitKey(unit.lineId, unit.unitIndex);

  for (const unit of units) {
    const key = getKey(unit);
    const deps = new Set<string>();

    for (const dep of unit.dependencies) {
      const predUnits = unitsByLineId.get(dep.predecessorLineId);
      if (predUnits) {
        const predUnitIndex = Math.min(unit.unitIndex, predUnits.length - 1);
        deps.add(getKey(predUnits[predUnitIndex]));
      }
    }

    if (unit.unitIndex > 0) {
      const lineUnits = unitsByLineId.get(unit.lineId);
      if (lineUnits && lineUnits[unit.unitIndex - 1]) {
        deps.add(getKey(lineUnits[unit.unitIndex - 1]));
      }
    }

    result.set(key, deps);
  }

  return result;
}

/**
 * Проверяет, устарел ли расчёт (изменились входные данные)
 */
export const isScheduleOutdated = (
  schedule: ScenarioCalculatedSchedule | null | undefined,
  lines: ScenarioLine[],
  startDate: Date,
  context?: Pick<ResourceBasedScheduleContext, "taskTypes" | "workNorms" | "resources" | "resourceLoads" | "resourceCalendars" | "administrativeWorkloadNorms" | "schedulingPolicy" | "resourceRates">,
  extra?: unknown
): boolean => {
  if (!schedule) return true;
  const currentHash = createScheduleInputHash(lines, startDate, context, extra);
  return schedule.inputHash !== currentHash;
};
