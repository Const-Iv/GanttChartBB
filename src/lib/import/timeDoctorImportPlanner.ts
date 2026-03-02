import { HIGH_CONFIDENCE_MATCH_SCORE, SIMILAR_MATCH_SCORE, matchPersonNames } from "@/lib/nameMatch";
import type { Group, Resource, Task, TaskAssignment } from "@/lib/types";

export type TimeDoctorCollisionPolicy = "sum" | "replace";

export type TimeDoctorSkipKind =
  | "incomplete-row"
  | "other-project"
  | "invalid-date"
  | "invalid-time"
  | "similar"
  | "duplicate"
  | "conflict";

export type TimeDoctorImportStep = "tasks" | "staff" | "resolve";

export type TimeDoctorResourceMatchCandidate = {
  id: string;
  label: string;
  kind: "exact" | "similar";
};

export type TimeDoctorImportNewResource = {
  id: string;
  sourceName: string;
  firstName: string;
  lastName: string;
  nickname: string;
  hourlyRate: number;
  maxUnits: number;
  roleId: string | null;
  color: string;
  matchedResourceId: string | null;
  matchCandidates: TimeDoctorResourceMatchCandidate[];
  nicknameAction: "update" | "keep";
};

export type TimeDoctorTaskMatchCandidate = {
  id: string;
  taskName: string;
  groupName: string;
  label: string;
  kind: "exact" | "similar" | "manual";
  score: number;
};

export type TimeDoctorImportBlockedItem = {
  id: string;
  taskName: string;
  resourceName: string;
  date: string;
  hours: string;
  reason: string;
  skipKind: TimeDoctorSkipKind;
};

export type TimeDoctorImportDecisionItem = {
  id: string;
  taskName: string;
  resourceId: string;
  resourceName: string;
  incomingDaily: Record<string, number>;
  dateKeys: string[];
  totalHours: number;
  selectedTargetTaskId: string | null;
  targetCandidates: TimeDoctorTaskMatchCandidate[];
  include: boolean;
  canOverride: boolean;
  autoSkipKind: TimeDoctorSkipKind | null;
  autoSkipReason: string | null;
  collisionPolicy: TimeDoctorCollisionPolicy | null;
  groupNameHint: string;
};

export type TimeDoctorCompletedResolution = "reopen" | "create-followup" | "keep-done";

export type TimeDoctorCompletedConflict = {
  key: string;
  taskId: string;
  taskName: string;
  resourceId: string;
  resourceName: string;
  groupName: string;
  dateKeys: string[];
  totalHours: number;
  addedDaily: Record<string, number>;
  mergedDaily: Record<string, number>;
  resolution: TimeDoctorCompletedResolution;
};

export type TimeDoctorImportPreview = {
  fileName: string;
  decisions: TimeDoctorImportDecisionItem[];
  blocked: TimeDoctorImportBlockedItem[];
  newResources: TimeDoctorImportNewResource[];
  tasksSnapshot: Task[];
  assignmentsSnapshot: TaskAssignment[];
  groupsSnapshot: Group[];
};

export type TimeDoctorDecisionAssessment = {
  targetTask: Task | null;
  targetAssignment: TaskAssignment | null;
  targetGroupName: string;
  duplicateDateKeys: string[];
  conflictDateKeys: string[];
  newDateKeys: string[];
  mergedDaily: Record<string, number>;
  appliedDaily: Record<string, number>;
  requiresCollisionPolicy: boolean;
  hasBlockingCollisionPolicy: boolean;
};

export type TimeDoctorDecisionHeuristic = {
  suggestedInclude: boolean;
  canOverride: boolean;
  skipKind: TimeDoctorSkipKind | null;
  skipReason: string | null;
};

type ResolveResourceId = (resourceId: string) => string;

type BuildPreviewParams = {
  csvText: string;
  fileName: string;
  tasks: Task[];
  assignments: TaskAssignment[];
  groups: Group[];
  resources: Resource[];
  timeDoctorProjectName: string;
  importGroupLabel: string;
  getMappedGroupName: (taskName: string) => string | null;
};

type MutableGroupedRow = {
  taskName: string;
  resourceId: string;
  resourceName: string;
  daily: Map<string, number>;
};

type RowTargetEvaluation = {
  targetTask: Task | null;
  targetAssignment: TaskAssignment | null;
  targetGroupName: string;
  duplicateDateKeys: string[];
  conflictDateKeys: string[];
  newDateKeys: string[];
  mergedDaily: Record<string, number>;
  appliedDaily: Record<string, number>;
};

