import type {
  EpicTemplate,
  Resource,
  Task,
  TaskAssignment,
  TaskSegment,
  WorkNorm,
} from "@/lib/types";
import { setNormTaskPlan } from "@/lib/schedule/taskWorkPlanning";

export type EpicCreationMode = "template" | "duplicate";

export type EpicCreationTaskDraft = {
  key: string;
  sourceTaskId: string | null;
  parentKey: string | null;
  name: string;
  taskTypeId: string | null;
  workUnits?: number;
  resourceId: string | null;
  sourceResourceId: string | null;
  assignmentUnits: number;
  sourceTask: Task | null;
  sourceTaskFingerprint: string | null;
  sourceAssignmentsFingerprint: string | null;
};

export type EpicCreationDraft = {
  mode: EpicCreationMode;
  sourceEpicId: string | null;
  templateId: string | null;
  groupId: string;
  afterTaskId: string | null;
  lessonNumber: string;
  epicName: string;
  tasks: EpicCreationTaskDraft[];
  sourceEpicFingerprint: string | null;
};

export type EpicCreationResult = {
  epicId: string;
  createdTasks: Task[];
  createdAssignments: TaskAssignment[];
  tasksNext: Task[];
  assignmentsNext: TaskAssignment[];
};

type BuildTemplateDraftParams = {
  template: EpicTemplate;
  lessonNumber: string;
  groupId: string;
  afterTaskId: string | null;
  getDefaultResourceId: (taskTypeId: string | null) => string | null;
  getDefaultWorkUnits: (taskTypeId: string | null) => number | undefined;
};

type BuildDuplicateDraftParams = {
  sourceEpic: Task;
  tasks: Task[];
  assignments: TaskAssignment[];
  lessonNumber: string;
};

type MaterializeEpicCreationParams = {
  draft: EpicCreationDraft;
  tasks: Task[];
  assignments: TaskAssignment[];
  resources: Resource[];
  projectStartDate: Date;
  workNorms?: WorkNorm[];
  createId?: (kind: "epic" | "task" | "segment", sourceId: string | null, index: number) => string;
};

const LESSON_NUMBER_PATTERN = /^\s*\d+(?:\.\d+)+(?=\s|$)/;
const COMPLETE_LESSON_NUMBER_PATTERN = /^\d+(?:\.\d+)+$/;

const normalize = (value: string) => value.trim().replace(/\s+/g, " ");

export const normalizeLessonNumber = (value: string) => normalize(value);

export const deriveNextLessonNumber = (name: string) => {
  const match = normalize(name).match(LESSON_NUMBER_PATTERN)?.[0]?.trim();
  if (!match) return "";
  const parts = match.split(".");
  const last = Number(parts.at(-1));
  if (!Number.isSafeInteger(last)) return "";
  parts[parts.length - 1] = String(last + 1);
  return parts.join(".");
};

export const replaceLeadingLessonNumber = (name: string, lessonNumber: string) => {
  const normalizedName = normalize(name);
  const normalizedLessonNumber = normalizeLessonNumber(lessonNumber);
  if (!normalizedLessonNumber) return normalizedName;
  if (LESSON_NUMBER_PATTERN.test(normalizedName)) {
    return normalize(normalizedName.replace(LESSON_NUMBER_PATTERN, normalizedLessonNumber));
  }
  return normalize(`${normalizedLessonNumber} ${normalizedName}`);
};

const replaceDraftLessonNumber = (
  name: string,
  previousLessonNumber: string,
  lessonNumber: string,
) => {
  const normalizedPreviousLessonNumber = normalizeLessonNumber(previousLessonNumber);
  const normalizedLessonNumber = normalizeLessonNumber(lessonNumber);
  let description = normalize(name);

  if (
    normalizedPreviousLessonNumber &&
    (description === normalizedPreviousLessonNumber || description.startsWith(`${normalizedPreviousLessonNumber} `))
  ) {
    description = description.slice(normalizedPreviousLessonNumber.length).trim();
  } else if (LESSON_NUMBER_PATTERN.test(description)) {
    description = normalize(description.replace(LESSON_NUMBER_PATTERN, ""));
  }

  return normalizedLessonNumber
    ? normalize(`${normalizedLessonNumber} ${description}`)
    : description;
};

