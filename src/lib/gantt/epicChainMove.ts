import { moveTaskSchedule } from "@/lib/schedule/taskScheduleMove";
import workEstimate from "../../../backend/src/lib/taskWorkEstimate";
import { addCalendarDays } from "@/lib/schedule/dates";
import type { Task, TaskAssignment, WorkNorm } from "@/lib/types";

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
  options?: { pinStart?: boolean; assignments?: TaskAssignment[]; workNorms?: WorkNorm[] }
): Task[] => {
  if (deltaDays === 0 || taskIds.size === 0) return tasks;

  const actualByTask = new Map<string, number[]>();
  for (const assignment of options?.assignments ?? []) {
    const values = actualByTask.get(assignment.taskId) ?? [];
    values.push(Math.max(assignment.actualHours ?? 0, workEstimate.sumWorkHours(Object.values(assignment.actualDaily ?? {}))));
    actualByTask.set(assignment.taskId, values);
  }
  const norms = new Map((options?.workNorms ?? []).map(norm => [norm.taskTypeId, norm]));
  return tasks.map((task) => {
    if (!taskIds.has(task.id) || task.isParent || task.status === "done") return task;
    const moved = moveTaskSchedule(task, addCalendarDays(task.startDate, deltaDays), options?.assignments ? {
      actualHours: workEstimate.sumWorkHours(actualByTask.get(task.id) ?? []), norm: norms.get(task.taskTypeId ?? ""),
    } : undefined);
    if (moved === task) return task;
    return { ...moved,
      constraintType: options?.pinStart ? "MSO" : task.constraintType,
      constraintDate: options?.pinStart ? new Date(moved.startDate) : task.constraintDate
        ? addCalendarDays(new Date(task.constraintDate), deltaDays) : task.constraintDate,
    };
  });
};
