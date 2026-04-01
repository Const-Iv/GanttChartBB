import { normalizeSegmentMetricValue } from "@/lib/gantt/segments";
import { formatDateKey, getTaskWorkingDates } from "@/lib/schedule/dates";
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

export const buildTaskWindowMappedPlannedDailyHours = (
  task: Pick<Task, "plannedDailyHours" | "startDate" | "duration" | "breakDates" | "manualWorkingDates">,
  maxWorkingDays?: number
): { dailyHoursByDate: Record<string, number>; overflowHours: number } | null => {
  const normalized = normalizePlannedDailyHours(task.plannedDailyHours);
  if (!normalized) return null;

  const hoursSequence = Object.keys(normalized)
    .sort()
    .map((dateKey) => normalized[dateKey])
    .filter((hours) => Number.isFinite(hours) && hours > 0);
  if (hoursSequence.length === 0) return null;

  const workingDates = getTaskWorkingDates(task as Task);
  const normalizedLimit =
    typeof maxWorkingDays === "number" && Number.isFinite(maxWorkingDays)
      ? Math.max(0, Math.floor(maxWorkingDays))
      : workingDates.length;
  const cappedWorkingDays = Math.min(workingDates.length, normalizedLimit);
  const dailyHoursByDate: Record<string, number> = {};
  let overflowHours = 0;

  hoursSequence.forEach((hours, index) => {
    if (index >= cappedWorkingDays) {
      overflowHours += hours;
      return;
    }
    const dateKey = formatDateKey(workingDates[index]);
    dailyHoursByDate[dateKey] = roundTo((dailyHoursByDate[dateKey] || 0) + hours, 2);
  });

  if (Object.keys(dailyHoursByDate).length === 0 && overflowHours <= 0) return null;
  return {
    dailyHoursByDate,
    overflowHours: roundTo(overflowHours, 2),
  };
};

export const hasExplicitSegmentLoadProfile = (
  task: Pick<Task, "segments">
): boolean => {
  return Boolean(
    task.segments?.some((segment) => normalizeSegmentMetricValue(segment.loadHours) !== undefined)
  );
};
