export const normalizeToLocalMidnight = (date: Date): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const normalizeToUTCMidnight = (date: Date): Date =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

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
  const sorted = [...entries].sort(
    (a, b) =>
      normalizeToLocalMidnight(getEntryDate(a)).getTime() -
      normalizeToLocalMidnight(getEntryDate(b)).getTime()
  );
  let matched: T | null = null;
  for (const entry of sorted) {
    const entryTime = normalizeToLocalMidnight(getEntryDate(entry)).getTime();
    if (entryTime <= targetTime) {
      matched = entry;
    }
  }
  return matched;
};
