import type { Task, TaskAssignment } from "@/lib/types";

export type GanttTaskFilterCriteria = {
  selectedGroupIds: string[];
  selectedResourceIds: string[];
  includeUnassigned: boolean;
  showCompleted: boolean;
};

export const filterTasksForGantt = (
  tasks: Task[],
  assignmentsByTaskId: ReadonlyMap<string, TaskAssignment[]>,
  criteria: GanttTaskFilterCriteria
): Task[] => {
  const { selectedGroupIds, selectedResourceIds, includeUnassigned, showCompleted } = criteria;

  const isGroupFilterActive = selectedGroupIds.length > 0;
  const selectedGroupIdSet = new Set(selectedGroupIds);
  const groupFilteredTasks = isGroupFilterActive
    ? tasks.filter(task => selectedGroupIdSet.has(task.groupId))
    : tasks;

  const shouldHideCompleted = !showCompleted;
  const isResourceFilterActive = selectedResourceIds.length > 0 || includeUnassigned;
  if (!isResourceFilterActive && !shouldHideCompleted) {
    return groupFilteredTasks;
  }

  const selectedResourceIdSet = new Set(selectedResourceIds);
  const groupFilteredTaskById = new Map(groupFilteredTasks.map(task => [task.id, task]));
  const matchedTaskIds = new Set<string>();

  groupFilteredTasks.forEach(task => {
    if (task.isParent) return;
    if (shouldHideCompleted && task.status === "done") return;

    const taskAssignments = assignmentsByTaskId.get(task.id) || [];
    if (!isResourceFilterActive) {
      matchedTaskIds.add(task.id);
      let parentId = task.parentId;
      while (parentId) {
        const parent = groupFilteredTaskById.get(parentId);
        if (!parent) break;
        matchedTaskIds.add(parentId);
        parentId = parent.parentId ?? null;
      }
      return;
    }

    const hasAssignments = taskAssignments.length > 0;
    const matchesSelectedResource = taskAssignments.some(assignment =>
      selectedResourceIdSet.has(assignment.resourceId)
    );
    const matchesUnassigned = includeUnassigned && !hasAssignments;

    if (!matchesSelectedResource && !matchesUnassigned) return;

    matchedTaskIds.add(task.id);

    let parentId = task.parentId;
    while (parentId) {
      const parent = groupFilteredTaskById.get(parentId);
      if (!parent) break;
      matchedTaskIds.add(parentId);
      parentId = parent.parentId ?? null;
    }
  });

  return groupFilteredTasks.filter(task => matchedTaskIds.has(task.id));
};
