import { planningAnchor } from "@/lib/schedule/taskConstraintPolicy";
import { buildTaskScheduleFromSegments } from "@/lib/gantt/segments";
import type { Task, TaskAssignment, TaskSegment } from "@/lib/types";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";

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

const getActualSegmentDateKey = (segmentId: string) => {
  const match = /-actual-(\d{4}-\d{2}-\d{2})$/.exec(segmentId);
  return match?.[1] ?? null;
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
    actualStart: parseProjectDateKey(normalized[0]),
    actualFinish: parseProjectDateKey(normalized[normalized.length - 1]),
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
      startDate: parseProjectDateKey(dateKey),
      duration: 1,
      status: "in-progress" as const,
      loadHours: roundHoursValue(hours),
    }));

export const normalizeTimeDoctorActualSegmentDates = (segments: TaskSegment[] | undefined) =>
  segments?.map(segment => {
    const dateKey = getActualSegmentDateKey(segment.id);
    return dateKey && isDateKey(dateKey)
      ? {
          ...segment,
          startDate: parseProjectDateKey(dateKey),
        }
      : segment;
  });

export const normalizeTimeDoctorActualTaskSchedule = (task: Task): Task => {
  const segments = normalizeTimeDoctorActualSegmentDates(task.segments);
  const actualDateKeys = (segments ?? [])
    .map(segment => getActualSegmentDateKey(segment.id))
    .filter((dateKey): dateKey is string => Boolean(dateKey && isDateKey(dateKey)));
  if (!segments || actualDateKeys.length === 0) {
    return task;
  }

  const schedule = buildTaskScheduleFromSegments(segments, task.manualWorkingDates);
  const { actualStart, actualFinish } = buildTimeDoctorActualWindow(actualDateKeys);

  return {
    ...task,
    startDate: schedule.startDate,
    duration: schedule.duration,
    breakDates: schedule.breakDates,
    manualWorkingDates: schedule.manualWorkingDates,
    segments: schedule.segments,
    ...planningAnchor(task, new Date(schedule.startDate), "time_doctor_actual"),
    actualStart,
    actualFinish: task.actualFinish === null ? null : actualFinish,
  };
};

export const applyTimeDoctorActualSegments = (
  task: Task,
  actualDaily: Record<string, number>,
  options?: { preserveNullActualFinish?: boolean }
): Task => {
  // A replan already owns the future load and completed segment history.
  // Import refreshes actual dates without replacing that schedule with facts.
  if (task.status !== "done" && task.planningHistory?.activeFrom) {
    return applyTimeDoctorActualWindow(task, Object.entries(actualDaily)
      .filter(([date, hours]) => isDateKey(date) && Number.isFinite(hours) && hours > 0)
      .map(([date]) => date), options);
  }
  const segmentStatus: TaskSegment["status"] = task.status === "done" ? "done" : "in-progress";
  const segments = buildTimeDoctorActualSegments(task.id, actualDaily).map(segment => ({
    ...segment,
    status: segmentStatus,
  }));
  if (segments.length === 0) {
    return task;
  }

  const schedule = buildTaskScheduleFromSegments(segments, task.manualWorkingDates);
  const actualDateKeys = Object.entries(actualDaily)
    .filter(([dateKey, hours]) => isDateKey(dateKey) && Number.isFinite(hours) && hours > 0)
    .map(([dateKey]) => dateKey)
    .sort();
  const { actualStart, actualFinish } = buildTimeDoctorActualWindow(actualDateKeys);

  return {
    ...task,
    startDate: schedule.startDate,
    duration: schedule.duration,
    breakDates: schedule.breakDates,
    manualWorkingDates: schedule.manualWorkingDates,
    segments: schedule.segments,
    ...planningAnchor(task, new Date(schedule.startDate), "time_doctor_actual"),
    actualStart,
    actualFinish: options?.preserveNullActualFinish ? null : actualFinish,
  };
};
