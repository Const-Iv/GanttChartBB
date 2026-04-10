import type { Task } from "@/lib/types";

type MoveLeafTaskToParentInput = {
  tasks: Task[];
  taskId: string;
  targetGroupId: string;
  targetParentId: string | null;
};

const getNextRootOrder = (tasks: Task[], taskId: string, groupId: string): number => {
  const rootTasks = tasks.filter((task) => task.groupId === groupId && task.parentId === null && task.id !== taskId);
  return rootTasks.length > 0 ? Math.max(...rootTasks.map((task) => task.order)) + 1 : 0;
};

const getNextChildOrder = (tasks: Task[], taskId: string, parentId: string): number => {
  const siblingTasks = tasks.filter((task) => task.parentId === parentId && task.id !== taskId);
  return siblingTasks.length > 0 ? Math.max(...siblingTasks.map((task) => task.order)) + 1 : 0;
};

export const moveLeafTaskToParent = ({
  tasks,
  taskId,
  targetGroupId,
  targetParentId,
}: MoveLeafTaskToParentInput): Task[] => {
  const task = tasks.find((item) => item.id === taskId);
  if (!task || task.isParent) {
    return tasks;
  }

  if (task.groupId === targetGroupId && task.parentId === targetParentId) {
    return tasks;
  }

  const targetParent = targetParentId ? tasks.find((item) => item.id === targetParentId) ?? null : null;
  if (targetParentId) {
    if (!targetParent) {
      return tasks;
    }
    if (targetParent.id === taskId || targetParent.groupId !== targetGroupId || targetParent.parentId !== null) {
      return tasks;
    }
  }

  const nextParentId = targetParent?.id ?? null;
  const nextLevel = targetParent ? targetParent.level + 1 : 0;
  const nextOrder = targetParent
    ? getNextChildOrder(tasks, taskId, targetParent.id)
    : getNextRootOrder(tasks, taskId, targetGroupId);
  const previousParentId = task.parentId;

  let changed = false;
  let previousParentHasChildren = false;

  const movedTasks = tasks.map((item) => {
    if (item.id === taskId) {
      changed = true;
      return {
        ...item,
        groupId: targetGroupId,
        parentId: nextParentId,
        level: nextLevel,
        order: nextOrder,
      };
    }

    if (targetParent && item.id === targetParent.id) {
      if (item.isParent && item.isMilestone !== true) {
        return item;
      }
      changed = true;
      return {
        ...item,
        isParent: true,
        isMilestone: false,
      };
    }

    if (previousParentId && item.parentId === previousParentId) {
      previousParentHasChildren = true;
    }

    return item;
  });

  if (!changed || !previousParentId || previousParentId === nextParentId || previousParentHasChildren) {
    return changed ? movedTasks : tasks;
  }

  return movedTasks.map((item) =>
    item.id === previousParentId
      ? {
          ...item,
          isParent: false,
        }
      : item
  );
};
