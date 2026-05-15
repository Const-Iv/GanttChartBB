import { buildTaskScheduleFromSegments } from "@/lib/gantt/segments";
import type { Task, TaskAssignment, TaskSegment } from "@/lib/types";
import { formatDateKey, parseDateKey } from "@/lib/schedule/dates";

export type TimeDoctorActualWindow = {
  actualStart: Date | null;
  actualFinish: Date | null;
};

const TIME_DOCTOR_ACTUAL_HOURS_PRECISION = 4;

const roundHoursValue = (value: number, precision = TIME_DOCTOR_ACTUAL_HOURS_PRECISION) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

const isDateKey = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

const defaultCreateActualSegmentId = (taskId: string, dateKey: string) =>
  `segment-${taskId}-actual-${dateKey}`;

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

export const collectTaskActualDaily = (
  taskId: string,
  assignments: Pick<TaskAssignment, "taskId" | "actualDaily">[]
) => {
  const daily: Record<string, number> = {};

  assignments.forEach(assignment => {
    if (assignment.taskId !== taskId) return;
    Object.entries(assignment.actualDaily ?? {}).forEach(([dateKey, hours]) => {
      if (!isDateKey(dateKey) || !Number.isFinite(hours) || hours <= 0) return;
      daily[dateKey] = roundHoursValue((daily[dateKey] ?? 0) + hours);
    });
  });

  return Object.keys(daily)
    .sort()
    .reduce<Record<string, number>>((result, dateKey) => {
      result[dateKey] = daily[dateKey];
      return result;
    }, {});
};

export const buildTimeDoctorActualSegments = (
  taskId: string,
  actualDaily: Record<string, number>,
  createSegmentId: (taskId: string, dateKey: string, index: number) => string = defaultCreateActualSegmentId
): TaskSegment[] =>
  Object.entries(actualDaily)
    .filter(([dateKey, hours]) => isDateKey(dateKey) && Number.isFinite(hours) && hours > 0)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([dateKey, hours], index) => ({
      id: createSegmentId(taskId, dateKey, index),
      startDate: parseDateKey(dateKey),
      duration: 1,
      status: "in-progress" as const,
      loadHours: roundHoursValue(hours),
    }));

export const applyTimeDoctorActualSegments = (
  task: Task,
  actualDaily: Record<string, number>,
  options?: { preserveNullActualFinish?: boolean }
): Task => {
  const segmentStatus: TaskSegment["status"] = task.status === "done" ? "done" : "in-progress";
  const segments = buildTimeDoctorActualSegments(task.id, actualDaily).map(segment => ({
    ...segment,
    status: segmentStatus,
  }));
  if (segments.length === 0) {
    return task;
  }

  const schedule = buildTaskScheduleFromSegments(segments, task.manualWorkingDates);
  const actualDateKeys = segments.map(segment => formatDateKey(segment.startDate));
  const { actualStart, actualFinish } = buildTimeDoctorActualWindow(actualDateKeys);

  return {
    ...task,
    startDate: schedule.startDate,
    duration: schedule.duration,
    breakDates: schedule.breakDates,
    manualWorkingDates: schedule.manualWorkingDates,
    segments: schedule.segments,
    constraintType: "MSO",
    constraintDate: new Date(schedule.startDate),
    actualStart,
    actualFinish: options?.preserveNullActualFinish ? null : actualFinish,
  };
};
