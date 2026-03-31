import {
  alignToTaskWorkingDayForward,
  getTaskBreakDateSet,
  getTaskManualWorkingDateSet,
  getTaskWorkingDates,
} from "@/lib/schedule/dates";
import type { Group, Task, TaskAssignment } from "@/lib/types";

export type TimelineSortMode =
  | "gantt"
  | "assignee_asc"
  | "assignee_desc";

export type TimelineTaskRow = {
  task: Task;
  effectiveStartDate: Date;
  effectiveFinishDate: Date;
  primaryAssigneeId: string | null;
  primaryAssigneeSortKey: string;
  ganttOrderIndex: number;
};

type BuildTimelineTaskRowsParams = {
  tasks: Task[];
  groups: Group[];
  assignmentsByTaskId: ReadonlyMap<string, TaskAssignment[]>;
  selectedGroupIds: string[];
  selectedResourceIds: string[];
  includeUnassigned: boolean;
  showCompleted: boolean;
  sortMode: TimelineSortMode;
  resourceSortKeyById?: ReadonlyMap<string, string>;
};

const UNASSIGNED_SORT_KEY = "";
const MISSING_GROUP_ORDER = Number.MAX_SAFE_INTEGER;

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

const compareTaskName = (left: Task, right: Task) =>
  left.name.localeCompare(right.name, "ru", { sensitivity: "base" });

const compareTaskIdentity = (left: Task, right: Task) => {
  const byName = compareTaskName(left, right);
  if (byName !== 0) return byName;
  return left.id.localeCompare(right.id);
};

const buildTransitivePredecessorIdsByTaskId = (tasks: readonly Task[]) => {
  const directPredecessorsByTaskId = new Map<string, string[]>();
  tasks.forEach((task) => {
    directPredecessorsByTaskId.set(
      task.id,
      task.dependencies.map((dependency) => dependency.predecessorId)
    );
  });

  const memo = new Map<string, Set<string>>();
  const visiting = new Set<string>();

  const collect = (taskId: string): Set<string> => {
    const cached = memo.get(taskId);
    if (cached) return cached;

    if (visiting.has(taskId)) {
      return new Set();
    }

    visiting.add(taskId);
    const collected = new Set<string>();
    const direct = directPredecessorsByTaskId.get(taskId) ?? [];
    direct.forEach((predecessorId) => {
      if (!predecessorId) return;
      collected.add(predecessorId);
      collect(predecessorId).forEach((nestedId) => {
        collected.add(nestedId);
      });
    });
    visiting.delete(taskId);
    memo.set(taskId, collected);
    return collected;
  };

  tasks.forEach((task) => {
    collect(task.id);
  });

  return memo;
};

const compareByDependencyChain = (
  left: Task,
  right: Task,
  predecessorIdsByTaskId: ReadonlyMap<string, ReadonlySet<string>>
) => {
  const leftDependsOnRight = predecessorIdsByTaskId.get(left.id)?.has(right.id) ?? false;
  const rightDependsOnLeft = predecessorIdsByTaskId.get(right.id)?.has(left.id) ?? false;

  if (leftDependsOnRight === rightDependsOnLeft) {
    return 0;
  }

  return leftDependsOnRight ? 1 : -1;
};

const buildGanttOrderIndexByTaskId = (tasks: readonly Task[], groups: readonly Group[]) => {
  const groupOrderById = new Map<string, number>();
  groups
    .slice()
    .sort((left, right) => {
      const byOrder = left.order - right.order;
      if (byOrder !== 0) return byOrder;
      return left.id.localeCompare(right.id);
    })
    .forEach((group, index) => {
      groupOrderById.set(group.id, index);
    });

  const predecessorIdsByTaskId = buildTransitivePredecessorIdsByTaskId(tasks);
  const leafTasks = tasks
    .filter((task) => !task.isParent)
    .slice()
    .sort((left, right) => {
      const leftGroupOrder = groupOrderById.get(left.groupId) ?? MISSING_GROUP_ORDER;
      const rightGroupOrder = groupOrderById.get(right.groupId) ?? MISSING_GROUP_ORDER;
      const byGroupOrder = leftGroupOrder - rightGroupOrder;
      if (byGroupOrder !== 0) return byGroupOrder;

      const byTaskOrder = (left.order ?? 0) - (right.order ?? 0);
      if (byTaskOrder !== 0) return byTaskOrder;

      const byDependency = compareByDependencyChain(left, right, predecessorIdsByTaskId);
      if (byDependency !== 0) return byDependency;

      return compareTaskIdentity(left, right);
    });

  return new Map(leafTasks.map((task, index) => [task.id, index]));
};

const compareByTimelineChronology = (left: TimelineTaskRow, right: TimelineTaskRow) => {
  const byStartDate = left.effectiveStartDate.getTime() - right.effectiveStartDate.getTime();
  if (byStartDate !== 0) return byStartDate;

  const byFinishDate = left.effectiveFinishDate.getTime() - right.effectiveFinishDate.getTime();
  if (byFinishDate !== 0) return byFinishDate;

  const byGanttOrder = left.ganttOrderIndex - right.ganttOrderIndex;
  if (byGanttOrder !== 0) return byGanttOrder;

  return compareTaskIdentity(left.task, right.task);
};

const compareTimelineRows = (left: TimelineTaskRow, right: TimelineTaskRow, mode: TimelineSortMode) => {
  if (mode === "gantt") {
    return compareByTimelineChronology(left, right);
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

  return compareByTimelineChronology(left, right);
};

export const buildTimelineTaskRows = (params: BuildTimelineTaskRowsParams): TimelineTaskRow[] => {
  const {
    tasks,
    groups,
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
  const ganttOrderIndexByTaskId = buildGanttOrderIndexByTaskId(tasks, groups);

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
        ganttOrderIndex: ganttOrderIndexByTaskId.get(task.id) ?? Number.MAX_SAFE_INTEGER,
      };
    });

  rows.sort((left, right) => compareTimelineRows(left, right, sortMode));
  return rows;
};
