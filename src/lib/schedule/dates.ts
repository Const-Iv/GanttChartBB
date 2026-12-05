import type { Task } from "@/lib/types";
import {
  formatProjectDateKey,
  normalizeProjectDate,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";

const DAY_MS = 24 * 60 * 60 * 1000;

export const formatDateKey = (date: Date) => formatProjectDateKey(date);

export const parseDateKey = (value: string) => parseProjectDateKey(value);

const requireProjectDate = (date: Date): Date => {
  const normalized = normalizeProjectDate(date);
  if (!normalized) throw new RangeError("Invalid project date.");
  return normalized;
};

const addNormalizedProjectDays = (date: Date, days: number) =>
  new Date(date.getTime() + days * DAY_MS);

const isNormalizedWorkingDay = (date: Date) => {
  const day = date.getUTCDay();
  return day !== 0 && day !== 6;
};

export const isWorkingDay = (date: Date) => isNormalizedWorkingDay(requireProjectDate(date));

export const alignToWorkingDayForward = (date: Date) => {
  let result = requireProjectDate(date);
  while (!isNormalizedWorkingDay(result)) {
    result = addNormalizedProjectDays(result, 1);
  }
  return result;
};

export const alignToWorkingDayBackward = (date: Date) => {
  let result = requireProjectDate(date);
  while (!isNormalizedWorkingDay(result)) {
    result = addNormalizedProjectDays(result, -1);
  }
  return result;
};

export const addCalendarDays = (date: Date, days: number) =>
  addNormalizedProjectDays(requireProjectDate(date), days);

export const shiftWorkingDays = (date: Date, days: number) => {
  let result = requireProjectDate(date);
  if (days === 0) return result;
  const step = days > 0 ? 1 : -1;
  let remaining = Math.abs(days);
  while (remaining > 0) {
    result = addNormalizedProjectDays(result, step);
    if (isNormalizedWorkingDay(result)) {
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
    if (isNormalizedWorkingDay(cursor)) {
      count += 1;
    }
    cursor = addNormalizedProjectDays(cursor, 1);
  }
  return count;
};

export const getTaskBreakDateSet = (task: Task) => new Set(task.breakDates || []);
export const getTaskManualWorkingDateSet = (task: Task) => new Set(task.manualWorkingDates || []);

const isNormalizedTaskWorkingDate = (
  date: Date,
  breakSet: Set<string>,
  manualSet: Set<string>
) => {
  const key = formatDateKey(date);
  if (breakSet.has(key)) return false;
  return isNormalizedWorkingDay(date) || manualSet.has(key);
};

export const isTaskWorkingDate = (date: Date, breakSet: Set<string>, manualSet: Set<string>) =>
  isNormalizedTaskWorkingDate(requireProjectDate(date), breakSet, manualSet);

export const alignToTaskWorkingDayForward = (
  date: Date,
  breakSet: Set<string>,
  manualSet: Set<string>
) => {
  let result = requireProjectDate(date);
  let safety = 0;
  while (!isNormalizedTaskWorkingDate(result, breakSet, manualSet) && safety < 10000) {
    result = addNormalizedProjectDays(result, 1);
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
  while (!isNormalizedTaskWorkingDate(result, breakSet, manualSet) && safety < 10000) {
    result = addNormalizedProjectDays(result, -1);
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
    result = addNormalizedProjectDays(result, step);
    if (!isNormalizedTaskWorkingDate(result, breakSet, manualSet)) continue;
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
    if (isNormalizedTaskWorkingDate(cursor, breakSet, manualSet)) {
      count += 1;
    }
    cursor = addNormalizedProjectDays(cursor, 1);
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
    if (isNormalizedTaskWorkingDate(cursor, breakSet, manualSet)) {
      dates.push(new Date(cursor));
    }
    cursor = addNormalizedProjectDays(cursor, 1);
  }
  return dates;
};

export function getSchedulingConstraintDate(task: Pick<Task, "constraintDate" | "constraintType" | "constraintMetadata" | "manualWorkingDates" | "breakDates">) {
  if (!task.constraintDate) return null;
  const entered = new Date(task.constraintDate);
  if (task.constraintMetadata?.finishDayConvention !== "inclusive" || !["MFO", "FNET", "FNLT"].includes(task.constraintType ?? "")) return entered;
  const breaks = new Set(task.breakDates);
  const extra = new Set(task.manualWorkingDates);
  const lastWorkingDay = task.constraintType === "FNET" ? alignToTaskWorkingDayForward(entered, breaks, extra) : entered;
  return shiftTaskWorkingDaysWithBreaks(lastWorkingDay, 1, breaks, extra);
}

export const getTaskFinishDateByDuration = (task: Task) => {
  const breakSet = getTaskBreakDateSet(task);
  const manualSet = getTaskManualWorkingDateSet(task);
  return shiftTaskWorkingDaysWithBreaks(task.startDate, task.duration, breakSet, manualSet);
};
