import { normalizeSegmentMetricValue } from "@/lib/gantt/segments";
import { collectSegmentWorkingDates } from "@/lib/gantt/segments";
import { formatDateKey, getTaskWorkingDates, isWorkingDay } from "@/lib/schedule/dates";
import taskLoadModel from "@/lib/schedule/taskLoadModel";
import type { Task, TaskSegment, WorkNorm } from "@/lib/types";

const {
  calculateTaskWorkHoursFromNorm: calculateTaskWorkHoursFromNormModel,
  resolveTaskLoadModel,
} = taskLoadModel;

const roundTo = (value: number, precision = 1) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

export const findWorkNormForTask = (
  task: Pick<Task, "taskTypeId">,
  workNorms: WorkNorm[]
): WorkNorm | null => {
  if (!task.taskTypeId) return null;
  return workNorms.find((norm) => norm.taskTypeId === task.taskTypeId) ?? null;
};

export const calculateTaskWorkHoursFromNorm = (
  task: Pick<Task, "workUnits" | "work">,
  norm: Pick<WorkNorm, "minutesPerUnit" | "unitCount"> | null
): number => calculateTaskWorkHoursFromNormModel(task, norm);

export const getTaskSegmentLoadHours = (
  task: Pick<Task, "segments">
): number | undefined => {
  if (!task.segments || task.segments.length === 0) return undefined;

  let hasValue = false;
  let sum = 0;

  task.segments.forEach((segment) => {
    const value = normalizeSegmentMetricValue(segment.loadHours);
    if (value === undefined) return;
    hasValue = true;
    sum += value;
  });

  if (!hasValue) return undefined;
  return roundTo(sum, 1);
};

export const getTaskWorkHours = (
  task: Pick<
    Task,
    "segments" | "taskTypeId" | "workUnits" | "work" | "plannedDailyHours" | "startDate" | "duration" | "breakDates" | "manualWorkingDates"
  >,
  workNorms: WorkNorm[]
): number => {
  const norm = findWorkNormForTask(task, workNorms);
  return resolveTaskLoadModel(task, {
    norm,
    getWorkingDateKeys: (taskWindow) =>
      getTaskWorkingDates(taskWindow as Task).map((date) => formatDateKey(date)),
    getSegmentWorkingDateKeys: (taskWindow, segment) =>
      collectSegmentWorkingDates(
        segment as TaskSegment,
        new Set(taskWindow.manualWorkingDates ?? []),
        !isWorkingDay(new Date(segment.startDate as Date))
      ).map((date) => formatDateKey(date)),
  }).totalHours;
};
