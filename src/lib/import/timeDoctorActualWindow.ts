import type { Task } from "@/lib/types";
import { parseDateKey } from "@/lib/schedule/dates";

export type TimeDoctorActualWindow = {
  actualStart: Date | null;
  actualFinish: Date | null;
};

export const buildTimeDoctorActualWindow = (dateKeys: string[]): TimeDoctorActualWindow => {
  const normalized = Array.from(new Set(dateKeys.filter(Boolean))).sort();
  if (normalized.length === 0) {
    return {
      actualStart: null,
      actualFinish: null,
    };
  }

  return {
    actualStart: parseDateKey(normalized[0]),
    actualFinish: parseDateKey(normalized[normalized.length - 1]),
  };
};

export const applyTimeDoctorActualWindow = (
  task: Task,
  dateKeys: string[],
  options?: { preserveNullActualFinish?: boolean }
): Task => {
  const { actualStart, actualFinish } = buildTimeDoctorActualWindow(dateKeys);
  if (!actualStart) return task;

  return {
    ...task,
    actualStart,
    actualFinish: options?.preserveNullActualFinish ? null : actualFinish,
  };
};
