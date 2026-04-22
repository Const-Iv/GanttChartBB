import { getCalendarDaySpanInclusive } from "@/lib/dateUtils";
import {
  alignToTaskWorkingDayForward,
  getTaskBreakDateSet,
  getTaskManualWorkingDateSet,
  getTaskWorkingDates,
} from "@/lib/schedule/dates";
import type { Task } from "@/lib/types";

export type TaskDateWindow = {
  start: Date;
  finish: Date;
};

export const getTaskEffectiveDateWindow = (task: Task): TaskDateWindow => {
  const workingDates = getTaskWorkingDates(task);
  if (workingDates.length > 0) {
    return {
      start: workingDates[0],
      finish: workingDates[workingDates.length - 1],
    };
  }

  const fallbackDate = alignToTaskWorkingDayForward(
    task.startDate,
    getTaskBreakDateSet(task),
    getTaskManualWorkingDateSet(task)
  );

  return {
    start: fallbackDate,
    finish: fallbackDate,
  };
};

export const buildTaskSummaryDateWindow = (tasks: Task[]): TaskDateWindow | null => {
  if (tasks.length === 0) return null;

  const windows = tasks.map(getTaskEffectiveDateWindow);
  const startMs = Math.min(...windows.map((window) => window.start.getTime()));
  const finishMs = Math.max(...windows.map((window) => window.finish.getTime()));

  return {
    start: new Date(startMs),
    finish: new Date(finishMs),
  };
};

export const getTaskDateWindowCalendarDays = (window: TaskDateWindow): number =>
  getCalendarDaySpanInclusive(window.start, window.finish);
