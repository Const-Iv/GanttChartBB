import { normalizeSegmentMetricValue } from "@/lib/gantt/segments";
import type { Task, WorkNorm } from "@/lib/types";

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
  norm: Pick<WorkNorm, "minutesPerUnit"> | null
): number => {
  if (norm) {
    const units = task.workUnits ?? 1;
    if (units > 0) {
      return (units * norm.minutesPerUnit) / 60;
    }
  }

  if (typeof task.work === "number" && task.work > 0) {
    return task.work;
  }

  return 0;
};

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
  task: Pick<Task, "segments" | "taskTypeId" | "workUnits" | "work">,
  workNorms: WorkNorm[]
): number => {
  const segmentHours = getTaskSegmentLoadHours(task);
  if (segmentHours !== undefined) {
    return segmentHours;
  }

  const norm = findWorkNormForTask(task, workNorms);
  return calculateTaskWorkHoursFromNorm(task, norm);
};
