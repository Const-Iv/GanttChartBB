import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import { getTaskWorkHours } from "@/lib/schedule/taskWorkHours";
import type { ProjectSnapshot, Task, WorkNorm } from "@/lib/types";

const roundPercent = (value: number) => Math.round(value * 100) / 100;

export type ProgressRollup = {
  progressPercent: number;
  plannedHours: number;
  completedTaskCount: number;
  totalTaskCount: number;
  hasPlannedHours: boolean;
};

export type ProjectProgressDelta = {
  workProgressPercent: number;
  elapsedPercent: number | null;
  deltaPercent: number | null;
  status: "ahead" | "behind" | "unknown";
};

const clampPercent = (value: number) => {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
};

export const getLeafTasks = (tasks: Task[]) => tasks.filter((task) => !task.isParent);

export const getTaskProgressPercent = (task: Task) => {
  const progress = typeof task.progress === "number" && Number.isFinite(task.progress) ? task.progress : 0;
  return clampPercent(progress);
};

export const getTaskPlannedHours = (task: Task, workNorms: WorkNorm[]) => {
  if (task.isParent) return 0;
  const hours = getTaskWorkHours(task, workNorms);
  return Number.isFinite(hours) && hours > 0 ? hours : 0;
};

const rollupTasks = (tasks: Task[], plannedHoursForTask: (task: Task) => number): ProgressRollup => {
  const leafTasks = getLeafTasks(tasks);
  const weighted = leafTasks.reduce(
    (accumulator, task) => {
      const plannedHours = plannedHoursForTask(task);
      if (plannedHours <= 0) return accumulator;
      const progress = getTaskProgressPercent(task);
      return {
        plannedHours: accumulator.plannedHours + plannedHours,
        weightedProgress: accumulator.weightedProgress + progress * plannedHours,
        completedTaskCount: accumulator.completedTaskCount + (progress >= 99.95 ? 1 : 0),
        totalTaskCount: accumulator.totalTaskCount + 1,
      };
    },
    {
      plannedHours: 0,
      weightedProgress: 0,
      completedTaskCount: 0,
      totalTaskCount: 0,
    }
  );

  const hasPlannedHours = weighted.plannedHours > 0;

  return {
    progressPercent: hasPlannedHours ? roundPercent(weighted.weightedProgress / weighted.plannedHours) : 0,
    plannedHours: roundPercent(weighted.plannedHours),
    completedTaskCount: weighted.completedTaskCount,
    totalTaskCount: weighted.totalTaskCount,
    hasPlannedHours,
  };
};

export const buildProgressRollup = (tasks: Task[], workNorms: WorkNorm[]): ProgressRollup =>
  rollupTasks(tasks, task => getTaskPlannedHours(task, workNorms));

/** Reuse hierarchy and task weights only within one immutable project snapshot. */
export const createProjectProgressResolver = (
  snapshot: Pick<ProjectSnapshot, "tasksData" | "workNorms">
) => {
  const childrenByParentId = new Map<string, Task[]>();
  const tasksByGroupId = new Map<string, Task[]>();
  snapshot.tasksData.forEach(task => {
    if (task.parentId) {
      const children = childrenByParentId.get(task.parentId) ?? [];
      children.push(task);
      childrenByParentId.set(task.parentId, children);
    }
    const group = tasksByGroupId.get(task.groupId) ?? [];
    group.push(task);
    tasksByGroupId.set(task.groupId, group);
  });
  const plannedHours = new WeakMap<Task, number>();
  const resolvePlannedHours = (task: Task) => {
    let hours = plannedHours.get(task);
    if (hours === undefined) {
      hours = getTaskPlannedHours(task, snapshot.workNorms);
      plannedHours.set(task, hours);
    }
    return hours;
  };
  return {
    project: () => rollupTasks(snapshot.tasksData, resolvePlannedHours),
    group: (groupId: string) => rollupTasks(tasksByGroupId.get(groupId) ?? [], resolvePlannedHours),
    epic: (epicId: string) => rollupTasks(collectDescendantLeafTasks(childrenByParentId, epicId), resolvePlannedHours),
  };
};

const collectDescendantLeafTasks = (childrenByParentId: Map<string, Task[]>, parentId: string) => {
  const descendants: Task[] = [];
  const queue = [...(childrenByParentId.get(parentId) ?? [])];
  for (let index = 0; index < queue.length; index += 1) {
    const current = queue[index];
    if (current.isParent) {
      queue.push(...(childrenByParentId.get(current.id) ?? []));
    } else {
      descendants.push(current);
    }
  }
  return descendants;
};

export const getDescendantLeafTasks = (tasks: Task[], parentId: string) => {
  const childrenByParentId = new Map<string, Task[]>();
  tasks.forEach((task) => {
    if (!task.parentId) return;
    const current = childrenByParentId.get(task.parentId) ?? [];
    current.push(task);
    childrenByParentId.set(task.parentId, current);
  });

  return collectDescendantLeafTasks(childrenByParentId, parentId);
};

export const buildProjectProgressRollup = (snapshot: ProjectSnapshot) =>
  buildProgressRollup(snapshot.tasksData, snapshot.workNorms);

export const buildGroupProgressRollup = (snapshot: ProjectSnapshot, groupId: string) =>
  buildProgressRollup(
    snapshot.tasksData.filter((task) => task.groupId === groupId),
    snapshot.workNorms
  );

export const buildEpicProgressRollup = (snapshot: ProjectSnapshot, epicId: string) =>
  buildProgressRollup(getDescendantLeafTasks(snapshot.tasksData, epicId), snapshot.workNorms);

export const calculateCalendarElapsedPercent = ({
  startDate,
  deadlineDate,
  today = new Date(),
}: {
  startDate: Date | null;
  deadlineDate: Date | null;
  today?: Date;
}) => {
  if (!startDate || !deadlineDate) return null;
  const start = normalizeToLocalMidnight(startDate).getTime();
  const deadline = normalizeToLocalMidnight(deadlineDate).getTime();
  const current = normalizeToLocalMidnight(today).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(deadline) || !Number.isFinite(current)) return null;
  if (deadline <= start) return null;
  return roundPercent(clampPercent(((current - start) / (deadline - start)) * 100));
};

export const buildProjectProgressDelta = (
  workProgressPercent: number,
  elapsedPercent: number | null
): ProjectProgressDelta => {
  if (elapsedPercent === null) {
    return {
      workProgressPercent: roundPercent(clampPercent(workProgressPercent)),
      elapsedPercent: null,
      deltaPercent: null,
      status: "unknown",
    };
  }
  const safeWork = roundPercent(clampPercent(workProgressPercent));
  const safeElapsed = roundPercent(clampPercent(elapsedPercent));
  const deltaPercent = roundPercent(safeWork - safeElapsed);

  return {
    workProgressPercent: safeWork,
    elapsedPercent: safeElapsed,
    deltaPercent,
    status: deltaPercent < 0 ? "behind" : "ahead",
  };
};
