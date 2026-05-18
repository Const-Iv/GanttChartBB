import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import type { Task, TaskAssignment, TaskSegment } from "@/lib/types";
import type { PeriodPlanningFreezeMode } from "@/lib/period-planning/types";

export type PeriodPlanningTaskScope = "fixed" | "remainder" | "full";

export interface PeriodPlanningTaskFreezeResult {
  taskId: string;
  scope: PeriodPlanningTaskScope;
  remainingHours: number;
  fixedReason: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const formatDateKey = (date: Date): string => {
  const normalized = normalizeToLocalMidnight(date);
  return `${normalized.getFullYear()}-${String(normalized.getMonth() + 1).padStart(2, "0")}-${String(normalized.getDate()).padStart(2, "0")}`;
};

const parseDateKey = (value: string): Date | null => {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
};

const addDays = (date: Date, days: number): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const getTaskWorkHours = (task: Task): number => {
  if (typeof task.work === "number" && Number.isFinite(task.work)) return Math.max(0, task.work);
  if (typeof task.workUnits === "number" && Number.isFinite(task.workUnits)) return Math.max(0, task.workUnits);
  const segmentTotal = (task.segments ?? []).reduce(
    (sum, segment) => sum + (typeof segment.loadHours === "number" && Number.isFinite(segment.loadHours) ? segment.loadHours : 0),
    0,
  );
  return Math.max(0, segmentTotal);
};

const getTaskActualHours = (task: Task, assignments: TaskAssignment[]): number =>
  assignments
    .filter((assignment) => assignment.taskId === task.id)
    .reduce((sum, assignment) => {
      const actualHours = typeof assignment.actualHours === "number" && Number.isFinite(assignment.actualHours)
        ? assignment.actualHours
        : 0;
      const actualDaily = assignment.actualDaily && typeof assignment.actualDaily === "object"
        ? Object.values(assignment.actualDaily).reduce(
            (dailySum, hours) => dailySum + (typeof hours === "number" && Number.isFinite(hours) ? hours : 0),
            0,
          )
        : 0;
      return sum + Math.max(actualHours, actualDaily);
    }, 0);

const getSegmentEndDate = (segment: TaskSegment): Date =>
  addDays(normalizeToLocalMidnight(segment.startDate), Math.max(0, Math.round(segment.duration || 1)) - 1);

const getTaskEndDate = (task: Task): Date => {
  const segmentEndTimes = (task.segments ?? []).map((segment) => getSegmentEndDate(segment).getTime());
  if (segmentEndTimes.length > 0) return new Date(Math.max(...segmentEndTimes));
  return addDays(normalizeToLocalMidnight(task.startDate), Math.max(0, Math.round(task.duration || 1)) - 1);
};

const getPlannedDailyHoursOnOrAfter = (task: Task, boundary: Date): number | null => {
  const entries = Object.entries(task.plannedDailyHours ?? {});
  if (entries.length === 0) return null;
  const boundaryTime = normalizeToLocalMidnight(boundary).getTime();
  return entries.reduce((sum, [dateKey, hours]) => {
    const date = parseDateKey(dateKey);
    if (!date || normalizeToLocalMidnight(date).getTime() < boundaryTime) return sum;
    return sum + (typeof hours === "number" && Number.isFinite(hours) ? Math.max(0, hours) : 0);
  }, 0);
};

const getSegmentHoursOnOrAfter = (task: Task, boundary: Date): number | null => {
  if (!task.segments?.length) return null;
  const boundaryTime = normalizeToLocalMidnight(boundary).getTime();
  return task.segments.reduce((sum, segment) => {
    const duration = Math.max(1, Math.round(segment.duration || 1));
    const loadHours = typeof segment.loadHours === "number" && Number.isFinite(segment.loadHours)
      ? Math.max(0, segment.loadHours)
      : 0;
    const dailyHours = loadHours / duration;
    let segmentSum = 0;
    for (let dayIndex = 0; dayIndex < duration; dayIndex += 1) {
      const day = addDays(normalizeToLocalMidnight(segment.startDate), dayIndex);
      if (day.getTime() >= boundaryTime) {
        segmentSum += dailyHours;
      }
    }
    return sum + segmentSum;
  }, 0);
};

const getRemainderByProgress = (task: Task): number => {
  const total = getTaskWorkHours(task);
  const progress = typeof task.progress === "number" && Number.isFinite(task.progress)
    ? Math.min(100, Math.max(0, task.progress))
    : 0;
  return Math.max(0, total * (1 - progress / 100));
};

const getBoundaryRemainderHours = (task: Task, boundary: Date): number => {
  const plannedRemainder = getPlannedDailyHoursOnOrAfter(task, boundary);
  if (plannedRemainder !== null) return Math.max(0, plannedRemainder);
  const segmentRemainder = getSegmentHoursOnOrAfter(task, boundary);
  if (segmentRemainder !== null) return Math.max(0, segmentRemainder);
  return getRemainderByProgress(task);
};

const getStatusRemainderHours = (task: Task, assignments: TaskAssignment[]): number => {
  const total = getTaskWorkHours(task);
  const actual = getTaskActualHours(task, assignments);
  if (actual > 0) return Math.max(0, total - actual);
  return getRemainderByProgress(task);
};

export const classifyTaskForPeriodPlanning = ({
  task,
  freezeMode,
  freezeBoundary,
  assignments = [],
}: {
  task: Task;
  freezeMode: PeriodPlanningFreezeMode;
  freezeBoundary: Date;
  assignments?: TaskAssignment[];
}): PeriodPlanningTaskFreezeResult => {
  if (task.isParent) {
    return {
      taskId: task.id,
      scope: "fixed",
      remainingHours: 0,
      fixedReason: "parent_summary",
    };
  }

  if (freezeMode === "boundary") {
    const taskEnd = getTaskEndDate(task);
    if (normalizeToLocalMidnight(taskEnd).getTime() < normalizeToLocalMidnight(freezeBoundary).getTime()) {
      return {
        taskId: task.id,
        scope: "fixed",
        remainingHours: 0,
        fixedReason: "before_boundary",
      };
    }
    const remainingHours = getBoundaryRemainderHours(task, freezeBoundary);
    return {
      taskId: task.id,
      scope: remainingHours >= getTaskWorkHours(task) ? "full" : "remainder",
      remainingHours,
      fixedReason: null,
    };
  }

  if (task.status === "done") {
    return {
      taskId: task.id,
      scope: "fixed",
      remainingHours: 0,
      fixedReason: "done_status",
    };
  }

  if (task.status === "todo") {
    return {
      taskId: task.id,
      scope: "full",
      remainingHours: getTaskWorkHours(task),
      fixedReason: null,
    };
  }

  return {
    taskId: task.id,
    scope: "remainder",
    remainingHours: getStatusRemainderHours(task, assignments),
    fixedReason: null,
  };
};

export const getPeriodPlanningTaskEndDateKey = (task: Task): string => formatDateKey(getTaskEndDate(task));
