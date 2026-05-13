export const normalizeToLocalMidnight = (date: Date): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const normalizeToUTCMidnight = (date: Date): Date =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

const DAY_MS = 24 * 60 * 60 * 1000;

export const isSameLocalDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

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
  const startUtc = Date.UTC(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const endUtc = Date.UTC(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  const diffDays = Math.floor((endUtc - startUtc) / DAY_MS);
  return Math.max(1, diffDays + 1);
};
