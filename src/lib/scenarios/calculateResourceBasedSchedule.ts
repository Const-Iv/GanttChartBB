import type {
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ScenarioLine,
  ScenarioEpic,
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
import { isWorkingDay, shiftWorkingDays } from "@/lib/schedule/dates";

export type ResourceBasedScheduleContext = {
  projectStartDate: Date;
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
  resources: Resource[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
  epics?: ScenarioEpic[]; // Optional for backward compatibility
};

type EpicState = "open" | "new";

type TaskUnit = {
  lineId: string;
  unitIndex: number;
  taskTypeId: string;
  resourceId: string | null;
  totalHours: number;
  dependencies: Array<{ predecessorLineId: string; type: DependencyType }>;
  epicId?: string; // ID of the epic this task belongs to
};

type ResourceDayState = {
  date: Date;
  remainingHours: number;
};

const normalizeDate = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const formatDateKey = (date: Date): string => {
  const d = normalizeDate(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const getResourceCalendarForDate = (
  resourceId: string,
  date: Date,
  context: Pick<ResourceBasedScheduleContext, "resourceCalendars" | "resources" | "resourceLoads">
): { workingDays: number[]; workingHoursPerDay: number; weeklyHours: number } => {
  const { resourceCalendars, resources, resourceLoads } = context;
  const existing = resourceCalendars.find(calendar => calendar.resourceId === resourceId);
  const resource = resources.find(item => item.id === resourceId);
  const workingDays = existing?.workingDays || [1, 2, 3, 4, 5];
  const targetTime = normalizeDate(date).getTime();
  
  let weeklyHours = resource?.maxUnits ?? 8 * workingDays.length;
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
  
  return { workingDays, workingHoursPerDay, weeklyHours };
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

const getNextWorkingDay = (
  date: Date,
  workingDays: number[]
): Date => {
  let current = normalizeDate(date);
  let maxIterations = 14; // Защита от бесконечного цикла
  while (!isWorkingDayForResource(current, workingDays) && maxIterations > 0) {
    current = new Date(current.getTime() + 24 * 60 * 60 * 1000);
    maxIterations--;
  }
  return current;
};

/**
 * Determines if an epic is "open" (has at least one task with hours scheduled today or earlier)
 * or "new" (no tasks have been started yet)
 */
const getEpicState = (
  epicId: string | undefined,
  scheduledSlots: ScenarioCalculatedSlot[],
  currentDate: Date,
  lines: ScenarioLine[]
): EpicState => {
  if (!epicId) return "new";

  const currentDateKey = formatDateKey(currentDate);
  const epicLineIds = new Set(
    lines.filter(l => l.epicId === epicId).map(l => l.id)
  );

  // Check if any task in this epic has hours scheduled on or before currentDate
  for (const slot of scheduledSlots) {
    if (!epicLineIds.has(slot.lineId)) continue;

    for (const dateKey of Object.keys(slot.hoursPerDay)) {
      if (dateKey <= currentDateKey) {
        return "open";
      }
    }
  }

  return "new";
};

/**
 * Gets epic priority for sorting:
 * - Open epics get priority 0 (highest)
 * - New epics get priority 1 (lower)
 * - Tasks without epic get priority 2 (lowest among epics)
 */
const getEpicPriority = (
  epicId: string | undefined,
  epicStates: Map<string, EpicState>
): number => {
  if (!epicId) return 2;
  const state = epicStates.get(epicId);
  return state === "open" ? 0 : 1;
};

/**
 * Prioritizes task units based on epic state:
 * 1. Incomplete tasks in open epics (by order within epic)
 * 2. New tasks in open epics
 * 3. Tasks in new epics
 * 
 * This function is called after topological sort to reorder tasks
 * while still respecting dependencies.
 */
const prioritizeByEpics = (
  sortedUnits: TaskUnit[],
  lines: ScenarioLine[],
  scheduledSlots: ScenarioCalculatedSlot[],
  currentDate: Date,
  unitsByLineId: Map<string, TaskUnit[]>
): TaskUnit[] => {
  // Build epic states map
  const epicIds = new Set(lines.map(l => l.epicId).filter(Boolean) as string[]);
  const epicStates = new Map<string, EpicState>();
  
  for (const epicId of epicIds) {
    epicStates.set(epicId, getEpicState(epicId, scheduledSlots, currentDate, lines));
  }

  // Build line order map (original order in scenario)
  const lineOrderMap = new Map<string, number>();
  lines.forEach((line, index) => {
    lineOrderMap.set(line.id, index);
  });

  // Build epic order map (first line of epic determines epic order)
  const epicOrderMap = new Map<string, number>();
  for (const line of lines) {
    if (line.epicId && !epicOrderMap.has(line.epicId)) {
      epicOrderMap.set(line.epicId, lineOrderMap.get(line.id) ?? 0);
    }
  }

  // Build dependency graph to check if reordering is safe
  const dependsOn = new Map<string, Set<string>>();
  for (const unit of sortedUnits) {
    const key = `${unit.lineId}-${unit.unitIndex}`;
    const deps = new Set<string>();
    
    // Dependencies from explicit line dependencies
    for (const dep of unit.dependencies) {
      const predUnits = unitsByLineId.get(dep.predecessorLineId);
      if (predUnits) {
        const predUnitIndex = Math.min(unit.unitIndex, predUnits.length - 1);
        deps.add(`${dep.predecessorLineId}-${predUnitIndex}`);
      }
    }
    
    // Dependency from previous unit in same line
    if (unit.unitIndex > 0) {
      deps.add(`${unit.lineId}-${unit.unitIndex - 1}`);
    }
    
    dependsOn.set(key, deps);
  }

  // Sort units by epic priority while respecting dependencies
  const result: TaskUnit[] = [];
  const scheduled = new Set<string>();
  const remaining = [...sortedUnits];

  // Helper to check if all dependencies are scheduled
  const canSchedule = (unit: TaskUnit): boolean => {
    const key = `${unit.lineId}-${unit.unitIndex}`;
    const deps = dependsOn.get(key) || new Set();
    for (const dep of deps) {
      if (!scheduled.has(dep)) return false;
    }
    return true;
  };

  // Process units in priority order
  while (remaining.length > 0) {
    // Find the best candidate among schedulable units
    let bestIdx = -1;
    let bestPriority = Infinity;
    let bestEpicOrder = Infinity;
    let bestLineOrder = Infinity;
    let bestUnitIndex = Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const unit = remaining[i];
      if (!canSchedule(unit)) continue;

      const epicPriority = getEpicPriority(unit.epicId, epicStates);
      const epicOrder = unit.epicId ? (epicOrderMap.get(unit.epicId) ?? 0) : Infinity;
      const lineOrder = lineOrderMap.get(unit.lineId) ?? 0;

      // Compare priorities
      if (
        epicPriority < bestPriority ||
        (epicPriority === bestPriority && epicOrder < bestEpicOrder) ||
        (epicPriority === bestPriority && epicOrder === bestEpicOrder && lineOrder < bestLineOrder) ||
        (epicPriority === bestPriority && epicOrder === bestEpicOrder && lineOrder === bestLineOrder && unit.unitIndex < bestUnitIndex)
      ) {
        bestIdx = i;
        bestPriority = epicPriority;
        bestEpicOrder = epicOrder;
        bestLineOrder = lineOrder;
        bestUnitIndex = unit.unitIndex;
      }
    }

    if (bestIdx === -1) {
      // No schedulable unit found - this shouldn't happen with valid dependencies
      // Fall back to adding remaining units in order
      result.push(...remaining);
      break;
    }

    const unit = remaining[bestIdx];
    result.push(unit);
    scheduled.add(`${unit.lineId}-${unit.unitIndex}`);
    remaining.splice(bestIdx, 1);
  }

  return result;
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
    hoursOverride: line.hoursOverride,
    assignments: line.assignments,
    dependencies: line.dependencies,
    epicId: line.epicId,
  }));
  
  // Include context data that affects schedule calculation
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
  // Простой hash (для production можно использовать crypto)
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
 * - Группировки нескольких задач одного сотрудника в один день
 * - Разбиения задач на части, если они не помещаются в день
 * - Зависимостей между задачами (FS-зависимость внутри дня допустима)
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
  
  lines.forEach(line => {
    const unitsRaw = getScenarioLineUnits(line);
    const unitCount = Number.isFinite(unitsRaw) ? Math.max(0, Math.round(unitsRaw)) : 0;
    if (unitCount === 0) return;
    
    const taskType = taskTypes.find(tt => tt.id === line.taskTypeId) ?? null;
    const norm = taskType ? workNorms.find(wn => wn.taskTypeId === taskType.id) || null : null;
    const hoursPerUnit = getScenarioLineHoursPerUnit(line, norm);
    if (hoursPerUnit <= 0) return;
    
    // Определяем исполнителя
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
        })),
        epicId: line.epicId, // Track epic for prioritization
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
  
  // 2. Топологическая сортировка task units с учётом зависимостей
  const topoSortedUnits = topologicalSort(taskUnits, taskUnitsByLineId);
  
  // 3. Приоритизация по эпикам (open epics first, then new epics)
  // For initial scheduling, we use project start date as "current date"
  // since no slots are scheduled yet
  const sortedUnits = prioritizeByEpics(
    topoSortedUnits,
    lines,
    [], // No slots scheduled yet for initial prioritization
    projectStartDate,
    taskUnitsByLineId
  );
  
  // 4. Для каждого ресурса отслеживаем текущий день и оставшиеся часы
  const resourceDayStates = new Map<string, ResourceDayState>();
  // Для задач без ресурса используем специальный ключ
  const NO_RESOURCE_KEY = "__no_resource__";
  
  // Отслеживаем даты завершения каждого task unit для зависимостей
  const unitFinishDates = new Map<string, Date>(); // "lineId-unitIndex" -> finish date
  
  const getUnitKey = (lineId: string, unitIndex: number) => `${lineId}-${unitIndex}`;
  
  // 5. Распределяем задачи по дням
  for (const unit of sortedUnits) {
    const resourceKey = unit.resourceId || NO_RESOURCE_KEY;
    
    // Получаем календарь ресурса
    const calendar = unit.resourceId
      ? getResourceCalendarForDate(unit.resourceId, projectStartDate, context)
      : { workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, weeklyHours: 40 };
    
    const dailyCapacity = calendar.workingHoursPerDay;

    if (dailyCapacity <= 0) {
      // Ресурс без загрузки - пропускаем
      continue;
    }
    
    // Определяем earliest start date с учётом зависимостей
    let earliestStart = normalizeDate(projectStartDate);
    
    // Проверяем зависимости от других линий
    for (const dep of unit.dependencies) {
      const predUnits = taskUnitsByLineId.get(dep.predecessorLineId);
      if (!predUnits || predUnits.length === 0) continue;
      
      // Берём соответствующий unit index (или последний, если меньше)
      const predUnitIndex = Math.min(unit.unitIndex, predUnits.length - 1);
      const predKey = getUnitKey(dep.predecessorLineId, predUnitIndex);
      const predFinish = unitFinishDates.get(predKey);
      
      if (predFinish) {
        // Для FS-зависимости: можем начать в тот же день, если предшественник закончился в этот день
        // и у ресурса ещё есть время
        if (predFinish.getTime() > earliestStart.getTime()) {
          earliestStart = new Date(predFinish);
        }
      }
    }
    
    // Проверяем зависимость от предыдущего unit в той же линии (sequential)
    if (unit.unitIndex > 0) {
      const prevKey = getUnitKey(unit.lineId, unit.unitIndex - 1);
      const prevFinish = unitFinishDates.get(prevKey);
      if (prevFinish && prevFinish.getTime() > earliestStart.getTime()) {
        earliestStart = new Date(prevFinish);
      }
    }
    
    // Получаем или создаём состояние дня для ресурса
    let dayState = resourceDayStates.get(resourceKey);
    let dayStateAction = 'existing';
    if (!dayState) {
      const startDay = getNextWorkingDay(earliestStart, calendar.workingDays);
      dayState = {
        date: startDay,
        remainingHours: dailyCapacity,
      };
      resourceDayStates.set(resourceKey, dayState);
      dayStateAction = 'created_new';
    }
    
    // Если earliest start позже текущего дня ресурса - переходим на новый день
    if (earliestStart.getTime() > dayState.date.getTime()) {
      const newDay = getNextWorkingDay(earliestStart, calendar.workingDays);
      dayState = {
        date: newDay,
        remainingHours: dailyCapacity,
      };
      resourceDayStates.set(resourceKey, dayState);
      dayStateAction = 'moved_to_new_day';
    }

    // Распределяем часы задачи по дням
    const hoursPerDay: Record<string, number> = {};
    let remainingTaskHours = unit.totalHours;
    let taskStartDate = dayState.date;
    let taskEndDate = dayState.date;
    
    let loopIteration = 0;
    while (remainingTaskHours > 0) {
      loopIteration++;
      // Проверяем, что текущий день рабочий
      if (!isWorkingDayForResource(dayState.date, calendar.workingDays)) {
        dayState.date = getNextWorkingDay(dayState.date, calendar.workingDays);
        dayState.remainingHours = dailyCapacity;
      }
      
      const hoursToAssign = Math.min(remainingTaskHours, dayState.remainingHours);
      
      if (hoursToAssign > 0) {
        const dateKey = formatDateKey(dayState.date);
        hoursPerDay[dateKey] = (hoursPerDay[dateKey] || 0) + hoursToAssign;
        remainingTaskHours -= hoursToAssign;
        dayState.remainingHours -= hoursToAssign;
        taskEndDate = dayState.date;
      }
      
      // Если в текущем дне закончилось время - переходим на следующий рабочий день
      if (dayState.remainingHours <= 0.001 && remainingTaskHours > 0) {
        const nextDay = new Date(dayState.date.getTime() + 24 * 60 * 60 * 1000);
        dayState.date = getNextWorkingDay(nextDay, calendar.workingDays);
        dayState.remainingHours = dailyCapacity;
      }
    }
    
    // Записываем результат
    const slot = {
      lineId: unit.lineId,
      unitIndex: unit.unitIndex,
      resourceId: unit.resourceId,
      startDate: formatDateKey(taskStartDate),
      endDate: formatDateKey(taskEndDate),
      hoursPerDay,
      totalHours: unit.totalHours,
    };
    slots.push(slot);
    
    // Сохраняем дату завершения для зависимостей
    unitFinishDates.set(getUnitKey(unit.lineId, unit.unitIndex), taskEndDate);
  }
  
  // 6. Вычисляем итоговые метрики
  const startDate = normalizeDate(projectStartDate);
  let finishDate = startDate;
  let totalWorkingDays = 0;
  const workingDaysSet = new Set<string>();
  
  for (const slot of slots) {
    const slotEnd = new Date(slot.endDate);
    if (slotEnd.getTime() > finishDate.getTime()) {
      finishDate = slotEnd;
    }
    
    for (const dateKey of Object.keys(slot.hoursPerDay)) {
      workingDaysSet.add(dateKey);
    }
  }
  
  totalWorkingDays = workingDaysSet.size;
  
  const calendarDays = Math.max(
    1,
    Math.ceil((finishDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000)) + 1
  );
  
  const result = {
    calculatedAt: new Date().toISOString(),
    inputHash: createScheduleInputHash(lines, projectStartDate, context),
    slots,
    totalDurationDays: Math.max(1, totalWorkingDays),
    totalCalendarDays: calendarDays,
    forecastStart: formatDateKey(startDate),
    forecastFinish: formatDateKey(finishDate),
  };

  return result;
};