const cloneDate = (value?: Date | null) => {
  if (value === undefined) return undefined;
  return value ? new Date(value) : null;
};

const clonePlanSegments = (
  segments: TaskSegment[] | undefined,
  createId: MaterializeEpicCreationParams["createId"],
  sourceTaskId: string,
) =>
  segments?.map((segment, index) => ({
    ...segment,
    id: createId?.("segment", segment.id, index) ?? `segment-${Date.now()}-${sourceTaskId}-${index}`,
    startDate: new Date(segment.startDate),
    status: "todo" as const,
    remainingHours: undefined,
  }));

const collectDescendants = (sourceEpic: Task, tasks: Task[]) => {
  const result: Task[] = [];
  const appendChildren = (parentId: string) => {
    tasks
      .filter((task) => task.parentId === parentId)
      .slice()
      .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id))
      .forEach((task) => {
        result.push(task);
        appendChildren(task.id);
      });
  };
  appendChildren(sourceEpic.id);
  return result;
};

const resolvePrimaryAssignment = (task: Task, assignments: TaskAssignment[]) => {
  const taskAssignments = assignments.filter((assignment) => assignment.taskId === task.id);
  const preferredResourceId = task.assignedResources?.find((resourceId) =>
    taskAssignments.some((assignment) => assignment.resourceId === resourceId),
  );
  return (
    taskAssignments.find((assignment) => assignment.resourceId === preferredResourceId) ??
    taskAssignments[0] ??
    null
  );
};

const fingerprintTask = (task: Task) => JSON.stringify({
  id: task.id,
  name: task.name,
  groupId: task.groupId,
  parentId: task.parentId,
  isParent: task.isParent,
  level: task.level,
  order: task.order,
  dependencies: task.dependencies,
  taskTypeId: task.taskTypeId ?? null,
});

const fingerprintAssignments = (taskId: string, assignments: TaskAssignment[]) =>
  JSON.stringify(
    assignments
      .filter((assignment) => assignment.taskId === taskId)
      .slice()
      .sort((left, right) => left.resourceId.localeCompare(right.resourceId))
      .map((assignment) => ({ resourceId: assignment.resourceId, units: assignment.units })),
  );

export const buildTemplateEpicCreationDraft = ({
  template,
  lessonNumber,
  groupId,
  afterTaskId,
  getDefaultResourceId,
  getDefaultWorkUnits,
}: BuildTemplateDraftParams): EpicCreationDraft => {
  const normalizedLessonNumber = normalizeLessonNumber(lessonNumber);
  return {
    mode: "template",
    sourceEpicId: null,
    templateId: template.id,
    groupId,
    afterTaskId,
    lessonNumber: normalizedLessonNumber,
    epicName: replaceLeadingLessonNumber(template.name, normalizedLessonNumber),
    sourceEpicFingerprint: null,
    tasks: template.tasks.map((templateTask, index) => {
      const resourceId = getDefaultResourceId(templateTask.taskTypeId);
      return {
        key: templateTask.id || `template-task-${index}`,
        sourceTaskId: null,
        parentKey: null,
        name: replaceLeadingLessonNumber(templateTask.title, normalizedLessonNumber),
        taskTypeId: templateTask.taskTypeId,
        workUnits: getDefaultWorkUnits(templateTask.taskTypeId),
        resourceId,
        sourceResourceId: resourceId,
        assignmentUnits: 100,
        sourceTask: null,
        sourceTaskFingerprint: null,
        sourceAssignmentsFingerprint: null,
      };
    }),
  };
};

