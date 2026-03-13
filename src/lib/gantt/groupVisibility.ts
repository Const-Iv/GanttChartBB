import type { Group, Task } from "@/lib/types";

type BuildRenderableGanttGroupsInput = {
  groups: Group[];
  tasks: Task[];
  visibleTaskGroupIds: ReadonlySet<string>;
  selectedGroupIds: readonly string[];
  implicitAll: boolean;
};

export const buildRenderableGanttGroups = ({
  groups,
  tasks,
  visibleTaskGroupIds,
  selectedGroupIds,
  implicitAll,
}: BuildRenderableGanttGroupsInput): Group[] => {
  const sortedGroups = [...groups].sort((a, b) => a.order - b.order);
  const groupsWithTasks = new Set(tasks.map((task) => task.groupId));
  const selectedGroupIdSet = new Set(selectedGroupIds);

  return sortedGroups.filter((group) => {
    const passesFilter = implicitAll || selectedGroupIdSet.has(group.id);
    if (!passesFilter) {
      return false;
    }

    // Empty groups are still actionable Gantt rows and must stay visible
    // right after creation, otherwise users cannot rename/recolor/add tasks.
    if (!groupsWithTasks.has(group.id)) {
      return true;
    }

    return visibleTaskGroupIds.has(group.id);
  });
};
