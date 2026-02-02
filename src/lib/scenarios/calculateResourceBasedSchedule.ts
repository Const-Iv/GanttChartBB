import type {
  Resource,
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

export type ResourceBasedScheduleContext = {
  projectStartDate: Date;
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
  resources: Resource[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
};

type TaskUnit = {
  lineId: string;
  unitIndex: number;
  taskTypeId: string;
  resourceId: string | null;
  totalHours: number;
  dependencies: Array<{ predecessorLineId: string; type: DependencyType; lag: number }>;
  lineOrder: number; // Порядок линии в сценарии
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

const normalizeDate = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const formatDateKey = (date: Date): string => {
  const d = normalizeDate(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const parseDateKey = (dateKey: string): Date => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const addDays = (date: Date, days: number): Date => {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
};

const getResourceCalendarForDate = (
  resourceId: string,
  date: Date,
  context: Pick<ResourceBasedScheduleContext, "resourceCalendars" | "resources" | "resourceLoads">
): { workingDays: number[]; workingHoursPerDay: number; weeklyHours: number; exceptions: Array<{ startDate: Date; endDate: Date }> } => {
  const { resourceCalendars, resources, resourceLoads } = context;
  const existing = resourceCalendars.find(calendar => calendar.resourceId === resourceId);
  const resource = resources.find(item => item.id === resourceId);
  const workingDays = existing?.workingDays || [1, 2, 3, 4, 5];
  const targetTime = normalizeDate(date).getTime();
  
  let weeklyHours = resource?.maxUnits ?? 8 * workingDays.length;
  
  const loadsForResource = resourceLoads.filter(entry => entry.resourceId === resourceId);
  
  // STRATEGY: Match the UI logic in getResourceMaxUnitsForDate (page.tsx):
  // 1. Sort entries by effectiveDate ascending
  // 2. Iterate and take the LAST entry where effectiveDate <= targetDate
  // This ensures consistency between UI display and scheduler calculations.
  
  // Sort entries by effectiveDate
  const sortedLoads = loadsForResource
    .map(entry => ({
      ...entry,
      effectiveDateObj: new Date(entry.effectiveDate),
      effectiveTime: normalizeDate(new Date(entry.effectiveDate)).getTime(),
    }))
    .sort((a, b) => a.effectiveTime - b.effectiveTime);
  
  // Iterate in sorted order, take the last entry where effectiveDate <= targetDate
  sortedLoads.forEach(entry => {
    if (entry.effectiveTime <= targetTime) {
      weeklyHours = entry.maxUnits ?? weeklyHours;
    }
  });
  
  const workingHoursPerDay = workingDays.length > 0 ? weeklyHours / workingDays.length : 0;
  
  return {
    workingDays,
    workingHoursPerDay,
    weeklyHours,
    exceptions: existing?.exceptions || [],
  };
};

const getDefaultResourceId = (
  taskType: TaskType | null,
  resources: Resource[]
): string | null => {
  if (!taskType) return null;
  if (!taskType.preferredRoleIds.length) return null;
  const preferredRole = taskType.preferredRoleIds[0];
  return resources.find(r => r.roleId === preferredRole && r.isActive)?.id ?? null;
};

const isWorkingDayForResource = (
  date: Date,
  workingDays: number[]
): boolean => {
  const dayOfWeek = date.getDay(); // 0 = Sunday
  return workingDays.includes(dayOfWeek);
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
  const startDayOfWeek = current.getDay();
  const wasWorking = isWorkingDateForResource(current, calendar);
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
  context?: Pick<ResourceBasedScheduleContext, "taskTypes" | "workNorms" | "resources" | "resourceLoads" | "resourceCalendars">
): string => {
  const linesData = lines.map(line => ({
    id: line.id,
    taskTypeId: line.taskTypeId,
    units: line.units,
    workNormId: line.workNormId,
    customHoursPerUnit: line.customHoursPerUnit,
    assignments: line.assignments,
    dependencies: line.dependencies,
    epicId: line.epicId,
  }));
  
  const contextData = context ? {
    taskTypes: context.taskTypes.map(tt => ({
      id: tt.id,
      preferredRoleIds: tt.preferredRoleIds,
    })),
    workNorms: context.workNorms.map(wn => ({
      taskTypeId: wn.taskTypeId,
      minutesPerUnit: wn.minutesPerUnit,
    })),
    resources: context.resources.map(r => ({
      id: r.id,
      roleId: r.roleId,
      isActive: r.isActive,
      maxUnits: r.maxUnits,
    })),
    resourceLoads: context.resourceLoads.map(rl => ({
      resourceId: rl.resourceId,
      effectiveDate: rl.effectiveDate instanceof Date ? rl.effectiveDate.toISOString() : rl.effectiveDate,
      maxUnits: rl.maxUnits,
    })),
    resourceCalendars: context.resourceCalendars.map(rc => ({
      resourceId: rc.resourceId,
      workingDays: rc.workingDays,
    })),
  } : undefined;
  
  const input = JSON.stringify({ 
    lines: linesData, 
    startDate: formatDateKey(startDate),
    context: contextData,
  });
  
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    const char = input.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(36);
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
  const slots: ScenarioCalculatedSlot[] = [];

  // 1. Создаём список всех task units из линий
  const taskUnits: TaskUnit[] = [];
  const taskUnitsByLineId = new Map<string, TaskUnit[]>();
  
  lines.forEach((line, lineIndex) => {
    const unitsRaw = getScenarioLineUnits(line);
    const unitCount = Number.isFinite(unitsRaw) ? Math.max(0, Math.round(unitsRaw)) : 0;
    if (unitCount === 0) return;
    
    const taskType = taskTypes.find(tt => tt.id === line.taskTypeId) ?? null;
    const norm = taskType ? workNorms.find(wn => wn.taskTypeId === taskType.id) || null : null;
    const hoursPerUnit = getScenarioLineHoursPerUnit(line, norm);
    if (hoursPerUnit <= 0) return;
    
    const explicitResourceId = line.assignments?.[0]?.resourceId ?? null;
    const defaultResourceId = getDefaultResourceId(taskType, resources);
    const resolvedResourceId = explicitResourceId || defaultResourceId;
    
    const lineUnits: TaskUnit[] = [];
    
    for (let unitIndex = 0; unitIndex < unitCount; unitIndex++) {
      const unit: TaskUnit = {
        lineId: line.id,
        unitIndex,
        taskTypeId: line.taskTypeId,
        resourceId: resolvedResourceId,
        totalHours: hoursPerUnit,
        dependencies: (line.dependencies || []).map(dep => ({
          predecessorLineId: dep.predecessorLineId,
          type: dep.type,
          lag: dep.lag || 0,
        })),
        lineOrder: lineIndex,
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
  
  // 2. Топологическая сортировка с приоритетом по порядку линий
  const sortedUnits = topologicalSortWithPriority(taskUnits, taskUnitsByLineId);
  
  // 3. Состояние каждого ресурса
  const resourceStates = new Map<string, ResourceState>();
  const NO_RESOURCE_KEY = "__no_resource__";
  
  // Даты завершения каждого task unit для зависимостей
  const unitFinishDates = new Map<string, Date>();
  
  const getUnitKey = (lineId: string, unitIndex: number) => `${lineId}-${unitIndex}`;
  
  // 4. Распределяем задачи по дням
  for (const unit of sortedUnits) {
    const resourceKey = unit.resourceId || NO_RESOURCE_KEY;
    
    const getCalendarAt = (date: Date) => {
      return unit.resourceId
        ? getResourceCalendarForDate(unit.resourceId, date, context)
        : { workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, weeklyHours: 40, exceptions: [] as Array<{ startDate: Date; endDate: Date }> };
    };
    
    // Определяем earliest start date с учётом:
    // 1. FS-зависимостей от других задач
    // 2. Зависимости от предыдущего unit в линии
    let earliestStartFromDeps = normalizeDate(projectStartDate);
    
    // Проверяем зависимости от других линий (FS)
    for (const dep of unit.dependencies) {
      const predUnits = taskUnitsByLineId.get(dep.predecessorLineId);
      if (!predUnits || predUnits.length === 0) continue;
      
      const predUnitIndex = Math.min(unit.unitIndex, predUnits.length - 1);
      const predKey = getUnitKey(dep.predecessorLineId, predUnitIndex);
      const predFinish = unitFinishDates.get(predKey);
      
      if (predFinish) {
        // Для FS-зависимости с lag=0: successor может начаться в тот же день,
        // если у ресурса есть свободное время. Логика распределения часов ниже
        // автоматически перенесёт на следующий день, если места нет.
        // Для lag>0: сдвигаем на lag рабочих дней после завершения
        const lagDays = dep.lag || 0;
        let constraintDate: Date;
        if (lagDays === 0) {
          // Разрешаем тот же день - логика ниже проверит доступность ресурса
          constraintDate = predFinish;
        } else {
          // Для lag>0 сдвигаем на lag рабочих дней после predFinish
          constraintDate = predFinish;
          const calendar = getCalendarAt(predFinish);
          for (let i = 0; i < lagDays; i++) {
            constraintDate = addDays(constraintDate, 1);
            constraintDate = getNextWorkingDay(constraintDate, calendar);
          }
        }
        if (constraintDate.getTime() > earliestStartFromDeps.getTime()) {
          earliestStartFromDeps = constraintDate;
        }
      }
    }
    
    // Проверяем зависимость от предыдущего unit в той же линии
    if (unit.unitIndex > 0) {
      const prevKey = getUnitKey(unit.lineId, unit.unitIndex - 1);
      const prevFinish = unitFinishDates.get(prevKey);
      if (prevFinish && prevFinish.getTime() > earliestStartFromDeps.getTime()) {
        earliestStartFromDeps = new Date(prevFinish);
      }
    }
    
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
    if (currentDayCapacity <= 0) continue;
    if (state.remainingHoursInDay > currentDayCapacity) {
      state.remainingHoursInDay = currentDayCapacity;
    }
    const taskFitsInRemainingTime = remainingTaskHours <= state.remainingHoursInDay;
    const taskBiggerThanDay = remainingTaskHours > currentDayCapacity;
    const dayAlreadyUsed = state.remainingHoursInDay < currentDayCapacity;
    
    // КРИТИЧЕСКОЕ ИСПРАВЛЕНИЕ: Если осталось 0 часов в дне, переходим на следующий день
    if (state.remainingHoursInDay <= 0.001 && remainingTaskHours > 0.001) {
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
    
    // Захватываем дату начала ПОСЛЕ возможного переноса на следующий день
    const taskStartDate = state.currentDate;
    let taskEndDate = state.currentDate;
    
    // Теперь распределяем часы
    while (remainingTaskHours > 0.001) {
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
      
      if (hoursToAssign > 0.001) {
        const dateKey = formatDateKey(state.currentDate);
        hoursPerDay[dateKey] = (hoursPerDay[dateKey] || 0) + hoursToAssign;
        remainingTaskHours -= hoursToAssign;
        state.remainingHoursInDay -= hoursToAssign;
        taskEndDate = state.currentDate;
      }
      
      // Если день заполнен и ещё есть часы - переходим на следующий день
      if (state.remainingHoursInDay <= 0.001 && remainingTaskHours > 0.001) {
        const baseNext = addDays(state.currentDate, 1);
        const nextDay = getNextWorkingDay(baseNext, getCalendarAt(baseNext));
        state.currentDate = nextDay;
        state.remainingHoursInDay = Math.max(0, getCalendarAt(nextDay).workingHoursPerDay);
      }
    }
    
    // Обновляем состояние ресурса
    // Если задача заняла несколько дней или остались незаполненные часы в последнем дне
    const taskSpansMultipleDays = Object.keys(hoursPerDay).length > 1;
    if (taskSpansMultipleDays || state.remainingHoursInDay <= 0.001) {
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
  }
  
  // 5. Вычисляем итоговые метрики
  const startDate = normalizeDate(projectStartDate);
  let finishDate = startDate;
  const workingDaysSet = new Set<string>();
  
  for (const slot of slots) {
    const slotEnd = parseDateKey(slot.endDate);
    if (slotEnd.getTime() > finishDate.getTime()) {
      finishDate = slotEnd;
    }
    
    for (const dateKey of Object.keys(slot.hoursPerDay)) {
      workingDaysSet.add(dateKey);
    }
  }
  
  const totalWorkingDays = workingDaysSet.size;
  
  const calendarDays = Math.max(
    1,
    Math.ceil((finishDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000)) + 1
  );
  
  return {
    calculatedAt: new Date().toISOString(),
    inputHash: createScheduleInputHash(lines, projectStartDate, context),
    slots,
    totalDurationDays: Math.max(1, totalWorkingDays),
    totalCalendarDays: calendarDays,
    forecastStart: formatDateKey(startDate),
    forecastFinish: formatDateKey(finishDate),
  };
};

/**
 * Топологическая сортировка с приоритетом по порядку линий.
 * Задачи обрабатываются в порядке их зависимостей, но при равных
 * возможностях - по порядку в сценарии.
 */
function topologicalSortWithPriority(
  units: TaskUnit[],
  unitsByLineId: Map<string, TaskUnit[]>
): TaskUnit[] {
  const visited = new Set<string>();
  const result: TaskUnit[] = [];
  
  const getKey = (unit: TaskUnit) => `${unit.lineId}-${unit.unitIndex}`;
  
  // Собираем все зависимости для каждого unit
  const dependencies = new Map<string, Set<string>>();
  for (const unit of units) {
    const key = getKey(unit);
    const deps = new Set<string>();
    
    // Зависимости от других линий
    for (const dep of unit.dependencies) {
      const predUnits = unitsByLineId.get(dep.predecessorLineId);
      if (predUnits) {
        const predUnitIndex = Math.min(unit.unitIndex, predUnits.length - 1);
        deps.add(getKey(predUnits[predUnitIndex]));
      }
    }
    
    // Зависимость от предыдущего unit в той же линии
    if (unit.unitIndex > 0) {
      const lineUnits = unitsByLineId.get(unit.lineId);
      if (lineUnits && lineUnits[unit.unitIndex - 1]) {
        deps.add(getKey(lineUnits[unit.unitIndex - 1]));
      }
    }
    
    dependencies.set(key, deps);
  }
  
  // Итеративно выбираем units, у которых все зависимости уже обработаны
  const remaining = [...units];
  
  while (remaining.length > 0) {
    // Находим все units без необработанных зависимостей
    const ready: TaskUnit[] = [];
    for (const unit of remaining) {
      const key = getKey(unit);
      const deps = dependencies.get(key) || new Set();
      const unmetDeps = Array.from(deps).filter(dep => !visited.has(dep));
      if (unmetDeps.length === 0) {
        ready.push(unit);
      }
    }
    
    if (ready.length === 0) {
      // Циклическая зависимость или ошибка - добавляем оставшиеся как есть
      result.push(...remaining);
      break;
    }
    
    // Сортируем ready по приоритету: сначала по lineOrder, потом по unitIndex
    ready.sort((a, b) => {
      if (a.lineOrder !== b.lineOrder) return a.lineOrder - b.lineOrder;
      return a.unitIndex - b.unitIndex;
    });
    
    // Берём первый (самый приоритетный)
    const next = ready[0];
    const nextKey = getKey(next);
    
    visited.add(nextKey);
    result.push(next);
    
    // Удаляем из remaining
    const idx = remaining.findIndex(u => getKey(u) === nextKey);
    if (idx !== -1) remaining.splice(idx, 1);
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
  context?: Pick<ResourceBasedScheduleContext, "taskTypes" | "workNorms" | "resources" | "resourceLoads" | "resourceCalendars">
): boolean => {
  if (!schedule) return true;
  const currentHash = createScheduleInputHash(lines, startDate, context);
  return schedule.inputHash !== currentHash;
};
