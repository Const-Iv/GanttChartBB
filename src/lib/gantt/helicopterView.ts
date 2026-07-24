import { buildTaskSummaryDateWindow } from "@/lib/gantt/taskDateWindow";
import { buildProgressRollup, getDescendantLeafTasks } from "@/lib/progress/projectProgress";
import type { Group, Task, WorkNorm } from "@/lib/types";

export type TimelineHelicopterRow =
  | {
      kind: "group";
      id: string;
      groupId: string;
      isCollapsed: boolean;
      label: string;
      color: string;
      level: 0;
      startDate: Date;
      finishDate: Date;
      progress: number;
      hasPlannedHours: boolean;
      milestoneCount: number;
      milestoneTitle: string;
      leafTaskCount: number;
      epicCount: number;
    }
  | {
      kind: "epic";
      id: string;
      groupId: string;
      epicId: string;
      label: string;
      color: string;
      level: 1;
      startDate: Date;
      finishDate: Date;
      progress: number;
      hasPlannedHours: boolean;
      milestoneCount: number;
      milestoneTitle: string;
      leafTaskCount: number;
    };

type BuildTimelineHelicopterRowsParams = {
  tasks: Task[];
  readinessTasks?: Task[];
  groups: Group[];
  workNorms: WorkNorm[];
};

const FALLBACK_GROUP_NAME = "Без группы";
const DEFAULT_MILESTONE_TITLE_LIMIT = 8;

const buildMilestoneTitle = (
  tasks: Task[],
  groupNameById: ReadonlyMap<string, string>,
  titleLimit = DEFAULT_MILESTONE_TITLE_LIMIT
) => {
  const milestoneTasks = tasks.filter((task) => task.isMilestone === true && !task.isParent);
  if (milestoneTasks.length === 0) return "";

  const lines = milestoneTasks.slice(0, titleLimit).map((task) => {
    const groupName = groupNameById.get(task.groupId) ?? FALLBACK_GROUP_NAME;
    return `◆ ${task.name} (${groupName})`;
  });

  const hiddenCount = milestoneTasks.length - lines.length;
  if (hiddenCount > 0) {
    lines.push(`+${hiddenCount} еще`);
  }

  return [`Вехи: ${milestoneTasks.length}`, ...lines].join("\n");
};

export const buildTimelineHelicopterRows = ({
  tasks,
  readinessTasks = tasks,
  groups,
  workNorms,
}: BuildTimelineHelicopterRowsParams): TimelineHelicopterRow[] => {
  const rows: TimelineHelicopterRow[] = [];
  const leafTasks = tasks.filter((task) => !task.isParent);
  const groupNameById = new Map(groups.map((group) => [group.id, group.name]));
  const groupColorById = new Map(groups.map((group) => [group.id, group.color]));
  const parentTasksById = new Map(tasks.filter((task) => task.isParent).map((task) => [task.id, task]));

  [...groups]
    .sort((left, right) => left.order - right.order)
    .forEach((group) => {
      const groupLeafTasks = leafTasks
        .filter((task) => task.groupId === group.id)
        .sort((left, right) => (left.order ?? 0) - (right.order ?? 0));

      if (groupLeafTasks.length === 0) return;

      const groupWindow = buildTaskSummaryDateWindow(groupLeafTasks);
      if (!groupWindow) return;

      const epicRows = groupLeafTasks.reduce<Map<string, Task[]>>((accumulator, task) => {
        if (!task.parentId) return accumulator;
        const parentTask = parentTasksById.get(task.parentId);
        if (!parentTask || parentTask.groupId !== group.id) return accumulator;
        const current = accumulator.get(parentTask.id) ?? [];
        current.push(task);
        accumulator.set(parentTask.id, current);
        return accumulator;
      }, new Map());

      const groupProgress = buildProgressRollup(
        readinessTasks.filter((task) => task.groupId === group.id),
        workNorms
      );
      rows.push({
        kind: "group",
        id: `group:${group.id}`,
        groupId: group.id,
        isCollapsed: group.isCollapsed,
        label: group.name,
        color: group.color,
        level: 0,
        startDate: groupWindow.start,
        finishDate: groupWindow.finish,
        progress: Math.round(groupProgress.progressPercent),
        hasPlannedHours: groupProgress.hasPlannedHours,
        milestoneCount: groupLeafTasks.filter((task) => task.isMilestone === true).length,
        milestoneTitle: buildMilestoneTitle(groupLeafTasks, groupNameById),
        leafTaskCount: groupLeafTasks.length,
        epicCount: epicRows.size,
      });

      if (group.isCollapsed) return;

      [...epicRows.entries()]
        .sort(([leftId], [rightId]) => {
          const leftTask = parentTasksById.get(leftId);
          const rightTask = parentTasksById.get(rightId);
          return (leftTask?.order ?? 0) - (rightTask?.order ?? 0);
        })
        .forEach(([epicId, epicLeafTasks]) => {
          const epicTask = parentTasksById.get(epicId);
          const epicWindow = buildTaskSummaryDateWindow(epicLeafTasks);
          if (!epicTask || !epicWindow) return;

          const epicProgress = buildProgressRollup(
            getDescendantLeafTasks(readinessTasks, epicTask.id),
            workNorms
          );
          rows.push({
            kind: "epic",
            id: `epic:${epicId}`,
            groupId: group.id,
            epicId,
            label: epicTask.name,
            color: groupColorById.get(group.id) ?? group.color,
            level: 1,
            startDate: epicWindow.start,
            finishDate: epicWindow.finish,
            progress: Math.round(epicProgress.progressPercent),
            hasPlannedHours: epicProgress.hasPlannedHours,
            milestoneCount: epicLeafTasks.filter((task) => task.isMilestone === true).length,
            milestoneTitle: buildMilestoneTitle(epicLeafTasks, groupNameById),
            leafTaskCount: epicLeafTasks.length,
          });
        });
    });

  return rows;
};
