import {
  buildSegmentsFromWorkingDates,
  buildTaskScheduleFromSegments,
  collectSegmentWorkingDates,
  distributeSegmentStatusesByProgress,
  normalizeSegmentMetricValue,
  normalizeTaskSegments,
} from "@/lib/gantt/segments";
import { formatDateKey, getTaskWorkingDates, isWorkingDay, parseDateKey } from "@/lib/schedule/dates";
import type { Task, TaskSegment } from "@/lib/types";

const createDefaultSegmentId = (taskId: string, index: number) => `segment-${taskId}-${index + 1}`;

const normalizeDateKeyList = (items: string[] | undefined) => {
  const unique = new Set<string>();
  (items || []).forEach((item) => {
    if (!item || typeof item !== "string") return;
    unique.add(item);
  });
  return Array.from(unique).sort();
};

const normalizeManualWorkingDateKeys = (items: string[] | undefined) =>
  normalizeDateKeyList(items).filter((key) => !isWorkingDay(parseDateKey(key)));

const areDateKeyListsEqual = (left: string[], right: string[]) =>
  left.length === right.length && left.every((value, index) => value === right[index]);

const toDateKey = (date: Date) => formatDateKey(date);

const clampProgress = (progress: number) => Math.max(0, Math.min(100, Math.round(progress || 0)));

const roundOneDecimal = (value: number) => Math.round(value * 10) / 10;

const getSegmentMetricTotal = (segments: TaskSegment[], field: "loadHours" | "unitCount") => {
  let hasValue = false;
  const total = segments.reduce((sum, segment) => {
    const value = normalizeSegmentMetricValue(segment[field]);
    if (value === undefined) return sum;
    hasValue = true;
    return sum + value;
  }, 0);
  if (!hasValue) return undefined;
  return roundOneDecimal(total);
};

const distributeMetricByDuration = (
  segments: TaskSegment[],
  field: "loadHours" | "unitCount",
  totalValue: number
) => {
  if (segments.length === 0) return segments;
  const totalDuration = segments.reduce((sum, segment) => sum + Math.max(1, Math.floor(segment.duration || 1)), 0);
  if (totalDuration <= 0) return segments;

  let allocated = 0;
  return segments.map((segment, index) => {
    const duration = Math.max(1, Math.floor(segment.duration || 1));
    const isLast = index === segments.length - 1;
    const value = isLast
      ? roundOneDecimal(totalValue - allocated)
      : roundOneDecimal((totalValue * duration) / totalDuration);
    allocated = roundOneDecimal(allocated + value);
    return { ...segment, [field]: value };
  });
};

const getSegmentWorkingDateKeys = (segments: TaskSegment[], manualWorkingDates: string[] | undefined) => {
  const manualSet = new Set(normalizeManualWorkingDateKeys(manualWorkingDates));
  const keys = new Set<string>();
  segments.forEach((segment) => {
    const dates = collectSegmentWorkingDates(segment, manualSet, !isWorkingDay(segment.startDate));
    dates.forEach((date) => keys.add(toDateKey(date)));
  });
  return Array.from(keys).sort();
};

const getTaskWorkingDateKeys = (task: Task) => getTaskWorkingDates(task).map(toDateKey).sort();

const normalizeTaskWindow = (task: Task) => ({
  ...task,
  startDate: new Date(task.startDate),
  duration: Math.max(1, Math.floor(task.duration || 1)),
  breakDates: normalizeDateKeyList(task.breakDates),
  manualWorkingDates: normalizeManualWorkingDateKeys(task.manualWorkingDates),
});

const buildCanonicalSegments = (
  task: Task,
  sourceSegments: TaskSegment[] | undefined
): TaskSegment[] => {
  const workingDates = getTaskWorkingDates(task);
  if (workingDates.length === 0) return [];

  const generated = buildSegmentsFromWorkingDates(task.id, workingDates, createDefaultSegmentId);
  const withStatuses = distributeSegmentStatusesByProgress(generated, clampProgress(task.progress));
  const normalizedSource = sourceSegments
    ? normalizeTaskSegments(task.id, sourceSegments, createDefaultSegmentId)
    : [];

  const totalLoadHours = getSegmentMetricTotal(normalizedSource, "loadHours");
  const totalUnitCount = getSegmentMetricTotal(normalizedSource, "unitCount");

  let next = withStatuses;
  if (totalLoadHours !== undefined) {
    next = distributeMetricByDuration(next, "loadHours", totalLoadHours);
  }
  if (totalUnitCount !== undefined) {
    next = distributeMetricByDuration(next, "unitCount", totalUnitCount);
  }
  return next;
};

const buildSegmentSchedule = (task: Task) => {
  if (!task.segments || task.segments.length === 0) return null;
  const normalizedSegments = normalizeTaskSegments(task.id, task.segments, createDefaultSegmentId);
  return buildTaskScheduleFromSegments(normalizedSegments, task.manualWorkingDates);
};

export type TaskCanonicalMismatchReason =
  | "missing_segments"
  | "window_mismatch"
  | "working_dates_mismatch"
  | null;