const normalizeTextValue = (value: string) => value.trim().replace(/\s+/g, " ");
const normalizeLookupKey = (value: string) => normalizeTextValue(value).toLowerCase();

const roundHoursValue = (value: number, precision = 4) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

const formatDateKey = (value: Date) => {
  const year = String(value.getFullYear()).padStart(4, "0");
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseTimeDoctorDate = (value: string): Date | null => {
  const raw = normalizeTextValue(value);
  const parts = raw.split(/[./-]/).filter(Boolean);
  if (parts.length !== 3) return null;
  const [firstPart, secondPart, thirdPart] = parts;
  const first = Number(firstPart);
  const second = Number(secondPart);
  const third = Number(thirdPart);
  if (!first || !second || !third || [first, second, third].some(part => Number.isNaN(part))) return null;

  let year: number;
  let month: number;
  let day: number;
  const isYearFirst = firstPart.length === 4 || first > 31;

  if (isYearFirst) {
    year = first;
    month = second;
    day = third;
  } else {
    year = third < 100 ? 2000 + third : third;
    if (first > 12 && second <= 12) {
      day = first;
      month = second;
    } else if (second > 12 && first <= 12) {
      month = first;
      day = second;
    } else if (raw.includes("/")) {
      month = first;
      day = second;
    } else {
      day = first;
      month = second;
    }
  }

  const date = new Date(year, month - 1, day);
  const isValidDate =
    !Number.isNaN(date.getTime()) &&
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day;
  if (!isValidDate) return null;
  return date;
};

const parseTimeDoctorDuration = (value: string): number | null => {
  const raw = normalizeTextValue(value);
  const parts = raw.split(":").map(Number);
  if (parts.length < 2 || parts.some(part => Number.isNaN(part))) return null;
  const [hours, minutes, seconds = 0] = parts;
  if (hours < 0 || minutes < 0 || seconds < 0) return null;
  const total = hours + minutes / 60 + seconds / 3600;
  if (total <= 0) return null;
  const rounded = roundHoursValue(total, 4);
  return rounded > 0 ? rounded : null;
};

const detectCsvDelimiter = (line: string) => {
  const counts = [
    { char: ";", count: (line.match(/;/g) || []).length },
    { char: ",", count: (line.match(/,/g) || []).length },
    { char: "\t", count: (line.match(/\t/g) || []).length },
  ];
  return counts.sort((a, b) => b.count - a.count)[0].char;
};

const parseCsvLine = (line: string, delimiter: string) => {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
};

const parseCsvText = (text: string) => {
  const cleanedText = text.replace(/\uFEFF/g, "");
  const rawLines = cleanedText.split(/\r?\n/);
  const lines: string[] = [];
  let currentLine = "";
  let inQuotes = false;

  rawLines.forEach(rawLine => {
    if (currentLine.length > 0) {
      currentLine += "\n";
    }
    currentLine += rawLine;

    for (let i = 0; i < rawLine.length; i += 1) {
      const char = rawLine[i];
      if (char !== '"') continue;
      if (inQuotes && rawLine[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    }

    if (!inQuotes) {
      if (currentLine.trim().length > 0) {
        lines.push(currentLine);
      }
      currentLine = "";
    }
  });

  if (currentLine.trim().length > 0) {
    lines.push(currentLine);
  }
  if (lines.length === 0) return [];

  const delimiter = detectCsvDelimiter(lines[0]);
  return lines.map(line => parseCsvLine(line, delimiter));
};

const getResourceNameCandidates = (resource: Resource) => {
  const fullName = `${resource.firstName} ${resource.lastName}`.trim();
  const nickname = (resource.nickname || "").trim();
  const names = [fullName];
  if (nickname) names.push(nickname);
  return names;
};

const getBestResourceMatch = (sourceName: string, resource: Resource) => {
  let bestScore = 0;
  let isExact = false;
  getResourceNameCandidates(resource).forEach(candidate => {
    const result = matchPersonNames(sourceName, candidate);
    if (result.isExact) isExact = true;
    if (result.score > bestScore) bestScore = result.score;
  });
  return { score: bestScore, isExact };
};

const buildAssignmentMap = (assignments: TaskAssignment[]) => {
  const map = new Map<string, TaskAssignment>();
  assignments.forEach(assignment => {
    map.set(`${assignment.taskId}|${assignment.resourceId}`, {
      ...assignment,
      actualDaily: assignment.actualDaily ? { ...assignment.actualDaily } : undefined,
    });
  });
  return map;
};

const cloneTasks = (tasks: Task[]) =>
  tasks.map(task => ({
    ...task,
    dependencies: task.dependencies.map(dep => ({ ...dep })),
    assignedResources: [...(task.assignedResources || [])],
    breakDates: task.breakDates ? [...task.breakDates] : undefined,
    manualWorkingDates: task.manualWorkingDates ? [...task.manualWorkingDates] : undefined,
    segments: task.segments
      ? task.segments.map(segment => ({
          ...segment,
          startDate: new Date(segment.startDate),
        }))
      : undefined,
  }));

const cloneAssignments = (assignments: TaskAssignment[]) =>
  assignments.map(assignment => ({
    ...assignment,
    actualDaily: assignment.actualDaily ? { ...assignment.actualDaily } : undefined,
  }));

const buildResourceTaskMap = (tasks: Task[], assignments: TaskAssignment[]) => {
  const tasksById = new Map(tasks.map(task => [task.id, task]));
  const taskIdsByResource = new Map<string, Set<string>>();

  const register = (resourceId: string, taskId: string) => {
    if (!taskIdsByResource.has(resourceId)) {
      taskIdsByResource.set(resourceId, new Set<string>());
    }
    taskIdsByResource.get(resourceId)!.add(taskId);
  };

  assignments.forEach(assignment => {
    const task = tasksById.get(assignment.taskId);
    if (!task || task.isParent) return;
    register(assignment.resourceId, task.id);
  });

  tasks.forEach(task => {
    if (task.isParent) return;
    (task.assignedResources || []).forEach(resourceId => register(resourceId, task.id));
  });

  return taskIdsByResource;
};

const buildTaskMatchCandidatesForResource = ({
  taskName,
  resourceId,
  tasks,
  assignments,
  groups,
}: {
  taskName: string;
  resourceId: string;
  tasks: Task[];
  assignments: TaskAssignment[];
  groups: Group[];
}): TimeDoctorTaskMatchCandidate[] => {
  const tasksById = new Map(tasks.map(task => [task.id, task]));
  const groupsById = new Map(groups.map(group => [group.id, group]));
  const taskIdsByResource = buildResourceTaskMap(tasks, assignments);
  const resourceTaskIds = Array.from(taskIdsByResource.get(resourceId) || []);
  const resourceTasks: Task[] = [];
  resourceTaskIds.forEach(taskId => {
    const task = tasksById.get(taskId);
    if (!task || task.isParent) return;
    resourceTasks.push(task);
  });

  const normalizedSourceTask = normalizeLookupKey(taskName);
  const candidates = resourceTasks
    .map(task => {
      const normalizedTask = normalizeLookupKey(task.name);
      const groupName = groupsById.get(task.groupId)?.name || "—";
      if (normalizedSourceTask && normalizedSourceTask === normalizedTask) {
        return {
          id: task.id,
          taskName: task.name,
          groupName,
          label: `${task.name} • ${groupName}`,
          kind: "exact" as const,
          score: 1,
        };
      }

      const match = matchPersonNames(taskName, task.name);
      if (match.score >= SIMILAR_MATCH_SCORE) {
        return {
          id: task.id,
          taskName: task.name,
          groupName,
          label: `${task.name} • ${groupName}`,
          kind: "similar" as const,
          score: match.score,
        };
      }

      return {
        id: task.id,
        taskName: task.name,
        groupName,
        label: `${task.name} • ${groupName}`,
        kind: "manual" as const,
        score: match.score,
      };
    })
    .sort((a, b) => {
      const kindOrder = { exact: 0, similar: 1, manual: 2 } as const;
      if (kindOrder[a.kind] !== kindOrder[b.kind]) {
        return kindOrder[a.kind] - kindOrder[b.kind];
      }
      if (b.score !== a.score) return b.score - a.score;
      return a.taskName.localeCompare(b.taskName, "ru");
    });

  return candidates;
};

const pickAutoTargetTaskId = (candidates: TimeDoctorTaskMatchCandidate[]): string | null => {
  const exactCandidates = candidates.filter(candidate => candidate.kind === "exact");
  const highConfidenceSimilar = candidates.filter(
    candidate => candidate.kind === "similar" && candidate.score >= HIGH_CONFIDENCE_MATCH_SCORE
  );
  if (exactCandidates.length === 1) return exactCandidates[0].id;
  if (exactCandidates.length === 0 && highConfidenceSimilar.length === 1) return highConfidenceSimilar[0].id;
  return null;
};

const buildTargetEvaluation = (
  decision: TimeDoctorImportDecisionItem,
  tasksById: Map<string, Task>,
  groupsById: Map<string, Group>,
  assignmentByKey: Map<string, TaskAssignment>
): RowTargetEvaluation => {
  const targetTask = decision.selectedTargetTaskId ? tasksById.get(decision.selectedTargetTaskId) || null : null;
  const targetAssignment = targetTask
    ? assignmentByKey.get(`${targetTask.id}|${decision.resourceId}`) || null
    : null;

  const targetGroupName = targetTask
    ? groupsById.get(targetTask.groupId)?.name || "—"
    : decision.groupNameHint;

  if (!targetTask) {
    const mergedDaily = { ...decision.incomingDaily };
    const dateKeys = Object.keys(mergedDaily).sort();
    return {
      targetTask: null,
      targetAssignment: null,
      targetGroupName,
      duplicateDateKeys: [],
      conflictDateKeys: [],
      newDateKeys: dateKeys,
      mergedDaily,
      appliedDaily: mergedDaily,
    };
  }

  const existingDaily = targetAssignment?.actualDaily ? { ...targetAssignment.actualDaily } : {};
  const duplicateDateKeys: string[] = [];
  const conflictDateKeys: string[] = [];
  const newDateKeys: string[] = [];

  decision.dateKeys.forEach(dateKey => {
    const incoming = decision.incomingDaily[dateKey] || 0;
    if (Object.prototype.hasOwnProperty.call(existingDaily, dateKey)) {
      const existing = existingDaily[dateKey] || 0;
      if (Math.abs(existing - incoming) < 0.01) {
        duplicateDateKeys.push(dateKey);
      } else {
        conflictDateKeys.push(dateKey);
      }
      return;
    }
    newDateKeys.push(dateKey);
  });

  const mergedDaily: Record<string, number> = { ...existingDaily };

  newDateKeys.forEach(dateKey => {
    mergedDaily[dateKey] = decision.incomingDaily[dateKey] || 0;
  });

  conflictDateKeys.forEach(dateKey => {
    const existing = existingDaily[dateKey] || 0;
    const incoming = decision.incomingDaily[dateKey] || 0;
    if (decision.collisionPolicy === "sum") {
      mergedDaily[dateKey] = roundHoursValue(existing + incoming, 4);
      return;
    }
    if (decision.collisionPolicy === "replace") {
      mergedDaily[dateKey] = incoming;
    }
  });

  const appliedDaily: Record<string, number> = {};
  Object.keys(mergedDaily)
    .sort()
    .forEach(dateKey => {
      const existing = existingDaily[dateKey];
      const nextValue = mergedDaily[dateKey];
      if (existing === undefined || Math.abs(existing - nextValue) >= 0.01) {
        appliedDaily[dateKey] = nextValue;
      }
    });

  return {
    targetTask,
    targetAssignment,
    targetGroupName,
    duplicateDateKeys,
    conflictDateKeys,
    newDateKeys,
    mergedDaily,
    appliedDaily,
  };
};

export const assessTimeDoctorDecision = (
  decision: TimeDoctorImportDecisionItem,
  preview: Pick<TimeDoctorImportPreview, "tasksSnapshot" | "assignmentsSnapshot" | "groupsSnapshot">
): TimeDoctorDecisionAssessment => {
  const tasksById = new Map(preview.tasksSnapshot.map(task => [task.id, task]));
  const groupsById = new Map(preview.groupsSnapshot.map(group => [group.id, group]));
  const assignmentByKey = buildAssignmentMap(preview.assignmentsSnapshot);

  const base = buildTargetEvaluation(decision, tasksById, groupsById, assignmentByKey);
  const requiresCollisionPolicy =
    decision.include &&
    base.targetTask !== null &&
    base.conflictDateKeys.length > 0;

  return {
    ...base,
    requiresCollisionPolicy,
    hasBlockingCollisionPolicy: requiresCollisionPolicy && !decision.collisionPolicy,
  };
};

export const recomputeTimeDoctorDecisionForResource = ({
  decision,
  effectiveResourceId,
  preview,
  preserveInclude = true,
}: {
  decision: TimeDoctorImportDecisionItem;
  effectiveResourceId: string;
  preview: Pick<TimeDoctorImportPreview, "tasksSnapshot" | "assignmentsSnapshot" | "groupsSnapshot">;
  preserveInclude?: boolean;
}): TimeDoctorImportDecisionItem => {
  const targetCandidates = buildTaskMatchCandidatesForResource({
    taskName: decision.taskName,
    resourceId: effectiveResourceId,
    tasks: preview.tasksSnapshot,
    assignments: preview.assignmentsSnapshot,
    groups: preview.groupsSnapshot,
  });
  const selectedTargetInScope =
    decision.selectedTargetTaskId && targetCandidates.some(candidate => candidate.id === decision.selectedTargetTaskId);
  const nextSelectedTargetTaskId = selectedTargetInScope
    ? decision.selectedTargetTaskId
    : pickAutoTargetTaskId(targetCandidates);

  const tasksById = new Map(preview.tasksSnapshot.map(task => [task.id, task]));
  const groupsById = new Map(preview.groupsSnapshot.map(group => [group.id, group]));
  const nextGroupNameHint = nextSelectedTargetTaskId
    ? groupsById.get(tasksById.get(nextSelectedTargetTaskId)?.groupId || "")?.name || decision.groupNameHint
    : decision.groupNameHint;
  const selectedTargetChanged = nextSelectedTargetTaskId !== decision.selectedTargetTaskId;

  const nextDecisionBase: TimeDoctorImportDecisionItem = {
    ...decision,
    targetCandidates,
    selectedTargetTaskId: nextSelectedTargetTaskId,
    collisionPolicy: selectedTargetChanged ? null : decision.collisionPolicy,
    groupNameHint: nextGroupNameHint,
  };
  const assessment = assessTimeDoctorDecision(
    {
      ...nextDecisionBase,
      resourceId: effectiveResourceId,
    },
    preview
  );
  const heuristic = deriveTimeDoctorDecisionHeuristic(nextDecisionBase, assessment);

  return {
    ...nextDecisionBase,
    include: preserveInclude ? decision.include : heuristic.suggestedInclude,
    canOverride: heuristic.canOverride,
    autoSkipKind: heuristic.skipKind,
    autoSkipReason: heuristic.skipReason,
  };
};

export const buildTimeDoctorDecisionAssessments = ({
  preview,
  resolveResourceId,
}: {
  preview: TimeDoctorImportPreview;
  resolveResourceId?: ResolveResourceId;
}): Map<string, TimeDoctorDecisionAssessment> => {
  const tasksById = new Map(preview.tasksSnapshot.map(task => [task.id, task]));
  const groupsById = new Map(preview.groupsSnapshot.map(group => [group.id, group]));
  const assignmentByKey = buildAssignmentMap(preview.assignmentsSnapshot);
  const map = new Map<string, TimeDoctorDecisionAssessment>();

  preview.decisions.forEach(decision => {
    const effectiveResourceId = resolveResourceId ? resolveResourceId(decision.resourceId) : decision.resourceId;
    const effectiveDecision =
      effectiveResourceId === decision.resourceId
        ? decision
        : {
            ...decision,
            resourceId: effectiveResourceId,
          };
    const base = buildTargetEvaluation(effectiveDecision, tasksById, groupsById, assignmentByKey);
    const requiresCollisionPolicy =
      effectiveDecision.include &&
      base.targetTask !== null &&
      base.conflictDateKeys.length > 0;
    const assessment: TimeDoctorDecisionAssessment = {
      ...base,
      requiresCollisionPolicy,
      hasBlockingCollisionPolicy: requiresCollisionPolicy && !effectiveDecision.collisionPolicy,
    };

    map.set(decision.id, assessment);

    if (!effectiveDecision.include) return;
    if (assessment.hasBlockingCollisionPolicy) return;
    if (!assessment.targetTask) return;
    if (assessment.targetTask.status === "done") return;

    assignmentByKey.set(`${assessment.targetTask.id}|${effectiveResourceId}`, {
      taskId: assessment.targetTask.id,
      resourceId: effectiveResourceId,
      units: assessment.targetAssignment?.units ?? 100,
      actualHours: roundHoursValue(
        Object.values(assessment.mergedDaily).reduce((sum, value) => sum + value, 0),
        4
      ),
      actualDaily: { ...assessment.mergedDaily },
    });
  });

  return map;
};

export const deriveTimeDoctorDecisionHeuristic = (
  decision: TimeDoctorImportDecisionItem,
  assessment: Pick<TimeDoctorDecisionAssessment, "duplicateDateKeys" | "conflictDateKeys" | "newDateKeys">
): TimeDoctorDecisionHeuristic => {
  if (decision.selectedTargetTaskId === null) {
    const hasSimilarCandidates = decision.targetCandidates.some(candidate => candidate.kind === "similar");
    if (hasSimilarCandidates) {
      return {
        suggestedInclude: false,
        canOverride: true,
        skipKind: "similar",
        skipReason: "Похожее название: выберите задачу для склейки или создайте новую.",
      };
    }
    return {
      suggestedInclude: true,
      canOverride: true,
      skipKind: null,
      skipReason: null,
    };
  }

  if (
    assessment.newDateKeys.length === 0 &&
    assessment.conflictDateKeys.length === 0 &&
    assessment.duplicateDateKeys.length > 0
  ) {
    return {
      suggestedInclude: false,
      canOverride: true,
      skipKind: "duplicate",
      skipReason: "Дубликат: за эти даты уже есть такие же значения.",
    };
  }

  if (assessment.newDateKeys.length === 0 && assessment.conflictDateKeys.length > 0) {
    return {
      suggestedInclude: false,
      canOverride: true,
      skipKind: "conflict",
      skipReason: "Конфликт: за эти даты уже есть другие значения времени.",
    };
  }

  return {
    suggestedInclude: true,
    canOverride: true,
    skipKind: null,
    skipReason: null,
  };
};

export const deriveTimeDoctorCompletedConflicts = (
  preview: TimeDoctorImportPreview,
  resolutionByKey?: Record<string, TimeDoctorCompletedResolution>,
  resolveResourceId?: ResolveResourceId
): TimeDoctorCompletedConflict[] => {
  const tasksById = new Map(preview.tasksSnapshot.map(task => [task.id, task]));
  const groupsById = new Map(preview.groupsSnapshot.map(group => [group.id, group]));
  const assignmentByKey = buildAssignmentMap(preview.assignmentsSnapshot);
  const conflicts: TimeDoctorCompletedConflict[] = [];

  preview.decisions.forEach(decision => {
    const effectiveResourceId = resolveResourceId ? resolveResourceId(decision.resourceId) : decision.resourceId;
    const effectiveDecision =
      effectiveResourceId === decision.resourceId
        ? decision
        : {
            ...decision,
            resourceId: effectiveResourceId,
          };
    if (!effectiveDecision.include) return;
    if (!effectiveDecision.selectedTargetTaskId) return;

    const assessment = buildTargetEvaluation(effectiveDecision, tasksById, groupsById, assignmentByKey);
    const targetTask = assessment.targetTask;
    if (!targetTask || targetTask.status !== "done") return;

    const requiresCollisionPolicy = effectiveDecision.include && assessment.conflictDateKeys.length > 0;
    if (requiresCollisionPolicy && !effectiveDecision.collisionPolicy) return;

    const effectDateKeys = Object.keys(assessment.appliedDaily).sort();
    if (effectDateKeys.length === 0) return;

    const key = `${targetTask.id}|${effectiveResourceId}|${decision.id}`;
    conflicts.push({
      key,
      taskId: targetTask.id,
      taskName: targetTask.name,
      resourceId: effectiveResourceId,
      resourceName: decision.resourceName,
      groupName: assessment.targetGroupName,
      dateKeys: effectDateKeys,
      totalHours: roundHoursValue(
        effectDateKeys.reduce((sum, dateKey) => sum + (assessment.appliedDaily[dateKey] || 0), 0),
        4
      ),
      addedDaily: { ...assessment.appliedDaily },
      mergedDaily: { ...assessment.mergedDaily },
      resolution: resolutionByKey?.[key] || "reopen",
    });

    assignmentByKey.set(`${targetTask.id}|${effectiveResourceId}`, {
      taskId: targetTask.id,
      resourceId: effectiveResourceId,
      units: assessment.targetAssignment?.units ?? 100,
      actualHours: roundHoursValue(
        Object.values(assessment.mergedDaily).reduce((sum, value) => sum + value, 0),
        4
      ),
      actualDaily: { ...assessment.mergedDaily },
    });
  });

  return conflicts;
};

export const buildTimeDoctorImportPreview = ({
  csvText,
  fileName,
  tasks,
  assignments,
  groups,
  resources,
  timeDoctorProjectName,
  importGroupLabel,
  getMappedGroupName,
}: BuildPreviewParams): TimeDoctorImportPreview => {
  const blocked: TimeDoctorImportBlockedItem[] = [];
  const groupedRows = new Map<string, MutableGroupedRow>();
  const newResources: TimeDoctorImportNewResource[] = [];
  const newResourceByKey = new Map<string, TimeDoctorImportNewResource>();

  const tasksSnapshot = cloneTasks(tasks);
  const assignmentsSnapshot = cloneAssignments(assignments);
  const groupsSnapshot = groups.map(group => ({ ...group }));

  const rows = parseCsvText(csvText);
  if (rows.length === 0) {
    return {
      fileName,
      decisions: [],
      blocked,
      newResources,
      tasksSnapshot,
      assignmentsSnapshot,
      groupsSnapshot,
    };
  }

  const headerRow = rows[0].map(cell => normalizeLookupKey(cell));
  const hasHeader = headerRow.some(value =>
    ["project", "task", "user", "date", "time", "проект", "задача", "сотрудник", "пользователь", "дата", "время"].some(
      marker => value.includes(marker)
    )
  );
  const dataRows = hasHeader ? rows.slice(1) : rows;

  const findResourceByUserName = (userName: string) => {
    const matches = resources
      .map(resource => {
        const match = getBestResourceMatch(userName, resource);
        return { resource, ...match };
      })
      .filter(match => match.isExact || match.score >= HIGH_CONFIDENCE_MATCH_SCORE);

    const exactMatches = matches.filter(match => match.isExact);
    if (exactMatches.length === 1) return exactMatches[0].resource;
    if (exactMatches.length > 1) return null;
    if (matches.length === 1) return matches[0].resource;
    return null;
  };

  const getOrCreateNewResource = (userName: string) => {
    const key = normalizeLookupKey(userName);
    const existing = newResourceByKey.get(key);
    if (existing) return existing;

    const parts = normalizeTextValue(userName).split(" ").filter(Boolean);
    const firstName = parts[0] || userName;
    const lastName = parts.slice(1).join(" ");
    const created: TimeDoctorImportNewResource = {
      id: `res-td-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sourceName: userName,
      firstName,
      lastName,
      nickname: userName,
      hourlyRate: 1000,
      maxUnits: 40,
      roleId: null,
      color: "#E5E7EB",
      matchedResourceId: null,
      matchCandidates: [],
      nicknameAction: "update",
    };
    newResources.push(created);
    newResourceByKey.set(key, created);
    return created;
  };

  let blockedIndex = 0;
  dataRows.forEach(row => {
    const project = normalizeTextValue(row[0] || "");
    const taskName = normalizeTextValue(row[1] || "");
    const userName = normalizeTextValue(row[2] || "");
    const dateRaw = normalizeTextValue(row[3] || "");
    const timeRaw = normalizeTextValue(row[4] || "");

    const pushBlocked = (skipKind: TimeDoctorSkipKind, reason: string) => {
      blockedIndex += 1;
      blocked.push({
        id: `blocked-${blockedIndex}`,
        taskName: taskName || "—",
        resourceName: userName || "—",
        date: dateRaw || "—",
        hours: timeRaw || "—",
        reason,
        skipKind,
      });
    };

    if (!project || !taskName || !userName || !dateRaw || !timeRaw) {
      pushBlocked("incomplete-row", "Неполная строка CSV");
      return;
    }

    if (project !== timeDoctorProjectName) {
      pushBlocked("other-project", "Другой проект");
      return;
    }

    const date = parseTimeDoctorDate(dateRaw);
    if (!date) {
      pushBlocked("invalid-date", "Некорректная дата");
      return;
    }

    const hours = parseTimeDoctorDuration(timeRaw);
    if (!hours) {
      pushBlocked("invalid-time", "Некорректное время");
      return;
    }

    const resolvedResource = findResourceByUserName(userName) || getOrCreateNewResource(userName);
    const resourceName = `${resolvedResource.firstName} ${resolvedResource.lastName}`.trim() || userName;
    const dateKey = formatDateKey(date);
    const groupedKey = `${normalizeLookupKey(taskName)}|${resolvedResource.id}`;
    const grouped =
      groupedRows.get(groupedKey) ||
      {
        taskName,
        resourceId: resolvedResource.id,
        resourceName,
        daily: new Map<string, number>(),
      };

    const mergedHours = roundHoursValue((grouped.daily.get(dateKey) || 0) + hours, 4);
    grouped.daily.set(dateKey, mergedHours);
    groupedRows.set(groupedKey, grouped);
  });

  const buildNewResourceCandidates = (sourceName: string) => {
    const matches = resources
      .map(resource => {
        const match = getBestResourceMatch(sourceName, resource);
        return { resource, ...match };
      })
      .filter(match => match.score > 0);

    const exactMatches = matches.filter(match => match.isExact);
    const similarMatches = matches
      .filter(match => !match.isExact && match.score >= SIMILAR_MATCH_SCORE)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.resource.firstName.localeCompare(b.resource.firstName, "ru");
      });

    const candidates: TimeDoctorResourceMatchCandidate[] = [];
    const seen = new Set<string>();

    exactMatches
      .slice()
      .sort((a, b) => a.resource.firstName.localeCompare(b.resource.firstName, "ru"))
      .forEach(match => {
        if (seen.has(match.resource.id)) return;
        seen.add(match.resource.id);
        candidates.push({
          id: match.resource.id,
          label: `${match.resource.firstName} ${match.resource.lastName}`.trim(),
          kind: "exact",
        });
      });

    similarMatches.slice(0, 5).forEach(match => {
      if (seen.has(match.resource.id)) return;
      seen.add(match.resource.id);
      candidates.push({
        id: match.resource.id,
        label: `${match.resource.firstName} ${match.resource.lastName}`.trim(),
        kind: "similar",
      });
    });

    const highConfidence = matches.filter(match => match.isExact || match.score >= HIGH_CONFIDENCE_MATCH_SCORE);
    let matchedResourceId: string | null = null;
    if (exactMatches.length === 1) {
      matchedResourceId = exactMatches[0].resource.id;
    } else if (exactMatches.length === 0 && highConfidence.length === 1) {
      matchedResourceId = highConfidence[0].resource.id;
    }

    return { candidates, matchedResourceId };
  };

  const newResourcesWithMatches = newResources.map(resource => {
    const { candidates, matchedResourceId } = buildNewResourceCandidates(resource.sourceName);
    const matchedResource = matchedResourceId ? resources.find(item => item.id === matchedResourceId) || null : null;
    const nicknameAction: TimeDoctorImportNewResource["nicknameAction"] =
      matchedResource && (matchedResource.nickname || "").trim().length > 0 ? "keep" : "update";
    return {
      ...resource,
      matchedResourceId,
      matchCandidates: candidates,
      nicknameAction,
    };
  });

  const tasksById = new Map(tasksSnapshot.map(task => [task.id, task]));
  const groupsById = new Map(groupsSnapshot.map(group => [group.id, group]));
  const assignmentByKey = buildAssignmentMap(assignmentsSnapshot);
  const decisions: TimeDoctorImportDecisionItem[] = [];
  let decisionIndex = 0;

  groupedRows.forEach(grouped => {
    const candidates = buildTaskMatchCandidatesForResource({
      taskName: grouped.taskName,
      resourceId: grouped.resourceId,
      tasks: tasksSnapshot,
      assignments: assignmentsSnapshot,
      groups: groupsSnapshot,
    });
    const selectedTargetTaskId = pickAutoTargetTaskId(candidates);

    const dateKeys = Array.from(grouped.daily.keys()).sort();
    const incomingDaily: Record<string, number> = {};
    dateKeys.forEach(dateKey => {
      incomingDaily[dateKey] = grouped.daily.get(dateKey) || 0;
    });

    decisionIndex += 1;
    const mappedGroupName = getMappedGroupName(grouped.taskName);
    const initialGroupName = selectedTargetTaskId
      ? groupsById.get((tasksById.get(selectedTargetTaskId)?.groupId || ""))?.name || mappedGroupName || importGroupLabel
      : mappedGroupName || importGroupLabel;

    const decisionBase: TimeDoctorImportDecisionItem = {
      id: `td-decision-${decisionIndex}`,
      taskName: grouped.taskName,
      resourceId: grouped.resourceId,
      resourceName: grouped.resourceName,
      incomingDaily,
      dateKeys,
      totalHours: roundHoursValue(dateKeys.reduce((sum, dateKey) => sum + (incomingDaily[dateKey] || 0), 0), 4),
      selectedTargetTaskId,
      targetCandidates: candidates,
      include: true,
      canOverride: true,
      autoSkipKind: null,
      autoSkipReason: null,
      collisionPolicy: null,
      groupNameHint: initialGroupName,
    };

    const assessment = buildTargetEvaluation(decisionBase, tasksById, groupsById, assignmentByKey);
    const heuristic = deriveTimeDoctorDecisionHeuristic(decisionBase, assessment);

    decisions.push({
      ...decisionBase,
      include: heuristic.suggestedInclude,
      canOverride: heuristic.canOverride,
      autoSkipKind: heuristic.skipKind,
      autoSkipReason: heuristic.skipReason,
    });
  });

  decisions.sort((a, b) => {
    const taskCmp = a.taskName.localeCompare(b.taskName, "ru");
    if (taskCmp !== 0) return taskCmp;
    return a.resourceName.localeCompare(b.resourceName, "ru");
  });

  return {
    fileName,
    decisions,
    blocked,
    newResources: newResourcesWithMatches,
    tasksSnapshot,
    assignmentsSnapshot,
    groupsSnapshot,
  };
};
