import {
  buildTaskScheduleFromSegments,
  calculateTaskProgressFromSegments,
  deriveTaskStatusFromProgress,
  normalizeTaskSegments,
  shiftSegmentsByDays,
} from "@/lib/gantt/segments";
import { addCalendarDays, formatDateKey, parseDateKey } from "@/lib/schedule/dates";
import type { Task } from "@/lib/types";

const createSegmentId = (taskId: string, index: number) => `segment-${taskId}-${index + 1}`;

const shiftDateKeys = (items: string[] | undefined, deltaDays: number) =>
  items?.map((key) => formatDateKey(addCalendarDays(parseDateKey(key), deltaDays))).sort();

const buildChildrenByParentId = (tasks: Task[]) => {
  const childrenByParentId = new Map<string, Task[]>();
  tasks.forEach((task) => {
    if (!task.parentId) return;
    const children = childrenByParentId.get(task.parentId) ?? [];
    children.push(task);
    childrenByParentId.set(task.parentId, children);
  });
  return childrenByParentId;
};

const collectLeafDescendantIds = (
  childrenByParentId: Map<string, Task[]>,
  parentId: string
): Set<string> => {
  const leafIds = new Set<string>();
  const visited = new Set<string>();
  const stack = [...(childrenByParentId.get(parentId) ?? [])];

  while (stack.length > 0) {
    const task = stack.pop();
    if (!task || visited.has(task.id)) continue;
    visited.add(task.id);

    const children = childrenByParentId.get(task.id) ?? [];
    if (children.length > 0) {
      stack.push(...children);
      continue;
    }

    if (!task.isParent) {
      leafIds.add(task.id);
    }
  }

  return leafIds;
};

export const collectEpicLeafTaskIds = (tasks: Task[], epicId: string): Set<string> => {
  return collectLeafDescendantIds(buildChildrenByParentId(tasks), epicId);
};

export const collectDownstreamSuccessorIds = (
  tasks: Task[],
  sourceTaskIds: Set<string>,
  excludedTaskIds: Set<string> = new Set()
): Set<string> => {
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const childrenByParentId = buildChildrenByParentId(tasks);
  const successorsByPredecessorId = new Map<string, string[]>();
  tasks.forEach((task) => {
    task.dependencies.forEach((dependency) => {
      const successors = successorsByPredecessorId.get(dependency.predecessorId) ?? [];
      successors.push(task.id);
      successorsByPredecessorId.set(dependency.predecessorId, successors);
    });
  });

  const result = new Set<string>();
  const visited = new Set<string>();
  const stack = [...sourceTaskIds];

  while (stack.length > 0) {
    const currentId = stack.pop();
    if (!currentId || visited.has(currentId)) continue;
    visited.add(currentId);

    const successors = successorsByPredecessorId.get(currentId) ?? [];
    successors.forEach((successorId) => {
      if (!excludedTaskIds.has(successorId)) {
        result.add(successorId);
      }

      const successor = taskById.get(successorId);
      if (successor?.isParent) {
        collectLeafDescendantIds(childrenByParentId, successorId).forEach((leafId) => {
          if (!excludedTaskIds.has(leafId)) {
            result.add(leafId);
          }
          if (!visited.has(leafId)) {
            stack.push(leafId);
          }
        });
      }

      if (!visited.has(successorId)) {
        stack.push(successorId);
      }
    });
  }

  sourceTaskIds.forEach((taskId) => result.delete(taskId));
  excludedTaskIds.forEach((taskId) => result.delete(taskId));
  return result;
};

export const shiftTasksByCalendarDays = (
  tasks: Task[],
  taskIds: Set<string>,
  deltaDays: number,
  options?: { pinStart?: boolean }
): Task[] => {
  if (deltaDays === 0 || taskIds.size === 0) return tasks;

  return tasks.map((task) => {
    if (!taskIds.has(task.id) || task.isParent) return task;

    const nextConstraintDate = task.constraintDate
      ? addCalendarDays(new Date(task.constraintDate), deltaDays)
      : task.constraintDate;

    if (task.segments && task.segments.length > 0) {
      const normalizedSegments = normalizeTaskSegments(task.id, task.segments, createSegmentId);
      const shiftedSegments = shiftSegmentsByDays(normalizedSegments, deltaDays);
      const schedule = buildTaskScheduleFromSegments(
        shiftedSegments,
        shiftDateKeys(task.manualWorkingDates, deltaDays)
      );
      const nextProgress = calculateTaskProgressFromSegments(schedule.segments);

      return {
        ...task,
        startDate: schedule.startDate,
        duration: schedule.duration,
        breakDates: schedule.breakDates,
        manualWorkingDates: schedule.manualWorkingDates,
        segments: schedule.segments,
        progress: nextProgress,
        status: deriveTaskStatusFromProgress(nextProgress),
        constraintType: options?.pinStart ? "MSO" : task.constraintType,
        constraintDate: options?.pinStart ? new Date(schedule.startDate) : nextConstraintDate,
      };
    }

    const nextStartDate = addCalendarDays(task.startDate, deltaDays);
    return {
      ...task,
      startDate: nextStartDate,
      breakDates: shiftDateKeys(task.breakDates, deltaDays),
      manualWorkingDates: shiftDateKeys(task.manualWorkingDates, deltaDays),
      constraintType: options?.pinStart ? "MSO" : task.constraintType,
      constraintDate: options?.pinStart ? new Date(nextStartDate) : nextConstraintDate,
    };
  });
};