export type TaskCanonicalSyncResult = {
  task: Task;
  wasAdjusted: boolean;
  reason: TaskCanonicalMismatchReason;
};

export const isTaskCanonicalScheduleConsistent = (taskInput: Task) => {
  if (taskInput.isParent) return true;
  if (!taskInput.segments || taskInput.segments.length === 0) return false;

  const task = normalizeTaskWindow(taskInput);
  const schedule = buildSegmentSchedule(task);
  if (!schedule) return false;

  const segmentStartKey = toDateKey(schedule.startDate);
  const taskStartKey = toDateKey(task.startDate);
  if (segmentStartKey !== taskStartKey) return false;
  if (schedule.duration !== task.duration) return false;

  const taskBreakDates = normalizeDateKeyList(task.breakDates);
  const taskManualWorkingDates = normalizeManualWorkingDateKeys(task.manualWorkingDates);
  const segmentBreakDates = normalizeDateKeyList(schedule.breakDates);
  const segmentManualWorkingDates = normalizeManualWorkingDateKeys(schedule.manualWorkingDates);

  if (!areDateKeyListsEqual(taskBreakDates, segmentBreakDates)) return false;
  if (!areDateKeyListsEqual(taskManualWorkingDates, segmentManualWorkingDates)) return false;

  const taskWorkingDateKeys = getTaskWorkingDateKeys(task);
  const segmentWorkingDateKeys = getSegmentWorkingDateKeys(schedule.segments, schedule.manualWorkingDates);
  return areDateKeyListsEqual(taskWorkingDateKeys, segmentWorkingDateKeys);
};

export const syncTaskToCanonicalSchedule = (taskInput: Task): TaskCanonicalSyncResult => {
  if (taskInput.isParent) {
    return { task: taskInput, wasAdjusted: false, reason: null };
  }

  const task = normalizeTaskWindow(taskInput);
  const hasSegments = Boolean(task.segments && task.segments.length > 0);
  const isConsistent = hasSegments ? isTaskCanonicalScheduleConsistent(task) : false;

  const reason: TaskCanonicalMismatchReason = !hasSegments
    ? "missing_segments"
    : isConsistent
    ? null
    : (() => {
        const schedule = buildSegmentSchedule(task);
        if (!schedule) return "missing_segments";
        const windowMismatch =
          toDateKey(schedule.startDate) !== toDateKey(task.startDate) ||
          schedule.duration !== task.duration ||
          !areDateKeyListsEqual(normalizeDateKeyList(schedule.breakDates), normalizeDateKeyList(task.breakDates)) ||
          !areDateKeyListsEqual(
            normalizeManualWorkingDateKeys(schedule.manualWorkingDates),
            normalizeManualWorkingDateKeys(task.manualWorkingDates)
          );
        return windowMismatch ? "window_mismatch" : "working_dates_mismatch";
      })();

  const normalizedSegments = task.segments
    ? normalizeTaskSegments(task.id, task.segments, createDefaultSegmentId)
    : [];

  if (reason === null) {
    const normalizedTask: Task = {
      ...task,
      segments: normalizedSegments,
    };
    const normalizedChanged =
      taskInput.duration !== normalizedTask.duration ||
      toDateKey(taskInput.startDate) !== toDateKey(normalizedTask.startDate) ||
      !areDateKeyListsEqual(normalizeDateKeyList(taskInput.breakDates), normalizedTask.breakDates || []) ||
      !areDateKeyListsEqual(
        normalizeManualWorkingDateKeys(taskInput.manualWorkingDates),
        normalizedTask.manualWorkingDates || []
      );
    return {
      task: normalizedTask,
      wasAdjusted: normalizedChanged,
      reason: normalizedChanged ? "window_mismatch" : null,
    };
  }

  const rebuiltSegments = buildCanonicalSegments(task, normalizedSegments);
  return {
    task: {
      ...task,
      segments: rebuiltSegments,
    },
    wasAdjusted: true,
    reason,
  };
};

type TaskCanonicalMismatch = Exclude<TaskCanonicalMismatchReason, null>;

export type TaskCanonicalScheduleDiagnostics = {
  mismatchCount: number;
  reasonCounts: Record<TaskCanonicalMismatch, number>;
  sampleTaskIds: string[];
};

export const buildTaskCanonicalScheduleDiagnostics = (
  tasks: Task[]
): TaskCanonicalScheduleDiagnostics => {
  const reasonCounts: Record<TaskCanonicalMismatch, number> = {
    missing_segments: 0,
    window_mismatch: 0,
    working_dates_mismatch: 0,
  };
  const sampleTaskIds: string[] = [];
  let mismatchCount = 0;

  tasks.forEach(task => {
    if (task.isParent || isTaskCanonicalScheduleConsistent(task)) return;

    mismatchCount += 1;
    const reason = syncTaskToCanonicalSchedule(task).reason;
    if (reason) {
      reasonCounts[reason] += 1;
    }
    if (sampleTaskIds.length < 5) {
      sampleTaskIds.push(task.id);
    }
  });

  return { mismatchCount, reasonCounts, sampleTaskIds };
};
