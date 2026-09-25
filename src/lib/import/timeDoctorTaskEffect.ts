import type { Task } from "@/lib/types";

export type TimeDoctorTaskEffectMode = "hours-only" | "task-lifecycle";

const normalizeDate = (value: Date | null | undefined) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

export const buildTimeDoctorTaskLifecycleFingerprint = (task: Task) =>
  JSON.stringify({
    progress: task.progress,
    status: task.status,
    startDate: normalizeDate(task.startDate),
    duration: task.duration,
    actualStart: normalizeDate(task.actualStart),
    actualFinish: normalizeDate(task.actualFinish),
    constraintMetadata: task.constraintMetadata,
    constraintType: task.constraintType,
    constraintDate: normalizeDate(task.constraintDate),
    breakDates: [...(task.breakDates ?? [])],
    manualWorkingDates: [...(task.manualWorkingDates ?? [])],
    segments: (task.segments ?? []).map(segment => ({
      id: segment.id,
      startDate: normalizeDate(segment.startDate),
      duration: segment.duration,
      status: segment.status,
      loadHours: segment.loadHours ?? null,
      unitCount: segment.unitCount ?? null,
    })),
  });

export const resolveTimeDoctorTaskEffect = ({
  current,
  candidate,
  mode,
}: {
  current: Task;
  candidate: Task;
  mode: TimeDoctorTaskEffectMode;
}) => (mode === "task-lifecycle" ? candidate : current);
