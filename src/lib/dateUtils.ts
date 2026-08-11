import {
  formatProjectDateKey,
  getProjectCalendarDayDiff,
  normalizeProjectDate,
} from "@/lib/schedule/projectTimeZone";

export const normalizeToProjectDate = (date: Date): Date => {
  const normalized = normalizeProjectDate(date);
  if (!normalized) throw new RangeError("Invalid project date.");
  return normalized;
};

/** @deprecated Business dates use the fixed project calendar, not browser-local midnight. */
export const normalizeToLocalMidnight = normalizeToProjectDate;

export const normalizeToUTCMidnight = (date: Date): Date =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

export const isSameLocalDay = (a: Date, b: Date): boolean => {
  const leftKey = formatProjectDateKey(a);
  const rightKey = formatProjectDateKey(b);
  return Boolean(leftKey && rightKey && leftKey === rightKey);
};

export const findEffectiveEntry = <T>(
  entries: T[],
  targetDate: Date,
  getEntryDate: (entry: T) => Date
): T | null => {
  const targetTime = normalizeToLocalMidnight(targetDate).getTime();
  const sorted = [...entries].sort((a, b) => {
    const aDate = getEntryDate(a);
    const bDate = getEntryDate(b);
    const dayDiff =
      normalizeToLocalMidnight(aDate).getTime() -
      normalizeToLocalMidnight(bDate).getTime();
    if (dayDiff !== 0) return dayDiff;
    return aDate.getTime() - bDate.getTime();
  });
  let matched: T | null = null;
  for (const entry of sorted) {
    const entryTime = normalizeToLocalMidnight(getEntryDate(entry)).getTime();
    if (entryTime <= targetTime) {
      matched = entry;
    }
  }
  return matched;
};

export const getCalendarDaySpanInclusive = (startDate: Date, endDate: Date): number => {
  const normalizedStart = normalizeToProjectDate(startDate);
  const normalizedEnd = normalizeToProjectDate(endDate);
  const diffDays = getProjectCalendarDayDiff(normalizedStart, normalizedEnd);
  return Math.max(1, diffDays + 1);
};
