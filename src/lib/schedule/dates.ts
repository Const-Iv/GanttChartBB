import type { Task } from "@/lib/types";
import {
  addProjectCalendarDays,
  formatProjectDateKey,
  normalizeProjectDate,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";

export const formatDateKey = (date: Date) => formatProjectDateKey(date);

export const parseDateKey = (value: string) => parseProjectDateKey(value);

const requireProjectDate = (date: Date): Date => {
  const normalized = normalizeProjectDate(date);
  if (!normalized) throw new RangeError("Invalid project date.");
  return normalized;
};

const requireAddedProjectDate = (date: Date, days: number): Date => {
  const result = addProjectCalendarDays(requireProjectDate(date), days);
  if (!result) throw new RangeError("Invalid project date.");
  return result;
};

export const isWorkingDay = (date: Date) => ![0, 6].includes(requireProjectDate(date).getUTCDay());

export const alignToWorkingDayForward = (date: Date) => {
  let result = requireProjectDate(date);
  while (!isWorkingDay(result)) {
    result = requireAddedProjectDate(result, 1);
  }
  return result;
};

export const alignToWorkingDayBackward = (date: Date) => {
  let result = requireProjectDate(date);
  while (!isWorkingDay(result)) {
    result = requireAddedProjectDate(result, -1);
  }
  return result;
};

export const addCalendarDays = (date: Date, days: number) =>
  requireAddedProjectDate(date, days);

export const shiftWorkingDays = (date: Date, days: number) => {
  let result = requireProjectDate(date);
  if (days === 0) return result;
  const step = days > 0 ? 1 : -1;
  let remaining = Math.abs(days);
  while (remaining > 0) {
    result = requireAddedProjectDate(result, step);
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
  let cursor = requireProjectDate(start);
  const endDate = requireProjectDate(end);
  let count = 0;
  let safety = 0;
  while (cursor < endDate && safety < 10000) {
    safety += 1;
    if (isWorkingDay(cursor)) {
      count += 1;
    }
    cursor = requireAddedProjectDate(cursor, 1);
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
  let result = requireProjectDate(date);
  let safety = 0;
  while (!isTaskWorkingDate(result, breakSet, manualSet) && safety < 10000) {
    result = requireAddedProjectDate(result, 1);
    safety += 1;
  }
  return result;
};

export const alignToTaskWorkingDayBackward = (
  date: Date,
  breakSet: Set<string>,
  manualSet: Set<string>
) => {
  let result = requireProjectDate(date);
  let safety = 0;
  while (!isTaskWorkingDate(result, breakSet, manualSet) && safety < 10000) {
    result = requireAddedProjectDate(result, -1);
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
  let result = requireProjectDate(date);
  if (days === 0) return result;
  const step = days > 0 ? 1 : -1;
  let remaining = Math.abs(days);
  let safety = 0;
  while (remaining > 0 && safety < 10000) {
    safety += 1;
    result = requireAddedProjectDate(result, step);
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
  let cursor = requireProjectDate(start);
  const endDate = requireProjectDate(end);
  let count = 0;
  let safety = 0;
  while (cursor < endDate && safety < 10000) {
    safety += 1;
    if (isTaskWorkingDate(cursor, breakSet, manualSet)) {
      count += 1;
    }
    cursor = requireAddedProjectDate(cursor, 1);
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
    cursor = requireAddedProjectDate(cursor, 1);
  }
  return dates;
};

export const getTaskFinishDateByDuration = (task: Task) => {
  const breakSet = getTaskBreakDateSet(task);
  const manualSet = getTaskManualWorkingDateSet(task);
  return shiftTaskWorkingDaysWithBreaks(task.startDate, task.duration, breakSet, manualSet);
};
