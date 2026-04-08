import type { Group, Task } from "@/lib/types";

type DependencyOverlayGroup = Pick<Group, "id" | "isCollapsed">;
type DependencyOverlayTask = Pick<
  Task,
  "id" | "groupId" | "parentId" | "order" | "isParent" | "isCollapsed"
>;

export type GroupedDependencyOverlayLayout = {
  height: number;
  leafTaskIds: string[];
  yPositionsByTaskId: Map<string, number>;
};

type BuildGroupedDependencyOverlayLayoutParams = {
  groups: DependencyOverlayGroup[];
  tasks: DependencyOverlayTask[];
  rowHeight: number;
  groupHeaderHeight: number;
  insertLineHeight: number;
};

const buildTaskTreeKey = (groupId: string, parentId: string | null) => `${groupId}::${parentId ?? "__root__"}`;

export const buildGroupedDependencyOverlayLayout = ({
  groups,
  tasks,
  rowHeight,
  groupHeaderHeight,
  insertLineHeight,
}: BuildGroupedDependencyOverlayLayoutParams): GroupedDependencyOverlayLayout => {
  const tasksByGroupAndParent = new Map<string, DependencyOverlayTask[]>();
  tasks.forEach((task) => {
    const key = buildTaskTreeKey(task.groupId, task.parentId ?? null);
    const siblings = tasksByGroupAndParent.get(key);
    if (siblings) {
      siblings.push(task);
      return;
    }
    tasksByGroupAndParent.set(key, [task]);
  });
  tasksByGroupAndParent.forEach((siblings) => {
    siblings.sort((left, right) => left.order - right.order);
  });

  const yPositionsByTaskId = new Map<string, number>();
  const leafTaskIds: string[] = [];
  let currentY = 0;

  const walkTasks = (groupId: string, parentId: string | null) => {
    const siblings = tasksByGroupAndParent.get(buildTaskTreeKey(groupId, parentId)) ?? [];
    siblings.forEach((task) => {
      const rowTop = currentY;
      currentY += rowHeight;

      if (!task.isParent) {
        yPositionsByTaskId.set(task.id, rowTop + rowHeight / 2);
        leafTaskIds.push(task.id);
        return;
      }

      if (task.isCollapsed) {
        return;
      }

      const children = tasksByGroupAndParent.get(buildTaskTreeKey(groupId, task.id)) ?? [];
      if (children.length === 0) {
        return;
      }

      walkTasks(groupId, task.id);
      currentY += insertLineHeight;
    });
  };

  groups.forEach((group) => {
    currentY += groupHeaderHeight;
    if (group.isCollapsed) {
      return;
    }

    walkTasks(group.id, null);
    currentY += insertLineHeight;
  });

  return {
    height: currentY,
    leafTaskIds,
    yPositionsByTaskId,
  };
};
