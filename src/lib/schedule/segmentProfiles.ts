import { normalizeSegmentMetricValue } from "@/lib/gantt/segments";
import { formatDateKey, getTaskWorkingDates } from "@/lib/schedule/dates";
import taskLoadModel from "@/lib/schedule/taskLoadModel";
import type { Task } from "@/lib/types";

const {
  buildTaskWindowMappedPlannedDailyHours: buildTaskWindowMappedPlannedDailyHoursModel,
  normalizePlannedDailyHours: normalizePlannedDailyHoursModel,
} = taskLoadModel;

export const normalizePlannedDailyHours = (
  input: Record<string, number> | undefined | null
): Record<string, number> | undefined => normalizePlannedDailyHoursModel(input);

export const hasTaskPlannedDailyProfile = (
  task: Pick<Task, "plannedDailyHours">
): boolean => {
  return Boolean(normalizePlannedDailyHours(task.plannedDailyHours));
};

export const buildTaskWindowMappedPlannedDailyHours = (
  task: Pick<Task, "plannedDailyHours" | "startDate" | "duration" | "breakDates" | "manualWorkingDates">,
  maxWorkingDays?: number
): { dailyHoursByDate: Record<string, number>; overflowHours: number } | null =>
  buildTaskWindowMappedPlannedDailyHoursModel(
    task,
    (taskWindow) => getTaskWorkingDates(taskWindow as Task).map((date) => formatDateKey(date)),
    maxWorkingDays
  );

export const hasExplicitSegmentLoadProfile = (
  task: Pick<Task, "segments">
): boolean => {
  return Boolean(
    task.segments?.some((segment) => normalizeSegmentMetricValue(segment.loadHours) !== undefined)
  );
};