/**
 * Топологическая сортировка task units с учётом зависимостей
 */
function topologicalSort(
  units: TaskUnit[],
  unitsByLineId: Map<string, TaskUnit[]>
): TaskUnit[] {
  const visited = new Set<string>();
  const result: TaskUnit[] = [];
  
  const getKey = (unit: TaskUnit) => `${unit.lineId}-${unit.unitIndex}`;
  
  const visit = (unit: TaskUnit) => {
    const key = getKey(unit);
    if (visited.has(key)) return;
    visited.add(key);
    
    // Сначала обрабатываем зависимости
    for (const dep of unit.dependencies) {
      const predUnits = unitsByLineId.get(dep.predecessorLineId);
      if (!predUnits) continue;
      
      const predUnitIndex = Math.min(unit.unitIndex, predUnits.length - 1);
      const predUnit = predUnits[predUnitIndex];
      if (predUnit) {
        visit(predUnit);
      }
    }
    
    // Обрабатываем предыдущий unit в той же линии
    if (unit.unitIndex > 0) {
      const lineUnits = unitsByLineId.get(unit.lineId);
      if (lineUnits && lineUnits[unit.unitIndex - 1]) {
        visit(lineUnits[unit.unitIndex - 1]);
      }
    }
    
    result.push(unit);
  };
  
  for (const unit of units) {
    visit(unit);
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

/**
 * Optimizes schedule by pulling tasks forward to fill gaps in resource utilization.
 * 
 * Algorithm:
 * 1. Find days with incomplete resource utilization
 * 2. For each resource, find tasks scheduled in future days
 * 3. Check if those tasks can be moved earlier (respecting dependencies)
 * 4. Move them and recalculate dependent tasks
 * 5. Repeat until no more improvements can be made
 */
export const optimizeSchedule = (
  slots: ScenarioCalculatedSlot[],
  lines: ScenarioLine[],
  context: ResourceBasedScheduleContext
): ScenarioCalculatedSlot[] => {
  const MAX_ITERATIONS = 10;
  let currentSlots = [...slots];
  let improved = true;
  let iteration = 0;

  // Build dependency map: lineId -> predecessorLineIds
  const lineDependencies = new Map<string, Set<string>>();
  for (const line of lines) {
    const deps = new Set<string>();
    for (const dep of line.dependencies || []) {
      deps.add(dep.predecessorLineId);
    }
    lineDependencies.set(line.id, deps);
  }

  // Helper to get the earliest allowed start date for a slot based on dependencies
  const getEarliestAllowedStart = (
    slot: ScenarioCalculatedSlot,
    allSlots: ScenarioCalculatedSlot[]
  ): string => {
    const deps = lineDependencies.get(slot.lineId) || new Set();
    let earliestDate = context.projectStartDate
      ? formatDateKey(context.projectStartDate)
      : "1970-01-01";

    // Check dependencies from other lines
    for (const depLineId of deps) {
      // Find the corresponding predecessor slot (same unit index or last available)
      const predSlots = allSlots.filter(s => s.lineId === depLineId);
      if (predSlots.length === 0) continue;

      const predUnitIndex = Math.min(slot.unitIndex, predSlots.length - 1);
      const predSlot = predSlots.find(s => s.unitIndex === predUnitIndex);
      if (predSlot && predSlot.endDate > earliestDate) {
        earliestDate = predSlot.endDate;
      }
    }

    // Check dependency from previous unit in same line
    if (slot.unitIndex > 0) {
      const prevSlot = allSlots.find(
        s => s.lineId === slot.lineId && s.unitIndex === slot.unitIndex - 1
      );
      if (prevSlot && prevSlot.endDate > earliestDate) {
        earliestDate = prevSlot.endDate;
      }
    }

    return earliestDate;
  };

  // Helper to calculate daily capacity for a resource
  const getDailyCapacity = (resourceId: string | null, date: Date): number => {
    if (!resourceId) return 8;
    return getResourceCalendarForDate(resourceId, date, context).workingHoursPerDay;
  };

  // Helper to get working days for a resource
  const getWorkingDays = (resourceId: string | null): number[] => {
    if (!resourceId) return [1, 2, 3, 4, 5];
    const calendar = context.resourceCalendars.find(c => c.resourceId === resourceId);
    return calendar?.workingDays || [1, 2, 3, 4, 5];
  };

  // Helper to calculate resource load on a specific day
  const getResourceLoadOnDay = (
    resourceId: string | null,
    dateKey: string,
    allSlots: ScenarioCalculatedSlot[],
    excludeSlotKey?: string
  ): number => {
    let totalHours = 0;
    for (const s of allSlots) {
      if (s.resourceId !== resourceId) continue;
      const slotKey = `${s.lineId}-${s.unitIndex}`;
      if (slotKey === excludeSlotKey) continue;
      totalHours += s.hoursPerDay[dateKey] || 0;
    }
    return totalHours;
  };

  // Helper to find available capacity on earlier days
  const findAvailableCapacityDays = (
    resourceId: string | null,
    beforeDate: string,
    afterDate: string,
    allSlots: ScenarioCalculatedSlot[]
  ): Array<{ dateKey: string; availableHours: number }> => {
    const result: Array<{ dateKey: string; availableHours: number }> = [];
    const workingDays = getWorkingDays(resourceId);
    
    let currentDate = parseDateKey(afterDate);
    const endDate = parseDateKey(beforeDate);

    while (currentDate < endDate) {
      const dayOfWeek = currentDate.getDay();
      if (workingDays.includes(dayOfWeek)) {
        const dateKey = formatDateKey(currentDate);
        const dailyCap = getDailyCapacity(resourceId, currentDate);
        const usedHours = getResourceLoadOnDay(resourceId, dateKey, allSlots);
        const availableHours = dailyCap - usedHours;
        
        if (availableHours > 0.01) {
          result.push({ dateKey, availableHours });
        }
      }
      currentDate = new Date(currentDate.getTime() + 24 * 60 * 60 * 1000);
    }

    return result;
  };

  // Helper to parse date key
  const parseDateKey = (dateKey: string): Date => {
    const [year, month, day] = dateKey.split("-").map(Number);
    return new Date(year, month - 1, day);
  };

  // Main optimization loop
  while (improved && iteration < MAX_ITERATIONS) {
    improved = false;
    iteration++;

    // Group slots by resource
    const slotsByResource = new Map<string | null, ScenarioCalculatedSlot[]>();
    for (const slot of currentSlots) {
      const resourceId = slot.resourceId;
      const existing = slotsByResource.get(resourceId) || [];
      existing.push(slot);
      slotsByResource.set(resourceId, existing);
    }

    // Try to optimize each resource
    for (const [resourceId, resourceSlots] of slotsByResource) {
      // Sort slots by start date (earliest first)
      const sortedSlots = [...resourceSlots].sort((a, b) =>
        a.startDate.localeCompare(b.startDate)
      );

      // Try to pull forward each slot (starting from later ones)
      for (let i = sortedSlots.length - 1; i >= 0; i--) {
        const slot = sortedSlots[i];
        const slotKey = `${slot.lineId}-${slot.unitIndex}`;
        
        // Get the earliest allowed start based on dependencies
        const earliestAllowed = getEarliestAllowedStart(slot, currentSlots);
        
        // If slot already starts at or before earliest allowed, skip
        if (slot.startDate <= earliestAllowed) continue;

        // Find available capacity days between earliestAllowed and slot.startDate
        const availableDays = findAvailableCapacityDays(
          resourceId,
          slot.startDate,
          earliestAllowed,
          currentSlots
        );

        if (availableDays.length === 0) continue;

        // Try to redistribute hours to earlier days
        const newHoursPerDay: Record<string, number> = {};
        let remainingHours = slot.totalHours;
        let newStartDate = "";
        let newEndDate = "";

        // First, fill available days
        for (const { dateKey, availableHours } of availableDays) {
          if (remainingHours <= 0) break;
          const hoursToAssign = Math.min(remainingHours, availableHours);
          newHoursPerDay[dateKey] = hoursToAssign;
          remainingHours -= hoursToAssign;
          if (!newStartDate) newStartDate = dateKey;
          newEndDate = dateKey;
        }

        // If there are remaining hours, add them to original days
        if (remainingHours > 0) {
          // Keep some hours on original dates
          const workingDays = getWorkingDays(resourceId);
          let currentDate = parseDateKey(slot.startDate);
          
          while (remainingHours > 0) {
            const dayOfWeek = currentDate.getDay();
            if (workingDays.includes(dayOfWeek)) {
              const dateKey = formatDateKey(currentDate);
              const dailyCap = getDailyCapacity(resourceId, currentDate);
              const usedByOthers = getResourceLoadOnDay(resourceId, dateKey, currentSlots, slotKey);
              const availableHours = dailyCap - usedByOthers - (newHoursPerDay[dateKey] || 0);
              
              if (availableHours > 0.01) {
                const hoursToAssign = Math.min(remainingHours, availableHours);
                newHoursPerDay[dateKey] = (newHoursPerDay[dateKey] || 0) + hoursToAssign;
                remainingHours -= hoursToAssign;
                if (!newStartDate) newStartDate = dateKey;
                newEndDate = dateKey;
              }
            }
            currentDate = new Date(currentDate.getTime() + 24 * 60 * 60 * 1000);
            
            // Safety: don't loop forever
            if (currentDate > parseDateKey(slot.endDate)) {
              const nextWorkingDay = getNextWorkingDay(currentDate, workingDays);
              currentDate = nextWorkingDay;
            }
            if (formatDateKey(currentDate) > "2100-01-01") break;
          }
        }

        // Check if we actually improved the start date
        if (newStartDate && newStartDate < slot.startDate) {
          // Update the slot
          const slotIndex = currentSlots.findIndex(
            s => s.lineId === slot.lineId && s.unitIndex === slot.unitIndex
          );
          if (slotIndex !== -1) {
            currentSlots[slotIndex] = {
              ...slot,
              startDate: newStartDate,
              endDate: newEndDate || slot.endDate,
              hoursPerDay: newHoursPerDay,
            };
            improved = true;
          }
        }
      }
    }
  }

  return currentSlots;
};
