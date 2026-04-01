import {
  alignToTaskWorkingDayForward,
  getTaskBreakDateSet,
  getTaskManualWorkingDateSet,
  getTaskWorkingDates,
} from "@/lib/schedule/dates";
import type { Group, Task } from "@/lib/types";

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
      milestoneCount: number;
      milestoneTitle: string;
      leafTaskCount: number;
    };

type BuildTimelineHelicopterRowsParams = {
  tasks: Task[];
  groups: Group[];
};

type TaskDateWindow = {
  start: Date;
  finish: Date;
};

const FALLBACK_GROUP_NAME = "Без группы";
const DEFAULT_MILESTONE_TITLE_LIMIT = 8;

const getTaskEffectiveDates = (task: Task): TaskDateWindow => {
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

const buildSummaryWindow = (tasks: Task[]): TaskDateWindow | null => {
  if (tasks.length === 0) return null;

  const windows = tasks.map(getTaskEffectiveDates);
  const startMs = Math.min(...windows.map((window) => window.start.getTime()));
  const finishMs = Math.max(...windows.map((window) => window.finish.getTime()));

  return {
    start: new Date(startMs),
    finish: new Date(finishMs),
  };
};

const buildWeightedProgress = (tasks: Task[]) => {
  if (tasks.length === 0) return 0;

  const weighted = tasks.reduce(
    (accumulator, task) => {
      const weight = Math.max(1, task.duration || 0);
      const progress = Number.isFinite(task.progress) ? task.progress : 0;
      return {
        weight: accumulator.weight + weight,
        progress: accumulator.progress + progress * weight,
      };
    },
    { weight: 0, progress: 0 }
  );

  if (weighted.weight <= 0) return 0;
  return Math.round(weighted.progress / weighted.weight);
};

export const buildTimelineHelicopterRows = ({
  tasks,
  groups,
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

      const groupWindow = buildSummaryWindow(groupLeafTasks);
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
        progress: buildWeightedProgress(groupLeafTasks),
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
          const epicWindow = buildSummaryWindow(epicLeafTasks);
          if (!epicTask || !epicWindow) return;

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
            progress: buildWeightedProgress(epicLeafTasks),
            milestoneCount: epicLeafTasks.filter((task) => task.isMilestone === true).length,
            milestoneTitle: buildMilestoneTitle(epicLeafTasks, groupNameById),
            leafTaskCount: epicLeafTasks.length,
          });
        });
    });

  return rows;
};