export const buildDuplicateEpicCreationDraft = ({
  sourceEpic,
  tasks,
  assignments,
  lessonNumber,
}: BuildDuplicateDraftParams): EpicCreationDraft => {
  if (!sourceEpic.isParent || sourceEpic.parentId !== null) {
    throw new Error("Дублировать можно только корневой эпик.");
  }
  const descendants = collectDescendants(sourceEpic, tasks);
  const normalizedLessonNumber = normalizeLessonNumber(lessonNumber) || deriveNextLessonNumber(sourceEpic.name);
  const descendantIds = new Set(descendants.map((task) => task.id));
  return {
    mode: "duplicate",
    sourceEpicId: sourceEpic.id,
    templateId: null,
    groupId: sourceEpic.groupId,
    afterTaskId: sourceEpic.id,
    lessonNumber: normalizedLessonNumber,
    epicName: replaceLeadingLessonNumber(sourceEpic.name, normalizedLessonNumber),
    sourceEpicFingerprint: fingerprintTask(sourceEpic),
    tasks: descendants.map((task) => {
      const assignment = task.isParent ? null : resolvePrimaryAssignment(task, assignments);
      const fallbackResourceId = task.isParent ? null : task.assignedResources?.[0] ?? null;
      const resourceId = assignment?.resourceId ?? fallbackResourceId;
      return {
        key: task.id,
        sourceTaskId: task.id,
        parentKey: task.parentId && descendantIds.has(task.parentId) ? task.parentId : null,
        name: replaceLeadingLessonNumber(task.name, normalizedLessonNumber),
        taskTypeId: task.taskTypeId ?? null,
        workUnits: task.workUnits,
        resourceId,
        sourceResourceId: resourceId,
        assignmentUnits: assignment?.units ?? 100,
        sourceTask: task,
        sourceTaskFingerprint: fingerprintTask(task),
        sourceAssignmentsFingerprint: fingerprintAssignments(task.id, assignments),
      };
    }),
  };
};

export const updateEpicCreationLessonNumber = (
  draft: EpicCreationDraft,
  lessonNumber: string,
): EpicCreationDraft => {
  const normalizedLessonNumber = normalizeLessonNumber(lessonNumber);
  return {
    ...draft,
    lessonNumber: normalizedLessonNumber,
    epicName: replaceDraftLessonNumber(draft.epicName, draft.lessonNumber, normalizedLessonNumber),
    tasks: draft.tasks.map((task) => ({
      ...task,
      name: replaceDraftLessonNumber(task.name, draft.lessonNumber, normalizedLessonNumber),
    })),
  };
};

export const updateEpicCreationTaskResource = (
  draft: EpicCreationDraft,
  key: string,
  resourceId: string | null,
): EpicCreationDraft => ({
  ...draft,
  tasks: draft.tasks.map((task) => (task.key === key ? { ...task, resourceId } : task)),
});

export const updateEpicCreationTaskName = (
  draft: EpicCreationDraft,
  key: string,
  name: string,
): EpicCreationDraft => ({
  ...draft,
  tasks: draft.tasks.map((task) => (task.key === key ? { ...task, name } : task)),
});

export const replaceEpicCreationResource = (
  draft: EpicCreationDraft,
  sourceResourceId: string | null,
  resourceId: string | null,
): EpicCreationDraft => ({
  ...draft,
  tasks: draft.tasks.map((task) =>
    !task.sourceTask?.isParent && task.sourceResourceId === sourceResourceId
      ? { ...task, resourceId }
      : task,
  ),
});

const resolveInsertedOrder = (tasks: Task[], groupId: string, afterTaskId: string | null) => {
  const siblings = tasks
    .filter((task) => task.groupId === groupId && task.parentId === null)
    .slice()
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));
  if (afterTaskId === null) return siblings[0] ? siblings[0].order - 1 : 0;
  const index = siblings.findIndex((task) => task.id === afterTaskId);
  if (index < 0) throw new Error("Позиция вставки устарела. Откройте создание эпика заново.");
  const current = siblings[index]!;
  const next = siblings[index + 1];
  return next ? (current.order + next.order) / 2 : current.order + 1;
};

const resolveInsertionIndex = (tasks: Task[], groupId: string, afterTaskId: string | null) => {
  if (afterTaskId === null) {
    const firstRootIndex = tasks.findIndex((task) => task.groupId === groupId && task.parentId === null);
    if (firstRootIndex >= 0) return firstRootIndex;
    const groupIndexes = tasks.flatMap((task, index) => task.groupId === groupId ? [index] : []);
    return groupIndexes.length > 0 ? Math.max(...groupIndexes) + 1 : tasks.length;
  }
  const descendants = new Set<string>();
  const visit = (parentId: string) => {
    tasks.filter((task) => task.parentId === parentId).forEach((task) => {
      descendants.add(task.id);
      visit(task.id);
    });
  };
  descendants.add(afterTaskId);
  visit(afterTaskId);
  let insertionIndex = -1;
  tasks.forEach((task, index) => {
    if (descendants.has(task.id)) insertionIndex = Math.max(insertionIndex, index);
  });
  if (insertionIndex < 0) throw new Error("Позиция вставки устарела. Откройте создание эпика заново.");
  return insertionIndex + 1;
};

