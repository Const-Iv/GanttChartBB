import type { Dependency, Task } from "@/lib/types";
import {
  getTaskBreakDateSet,
  getTaskFinishDateByDuration,
  getTaskManualWorkingDateSet,
  shiftTaskWorkingDaysWithBreaks,
  shiftWorkingDays,
} from "@/lib/schedule/dates";

/**
 * Returns the predecessor completion day (inclusive).
 * Internal CPM dates use finish as an exclusive boundary, so we shift back by one task working day.
 */
export const getTaskCompletionDay = (task: Task): Date => {
  const finishExclusive = getTaskFinishDateByDuration(task);
  const breakSet = getTaskBreakDateSet(task);
  const manualSet = getTaskManualWorkingDateSet(task);
  return shiftTaskWorkingDaysWithBreaks(finishExclusive, -1, breakSet, manualSet);
};

/**
 * FS required start where lag is counted from predecessor completion day.
 * lag=0 => same day start is allowed.
 */
export const getFsRequiredStart = (predecessor: Task, lagDays: number): Date => {
  const completionDay = getTaskCompletionDay(predecessor);
  return shiftWorkingDays(completionDay, lagDays || 0);
};

export function getDependencyStart(task: Task, dep: Dependency, predecessor: Task): Date {
  const lag = dep.lag ?? 0;
  if (dep.type === "FS") return getFsRequiredStart(predecessor, lag);
  if (dep.type === "SS") return shiftWorkingDays(predecessor.startDate, lag);
  const boundary = dep.type === "FF" ? getTaskFinishDateByDuration(predecessor) : predecessor.startDate;
  return shiftTaskWorkingDaysWithBreaks(shiftWorkingDays(boundary, lag), -task.duration,
    getTaskBreakDateSet(task), getTaskManualWorkingDateSet(task));
}
