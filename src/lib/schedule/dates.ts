import type { Task } from "@/lib/types";

const formatIsoDatePart = (value: number) => String(value).padStart(2, "0");

export const formatDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = formatIsoDatePart(date.getMonth() + 1);
  const day = formatIsoDatePart(date.getDate());
  return `${year}-${month}-${day}`;
};

export const parseDateKey = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
};

export const isWorkingDay = (date: Date) => ![0, 6].includes(date.getDay());

export const alignToWorkingDayForward = (date: Date) => {
  const result = new Date(date);
  while (!isWorkingDay(result)) {
    result.setDate(result.getDate() + 1);
  }
  return result;
};

export const alignToWorkingDayBackward = (date: Date) => {
  const result = new Date(date);
  while (!isWorkingDay(result)) {
    result.setDate(result.getDate() - 1);
  }
  return result;
};

export const addCalendarDays = (date: Date, days: number) => {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
};

export const shiftWorkingDays = (date: Date, days: number) => {
  const result = new Date(date);
  if (days === 0) return result;
  const step = days > 0 ? 1 : -1;
  let remaining = Math.abs(days);
  while (remaining > 0) {
    result.setDate(result.getDate() + step);
    if (isWorkingDay(result)) {
      remaining -= 1;
    }
  }
  return result;
};

/**
 * Counts working days in [start, end) (end-exclusive).
 * Start day is included if it's a working day.
 */
export const countWorkingDaysBetween = (start: Date, end: Date) => {
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const endDate = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  let count = 0;
  let safety = 0;
  while (cursor < endDate && safety < 10000) {
    safety += 1;
    if (isWorkingDay(cursor)) {
      count += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
};

export const getTaskBreakDateSet = (task: Task) => new Set(task.breakDates || []);
export const getTaskManualWorkingDateSet = (task: Task) => new Set(task.manualWorkingDates || []);

export const isTaskWorkingDate = (date: Date, breakSet: Set<string>, manualSet: Set<string>) => {
  const key = formatDateKey(date);
  if (breakSet.has(key)) return false;
  return isWorkingDay(date) || manualSet.has(key);
};

export const alignToTaskWorkingDayForward = (
  date: Date,
  breakSet: Set<string>,
  manualSet: Set<string>
) => {
  const result = new Date(date);
  let safety = 0;
  while (!isTaskWorkingDate(result, breakSet, manualSet) && safety < 10000) {
    result.setDate(result.getDate() + 1);
    safety += 1;
  }
  return result;
};

export const alignToTaskWorkingDayBackward = (
  date: Date,
  breakSet: Set<string>,
  manualSet: Set<string>
) => {
  const result = new Date(date);
  let safety = 0;
  while (!isTaskWorkingDate(result, breakSet, manualSet) && safety < 10000) {
    result.setDate(result.getDate() - 1);
    safety += 1;
  }
  return result;
};

export const shiftTaskWorkingDaysWithBreaks = (
  date: Date,
  days: number,
  breakSet: Set<string>,
  manualSet: Set<string>
) => {
  const result = new Date(date);
  if (days === 0) return result;
  const step = days > 0 ? 1 : -1;
  let remaining = Math.abs(days);
  let safety = 0;
  while (remaining > 0 && safety < 10000) {
    safety += 1;
    result.setDate(result.getDate() + step);
    if (!isTaskWorkingDate(result, breakSet, manualSet)) continue;
    remaining -= 1;
  }
  return result;
};

export const countTaskWorkingDaysBetween = (
  start: Date,
  end: Date,
  breakSet: Set<string>,
  manualSet: Set<string>
) => {
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const endDate = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  let count = 0;
  let safety = 0;
  while (cursor < endDate && safety < 10000) {
    safety += 1;
    if (isTaskWorkingDate(cursor, breakSet, manualSet)) {
      count += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
};

export const getTaskWorkingDates = (task: Task): Date[] => {
  const dates: Date[] = [];
  if (!task.startDate || isNaN(task.startDate.getTime()) || task.duration <= 0) return dates;
  const breakSet = getTaskBreakDateSet(task);
  const manualSet = getTaskManualWorkingDateSet(task);
  const startDate = alignToTaskWorkingDayForward(task.startDate, breakSet, manualSet);
  let cursor = new Date(startDate);
  while (dates.length < task.duration) {
    if (isTaskWorkingDate(cursor, breakSet, manualSet)) {
      dates.push(new Date(cursor));
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  // #region agent log
  if (task.name && (task.name.includes('Правки') || task.name.includes('Эпик 5') || task.name.includes('BB5') || task.name.includes('ВВ5'))) {
    fetch('http://127.0.0.1:7244/ingest/4e50fb07-a3b1-4293-bb29-84974ed02901',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'dates.ts:getTaskWorkingDates',message:'Working dates for task',data:{taskName:task.name,originalStartDate:task.startDate.toISOString(),originalDayOfWeek:task.startDate.getDay(),isOriginalWeekend:[0,6].includes(task.startDate.getDay()),alignedStartDate:startDate.toISOString(),alignedDayOfWeek:startDate.getDay(),isAlignedWeekend:[0,6].includes(startDate.getDay()),duration:task.duration,workingDatesCount:dates.length,firstWorkingDate:dates[0]?.toISOString(),firstDayOfWeek:dates[0]?.getDay(),lastWorkingDate:dates[dates.length-1]?.toISOString(),lastDayOfWeek:dates[dates.length-1]?.getDay(),breakDates:Array.from(breakSet),manualWorkingDates:Array.from(manualSet)},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'E-working-dates'})}).catch(()=>{});
  }
  // #endregion
  return dates;
};

export const getTaskFinishDateByDuration = (task: Task) => {
  const breakSet = getTaskBreakDateSet(task);
  const manualSet = getTaskManualWorkingDateSet(task);
  return shiftTaskWorkingDaysWithBreaks(task.startDate, task.duration, breakSet, manualSet);
};

