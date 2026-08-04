import { normalizeTaskAssignments } from "@/lib/assignments/normalizeAssignments";
import { collectEpicLeafTaskIds } from "@/lib/gantt/epicChainMove";
import type { Task, TaskAssignment } from "@/lib/types";

export type EpicAssigneeReplacementCategory = "replace" | "done" | "actual" | "conflict";

export type EpicAssigneeReplacementItem = {
  taskId: string;
  taskName: string;
  taskStatus: Task["status"];
  category: EpicAssigneeReplacementCategory;
  reason: string;
};

export type EpicAssigneeReplacementPreview = {
  epicId: string;
  sourceResourceId: string;
  targetResourceId: string;
  items: EpicAssigneeReplacementItem[];
  counts: {
    total: number;
    replace: number;
    skipped: number;
    conflict: number;
  };
  fingerprint: string;
};

type AssignedResourcesSnapshot = {
  taskId: string;
  hasAssignedResources: boolean;
  assignedResources?: string[];
};

export type EpicAssigneeReplacementUndoToken = {
  affectedTaskIds: string[];
  beforeAssignments: TaskAssignment[];
  beforeAssignedResources: AssignedResourcesSnapshot[];
  afterFingerprint: string;
};

export type EpicAssigneeReplacementApplyResult =
  | {
      status: "applied";
      preview: EpicAssigneeReplacementPreview;
      tasksNext: Task[];
      assignmentsNext: TaskAssignment[];
      undoToken: EpicAssigneeReplacementUndoToken;
    }
  | {
      status: "stale";
      preview: EpicAssigneeReplacementPreview;
    }
  | {
      status: "empty";
      preview: EpicAssigneeReplacementPreview;
    };

export type EpicAssigneeReplacementUndoResult =
  | { status: "undone"; tasksNext: Task[]; assignmentsNext: TaskAssignment[] }
  | { status: "stale" };

const cloneAssignment = (assignment: TaskAssignment): TaskAssignment => {
  const cloned = { ...assignment };
  if (assignment.actualDaily) cloned.actualDaily = { ...assignment.actualDaily };
  if (assignment.actualProvenance) {
    cloned.actualProvenance = Object.fromEntries(
      Object.entries(assignment.actualProvenance).map(([dateKey, refs]) => [
        dateKey,
        refs.map((ref) => ({ ...ref })),
      ]),
    );
  }
  return cloned;
};

const hasProtectedActual = (assignment: TaskAssignment) =>
  assignment.actualHours !== 0 ||
  Object.keys(assignment.actualDaily ?? {}).length > 0 ||
  Object.keys(assignment.actualProvenance ?? {}).length > 0;

const buildPreviewFingerprint = (
  epicId: string,
  sourceResourceId: string,
  targetResourceId: string,
  items: EpicAssigneeReplacementItem[],
  scopeAssignments: TaskAssignment[],
) => JSON.stringify({ epicId, sourceResourceId, targetResourceId, items, scopeAssignments });

const buildAssignmentKey = (taskId: string, resourceId: string) => `${taskId}::${resourceId}`;

const collectAssignmentCounts = (assignments: TaskAssignment[]) => {
  const result = new Map<string, number>();
  assignments.forEach((assignment) => {
    const key = buildAssignmentKey(assignment.taskId, assignment.resourceId);
    result.set(key, (result.get(key) ?? 0) + 1);
  });
  return result;
};

const collectAssignmentsByTaskId = (assignments: TaskAssignment[]) => {
  const result = new Map<string, TaskAssignment[]>();
  assignments.forEach((assignment) => {
    const taskAssignments = result.get(assignment.taskId) ?? [];
    taskAssignments.push(assignment);
    result.set(assignment.taskId, taskAssignments);
  });
  return result;
};