const defaultCreateId: NonNullable<MaterializeEpicCreationParams["createId"]> = (kind, sourceId, index) =>
  `${kind}-${Date.now()}-${index}-${sourceId ?? "new"}`;

export const materializeEpicCreation = ({
  draft,
  tasks,
  assignments,
  resources,
  projectStartDate,
  workNorms = [],
  createId = defaultCreateId,
}: MaterializeEpicCreationParams): EpicCreationResult => {
  if (!draft.lessonNumber) throw new Error("Введите номер урока.");
  if (!COMPLETE_LESSON_NUMBER_PATTERN.test(draft.lessonNumber)) {
    throw new Error("Введите полный номер урока в формате 4.1.5.");
  }
  if (!draft.epicName) throw new Error("Название эпика не может быть пустым.");
  if (draft.tasks.length === 0) throw new Error("В эпике нет задач для создания.");

  if (draft.mode === "duplicate") {
    const source = tasks.find((task) => task.id === draft.sourceEpicId);
    if (!source?.isParent) throw new Error("Исходный эпик изменён или удалён. Откройте его заново.");
    if (fingerprintTask(source) !== draft.sourceEpicFingerprint) {
      throw new Error("Исходный эпик изменился. Откройте дублирование заново.");
    }
    const currentDescendantIds = new Set(collectDescendants(source, tasks).map((task) => task.id));
    if (
      currentDescendantIds.size !== draft.tasks.length ||
      draft.tasks.some((task) => !task.sourceTaskId || !currentDescendantIds.has(task.sourceTaskId))
    ) {
      throw new Error("Состав исходного эпика изменился. Откройте дублирование заново.");
    }
    for (const taskDraft of draft.tasks) {
      const currentTask = tasks.find((task) => task.id === taskDraft.sourceTaskId);
      if (!currentTask || fingerprintTask(currentTask) !== taskDraft.sourceTaskFingerprint) {
        throw new Error("Исходный эпик изменился. Откройте дублирование заново.");
      }
      if (fingerprintAssignments(currentTask.id, assignments) !== taskDraft.sourceAssignmentsFingerprint) {
        throw new Error("Назначения исходного эпика изменились. Откройте дублирование заново.");
      }
    }
  }

  const activeResourceIds = new Set(resources.filter((resource) => resource.isActive).map((resource) => resource.id));
  const invalidResourceTask = draft.tasks.find(
    (task) => !task.sourceTask?.isParent && task.resourceId && !activeResourceIds.has(task.resourceId),
  );
  if (invalidResourceTask) {
    throw new Error(`Для задачи «${invalidResourceTask.name}» выберите активного исполнителя или «Без исполнителя».`);
  }

  const rootOrder = resolveInsertedOrder(tasks, draft.groupId, draft.afterTaskId);
  const epicId = createId("epic", draft.sourceEpicId, 0);
  const idByKey = new Map(draft.tasks.map((task, index) => [task.key, createId("task", task.sourceTaskId, index)]));
  const newTaskIds = new Set([epicId, ...idByKey.values()]);
  if (tasks.some((task) => newTaskIds.has(task.id)) || newTaskIds.size !== draft.tasks.length + 1) {
    throw new Error("Не удалось создать уникальные идентификаторы задач.");
  }

  const epicSource = draft.mode === "duplicate" ? tasks.find((task) => task.id === draft.sourceEpicId) ?? null : null;
  const currentTasksById = new Map(tasks.map((task) => [task.id, task]));
  const epicTask: Task = epicSource
    ? {
        ...epicSource,
        id: epicId,
        name: draft.epicName,
        startDate: new Date(epicSource.startDate),
        dependencies: epicSource.dependencies.map((dependency) => ({
          ...dependency,
          predecessorId: idByKey.get(dependency.predecessorId) ?? dependency.predecessorId,
        })),
        status: "todo",
        parentId: null,
        isCollapsed: false,
        order: rootOrder,
        assignedResources: [],
        constraintDate: cloneDate(epicSource.constraintDate),
        progress: 0,
        actualStart: null,
        actualFinish: null,
        breakDates: epicSource.breakDates ? [...epicSource.breakDates] : [],
        manualWorkingDates: epicSource.manualWorkingDates ? [...epicSource.manualWorkingDates] : [],
        segments: clonePlanSegments(epicSource.segments, createId, epicSource.id),
        plannedDailyHours: epicSource.plannedDailyHours ? { ...epicSource.plannedDailyHours } : undefined,
      }
    : {
        id: epicId,
        name: draft.epicName,
        startDate: new Date(projectStartDate),
        duration: 1,
        dependencies: [],
        status: "todo",
        groupId: draft.groupId,
        parentId: null,
        isParent: true,
        isMilestone: false,
        isCollapsed: false,
        level: 0,
        order: rootOrder,
        taskTypeId: null,
        assignedResources: [],
        constraintType: "ASAP",
        constraintDate: null,
        progress: 0,
        actualStart: null,
        actualFinish: null,
        breakDates: [],
      };

  let previousTemplateTaskId: string | null = null;
  const createdChildren = draft.tasks.map((taskDraft, index): Task => {
    const source = taskDraft.sourceTaskId ? currentTasksById.get(taskDraft.sourceTaskId) ?? null : null;
    const id = idByKey.get(taskDraft.key)!;
    const parentId = taskDraft.parentKey ? idByKey.get(taskDraft.parentKey) ?? epicId : epicId;
    const dependencies = source
      ? source.dependencies.map((dependency) => ({
          ...dependency,
          predecessorId: idByKey.get(dependency.predecessorId) ?? dependency.predecessorId,
        }))
      : previousTemplateTaskId
        ? [{ predecessorId: previousTemplateTaskId, type: "FS" as const, lag: 0 }]
        : [];
    const created: Task = source
      ? {
          ...source,
          id,
          name: taskDraft.name,
          startDate: new Date(source.startDate),
          dependencies,
          status: "todo",
          parentId,
          isCollapsed: false,
          assignedResources: source.isParent || !taskDraft.resourceId ? [] : [taskDraft.resourceId],
          constraintDate: cloneDate(source.constraintDate),
          progress: 0,
          remainingHours: undefined,
          remainingUnits: undefined,
          actualStart: null,
          actualFinish: null,
          breakDates: source.breakDates ? [...source.breakDates] : [],
          manualWorkingDates: source.manualWorkingDates ? [...source.manualWorkingDates] : [],
          segments: clonePlanSegments(source.segments, createId, source.id),
          plannedDailyHours: source.plannedDailyHours ? { ...source.plannedDailyHours } : undefined,
        }
      : {
          id,
          name: taskDraft.name,
          startDate: new Date(projectStartDate),
          duration: 1,
          dependencies,
          status: "todo",
          groupId: draft.groupId,
          parentId,
          isParent: false,
          isMilestone: false,
          isCollapsed: false,
          level: 1,
          order: index,
          taskTypeId: taskDraft.taskTypeId,
          workUnits: taskDraft.workUnits,
          assignedResources: taskDraft.resourceId ? [taskDraft.resourceId] : [],
          constraintType: "ASAP",
          constraintDate: null,
          progress: 0,
          actualStart: null,
          actualFinish: null,
          breakDates: [],
        };
    previousTemplateTaskId = id;
    const norm = workNorms.find(norm => norm.taskTypeId === created.taskTypeId);
    return norm && source?.workPlan?.source !== "manual" ? setNormTaskPlan(created, norm) : created;
  });

  const createdTasks = [epicTask, ...createdChildren];
  const createdAssignments = draft.tasks.flatMap((taskDraft) => {
    if (taskDraft.sourceTask?.isParent || !taskDraft.resourceId) return [];
    return [{
      taskId: idByKey.get(taskDraft.key)!,
      resourceId: taskDraft.resourceId,
      units: taskDraft.assignmentUnits,
      actualHours: 0,
      actualDaily: undefined,
      actualProvenance: undefined,
    } satisfies TaskAssignment];
  });
  const insertionIndex = resolveInsertionIndex(tasks, draft.groupId, draft.afterTaskId);
  const tasksNext = [...tasks];
  tasksNext.splice(insertionIndex, 0, ...createdTasks);

  return {
    epicId,
    createdTasks,
    createdAssignments,
    tasksNext,
    assignmentsNext: [...assignments, ...createdAssignments],
  };
};
