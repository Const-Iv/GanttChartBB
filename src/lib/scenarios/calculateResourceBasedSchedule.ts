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
import { isWorkingDay, shiftWorkingDays } from "@/lib/schedule/dates";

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
  dependencies: Array<{ predecessorLineId: string; type: DependencyType }>;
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

// Создаёт hash от входных данных для определения устаревания расчёта
export const createScheduleInputHash = (
  lines: ScenarioLine[],
  startDate: Date
): string => {
  const linesData = lines.map(line => ({
    id: line.id,
    taskTypeId: line.taskTypeId,
    units: line.units,
    hoursOverride: line.hoursOverride,
    assignments: line.assignments,
    dependencies: line.dependencies,
  }));
  const input = JSON.stringify({ lines: linesData, startDate: formatDateKey(startDate) });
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

  // #region agent log
  fetch('http://127.0.0.1:7244/ingest/4e50fb07-a3b1-4293-bb29-84974ed02901',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'calculateResourceBasedSchedule.ts:START',message:'Schedule calculation started',data:{linesCount:lines.length,projectStartDate:formatDateKey(projectStartDate),resourcesCount:resources.length},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'A'})}).catch(()=>{});
  // #endregion
  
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
      };
      taskUnits.push(unit);
      lineUnits.push(unit);

      // #region agent log
      fetch('http://127.0.0.1:7244/ingest/4e50fb07-a3b1-4293-bb29-84974ed02901',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'calculateResourceBasedSchedule.ts:UNIT_CREATED',message:'Task unit created',data:{lineId:line.id,lineTitle:line.title,unitIndex,resourceId:resolvedResourceId,totalHours:hoursPerUnit,depsCount:unit.dependencies.length,epicId:line.epicId},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'A'})}).catch(()=>{});
      // #endregion
    }
    
    taskUnitsByLineId.set(line.id, lineUnits);
  });
  
  if (taskUnits.length === 0) {
    return {
      calculatedAt: new Date().toISOString(),
      inputHash: createScheduleInputHash(lines, projectStartDate),
      slots: [],
      totalDurationDays: 0,
      totalCalendarDays: 0,
      forecastStart: formatDateKey(projectStartDate),
      forecastFinish: formatDateKey(projectStartDate),
    };
  }
  
  // 2. Топологическая сортировка task units с учётом зависимостей
  const sortedUnits = topologicalSort(taskUnits, taskUnitsByLineId);
  
  // 3. Для каждого ресурса отслеживаем текущий день и оставшиеся часы
  const resourceDayStates = new Map<string, ResourceDayState>();
  // Для задач без ресурса используем специальный ключ
  const NO_RESOURCE_KEY = "__no_resource__";
  
  // Отслеживаем даты завершения каждого task unit для зависимостей
  const unitFinishDates = new Map<string, Date>(); // "lineId-unitIndex" -> finish date
  
  const getUnitKey = (lineId: string, unitIndex: number) => `${lineId}-${unitIndex}`;
  
  // 4. Распределяем задачи по дням
  for (const unit of sortedUnits) {
    const resourceKey = unit.resourceId || NO_RESOURCE_KEY;
    
    // Получаем календарь ресурса
    const calendar = unit.resourceId
      ? getResourceCalendarForDate(unit.resourceId, projectStartDate, context)
      : { workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, weeklyHours: 40 };
    
    const dailyCapacity = calendar.workingHoursPerDay;

    // #region agent log
    const existingDayState = resourceDayStates.get(resourceKey);
    fetch('http://127.0.0.1:7244/ingest/4e50fb07-a3b1-4293-bb29-84974ed02901',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'calculateResourceBasedSchedule.ts:UNIT_PROCESSING_START',message:'Processing unit',data:{lineId:unit.lineId,unitIndex:unit.unitIndex,resourceKey,dailyCapacity,weeklyHours:calendar.weeklyHours,totalHours:unit.totalHours,existingDayStateDate:existingDayState?formatDateKey(existingDayState.date):null,existingDayStateRemainingHours:existingDayState?.remainingHours},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'A,B,C'})}).catch(()=>{});
    // #endregion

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

    // #region agent log
    fetch('http://127.0.0.1:7244/ingest/4e50fb07-a3b1-4293-bb29-84974ed02901',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'calculateResourceBasedSchedule.ts:DAY_STATE_RESOLVED',message:'Day state resolved for unit',data:{lineId:unit.lineId,unitIndex:unit.unitIndex,resourceKey,dayStateAction,dayStateDate:formatDateKey(dayState.date),dayStateRemainingHours:dayState.remainingHours,earliestStart:formatDateKey(earliestStart),dailyCapacity},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'A,B,C'})}).catch(()=>{});
    // #endregion
    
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
      
      // #region agent log
      fetch('http://127.0.0.1:7244/ingest/4e50fb07-a3b1-4293-bb29-84974ed02901',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'calculateResourceBasedSchedule.ts:HOURS_ASSIGNMENT',message:'Assigning hours in loop',data:{lineId:unit.lineId,unitIndex:unit.unitIndex,loopIteration,dateKey:formatDateKey(dayState.date),hoursToAssign,remainingTaskHours,dayStateRemainingHours:dayState.remainingHours,dailyCapacity},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'B'})}).catch(()=>{});
      // #endregion
      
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
        // #region agent log
        fetch('http://127.0.0.1:7244/ingest/4e50fb07-a3b1-4293-bb29-84974ed02901',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'calculateResourceBasedSchedule.ts:MOVED_TO_NEXT_DAY',message:'Moved to next day in loop',data:{lineId:unit.lineId,unitIndex:unit.unitIndex,newDate:formatDateKey(dayState.date),remainingTaskHours,newRemainingHours:dayState.remainingHours},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'B'})}).catch(()=>{});
        // #endregion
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
    
    // #region agent log
    fetch('http://127.0.0.1:7244/ingest/4e50fb07-a3b1-4293-bb29-84974ed02901',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'calculateResourceBasedSchedule.ts:SLOT_CREATED',message:'Slot created for unit',data:{lineId:unit.lineId,unitIndex:unit.unitIndex,resourceId:unit.resourceId,startDate:slot.startDate,endDate:slot.endDate,hoursPerDay:slot.hoursPerDay,totalHours:slot.totalHours,dayStateAfter:{date:formatDateKey(dayState.date),remainingHours:dayState.remainingHours}},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'A,B,C'})}).catch(()=>{});
    // #endregion
    
    // Сохраняем дату завершения для зависимостей
    unitFinishDates.set(getUnitKey(unit.lineId, unit.unitIndex), taskEndDate);
  }
  
  // 5. Вычисляем итоговые метрики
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
    inputHash: createScheduleInputHash(lines, projectStartDate),
    slots,
    totalDurationDays: Math.max(1, totalWorkingDays),
    totalCalendarDays: calendarDays,
    forecastStart: formatDateKey(startDate),
    forecastFinish: formatDateKey(finishDate),
  };

  // #region agent log
  fetch('http://127.0.0.1:7244/ingest/4e50fb07-a3b1-4293-bb29-84974ed02901',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'calculateResourceBasedSchedule.ts:SCHEDULE_COMPLETE',message:'Schedule calculation complete',data:{slotsCount:slots.length,totalDurationDays:result.totalDurationDays,totalCalendarDays:result.totalCalendarDays,forecastStart:result.forecastStart,forecastFinish:result.forecastFinish},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'A,B,C'})}).catch(()=>{});
  // #endregion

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
  startDate: Date
): boolean => {
  if (!schedule) return true;
  const currentHash = createScheduleInputHash(lines, startDate);
  return schedule.inputHash !== currentHash;
};
