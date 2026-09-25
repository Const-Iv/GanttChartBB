import {
  formatProjectDateKey,
  normalizeProjectDate,
} from "@/lib/schedule/projectTimeZone";
import { getTaskWorkingDates } from "@/lib/schedule/dates";
import { classifyPeriodWork } from "./workLedger";
import type { Task, TaskAssignment, WorkNorm } from "@/lib/types";
import type { PeriodPlanningFreezeMode } from "@/lib/period-planning/types";

export type PeriodPlanningTaskScope = "fixed" | "remainder" | "full";

export interface PeriodPlanningTaskFreezeResult {
  taskId: string;
  scope: PeriodPlanningTaskScope;
  remainingHours: number;
  fixedReason: string | null;
}

const formatDateKey = (date: Date): string => {
  return formatProjectDateKey(date);
};

const getTaskEndDate = (task: Task): Date =>
  getTaskWorkingDates(task).at(-1) ?? normalizeProjectDate(task.startDate) ?? task.startDate;

export const classifyTaskForPeriodPlanning = ({
  task,
  freezeMode,
  freezeBoundary,
  assignments = [],
  norm = null,
}: {
  task: Task;
  freezeMode: PeriodPlanningFreezeMode;
  freezeBoundary: Date;
  assignments?: TaskAssignment[];
  norm?: WorkNorm | null;
}): PeriodPlanningTaskFreezeResult => {
  return classifyPeriodWork({
    task,
    freezeMode,
    freezeBoundary: formatDateKey(freezeBoundary),
    assignments: assignments.filter((assignment) => assignment.taskId === task.id),
    norm,
  });
};

export const getPeriodPlanningTaskEndDateKey = (task: Task): string => formatDateKey(getTaskEndDate(task));
