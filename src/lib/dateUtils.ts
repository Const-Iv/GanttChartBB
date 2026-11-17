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

export type DirectedDateRange = Readonly<{
  start: Date | null;
  end: Date | null;
}>;

export type DateRangeBoundary = "start" | "end";

export const alignDateRangeOnBoundaryChange = (
  current: DirectedDateRange,
  boundary: DateRangeBoundary,
  value: Date | null,
): DirectedDateRange => {
  const next = boundary === "start"
    ? { start: value, end: current.end }
    : { start: current.start, end: value };

  if (!next.start || !next.end) return next;

  const startTime = normalizeToLocalMidnight(next.start).getTime();
  const endTime = normalizeToLocalMidnight(next.end).getTime();
  if (Number.isNaN(startTime) || Number.isNaN(endTime) || startTime <= endTime) return next;

  return { start: value, end: value };
};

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

// Prepare immutable snapshot history once; preserve the legacy stable last-entry tie break.
export const createEffectiveEntryResolver = <T>(entries: T[], getEntryDate: (entry: T) => Date) => {
  let prepared: Array<{ entry: T; day: number; instant: number }> | undefined;
  return (targetDate: Date): T | null => {
    const target = normalizeToProjectDate(targetDate).getTime();
    prepared ??= entries.map(entry => {
      const date = getEntryDate(entry);
      return { entry, day: normalizeToProjectDate(date).getTime(), instant: date.getTime() };
    }).sort((a, b) => a.day - b.day || a.instant - b.instant);
    let low = 0;
    let high = prepared.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (prepared[middle].day <= target) low = middle + 1;
      else high = middle;
    }
    return prepared[low - 1]?.entry ?? null;
  };
};

export const getCalendarDaySpanInclusive = (startDate: Date, endDate: Date): number => {
  const normalizedStart = normalizeToProjectDate(startDate);
  const normalizedEnd = normalizeToProjectDate(endDate);
  const diffDays = getProjectCalendarDayDiff(normalizedStart, normalizedEnd);
  return Math.max(1, diffDays + 1);
};
