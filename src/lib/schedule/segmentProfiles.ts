import { normalizeSegmentMetricValue } from "@/lib/gantt/segments";
import type { Task } from "@/lib/types";

const roundTo = (value: number, precision = 2) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

const isDateKey = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

export const normalizePlannedDailyHours = (
  input: Record<string, number> | undefined | null
): Record<string, number> | undefined => {
  if (!input) return undefined;
  const entries = Object.entries(input)
    .filter(([dateKey, hours]) => isDateKey(dateKey) && Number.isFinite(hours) && hours > 0)
    .sort(([left], [right]) => left.localeCompare(right));
  if (entries.length === 0) return undefined;

  const normalized: Record<string, number> = {};
  entries.forEach(([dateKey, hours]) => {
    normalized[dateKey] = roundTo(hours, 2);
  });
  return normalized;
};

export const hasTaskPlannedDailyProfile = (
  task: Pick<Task, "plannedDailyHours">
): boolean => {
  return Boolean(normalizePlannedDailyHours(task.plannedDailyHours));
};

export const hasExplicitSegmentLoadProfile = (
  task: Pick<Task, "segments">
): boolean => {
  return Boolean(
    task.segments?.some((segment) => normalizeSegmentMetricValue(segment.loadHours) !== undefined)
  );
};