const buildAffectedSliceFingerprint = (
  taskIds: string[],
  tasks: Task[],
  assignments: TaskAssignment[],
) => {
  const affectedIds = new Set(taskIds);
  return JSON.stringify({
    assignments: assignments.filter((assignment) => affectedIds.has(assignment.taskId)),
    tasks: tasks
      .filter((task) => affectedIds.has(task.id))
      .map((task) => ({ taskId: task.id, assignedResources: task.assignedResources })),
  });
};

export const collectEpicAssigneeSourceResourceIds = (
  tasks: Task[],
  assignments: TaskAssignment[],
  epicId: string,
): string[] => {
  const leafIds = collectEpicLeafTaskIds(tasks, epicId);
  const seen = new Set<string>();
  const result: string[] = [];
  normalizeTaskAssignments(assignments).forEach((assignment) => {
    if (!leafIds.has(assignment.taskId) || seen.has(assignment.resourceId)) return;
    seen.add(assignment.resourceId);
    result.push(assignment.resourceId);
  });
  return result;
};

export const buildEpicAssigneeReplacementPreview = ({
  tasks,
  assignments,
  epicId,
  sourceResourceId,
  targetResourceId,
}: {
  tasks: Task[];
  assignments: TaskAssignment[];
  epicId: string;
  sourceResourceId: string;
  targetResourceId: string;
}): EpicAssigneeReplacementPreview => {
  const normalizedAssignments = normalizeTaskAssignments(assignments);
  const leafIds = collectEpicLeafTaskIds(tasks, epicId);
  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const assignmentsByTaskId = collectAssignmentsByTaskId(normalizedAssignments);
  const assignmentCounts = collectAssignmentCounts(assignments);
  const sourceAssignments = normalizedAssignments.filter(
    (assignment) => leafIds.has(assignment.taskId) && assignment.resourceId === sourceResourceId,
  );

  const items = sourceAssignments.flatMap<EpicAssigneeReplacementItem>((assignment) => {
    const task = taskById.get(assignment.taskId);
    if (!task) return [];
    if ((assignmentCounts.get(buildAssignmentKey(task.id, sourceResourceId)) ?? 0) > 1) {
      return [{ taskId: task.id, taskName: task.name, taskStatus: task.status, category: "conflict", reason: "Обнаружены дублирующиеся назначения; нужна ручная проверка" }];
    }
    if (task.status === "done") {
      return [{ taskId: task.id, taskName: task.name, taskStatus: task.status, category: "done", reason: "Задача завершена" }];
    }
    if (hasProtectedActual(assignment)) {
      return [{ taskId: task.id, taskName: task.name, taskStatus: task.status, category: "actual", reason: "Есть фактические данные или источник Time Doctor" }];
    }
    const hasTargetAssignment = (assignmentsByTaskId.get(task.id) ?? []).some(
      (candidate) => candidate.resourceId === targetResourceId,
    );
    if (sourceResourceId === targetResourceId || hasTargetAssignment) {
      return [{ taskId: task.id, taskName: task.name, taskStatus: task.status, category: "conflict", reason: "Новый сотрудник уже назначен" }];
    }
    return [{ taskId: task.id, taskName: task.name, taskStatus: task.status, category: "replace", reason: "Безопасное плановое назначение" }];
  });

  const replace = items.filter((item) => item.category === "replace").length;
  const conflict = items.filter((item) => item.category === "conflict").length;
  const preview: EpicAssigneeReplacementPreview = {
    epicId,
    sourceResourceId,
    targetResourceId,
    items,
    counts: {
      total: items.length,
      replace,
      skipped: items.length - replace - conflict,
      conflict,
    },
    fingerprint: "",
  };
  preview.fingerprint = buildPreviewFingerprint(
    epicId,
    sourceResourceId,
    targetResourceId,
    items,
    assignments.filter((assignment) => leafIds.has(assignment.taskId)),
  );
  return preview;
};

