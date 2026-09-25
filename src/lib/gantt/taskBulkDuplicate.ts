import type { Task, TaskAssignment, TaskSegment, WorkNorm } from "@/lib/types";
import { setNormTaskPlan } from "@/lib/schedule/taskWorkPlanning";

type DuplicateLeafTaskParams = {
  sourceTask: Task;
  tasks: Task[];
  assignments: TaskAssignment[];
  resourceIds: string[];
  workNorms?: WorkNorm[];
  createTaskId?: (resourceId: string, index: number) => string;
};

export type DuplicateLeafTaskResult = {
  clonedTasks: Task[];
  clonedAssignments: TaskAssignment[];
  tasksNext: Task[];
  assignmentsNext: TaskAssignment[];
};

const cloneDate = (value?: Date | null) => {
  if (value === undefined) return undefined;
  return value ? new Date(value) : null;
};

const cloneSegments = (segments?: TaskSegment[]) =>
  segments?.map((segment) => ({
    ...segment,
    startDate: new Date(segment.startDate),
    status: "todo" as const,
    remainingHours: undefined,
  }));

const dedupeResourceIds = (resourceIds: string[]) => {
  const seen = new Set<string>();
  return resourceIds.filter((resourceId) => {
    if (!resourceId || seen.has(resourceId)) {
      return false;
    }
    seen.add(resourceId);
    return true;
  });
};

const buildInsertedOrders = (sourceOrder: number, nextOrder: number | null, count: number) => {
  if (count <= 0) return [];

  if (nextOrder !== null && Number.isFinite(nextOrder) && nextOrder > sourceOrder) {
    const gap = nextOrder - sourceOrder;
    return Array.from({ length: count }, (_, index) => sourceOrder + (gap * (index + 1)) / (count + 1));
  }

  return Array.from({ length: count }, (_, index) => sourceOrder + index + 1);
};

const resolveNextSiblingOrder = (tasks: Task[], sourceTask: Task) => {
  const orderedSiblings = tasks
    .filter((task) => task.groupId === sourceTask.groupId && task.parentId === sourceTask.parentId)
    .slice()
    .sort((left, right) => {
      if (left.order !== right.order) return left.order - right.order;
      return left.id.localeCompare(right.id);
    });
  const sourceIndex = orderedSiblings.findIndex((task) => task.id === sourceTask.id);
  if (sourceIndex === -1) {
    return null;
  }
  const nextSibling = orderedSiblings[sourceIndex + 1] ?? null;
  return nextSibling ? nextSibling.order : null;
};

const buildClonedLeafTask = ({
  sourceTask,
  resourceId,
  order,
  taskId,
}: {
  sourceTask: Task;
  resourceId: string;
  order: number;
  taskId: string;
}): Task => ({
  id: taskId,
  name: sourceTask.name,
  startDate: new Date(sourceTask.startDate),
  duration: sourceTask.duration,
  dependencies: sourceTask.dependencies.map((dependency) => ({ ...dependency })),
  status: "todo",
  groupId: sourceTask.groupId,
  parentId: sourceTask.parentId,
  isParent: false,
  isMilestone: sourceTask.isMilestone,
  isCollapsed: false,
  level: sourceTask.level,
  order,
  taskTypeId: sourceTask.taskTypeId ?? null,
  workUnits: sourceTask.workUnits,
  work: sourceTask.work,
  planningHistory: undefined,
  workPlan: sourceTask.workPlan ? structuredClone(sourceTask.workPlan) : undefined,
  assignedResources: [resourceId],
  constraintType: sourceTask.constraintType,
  constraintDate: cloneDate(sourceTask.constraintDate),
  progress: 0,
  actualStart: null,
  actualFinish: null,
  breakDates: sourceTask.breakDates ? [...sourceTask.breakDates] : [],
  manualWorkingDates: sourceTask.manualWorkingDates ? [...sourceTask.manualWorkingDates] : [],
  segments: cloneSegments(sourceTask.segments),
  plannedDailyHours: sourceTask.plannedDailyHours ? { ...sourceTask.plannedDailyHours } : undefined,
});

export const duplicateLeafTaskForResources = ({
  sourceTask,
  tasks,
  assignments,
  resourceIds,
  workNorms = [],
  createTaskId,
}: DuplicateLeafTaskParams): DuplicateLeafTaskResult => {
  if (sourceTask.isParent) {
    throw new Error("Only leaf tasks can be duplicated.");
  }

  const sourceTaskIndex = tasks.findIndex((task) => task.id === sourceTask.id);
  if (sourceTaskIndex === -1) {
    throw new Error(`Source task "${sourceTask.id}" was not found in task snapshot.`);
  }

  const uniqueResourceIds = dedupeResourceIds(resourceIds);
  if (uniqueResourceIds.length === 0) {
    return {
      clonedTasks: [],
      clonedAssignments: [],
      tasksNext: [...tasks],
      assignmentsNext: [...assignments],
    };
  }

  const sourceAssignment = assignments.find((assignment) => assignment.taskId === sourceTask.id) ?? null;
  const nextSiblingOrder = resolveNextSiblingOrder(tasks, sourceTask);
  const clonedOrders = buildInsertedOrders(sourceTask.order, nextSiblingOrder, uniqueResourceIds.length);

  const norm = workNorms.find(candidate => candidate.taskTypeId === sourceTask.taskTypeId);
  const clonedTasks = uniqueResourceIds.map((resourceId, index) => {
    const cloned = buildClonedLeafTask({
      sourceTask,
      resourceId,
      order: clonedOrders[index] ?? sourceTask.order + index + 1,
      taskId: createTaskId ? createTaskId(resourceId, index) : `task-${Date.now()}-${index}-${resourceId}`,
    });
    return norm && !cloned.isMilestone && cloned.workPlan?.source !== "manual"
      ? setNormTaskPlan(cloned, norm) : cloned;
  });

  const clonedAssignments = clonedTasks.map((task, index) => ({
    taskId: task.id,
    resourceId: uniqueResourceIds[index]!,
    units: sourceAssignment?.units ?? 100,
    actualHours: 0,
    actualDaily: undefined,
  }));

  const tasksNext = [...tasks];
  tasksNext.splice(sourceTaskIndex + 1, 0, ...clonedTasks);

  return {
    clonedTasks,
    clonedAssignments,
    tasksNext,
    assignmentsNext: [...assignments, ...clonedAssignments],
  };
};
