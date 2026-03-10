import {
  alignToTaskWorkingDayForward,
  getTaskBreakDateSet,
  getTaskManualWorkingDateSet,
  getTaskWorkingDates,
} from "@/lib/schedule/dates";
import type { Task, TaskAssignment } from "@/lib/types";

export type TimelineSortMode =
  | "date_asc"
  | "date_desc"
  | "assignee_asc"
  | "assignee_desc";

export type TimelineTaskRow = {
  task: Task;
  effectiveStartDate: Date;
  effectiveFinishDate: Date;
  primaryAssigneeId: string | null;
  primaryAssigneeSortKey: string;
};

type BuildTimelineTaskRowsParams = {
  tasks: Task[];
  assignmentsByTaskId: ReadonlyMap<string, TaskAssignment[]>;
  selectedGroupIds: string[];
  selectedResourceIds: string[];
  includeUnassigned: boolean;
  showCompleted: boolean;
  sortMode: TimelineSortMode;
  resourceSortKeyById?: ReadonlyMap<string, string>;
};

const UNASSIGNED_SORT_KEY = "";

const getTaskEffectiveDates = (task: Task) => {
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

const compareTaskIdentity = (left: Task, right: Task) => {
  const byOrder = (left.order ?? 0) - (right.order ?? 0);
  if (byOrder !== 0) return byOrder;
  return left.id.localeCompare(right.id);
};

const compareTimelineRows = (left: TimelineTaskRow, right: TimelineTaskRow, mode: TimelineSortMode) => {
  if (mode === "date_asc" || mode === "date_desc") {
    const byDate = left.effectiveStartDate.getTime() - right.effectiveStartDate.getTime();
    if (byDate !== 0) {
      return mode === "date_asc" ? byDate : -byDate;
    }
    return compareTaskIdentity(left.task, right.task);
  }

  const leftHasAssignee = Boolean(left.primaryAssigneeId);
  const rightHasAssignee = Boolean(right.primaryAssigneeId);
  if (leftHasAssignee !== rightHasAssignee) {
    return leftHasAssignee ? -1 : 1;
  }

  const byAssignee = left.primaryAssigneeSortKey.localeCompare(right.primaryAssigneeSortKey, "ru", {
    sensitivity: "base",
  });
  if (byAssignee !== 0) {
    return mode === "assignee_asc" ? byAssignee : -byAssignee;
  }

  const byDate = left.effectiveStartDate.getTime() - right.effectiveStartDate.getTime();
  if (byDate !== 0) return byDate;

  return compareTaskIdentity(left.task, right.task);
};

export const buildTimelineTaskRows = (params: BuildTimelineTaskRowsParams): TimelineTaskRow[] => {
  const {
    tasks,
    assignmentsByTaskId,
    selectedGroupIds,
    selectedResourceIds,
    includeUnassigned,
    showCompleted,
    sortMode,
    resourceSortKeyById,
  } = params;

  const selectedGroupIdSet = new Set(selectedGroupIds);
  const isGroupFilterActive = selectedGroupIds.length > 0;
  const selectedResourceIdSet = new Set(selectedResourceIds);
  const isResourceFilterActive = selectedResourceIds.length > 0 || includeUnassigned;
  const shouldHideCompleted = !showCompleted;

  const rows = tasks
    .filter((task) => !task.isParent)
    .filter((task) => {
      if (!isGroupFilterActive) return true;
      return selectedGroupIdSet.has(task.groupId);
    })
    .filter((task) => {
      if (!shouldHideCompleted) return true;
      return task.status !== "done";
    })
    .filter((task) => {
      if (!isResourceFilterActive) return true;
      const taskAssignments = assignmentsByTaskId.get(task.id) || [];
      const hasAssignments = taskAssignments.length > 0;
      const matchesSelectedResource = taskAssignments.some((assignment) =>
        selectedResourceIdSet.has(assignment.resourceId)
      );
      const matchesUnassigned = includeUnassigned && !hasAssignments;
      return matchesSelectedResource || matchesUnassigned;
    })
    .map((task): TimelineTaskRow => {
      const taskAssignments = assignmentsByTaskId.get(task.id) || [];
      const primaryAssignment = taskAssignments[0] ?? null;
      const primaryAssigneeId = primaryAssignment?.resourceId ?? null;
      const primaryAssigneeSortKey = primaryAssigneeId
        ? resourceSortKeyById?.get(primaryAssigneeId) ?? primaryAssigneeId
        : UNASSIGNED_SORT_KEY;
      const effectiveDates = getTaskEffectiveDates(task);

      return {
        task,
        effectiveStartDate: effectiveDates.start,
        effectiveFinishDate: effectiveDates.finish,
        primaryAssigneeId,
        primaryAssigneeSortKey,
      };
    });

  rows.sort((left, right) => compareTimelineRows(left, right, sortMode));
  return rows;
};