export const applyEpicAssigneeReplacement = ({
  preview,
  tasks,
  assignments,
}: {
  preview: EpicAssigneeReplacementPreview;
  tasks: Task[];
  assignments: TaskAssignment[];
}): EpicAssigneeReplacementApplyResult => {
  const currentPreview = buildEpicAssigneeReplacementPreview({
    tasks,
    assignments,
    epicId: preview.epicId,
    sourceResourceId: preview.sourceResourceId,
    targetResourceId: preview.targetResourceId,
  });
  if (currentPreview.fingerprint !== preview.fingerprint) return { status: "stale", preview: currentPreview };
  if (currentPreview.counts.replace === 0) return { status: "empty", preview: currentPreview };

  const affectedTaskIds = currentPreview.items
    .filter((item) => item.category === "replace")
    .map((item) => item.taskId);
  const affectedIds = new Set(affectedTaskIds);
  const beforeAssignments = assignments
    .filter((assignment) => affectedIds.has(assignment.taskId))
    .map(cloneAssignment);
  const beforeAssignedResources = tasks
    .filter((task) => affectedIds.has(task.id))
    .map((task) => ({
      taskId: task.id,
      hasAssignedResources: Object.prototype.hasOwnProperty.call(task, "assignedResources"),
      assignedResources: task.assignedResources ? [...task.assignedResources] : undefined,
    }));
  const assignmentsNext = assignments.map((assignment) =>
    affectedIds.has(assignment.taskId) && assignment.resourceId === preview.sourceResourceId
      ? { ...cloneAssignment(assignment), resourceId: preview.targetResourceId }
      : assignment,
  );
  const assignmentsNextByTaskId = collectAssignmentsByTaskId(assignmentsNext);
  const tasksNext = tasks.map((task) =>
    affectedIds.has(task.id)
      ? {
          ...task,
          assignedResources: Array.from(new Set(
            (assignmentsNextByTaskId.get(task.id) ?? []).map((assignment) => assignment.resourceId),
          )),
        }
      : task,
  );

  return {
    status: "applied",
    preview: currentPreview,
    tasksNext,
    assignmentsNext,
    undoToken: {
      affectedTaskIds,
      beforeAssignments,
      beforeAssignedResources,
      afterFingerprint: buildAffectedSliceFingerprint(affectedTaskIds, tasksNext, assignmentsNext),
    },
  };
};

export const undoEpicAssigneeReplacement = ({
  undoToken,
  tasks,
  assignments,
}: {
  undoToken: EpicAssigneeReplacementUndoToken;
  tasks: Task[];
  assignments: TaskAssignment[];
}): EpicAssigneeReplacementUndoResult => {
  if (buildAffectedSliceFingerprint(undoToken.affectedTaskIds, tasks, assignments) !== undoToken.afterFingerprint) {
    return { status: "stale" };
  }

  const affectedIds = new Set(undoToken.affectedTaskIds);
  const beforeAssignmentsByTaskId = collectAssignmentsByTaskId(
    undoToken.beforeAssignments.map(cloneAssignment),
  );
  const assignmentIndexByTaskId = new Map<string, number>();
  const assignmentsNext = assignments.map((assignment) => {
    if (!affectedIds.has(assignment.taskId)) return assignment;
    const index = assignmentIndexByTaskId.get(assignment.taskId) ?? 0;
    assignmentIndexByTaskId.set(assignment.taskId, index + 1);
    return beforeAssignmentsByTaskId.get(assignment.taskId)?.[index] ?? assignment;
  });
  const assignedResourcesByTaskId = new Map(
    undoToken.beforeAssignedResources.map((snapshot) => [snapshot.taskId, snapshot]),
  );
  const tasksNext = tasks.map((task) => {
    const snapshot = assignedResourcesByTaskId.get(task.id);
    if (!snapshot) return task;
    if (snapshot.hasAssignedResources) {
      return { ...task, assignedResources: snapshot.assignedResources ? [...snapshot.assignedResources] : undefined };
    }
    const taskWithoutAssignedResources = { ...task };
    delete taskWithoutAssignedResources.assignedResources;
    return taskWithoutAssignedResources;
  });

  return { status: "undone", tasksNext, assignmentsNext };
};
