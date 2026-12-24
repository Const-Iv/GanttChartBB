import { withChangedActiveRates } from "@/lib/resourceRateDayPolicy";
import {
  HIGH_CONFIDENCE_MATCH_SCORE,
  SIMILAR_MATCH_SCORE,
  matchPersonNames,
  rankPersonIdentityMatches,
  resolveUniquePersonIdentity,
} from "@/lib/nameMatch";
import type {
  AdministrativeWorkloadCategory,
  AdministrativeWorkloadFact,
  ActualWorkSourceRef,
  Group,
  Resource,
  ResourceRateEntry,
  Task,
  TaskAssignment,
  TaskType,
} from "@/lib/types";
import { findEffectiveEntry } from "@/lib/dateUtils";
import {
  hasAssignmentActualFact,
  isPlannedTaskAssignment,
} from "@/lib/assignments/assignmentFactSafety";
import { getTaskWorkingDates } from "@/lib/schedule/dates";
import { formatProjectDateKey, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import {
  hasBlockingColumnIssues,
  normalizeImportLookupKey as normalizeLookupKey,
  normalizeImportText as normalizeTextValue,
  parseCsvText,
  parseImportDate,
  parseImportDuration,
  resolveImportColumns,
  type ColumnResolution,
  type ColumnResolutionIssue,
  type ImportColumnOption,
  type ImportColumnOverrides,
  type ImportSchemaProfile,
} from "@/lib/import/columnResolver";
import {
  buildTimeDoctorTitleMatchKeys,
  matchTimeDoctorTitleRule,
  normalizeTimeDoctorTitleMatchKey,
  type TimeDoctorTitleRuleMatch,
} from "@/lib/import/timeDoctorTitleRules";
import type { TimeTrackerReport } from "@/lib/timeTrackerConnection";
import type { TimeTrackerSnapshot } from "./timeTrackerImport";
import {
  hasForeignTimeTrackerReviewContribution,
  appendTimeTrackerReviewReferences,
  getTimeTrackerReviewCellHours,
  getTimeTrackerReviewAssignmentHours,
  getTimeTrackerReviewAssignmentResidualHours,
  prepareTimeTrackerReviewBase,
  type TimeTrackerReviewSource,
  type TimeTrackerReviewRowIdentity,
} from "./timeTrackerReviewSource";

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
  matchEvidence?: "literal" | "canonical" | "course-rule" | "name" | "similar" | "manual";
  score: number;
  scope: "resource" | "project" | "catalog";
  catalogTaskTypeId?: string;
  passport?: TimeDoctorTargetPassport;
};

export type TimeDoctorTargetPassport = {
  taskId: string;
  taskName: string;
  groupId: string;
  groupName: string;
  epicId: string | null;
  epicName: string | null;
  assigneeIds: string[];
  assigneeNames: string[];
  workingDateKeys: string[];
  assignmentActualFingerprints: string[];
  startDateKey: string | null;
  endDateKey: string | null;
  status: Task["status"];
};

export type TimeDoctorTargetDrift = {
  decisionId: string;
  targetTaskId: string;
  kind: "missing" | "changed" | "invalid-snapshot";
  changedFields: Array<keyof TimeDoctorTargetPassport>;
  expectedPassport: TimeDoctorTargetPassport | null;
  livePassport: TimeDoctorTargetPassport | null;
};

export type TimeDoctorImportBlockedItem = {
  rowNumber?: number;
  seconds?: number;
  id: string;
  taskName: string;
  resourceName: string;
  date: string;
  hours: string;
  reason: string;
  skipKind: TimeDoctorSkipKind;
};

export type TimeDoctorCompletionAction = "none" | "mark-done";

export type TimeDoctorSourceRowRef = {
  sourceRowId: string;
  rowNumber: number;
  dateKey: string;
  hours: number;
  timeTracker?: TimeTrackerReviewSource;
};

export type TimeDoctorImportDecisionItem = {
  id: string;
  targetIdentityKey?: string;
  sourceTaskName: string;
  effectiveTaskName: string;
  newTaskName?: string;
  taskRuleMatch: TimeDoctorTitleRuleMatch | null;
  resourceId: string;
  resourceName: string;
  sourceProjectName: string;
  isForeignProject: boolean;
  incomingDaily: Record<string, number>;
  sourceRows?: TimeDoctorSourceRowRef[];
  dateKeys: string[];
  totalHours: number;
  administrativeCategory?: AdministrativeWorkloadCategory | null;
  selectedTargetTaskId: string | null;
  selectedCatalogTaskTypeId: string | null;
  createNewTaskConfirmed?: boolean;
  targetCandidates: TimeDoctorTaskMatchCandidate[];
  include: boolean;
  canOverride: boolean;
  autoSkipKind: TimeDoctorSkipKind | null;
  autoSkipReason: string | null;
  collisionPolicy: TimeDoctorCollisionPolicy | null;
  groupNameHint: string;
  completionAction: TimeDoctorCompletionAction;
};

export type TimeDoctorCompletedResolution = "reopen" | "keep-done";

export type TimeDoctorCompletedConflict = {
  key: string;
  decisionId?: string;
  taskId: string;
  taskName: string;
  resourceId: string;
  resourceName: string;
  groupName: string;
  dateKeys: string[];
  totalHours: number;
  addedDaily: Record<string, number>;
  mergedDaily: Record<string, number>;
  mergedActualHours: number;
  resolution: TimeDoctorCompletedResolution;
  planHours: number;
  actualHoursBefore: number;
  appliedSourceRows: TimeDoctorSourceRowRef[];
};

export type TimeDoctorImportPreview = {
  fileName: string;
  sourceHash?: string | null;
  rawCsvText: string;
  columnOverrides: ImportColumnOverrides;
  availableColumns: ImportColumnOption[];
  columnResolutions: ColumnResolution[];
  columnIssues: ColumnResolutionIssue[];
  hasBlockingColumnIssues: boolean;
  decisions: TimeDoctorImportDecisionItem[];
  blocked: TimeDoctorImportBlockedItem[];
  newResources: TimeDoctorImportNewResource[];
  tasksSnapshot: Task[];
  assignmentsSnapshot: TaskAssignment[];
  administrativeWorkloadFactsSnapshot?: AdministrativeWorkloadFact[];
  groupsSnapshot: Group[];
  resourcesSnapshot: Resource[];
  taskPassportsSnapshot: Record<string, TimeDoctorTargetPassport>;
  timeTracker?: { report: TimeTrackerReport; snapshot: TimeTrackerSnapshot };
  timeTrackerBasePrepared?: boolean;
};

export type TimeDoctorDecisionAssessment = {
  targetTask: Task | null;
  targetAssignment: TaskAssignment | null;
  targetGroupName: string;
  duplicateDateKeys: string[];
  conflictDateKeys: string[];
  newDateKeys: string[];
  legacyUndatedHours: number;
  mergedDaily: Record<string, number>;
  mergedActualHours: number;
  appliedDaily: Record<string, number>;
  appliedSourceRows: TimeDoctorSourceRowRef[];
  requiresCollisionPolicy: boolean;
  hasBlockingCollisionPolicy: boolean;
};

export type TimeDoctorImportEffectSummaryRow = {
  resourceId: string;
  resourceName: string;
  hours: number;
  amount: number;
  incomingHours: number;
  incomingAmount: number;
  existingHours: number;
  existingAmount: number;
  resultingHours: number;
  resultingAmount: number;
};

export type TimeDoctorImportDecisionEffect = {
  decisionId: string;
  rowNumber: number;
  dateKey: string;
  resourceId: string;
  resourceName: string;
  incomingHours: number;
  incomingAmount: number;
  existingHours: number;
  existingAmount: number;
  resultingHours: number;
  resultingAmount: number;
  deltaHours: number;
  deltaAmount: number;
  assessment: TimeDoctorDecisionAssessment;
  applied: boolean;
};

export type TimeDoctorImportEffectSummary = {
  totalHours: number;
  totalAmount: number;
  incomingHours: number;
  incomingAmount: number;
  existingHours: number;
  existingAmount: number;
  resultingHours: number;
  resultingAmount: number;
  employeeCount: number;
  rows: TimeDoctorImportEffectSummaryRow[];
  decisionEffects: TimeDoctorImportDecisionEffect[];
};

export type TimeDoctorDecisionReviewBucket = "needs-review" | "matched-except-date" | "exact-match" | "skipped";

export const getNextTimeDoctorImportStep = ({
  currentStep,
  newResourceCount,
  completedConflictCount,
}: {
  currentStep: TimeDoctorImportStep;
  newResourceCount: number;
  completedConflictCount: number;
}): TimeDoctorImportStep | null => {
  if (currentStep === "tasks") {
    if (newResourceCount > 0) return "staff";
    if (completedConflictCount > 0) return "resolve";
    return null;
  }
  if (currentStep === "staff") {
    return completedConflictCount > 0 ? "resolve" : null;
  }
  return null;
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
  sourceHash?: string | null;
  columnOverrides?: ImportColumnOverrides;
  tasks: Task[];
  assignments: TaskAssignment[];
  administrativeWorkloadFacts?: AdministrativeWorkloadFact[];
  groups: Group[];
  resources: Resource[];
  timeDoctorProjectName: string;
  importGroupLabel: string;
  getMappedGroupName: (taskName: string) => string | null;
  sourceRowIdentities?: readonly TimeTrackerReviewRowIdentity[];
};

type MutableGroupedRow = {
  targetIdentityKey: string;
  sourceProjectName: string;
  isForeignProject: boolean;
  taskName: string;
  resourceId: string;
  resourceName: string;
  daily: Map<string, number>;
  sourceRows: TimeDoctorSourceRowRef[];
};

type RowTargetEvaluation = {
  targetTask: Task | null;
  targetAssignment: TaskAssignment | null;
  targetGroupName: string;
  duplicateDateKeys: string[];
  conflictDateKeys: string[];
  newDateKeys: string[];
  legacyUndatedHours: number;
  mergedDaily: Record<string, number>;
  mergedActualHours: number;
  appliedDaily: Record<string, number>;
  appliedSourceRows: TimeDoctorSourceRowRef[];
  sourceCollisionSafe?: boolean;
};

type TaskMatchIndexEntry = {
  task: Task;
  getPassport: () => TimeDoctorTargetPassport;
  groupName: string;
  groupKey: string;
  literalTaskKeys: string[];
  taskKeys: string[];
  taskTailKeys: string[];
};

type TimeDoctorTaskMatchIndex = {
  tasksById: Map<string, Task>;
  groupsById: Map<string, Group>;
  taskIdsByResource: Map<string, Set<string>>;
  entriesByTaskId: Map<string, TaskMatchIndexEntry>;
  nonParentEntries: TaskMatchIndexEntry[];
  taskIdsByMatchKey: Map<string, Set<string>>;
};

export type TimeDoctorTaskSearchIndex = Pick<
  TimeDoctorTaskMatchIndex,
  "tasksById" | "groupsById" | "entriesByTaskId" | "nonParentEntries" | "taskIdsByMatchKey"
>;

type TaskCandidateContext = {
  sourceTaskName: string;
  effectiveTaskName: string;
  sourceResourceName?: string;
  sourceLiteralKeys: string[];
  sourceKeys: string[];
  sourceRuleMatch: TimeDoctorTitleRuleMatch | null;
};

const RESOURCE_FUZZY_CANDIDATE_LIMIT = 150;
const TIME_DOCTOR_IMPORTED_HOURS_PRECISION = 8;

const roundHoursValue = (value: number, precision = TIME_DOCTOR_IMPORTED_HOURS_PRECISION) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

const roundMoneyValue = (value: number) => Math.round(value * 100) / 100;

const parseTimeDoctorImportDate = (value: string) => parseImportDate(value, { slashOrder: "mdy" });

const parseDateKey = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatDateKey = (value: Date) => {
  const year = String(value.getFullYear()).padStart(4, "0");
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const sumDailyHours = (daily: Record<string, number>) =>
  roundHoursValue(
    Object.values(daily).reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0),
    TIME_DOCTOR_IMPORTED_HOURS_PRECISION
  );

const getAssignmentActualHoursValue = (assignment: Pick<TaskAssignment, "actualHours"> | null) =>
  Number.isFinite(assignment?.actualHours) ? assignment?.actualHours || 0 : 0;

export const shouldApplyTimeDoctorRegularTargetDecision = ({
  initialTargetStatus,
  currentTargetStatus,
}: {
  initialTargetStatus?: Task["status"] | null;
  currentTargetStatus?: Task["status"] | null;
}) => {
  if (!currentTargetStatus) return false;
  return initialTargetStatus !== "done";
};

const getLegacyUndatedActualHours = (assignment: TaskAssignment | null, existingDaily: Record<string, number>) =>
  roundHoursValue(
    Math.max(0, getAssignmentActualHoursValue(assignment) - sumDailyHours(existingDaily)),
    TIME_DOCTOR_IMPORTED_HOURS_PRECISION
  );

const getLegacyUndatedFallbackDateKey = (task: Task) => {
  const date = new Date(task.earlyStart ?? task.startDate);
  return Number.isNaN(date.getTime()) ? null : formatDateKey(date);
};

const normalizeTaskMatchKey = (value: string) => normalizeTimeDoctorTitleMatchKey(value);

const stripTaskMatchSuffix = (taskKey: string, suffixKey: string) => {
  if (!taskKey || !suffixKey || taskKey === suffixKey || !taskKey.endsWith(suffixKey)) {
    return null;
  }
  const suffixStart = taskKey.length - suffixKey.length;
  if (suffixStart <= 0 || taskKey[suffixStart - 1] !== " ") {
    return null;
  }
  const stripped = taskKey.slice(0, suffixStart - 1).trim();
  return stripped.length > 0 ? stripped : null;
};

const buildTaskMatchKeys = (taskName: string, trailingSuffixName?: string) => {
  const taskKey = normalizeTaskMatchKey(taskName);
  if (!taskKey) return [];

  const keys = new Set<string>(buildTimeDoctorTitleMatchKeys(taskName));
  const suffixKey = normalizeTaskMatchKey(trailingSuffixName || "");
  if (suffixKey) {
    const stripped = stripTaskMatchSuffix(taskKey, suffixKey);
    if (stripped) {
      keys.add(stripped);
      buildTimeDoctorTitleMatchKeys(stripped).forEach(key => keys.add(key));
    }
  }
  return Array.from(keys);
};

const buildLiteralTaskMatchKeys = (taskName: string, trailingSuffixName?: string) => {
  const taskKey = normalizeTaskMatchKey(taskName);
  if (!taskKey) return [];

  const keys = new Set<string>([taskKey]);
  const suffixKey = normalizeTaskMatchKey(trailingSuffixName || "");
  if (suffixKey) {
    const stripped = stripTaskMatchSuffix(taskKey, suffixKey);
    if (stripped) keys.add(stripped);
  }
  return Array.from(keys);
};

const buildSourceTaskMatchKeys = ({
  sourceTaskName,
  effectiveTaskName,
  sourceResourceName,
}: {
  sourceTaskName: string;
  effectiveTaskName: string;
  sourceResourceName?: string;
}) => {
  const keys = new Set<string>();
  buildTaskMatchKeys(sourceTaskName, sourceResourceName).forEach(key => keys.add(key));
  buildTaskMatchKeys(effectiveTaskName, sourceResourceName).forEach(key => keys.add(key));
  return Array.from(keys);
};

const getTimeDoctorCourseLessonKey = (value: string) => {
  const normalized = normalizeTaskMatchKey(value);
  const match = normalized.match(/(?:курс|к)\s*№?\s*(\d+)\s+(\d+)/u) || normalized.match(/\b(\d+)\s+(\d+)\b/u);
  if (!match) return null;
  const [, courseNumber, lessonNumber] = match;
  return courseNumber && lessonNumber ? `${courseNumber}.${lessonNumber}` : null;
};

const isTimeDoctorCourseGroupMatch = (ruleMatch: TimeDoctorTitleRuleMatch, groupName: string) =>
  getTimeDoctorCourseLessonKey(groupName) === `${ruleMatch.courseNumber}.${ruleMatch.lessonNumber}`;

const parseNumberedTaskTailKey = (value: string) => {
  const match = value.match(/^(\d+)\s+(\d+)\s+(.+)$/u);
  if (!match) return null;
  const [, lessonNumber, localTaskNumber, tail] = match;
  if (!lessonNumber || !localTaskNumber || !tail) return null;
  return {
    prefix: `${lessonNumber} ${localTaskNumber}`,
    tail: tail.trim(),
  };
};

const isSimilarTimeDoctorTailKey = (targetKey: string, sourceTailKey: string) => {
  const source = parseNumberedTaskTailKey(sourceTailKey);
  const target = parseNumberedTaskTailKey(targetKey);
  if (!source || !target || source.prefix !== target.prefix) return false;
  return matchPersonNames(source.tail, target.tail).score >= HIGH_CONFIDENCE_MATCH_SCORE;
};

const hasCompatibleTimeDoctorTailKey = (targetKeys: string[], sourceTailKey: string) => {
  if (!sourceTailKey || sourceTailKey.length < 4) return false;
  return targetKeys.some(
    targetKey =>
      targetKey === sourceTailKey ||
      targetKey.includes(sourceTailKey) ||
      sourceTailKey.includes(targetKey) ||
      isSimilarTimeDoctorTailKey(targetKey, sourceTailKey)
  );
};

const buildTimeDoctorTailMatchKeys = (taskName: string) => {
  const taskRuleMatch = matchTimeDoctorTitleRule(taskName);
  const keys = new Set<string>();
  const normalizedTaskName = normalizeTaskMatchKey(taskName);
  if (normalizedTaskName) {
    keys.add(normalizedTaskName);
  }
  if (taskRuleMatch?.taskTailKey) {
    keys.add(taskRuleMatch.taskTailKey);
  }

  Array.from(keys).forEach(current => {
    const normalizedSlideBrief = normalizeTaskMatchKey(current.replace(/\bтз\s+на\s+слайды\b/giu, "тз слайды"));
    if (normalizedSlideBrief) keys.add(normalizedSlideBrief);
    const normalizedSlideBriefLegacy = normalizeTaskMatchKey(current.replace(/\bтз\s+слайды\b/giu, "тз на слайды"));
    if (normalizedSlideBriefLegacy) keys.add(normalizedSlideBriefLegacy);
    const normalizedActualizationPlural = normalizeTaskMatchKey(
      current.replace(/\bактуализация\s+слайды\b/giu, "актуализация слайдов")
    );
    if (normalizedActualizationPlural) keys.add(normalizedActualizationPlural);
    const normalizedActualizationShort = normalizeTaskMatchKey(
      current.replace(/\bактуализация\s+слайдов\b/giu, "актуализация слайды")
    );
    if (normalizedActualizationShort) keys.add(normalizedActualizationShort);
  });

  return Array.from(keys);
};

const getAdministrativeTimeDoctorCategory = (
  value: string
): AdministrativeWorkloadCategory | null => {
  const key = normalizeTaskMatchKey(value);
  if (key === "daily" || key === "дейли" || key === "дэйли") return "daily";
  if (
    key === "weekly" ||
    key === "викли" ||
    key === "еженедельная" ||
    key === "еженедельный" ||
    key === "еженедельное"
  ) {
    return "weekly";
  }
  return null;
};

const isRecurringTimeDoctorTaskName = (value: string) =>
  getAdministrativeTimeDoctorCategory(value) !== null;

const getRecurringTimeDoctorGroupName = (value: string) =>
  isRecurringTimeDoctorTaskName(value) ? "Админка" : null;

const buildTimeDoctorSearchKeys = ({
  query,
  sourceTaskName,
  effectiveTaskName,
  sourceResourceName,
}: {
  query: string;
  sourceTaskName: string;
  effectiveTaskName: string;
  sourceResourceName?: string;
}) => {
  const keys = new Set(buildTaskMatchKeys(query, sourceResourceName));
  const normalizedQuery = normalizeTaskMatchKey(query);
  if (!normalizedQuery || normalizedQuery.length < 3) {
    return Array.from(keys);
  }

  const sourceTaskKeys = buildSourceTaskMatchKeys({
    sourceTaskName,
    effectiveTaskName,
    sourceResourceName,
  });
  const queryMatchesSourceTask = sourceTaskKeys.some(
    sourceTaskKey => sourceTaskKey.includes(normalizedQuery) || normalizedQuery.includes(sourceTaskKey)
  );
  if (!queryMatchesSourceTask) {
    return Array.from(keys);
  }

  sourceTaskKeys.forEach(sourceTaskKey => {
    keys.add(sourceTaskKey);
  });

  return Array.from(keys);
};

const matchesTimeDoctorTaskSearchKeys = ({
  queryKeys,
  taskKeys,
  groupKey,
}: {
  queryKeys: string[];
  taskKeys: string[];
  groupKey: string;
}) => {
  return queryKeys.some(
    queryKey =>
      taskKeys.some(taskKey => taskKey.includes(queryKey) || queryKey.includes(taskKey)) ||
      (groupKey.length > 0 && groupKey.includes(queryKey))
  );
};

const createTaskCandidateContext = ({
  sourceTaskName,
  effectiveTaskName,
  sourceResourceName,
}: {
  sourceTaskName: string;
  effectiveTaskName: string;
  sourceResourceName?: string;
}): TaskCandidateContext => ({
  sourceTaskName,
  effectiveTaskName,
  sourceResourceName,
  sourceLiteralKeys: buildLiteralTaskMatchKeys(sourceTaskName, sourceResourceName),
  sourceKeys: buildSourceTaskMatchKeys({
    sourceTaskName,
    effectiveTaskName,
    sourceResourceName,
  }),
  sourceRuleMatch: matchTimeDoctorTitleRule(sourceTaskName) || matchTimeDoctorTitleRule(effectiveTaskName),
});

const buildTaskCandidateFromEntry = ({
  context,
  entry,
  scope,
}: {
  context: TaskCandidateContext;
  entry: TaskMatchIndexEntry;
  scope: "resource" | "project";
}): TimeDoctorTaskMatchCandidate => {
  const { task, groupName, taskKeys } = entry;
  const isLiteralKeyMatch =
    context.sourceLiteralKeys.length > 0 &&
    context.sourceLiteralKeys.some(sourceKey => entry.literalTaskKeys.includes(sourceKey));
  const isExactKeyMatch =
    context.sourceKeys.length > 0 &&
    context.sourceKeys.some(sourceKey => taskKeys.includes(sourceKey));
  const isCourseRuleMatch =
    context.sourceRuleMatch &&
    isTimeDoctorCourseGroupMatch(context.sourceRuleMatch, groupName) &&
    hasCompatibleTimeDoctorTailKey(entry.taskTailKeys, context.sourceRuleMatch.taskTailKey);

  if (isLiteralKeyMatch || isExactKeyMatch || isCourseRuleMatch) {
    return {
      id: task.id,
      taskName: task.name,
      groupName,
      label: `${task.name} • ${groupName}`,
      kind: "exact",
      matchEvidence: isLiteralKeyMatch ? "literal" : isExactKeyMatch ? "canonical" : "course-rule",
      score: 1,
      scope,
      passport: entry.getPassport(),
    };
  }

  const match = matchPersonNames(context.effectiveTaskName, task.name);
  if (match.isExact) {
    return {
      id: task.id,
      taskName: task.name,
      groupName,
      label: `${task.name} • ${groupName}`,
      kind: "exact",
      matchEvidence: "name",
      score: 1,
      scope,
      passport: entry.getPassport(),
    };
  }
  if (match.score >= SIMILAR_MATCH_SCORE) {
    return {
      id: task.id,
      taskName: task.name,
      groupName,
      label: `${task.name} • ${groupName}`,
      kind: "similar",
      matchEvidence: "similar",
      score: match.score,
      scope,
      passport: entry.getPassport(),
    };
  }

  return {
    id: task.id,
    taskName: task.name,
    groupName,
    label: `${task.name} • ${groupName}`,
    kind: "manual",
    matchEvidence: "manual",
    score: match.score,
    scope,
    passport: entry.getPassport(),
  };
};

const buildManualTaskCandidateFromEntry = ({
  context,
  entry,
  scope,
}: {
  context: TaskCandidateContext;
  entry: TaskMatchIndexEntry;
  scope: "resource" | "project";
}): TimeDoctorTaskMatchCandidate => {
  const isExactKeyMatch =
    context.sourceKeys.length > 0 &&
    context.sourceKeys.some(sourceKey => entry.taskKeys.includes(sourceKey));
  const isCourseRuleMatch =
    context.sourceRuleMatch &&
    isTimeDoctorCourseGroupMatch(context.sourceRuleMatch, entry.groupName) &&
    hasCompatibleTimeDoctorTailKey(entry.taskTailKeys, context.sourceRuleMatch.taskTailKey);

  if (isExactKeyMatch || isCourseRuleMatch) {
    return buildTaskCandidateFromEntry({ context, entry, scope });
  }

  return {
    id: entry.task.id,
    taskName: entry.task.name,
    groupName: entry.groupName,
    label: `${entry.task.name} • ${entry.groupName}`,
    kind: "manual",
    matchEvidence: "manual",
    score: 0,
    scope,
    passport: entry.getPassport(),
  };
};

const candidateKindRank = (candidate: Pick<TimeDoctorTaskMatchCandidate, "kind">) => {
  const kindOrder = { exact: 0, similar: 1, manual: 2 } as const;
  return kindOrder[candidate.kind];
};

const candidateEvidenceRank = (candidate: Pick<TimeDoctorTaskMatchCandidate, "matchEvidence">) => {
  const evidenceOrder = {
    literal: 0,
    canonical: 1,
    "course-rule": 2,
    name: 3,
    similar: 4,
    manual: 5,
  } as const;
  return candidate.matchEvidence ? evidenceOrder[candidate.matchEvidence] : 6;
};

const sortTaskCandidates = (left: TimeDoctorTaskMatchCandidate, right: TimeDoctorTaskMatchCandidate) => {
  if (candidateKindRank(left) !== candidateKindRank(right)) {
    return candidateKindRank(left) - candidateKindRank(right);
  }
  if (candidateEvidenceRank(left) !== candidateEvidenceRank(right)) {
    return candidateEvidenceRank(left) - candidateEvidenceRank(right);
  }
  if (right.score !== left.score) return right.score - left.score;
  return left.taskName.localeCompare(right.taskName, "ru");
};

const mergeUniqueTaskCandidates = (candidateGroups: TimeDoctorTaskMatchCandidate[][]) => {
  const seen = new Set<string>();
  const merged: TimeDoctorTaskMatchCandidate[] = [];

  candidateGroups.forEach(group => {
    group.forEach(candidate => {
      if (seen.has(candidate.id)) return;
      seen.add(candidate.id);
      merged.push(candidate);
    });
  });

  return merged;
};

const buildCatalogCandidateId = (taskTypeId: string) => `catalog-task-type:${taskTypeId}`;

const buildCatalogTaskCandidate = (taskType: TaskType): TimeDoctorTaskMatchCandidate => ({
  id: buildCatalogCandidateId(taskType.id),
  taskName: taskType.name,
  groupName: "Каталог",
  label: `${taskType.name} • Каталог задач`,
  kind: "manual",
  score: 0,
  scope: "catalog",
  catalogTaskTypeId: taskType.id,
});

const createTimeDoctorImportProfile = ({
  resources,
  timeDoctorProjectName,
}: {
  resources: Resource[];
  timeDoctorProjectName: string;
}): ImportSchemaProfile => {
  const resourceNames = resources.flatMap((resource) => {
    const fullName = normalizeTextValue(`${resource.firstName} ${resource.lastName}`);
    return resource.nickname ? [fullName, normalizeTextValue(resource.nickname)] : [fullName];
  });
  const projectKey = normalizeLookupKey(timeDoctorProjectName);
  const projectTokens = projectKey.split(" ").filter(Boolean);

  const textScore = (columnValues: string[]) => {
    const nonEmpty = columnValues.filter((value) => value.length > 0);
    if (nonEmpty.length === 0) return 0;
    const validTextCount = nonEmpty.filter(
      (value) =>
        parseTimeDoctorImportDate(value) === null &&
        parseImportDuration(value) === null &&
        !/^[\d\s.,:-]+$/.test(value),
    ).length;
    return validTextCount / nonEmpty.length;
  };

  return {
    id: "time-doctor",
    minHeaderMatches: 3,
    roles: [
      {
        role: "project",
        required: true,
        canonicalIndex: 0,
        standardHeaders: ["project", "проект"],
        sampleScore: ({ columnValues }) => {
          const nonEmpty = columnValues.filter((value) => value.length > 0);
          if (nonEmpty.length === 0) return 0;
          const exactRatio =
            nonEmpty.filter((value) => normalizeLookupKey(value) === projectKey).length / nonEmpty.length;
          const overlapRatio =
            nonEmpty.filter((value) => {
              const valueTokens = normalizeLookupKey(value).split(" ").filter(Boolean);
              if (valueTokens.length === 0 || projectTokens.length === 0) return false;
              const overlap = valueTokens.filter((token) => projectTokens.includes(token)).length;
              return overlap >= Math.min(2, projectTokens.length);
            }).length / nonEmpty.length;
          return Math.min(1, exactRatio * 0.8 + overlapRatio * 0.4);
        },
      },
      {
        role: "task",
        required: true,
        canonicalIndex: 1,
        standardHeaders: ["task", "задача"],
        sampleScore: ({ columnValues }) => {
          const nonEmpty = columnValues.filter((value) => value.length > 0);
          if (nonEmpty.length === 0) return 0;
          const uniqueRatio = new Set(nonEmpty.map(normalizeLookupKey)).size / nonEmpty.length;
          const resourceLikeRatio =
            nonEmpty.filter((value) =>
              resourceNames.some((candidate) => matchPersonNames(value, candidate).score >= SIMILAR_MATCH_SCORE),
            ).length / nonEmpty.length;
          return Math.max(0, textScore(nonEmpty) * 0.6 + uniqueRatio * 0.45 - resourceLikeRatio * 0.25);
        },
      },
      {
        role: "user",
        required: true,
        canonicalIndex: 2,
        standardHeaders: ["user", "пользователь", "сотрудник"],
        sampleScore: ({ columnValues }) => {
          const nonEmpty = columnValues.filter((value) => value.length > 0);
          if (nonEmpty.length === 0) return 0;
          const resourceRatio =
            nonEmpty.filter((value) =>
              resourceNames.some((candidate) => matchPersonNames(value, candidate).score >= SIMILAR_MATCH_SCORE),
            ).length / nonEmpty.length;
          const nameLikeRatio =
            nonEmpty.filter((value) => /^[\p{L}\s.'-]+$/u.test(value)).length / nonEmpty.length;
          return Math.min(1, textScore(nonEmpty) * 0.35 + resourceRatio * 0.55 + nameLikeRatio * 0.35);
        },
      },
      {
        role: "date",
        required: true,
        canonicalIndex: 3,
        standardHeaders: ["date", "дата"],
        sampleScore: ({ columnValues }) => {
          const nonEmpty = columnValues.filter((value) => value.length > 0);
          if (nonEmpty.length === 0) return 0;
          return nonEmpty.filter((value) => parseTimeDoctorImportDate(value) !== null).length / nonEmpty.length;
        },
      },
      {
        role: "time",
        required: true,
        canonicalIndex: 4,
        standardHeaders: ["time", "время"],
        sampleScore: ({ columnValues }) => {
          const nonEmpty = columnValues.filter((value) => value.length > 0);
          if (nonEmpty.length === 0) return 0;
          return nonEmpty.filter((value) => parseImportDuration(value) !== null).length / nonEmpty.length;
        },
      },
    ],
  };
};

const createEmptyPreview = ({
  fileName,
  sourceHash,
  rawCsvText,
  columnOverrides,
  tasksSnapshot,
  assignmentsSnapshot,
  administrativeWorkloadFactsSnapshot,
  groupsSnapshot,
  resourcesSnapshot,
  taskPassportsSnapshot,
}: {
  fileName: string;
  sourceHash: string | null;
  rawCsvText: string;
  columnOverrides: ImportColumnOverrides;
  tasksSnapshot: Task[];
  assignmentsSnapshot: TaskAssignment[];
  administrativeWorkloadFactsSnapshot: AdministrativeWorkloadFact[];
  groupsSnapshot: Group[];
  resourcesSnapshot: Resource[];
  taskPassportsSnapshot: Record<string, TimeDoctorTargetPassport>;
}): TimeDoctorImportPreview => ({
  fileName,
  sourceHash,
  rawCsvText,
  columnOverrides,
  availableColumns: [],
  columnResolutions: [],
  columnIssues: [],
  hasBlockingColumnIssues: false,
  decisions: [],
  blocked: [],
  newResources: [],
  tasksSnapshot,
  assignmentsSnapshot,
  administrativeWorkloadFactsSnapshot,
  groupsSnapshot,
  resourcesSnapshot,
  taskPassportsSnapshot,
});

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
    actualProvenance: assignment.actualProvenance
      ? Object.fromEntries(
          Object.entries(assignment.actualProvenance).map(([dateKey, refs]) => [
            dateKey,
            refs.map(ref => ({ ...ref })),
          ]),
        )
      : undefined,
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
    if (!isPlannedTaskAssignment(assignment)) return;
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

const buildTaskResourceMap = (tasks: Task[], assignments: TaskAssignment[]) => {
  const resourceIdsByTask = new Map<string, Set<string>>();
  const register = (taskId: string, resourceId: string) => {
    const resourceIds = resourceIdsByTask.get(taskId) ?? new Set<string>();
    resourceIds.add(resourceId);
    resourceIdsByTask.set(taskId, resourceIds);
  };

  assignments.forEach(assignment => {
    if (isPlannedTaskAssignment(assignment)) register(assignment.taskId, assignment.resourceId);
  });
  tasks.forEach(task => {
    (task.assignedResources ?? []).forEach(resourceId => register(task.id, resourceId));
  });

  return resourceIdsByTask;
};

const buildAssignmentsByTaskMap = (assignments: TaskAssignment[]) => {
  const assignmentsByTask = new Map<string, TaskAssignment[]>();
  assignments.forEach(assignment => {
    const taskAssignments = assignmentsByTask.get(assignment.taskId) ?? [];
    taskAssignments.push(assignment);
    assignmentsByTask.set(assignment.taskId, taskAssignments);
  });
  return assignmentsByTask;
};

const buildAssignmentActualFingerprints = (assignments: TaskAssignment[]) =>
  assignments
    .map(assignment => {
    const actualDaily = Object.entries(assignment.actualDaily ?? {}).sort(([left], [right]) =>
      left.localeCompare(right)
    );
    const actualProvenance = Object.entries(assignment.actualProvenance ?? {})
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([dateKey, refs]) => [
        dateKey,
        refs
          .map(ref => JSON.stringify(ref))
          .sort((left, right) => left.localeCompare(right)),
      ]);
    return JSON.stringify({
      resourceId: assignment.resourceId,
      actualHours: assignment.actualHours,
      actualDaily,
      actualProvenance,
    });
    })
    .sort((left, right) => left.localeCompare(right));

const getResourcePassportName = (resource: Resource | undefined, resourceId: string) => {
  if (!resource) return resourceId;
  return (
    `${resource.firstName} ${resource.lastName}`.trim() ||
    resource.nickname?.trim() ||
    resourceId
  );
};

const buildTimeDoctorTargetPassport = ({
  task,
  tasksById,
  groupsById,
  resourceIds,
  resourcesById,
  assignmentActualFingerprints,
}: {
  task: Task;
  tasksById: Map<string, Task>;
  groupsById: Map<string, Group>;
  resourceIds: Iterable<string>;
  resourcesById: Map<string, Resource>;
  assignmentActualFingerprints: Iterable<string>;
}): TimeDoctorTargetPassport => {
  const workingDateKeys = getTaskWorkingDates(task).map(formatDateKey).sort();
  const epic = task.parentId ? tasksById.get(task.parentId) ?? null : null;
  const assigneeIds = Array.from(new Set(resourceIds)).sort((left, right) => left.localeCompare(right, "ru"));

  return {
    taskId: task.id,
    taskName: task.name,
    groupId: task.groupId,
    groupName: groupsById.get(task.groupId)?.name || "—",
    epicId: epic?.id ?? null,
    epicName: epic?.name ?? null,
    assigneeIds,
    assigneeNames: assigneeIds.map(resourceId => getResourcePassportName(resourcesById.get(resourceId), resourceId)),
    workingDateKeys,
    assignmentActualFingerprints: Array.from(assignmentActualFingerprints),
    startDateKey: workingDateKeys[0] ?? null,
    endDateKey: workingDateKeys[workingDateKeys.length - 1] ?? null,
    status: task.status,
  };
};

const buildTimeDoctorTargetPassportMap = ({
  targetTaskIds,
  tasks,
  assignments,
  groups,
  resources,
}: {
  targetTaskIds: ReadonlySet<string>;
  tasks: Task[];
  assignments: TaskAssignment[];
  groups: Group[];
  resources: Resource[];
}) => {
  const tasksById = new Map(tasks.map(task => [task.id, task]));
  const groupsById = new Map(groups.map(group => [group.id, group]));
  const resourcesById = new Map(resources.map(resource => [resource.id, resource]));
  const resourceIdsByTask = buildTaskResourceMap(tasks, assignments);
  const assignmentsByTask = buildAssignmentsByTaskMap(assignments);
  const passportsByTaskId = new Map<string, TimeDoctorTargetPassport>();

  targetTaskIds.forEach(taskId => {
    const task = tasksById.get(taskId);
    if (!task || task.isParent) return;
    passportsByTaskId.set(
      taskId,
      buildTimeDoctorTargetPassport({
        task,
        tasksById,
        groupsById,
        resourceIds: resourceIdsByTask.get(task.id) ?? [],
        resourcesById,
        assignmentActualFingerprints: buildAssignmentActualFingerprints(assignmentsByTask.get(task.id) ?? []),
      })
    );
  });

  return passportsByTaskId;
};

const buildTimeDoctorTaskMatchIndex = (
  tasks: Task[],
  assignments: TaskAssignment[],
  groups: Group[],
  resources: Resource[] = []
): TimeDoctorTaskMatchIndex => {
  const tasksById = new Map(tasks.map(task => [task.id, task]));
  const groupsById = new Map(groups.map(group => [group.id, group]));
  const resourcesById = new Map(resources.map(resource => [resource.id, resource]));
  const taskIdsByResource = buildResourceTaskMap(tasks, assignments);
  const resourceIdsByTask = buildTaskResourceMap(tasks, assignments);
  const assignmentsByTask = buildAssignmentsByTaskMap(assignments);
  const entriesByTaskId = new Map<string, TaskMatchIndexEntry>();
  const nonParentEntries: TaskMatchIndexEntry[] = [];
  const taskIdsByMatchKey = new Map<string, Set<string>>();

  tasks.forEach(task => {
    if (task.isParent) return;
    let passport: TimeDoctorTargetPassport | null = null;
    const entry: TaskMatchIndexEntry = {
      task,
      getPassport: () => {
        passport ??= buildTimeDoctorTargetPassport({
          task,
          tasksById,
          groupsById,
          resourceIds: resourceIdsByTask.get(task.id) ?? [],
          resourcesById,
          assignmentActualFingerprints: buildAssignmentActualFingerprints(assignmentsByTask.get(task.id) ?? []),
        });
        return passport;
      },
      groupName: groupsById.get(task.groupId)?.name || "—",
      groupKey: normalizeTaskMatchKey(groupsById.get(task.groupId)?.name || "—"),
      literalTaskKeys: buildLiteralTaskMatchKeys(task.name),
      taskKeys: buildTaskMatchKeys(task.name),
      taskTailKeys: buildTimeDoctorTailMatchKeys(task.name),
    };
    entriesByTaskId.set(task.id, entry);
    nonParentEntries.push(entry);
    entry.taskKeys.forEach(taskKey => {
      if (!taskIdsByMatchKey.has(taskKey)) {
        taskIdsByMatchKey.set(taskKey, new Set<string>());
      }
      taskIdsByMatchKey.get(taskKey)!.add(task.id);
    });
  });

  return {
    tasksById,
    groupsById,
    taskIdsByResource,
    entriesByTaskId,
    nonParentEntries,
    taskIdsByMatchKey,
  };
};

export const buildTimeDoctorTaskSearchIndex = (
  preview: Pick<
    TimeDoctorImportPreview,
    "tasksSnapshot" | "assignmentsSnapshot" | "groupsSnapshot" | "resourcesSnapshot" | "taskPassportsSnapshot"
  >
): TimeDoctorTaskSearchIndex => {
  const tasksById = new Map(preview.tasksSnapshot.map(task => [task.id, task]));
  const groupsById = new Map(preview.groupsSnapshot.map(group => [group.id, group]));
  const resourcesById = new Map(preview.resourcesSnapshot.map(resource => [resource.id, resource]));
  const resourceIdsByTask = buildTaskResourceMap(preview.tasksSnapshot, preview.assignmentsSnapshot);
  const assignmentsByTask = buildAssignmentsByTaskMap(preview.assignmentsSnapshot);
  const entriesByTaskId = new Map<string, TaskMatchIndexEntry>();
  const nonParentEntries: TaskMatchIndexEntry[] = [];
  const taskIdsByMatchKey = new Map<string, Set<string>>();

  preview.tasksSnapshot.forEach(task => {
    if (task.isParent) return;
    let passport = preview.taskPassportsSnapshot[task.id] ?? null;
    const entry: TaskMatchIndexEntry = {
      task,
      getPassport: () => {
        passport ??= buildTimeDoctorTargetPassport({
          task,
          tasksById,
          groupsById,
          resourceIds: resourceIdsByTask.get(task.id) ?? [],
          resourcesById,
          assignmentActualFingerprints: buildAssignmentActualFingerprints(assignmentsByTask.get(task.id) ?? []),
        });
        return passport;
      },
      groupName: groupsById.get(task.groupId)?.name || "—",
      groupKey: normalizeTaskMatchKey(groupsById.get(task.groupId)?.name || "—"),
      literalTaskKeys: buildLiteralTaskMatchKeys(task.name),
      taskKeys: buildTaskMatchKeys(task.name),
      taskTailKeys: buildTimeDoctorTailMatchKeys(task.name),
    };
    entriesByTaskId.set(task.id, entry);
    nonParentEntries.push(entry);
    entry.taskKeys.forEach(taskKey => {
      if (!taskIdsByMatchKey.has(taskKey)) {
        taskIdsByMatchKey.set(taskKey, new Set<string>());
      }
      taskIdsByMatchKey.get(taskKey)!.add(task.id);
    });
  });

  return {
    tasksById,
    groupsById,
    entriesByTaskId,
    nonParentEntries,
    taskIdsByMatchKey,
  };
};

export const resolveTimeDoctorTargetSelectionUpdate = ({
  preview,
  selectedTargetTaskId,
  searchIndex,
}: {
  preview: Pick<
    TimeDoctorImportPreview,
    "tasksSnapshot" | "assignmentsSnapshot" | "groupsSnapshot" | "resourcesSnapshot" | "taskPassportsSnapshot"
  >;
  selectedTargetTaskId: string | null;
  searchIndex?: TimeDoctorTaskSearchIndex;
}): Pick<TimeDoctorImportDecisionItem, "selectedTargetTaskId"> &
  Pick<TimeDoctorImportPreview, "taskPassportsSnapshot"> | null => {
  if (!selectedTargetTaskId) {
    return {
      selectedTargetTaskId: null,
      taskPassportsSnapshot: preview.taskPassportsSnapshot,
    };
  }

  const entry = (searchIndex ?? buildTimeDoctorTaskSearchIndex(preview)).entriesByTaskId.get(
    selectedTargetTaskId
  );
  if (!entry) return null;

  return {
    selectedTargetTaskId,
    taskPassportsSnapshot: {
      ...preview.taskPassportsSnapshot,
      [selectedTargetTaskId]: entry.getPassport(),
    },
  };
};

export const findTimeDoctorManualTargetAssigneeConflict = ({
  decisions,
  manuallySelectedDecisionIds,
  resolveResourceId = resourceId => resourceId,
}: {
  decisions: TimeDoctorImportDecisionItem[];
  manuallySelectedDecisionIds: ReadonlySet<string>;
  resolveResourceId?: ResolveResourceId;
}) => {
  const resourceIdsByTaskId = new Map<string, Set<string>>();
  decisions.forEach(decision => {
    if (
      !decision.include ||
      !decision.selectedTargetTaskId ||
      !manuallySelectedDecisionIds.has(decision.id)
    ) {
      return;
    }
    const resourceIds = resourceIdsByTaskId.get(decision.selectedTargetTaskId) ?? new Set<string>();
    resourceIds.add(resolveResourceId(decision.resourceId));
    resourceIdsByTaskId.set(decision.selectedTargetTaskId, resourceIds);
  });

  for (const [taskId, resourceIds] of resourceIdsByTaskId) {
    if (resourceIds.size > 1) {
      return { taskId, resourceIds: Array.from(resourceIds).sort() };
    }
  }
  return null;
};

export const applyTimeDoctorCurrentAssigneePolicy = ({
  tasks,
  assignments,
  currentResourceIdByTaskId,
}: {
  tasks: Task[];
  assignments: TaskAssignment[];
  currentResourceIdByTaskId: ReadonlyMap<string, string>;
}) => {
  const taskIds = new Set(tasks.map(task => task.id));
  const validCurrentResourceIdByTaskId = new Map(
    Array.from(currentResourceIdByTaskId.entries()).filter(([taskId]) => taskIds.has(taskId))
  );
  const tasksNext = tasks.map(task => {
    const currentResourceId = validCurrentResourceIdByTaskId.get(task.id);
    if (!currentResourceId) return task;
    if (
      task.assignedResources?.length === 1 &&
      task.assignedResources[0] === currentResourceId
    ) {
      return task;
    }
    return {
      ...task,
      assignedResources: [currentResourceId],
    };
  });
  const assignmentsNext = assignments.flatMap(assignment => {
    const currentResourceId = validCurrentResourceIdByTaskId.get(assignment.taskId);
    if (!currentResourceId) return [assignment];
    if (assignment.resourceId === currentResourceId) {
      return isPlannedTaskAssignment(assignment)
        ? [assignment]
        : [{ ...assignment, units: 100 }];
    }
    return hasAssignmentActualFact(assignment)
      ? [{ ...assignment, units: 0 }]
      : [];
  });
  const assignmentKeys = new Set(
    assignmentsNext.map(assignment => `${assignment.taskId}|${assignment.resourceId}`)
  );
  validCurrentResourceIdByTaskId.forEach((resourceId, taskId) => {
    const assignmentKey = `${taskId}|${resourceId}`;
    if (assignmentKeys.has(assignmentKey)) return;
    assignmentsNext.push({ taskId, resourceId, units: 100, actualHours: 0 });
    assignmentKeys.add(assignmentKey);
  });

  return { tasks: tasksNext, assignments: assignmentsNext };
};

const collectTimeDoctorTaskPassports = (
  decisions: TimeDoctorImportDecisionItem[],
  taskMatchIndex: TimeDoctorTaskMatchIndex
) => {
  const passports: Record<string, TimeDoctorTargetPassport> = {};
  decisions.forEach(decision => {
    decision.targetCandidates.forEach(candidate => {
      if (candidate.passport) passports[candidate.id] = candidate.passport;
    });
    if (!decision.selectedTargetTaskId) return;
    const selectedEntry = taskMatchIndex.entriesByTaskId.get(decision.selectedTargetTaskId);
    if (selectedEntry) passports[decision.selectedTargetTaskId] = selectedEntry.getPassport();
  });
  return passports;
};

const buildTaskMatchCandidatesForResource = ({
  sourceTaskName,
  effectiveTaskName,
  resourceId,
  sourceResourceName,
  tasks,
  assignments,
  groups,
  resources = [],
  taskMatchIndex,
}: {
  sourceTaskName: string;
  effectiveTaskName: string;
  sourceResourceName?: string;
  resourceId: string;
  tasks: Task[];
  assignments: TaskAssignment[];
  groups: Group[];
  resources?: Resource[];
  taskMatchIndex?: TimeDoctorTaskMatchIndex;
}): TimeDoctorTaskMatchCandidate[] => {
  const index = taskMatchIndex || buildTimeDoctorTaskMatchIndex(tasks, assignments, groups, resources);
  const context = createTaskCandidateContext({
    sourceTaskName,
    effectiveTaskName,
    sourceResourceName,
  });
  const resourceTaskIds = index.taskIdsByResource.get(resourceId) || new Set<string>();
  const exactTaskIds = new Set<string>();

  context.sourceKeys.forEach(sourceKey => {
    const matchingIds = index.taskIdsByMatchKey.get(sourceKey);
    if (!matchingIds) return;
    matchingIds.forEach(taskId => {
      if (resourceTaskIds.has(taskId)) {
        exactTaskIds.add(taskId);
      }
    });
  });

  if (context.sourceRuleMatch) {
    resourceTaskIds.forEach(taskId => {
      const entry = index.entriesByTaskId.get(taskId);
      if (!entry) return;
      if (!isTimeDoctorCourseGroupMatch(context.sourceRuleMatch!, entry.groupName)) return;
      if (!hasCompatibleTimeDoctorTailKey(entry.taskTailKeys, context.sourceRuleMatch!.taskTailKey)) return;
      exactTaskIds.add(taskId);
    });
  }

  const exactCandidates = Array.from(exactTaskIds)
    .map(taskId => index.entriesByTaskId.get(taskId))
    .filter((entry): entry is TaskMatchIndexEntry => Boolean(entry))
    .map(entry => buildTaskCandidateFromEntry({ context, entry, scope: "resource" }))
    .filter(candidate => candidate.kind === "exact")
    .sort(sortTaskCandidates);

  if (exactCandidates.length > 0) return exactCandidates;
  if (resourceTaskIds.size > RESOURCE_FUZZY_CANDIDATE_LIMIT) return [];

  const similarCandidates: TimeDoctorTaskMatchCandidate[] = [];
  resourceTaskIds.forEach(taskId => {
    const entry = index.entriesByTaskId.get(taskId);
    if (!entry) return;
    const candidate = buildTaskCandidateFromEntry({ context, entry, scope: "resource" });
    if (candidate.kind === "manual") return;
    similarCandidates.push(candidate);
  });

  return similarCandidates.sort(sortTaskCandidates);
};

const buildProjectWideAutoTargetCandidates = ({
  sourceTaskName,
  effectiveTaskName,
  sourceResourceName,
  excludeTaskIds,
  taskMatchIndex,
}: {
  sourceTaskName: string;
  effectiveTaskName: string;
  sourceResourceName?: string;
  excludeTaskIds: Set<string>;
  taskMatchIndex: TimeDoctorTaskMatchIndex;
}): TimeDoctorTaskMatchCandidate[] => {
  const context = createTaskCandidateContext({
    sourceTaskName,
    effectiveTaskName,
    sourceResourceName,
  });
  const exactTaskIds = new Set<string>();

  context.sourceKeys.forEach(sourceKey => {
    const matchingIds = taskMatchIndex.taskIdsByMatchKey.get(sourceKey);
    if (!matchingIds) return;
    matchingIds.forEach(taskId => {
      if (!excludeTaskIds.has(taskId)) {
        exactTaskIds.add(taskId);
      }
    });
  });

  if (context.sourceRuleMatch) {
    taskMatchIndex.nonParentEntries.forEach(entry => {
      if (excludeTaskIds.has(entry.task.id)) return;
      if (!isTimeDoctorCourseGroupMatch(context.sourceRuleMatch!, entry.groupName)) return;
      if (!hasCompatibleTimeDoctorTailKey(entry.taskTailKeys, context.sourceRuleMatch!.taskTailKey)) return;
      exactTaskIds.add(entry.task.id);
    });
  }

  const exactCandidates = Array.from(exactTaskIds)
    .map(taskId => taskMatchIndex.entriesByTaskId.get(taskId))
    .filter((entry): entry is TaskMatchIndexEntry => Boolean(entry))
    .map(entry => buildTaskCandidateFromEntry({ context, entry, scope: "project" }))
    .filter(candidate => candidate.kind === "exact")
    .sort(sortTaskCandidates);

  if (exactCandidates.length > 0) return exactCandidates;

  return [];
};

const buildProjectExactSearchCandidates = ({
  context,
  index,
  excludeTaskIds,
}: {
  context: TaskCandidateContext;
  index: TimeDoctorTaskSearchIndex;
  excludeTaskIds: Set<string>;
}): TimeDoctorTaskMatchCandidate[] => {
  const exactTaskIds = new Set<string>();

  context.sourceKeys.forEach(sourceKey => {
    const matchingIds = index.taskIdsByMatchKey.get(sourceKey);
    if (!matchingIds) return;
    matchingIds.forEach(taskId => {
      if (!excludeTaskIds.has(taskId)) {
        exactTaskIds.add(taskId);
      }
    });
  });

  if (context.sourceRuleMatch) {
    index.nonParentEntries.forEach(entry => {
      if (excludeTaskIds.has(entry.task.id)) return;
      if (!isTimeDoctorCourseGroupMatch(context.sourceRuleMatch!, entry.groupName)) return;
      if (!hasCompatibleTimeDoctorTailKey(entry.taskTailKeys, context.sourceRuleMatch!.taskTailKey)) return;
      exactTaskIds.add(entry.task.id);
    });
  }

  return Array.from(exactTaskIds)
    .map(taskId => index.entriesByTaskId.get(taskId))
    .filter((entry): entry is TaskMatchIndexEntry => Boolean(entry))
    .map(entry => buildTaskCandidateFromEntry({ context, entry, scope: "project" }))
    .filter(candidate => candidate.kind === "exact")
    .sort(sortTaskCandidates);
};

export const searchTimeDoctorTargetCandidates = ({
  decision,
  query,
  preview,
  searchIndex,
  catalogTaskTypes = [],
}: {
  decision: TimeDoctorImportDecisionItem;
  query: string;
  preview: Pick<
    TimeDoctorImportPreview,
    "tasksSnapshot" | "assignmentsSnapshot" | "groupsSnapshot" | "resourcesSnapshot" | "taskPassportsSnapshot"
  >;
  searchIndex?: TimeDoctorTaskSearchIndex;
  catalogTaskTypes?: TaskType[];
}): TimeDoctorTaskMatchCandidate[] => {
  const index = searchIndex || buildTimeDoctorTaskSearchIndex(preview);
  const searchKey = normalizeTaskMatchKey(query);
  const context = createTaskCandidateContext({
    sourceTaskName: decision.sourceTaskName,
    effectiveTaskName: decision.effectiveTaskName,
    sourceResourceName: decision.resourceName,
  });
  const sameResourceCandidateIds = new Set(decision.targetCandidates.map(candidate => candidate.id));
  const selectedTargetTaskId = decision.selectedTargetTaskId;
  const selectedTargetEntry = selectedTargetTaskId
    ? index.entriesByTaskId.get(selectedTargetTaskId) || null
    : null;
  const selectedTargetScope =
    selectedTargetTaskId && sameResourceCandidateIds.has(selectedTargetTaskId) ? "resource" : "project";
  const selectedTargetCandidate =
    selectedTargetEntry
      ? buildTaskCandidateFromEntry({
          context,
          entry: selectedTargetEntry,
          scope: selectedTargetScope,
        })
      : null;
  const selectedCatalogCandidate = decision.selectedCatalogTaskTypeId
    ? catalogTaskTypes
        .filter(taskType => taskType.id === decision.selectedCatalogTaskTypeId)
        .map(buildCatalogTaskCandidate)[0] || null
    : null;

  if (!searchKey) {
    const projectExactCandidates = decision.createNewTaskConfirmed
      ? buildProjectExactSearchCandidates({
          context,
          index,
          excludeTaskIds: sameResourceCandidateIds,
        })
      : [];

    return mergeUniqueTaskCandidates([
      selectedTargetCandidate ? [selectedTargetCandidate] : [],
      selectedCatalogCandidate ? [selectedCatalogCandidate] : [],
      decision.targetCandidates,
      projectExactCandidates,
    ]);
  }

  const queryKeys = buildTimeDoctorSearchKeys({
    query,
    sourceTaskName: decision.sourceTaskName,
    effectiveTaskName: decision.effectiveTaskName,
    sourceResourceName: decision.resourceName,
  });

  const matchesSearch = (taskName: string, groupName: string) =>
    matchesTimeDoctorTaskSearchKeys({
      queryKeys,
      taskKeys: buildTaskMatchKeys(taskName),
      groupKey: normalizeTaskMatchKey(groupName),
    });

  const resourceMatches = decision.targetCandidates.filter(candidate => matchesSearch(candidate.taskName, candidate.groupName));
  const projectMatches = index.nonParentEntries
    .filter(entry => !sameResourceCandidateIds.has(entry.task.id))
    .filter(entry =>
      matchesTimeDoctorTaskSearchKeys({
        queryKeys,
        taskKeys: entry.taskKeys,
        groupKey: entry.groupKey,
      })
    )
    .map(entry =>
      buildManualTaskCandidateFromEntry({
        context,
        entry,
        scope: "project",
      })
    )
    .sort(sortTaskCandidates);
  const catalogMatches = catalogTaskTypes
    .map(buildCatalogTaskCandidate)
    .filter(candidate => matchesSearch(candidate.taskName, candidate.groupName))
    .sort(sortTaskCandidates);

  return mergeUniqueTaskCandidates([
    selectedTargetCandidate ? [selectedTargetCandidate] : [],
    selectedCatalogCandidate ? [selectedCatalogCandidate] : [],
    resourceMatches,
    projectMatches,
    catalogMatches,
  ]);
};

const TIME_DOCTOR_TARGET_PASSPORT_FIELDS = [
  "taskId",
  "taskName",
  "groupId",
  "groupName",
  "epicId",
  "epicName",
  "assigneeIds",
  "assigneeNames",
  "workingDateKeys",
  "assignmentActualFingerprints",
  "startDateKey",
  "endDateKey",
  "status",
] as const satisfies ReadonlyArray<keyof TimeDoctorTargetPassport>;

const areTimeDoctorPassportValuesEqual = (
  left: TimeDoctorTargetPassport[keyof TimeDoctorTargetPassport],
  right: TimeDoctorTargetPassport[keyof TimeDoctorTargetPassport]
) => {
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => value === right[index])
    );
  }
  return left === right;
};

export const buildTimeDoctorTargetDriftMap = ({
  preview,
  tasks,
  assignments,
  groups,
  resources,
}: {
  preview: TimeDoctorImportPreview;
  tasks: Task[];
  assignments: TaskAssignment[];
  groups: Group[];
  resources: Resource[];
}): Map<string, TimeDoctorTargetDrift> => {
  const targetTaskIds = new Set(
    preview.decisions.flatMap(decision =>
      decision.selectedTargetTaskId ? [decision.selectedTargetTaskId] : []
    )
  );
  const expectedPassports = new Map(
    Array.from(targetTaskIds).flatMap(taskId => {
      const passport = preview.taskPassportsSnapshot[taskId];
      return passport ? [[taskId, passport] as const] : [];
    })
  );
  const livePassports = buildTimeDoctorTargetPassportMap({
    targetTaskIds,
    tasks,
    assignments,
    groups,
    resources,
  });
  const drifts = new Map<string, TimeDoctorTargetDrift>();

  preview.decisions.forEach(decision => {
    if (!decision.selectedTargetTaskId) return;
    const expectedPassport = expectedPassports.get(decision.selectedTargetTaskId);
    if (!expectedPassport) {
      drifts.set(decision.id, {
        decisionId: decision.id,
        targetTaskId: decision.selectedTargetTaskId,
        kind: "invalid-snapshot",
        changedFields: [],
        expectedPassport: null,
        livePassport: null,
      });
      return;
    }
    const livePassport = livePassports.get(decision.selectedTargetTaskId) ?? null;
    if (!livePassport) {
      drifts.set(decision.id, {
        decisionId: decision.id,
        targetTaskId: decision.selectedTargetTaskId,
        kind: "missing",
        changedFields: [],
        expectedPassport,
        livePassport: null,
      });
      return;
    }

    const changedFields = TIME_DOCTOR_TARGET_PASSPORT_FIELDS.filter(
      field => !areTimeDoctorPassportValuesEqual(expectedPassport[field], livePassport[field])
    );
    if (changedFields.length === 0) return;
    drifts.set(decision.id, {
      decisionId: decision.id,
      targetTaskId: decision.selectedTargetTaskId,
      kind: "changed",
      changedFields,
      expectedPassport,
      livePassport,
    });
  });

  return drifts;
};

export const refreshTimeDoctorTargetCandidates = ({
  preview,
  tasks,
  assignments,
  groups,
  resources,
  staleDecisionIds,
}: {
  preview: TimeDoctorImportPreview;
  tasks: Task[];
  assignments: TaskAssignment[];
  groups: Group[];
  resources: Resource[];
  staleDecisionIds: ReadonlySet<string>;
}): TimeDoctorImportPreview => {
  const tasksSnapshot = cloneTasks(tasks);
  const assignmentsSnapshot = cloneAssignments(assignments);
  const groupsSnapshot = groups.map(group => ({ ...group }));
  const resourcesSnapshot = resources.map(resource => ({
    ...resource,
    aliases: resource.aliases ? [...resource.aliases] : undefined,
  }));
  const taskMatchIndex = buildTimeDoctorTaskMatchIndex(
    tasksSnapshot,
    assignmentsSnapshot,
    groupsSnapshot,
    resourcesSnapshot
  );
  const mappedResourceById = new Map(
    preview.newResources.map(resource => [resource.id, resource.matchedResourceId])
  );
  const decisions = preview.decisions.map(decision => {
    const effectiveResourceId = mappedResourceById.get(decision.resourceId) || decision.resourceId;
    const targetCandidates = decision.administrativeCategory
      ? []
      : buildTaskMatchCandidatesForResource({
          sourceTaskName: decision.sourceTaskName,
          effectiveTaskName: decision.effectiveTaskName,
          sourceResourceName: decision.resourceName,
          resourceId: effectiveResourceId,
          tasks: tasksSnapshot,
          assignments: assignmentsSnapshot,
          groups: groupsSnapshot,
          resources: resourcesSnapshot,
          taskMatchIndex,
        });
    if (!staleDecisionIds.has(decision.id)) {
      return { ...decision, targetCandidates };
    }
    return {
      ...decision,
      selectedTargetTaskId: null,
      createNewTaskConfirmed: false,
      collisionPolicy: null,
      targetCandidates,
    };
  });
  const taskPassportsSnapshot = collectTimeDoctorTaskPassports(decisions, taskMatchIndex);

  return {
    ...preview,
    decisions,
    tasksSnapshot,
    assignmentsSnapshot,
    groupsSnapshot,
    resourcesSnapshot,
    taskPassportsSnapshot,
  };
};

const parseDateKeyTime = (dateKey: string) => {
  const match = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/u);
  if (!match) return null;
  const [, year, month, day] = match;
  return Date.UTC(Number(year), Number(month) - 1, Number(day));
};

const getTaskStartTime = (task: Task | undefined) => {
  if (!task?.startDate) return null;
  const value = task.startDate instanceof Date ? task.startDate : new Date(task.startDate);
  if (Number.isNaN(value.getTime())) return null;
  return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
};

const getTaskWorkingDateKeySet = (task: Task | undefined) => {
  if (!task) return new Set<string>();
  return new Set(getTaskWorkingDates(task).map(formatDateKey));
};

const pickDateSafeExactTargetTaskId = (
  candidates: TimeDoctorTaskMatchCandidate[],
  options?: { tasksById?: Map<string, Task>; dateKeys?: string[] }
) => {
  if (!options?.tasksById || !options.dateKeys || options.dateKeys.length === 0) return null;
  const importDateKeys = new Set(options.dateKeys);
  const coveredCandidates = candidates.filter(candidate => {
    const workingDateKeys = getTaskWorkingDateKeySet(options.tasksById?.get(candidate.id));
    return Array.from(importDateKeys).some(dateKey => workingDateKeys.has(dateKey));
  });
  if (coveredCandidates.length === 1) return coveredCandidates[0].id;
  if (coveredCandidates.length > 1) return null;

  const importTimes = options.dateKeys
    .map(parseDateKeyTime)
    .filter((value): value is number => value !== null);
  if (importTimes.length === 0) return null;

  const ranked = candidates
    .map(candidate => {
      const taskTime = getTaskStartTime(options.tasksById?.get(candidate.id));
      if (taskTime === null) return null;
      const distance = Math.min(...importTimes.map(importTime => Math.abs(taskTime - importTime)));
      return { candidate, distance };
    })
    .filter((item): item is { candidate: TimeDoctorTaskMatchCandidate; distance: number } => Boolean(item))
    .sort((left, right) => left.distance - right.distance || left.candidate.taskName.localeCompare(right.candidate.taskName, "ru"));

  if (ranked.length === 0) return null;
  if (ranked.length > 1 && ranked[0].distance === ranked[1].distance) return null;
  return ranked[0].candidate.id;
};

const getLiteralExactCandidates = (candidates: TimeDoctorTaskMatchCandidate[]) =>
  candidates.filter(candidate => candidate.kind === "exact" && candidate.matchEvidence === "literal");

const hasStrictTimeDoctorTitleMatch = (sourceTaskName: string, targetTaskName: string) => {
  if (normalizeTaskMatchKey(sourceTaskName) === normalizeTaskMatchKey(targetTaskName)) return true;
  const sourceRuleMatch = matchTimeDoctorTitleRule(sourceTaskName);
  const targetRuleMatch = matchTimeDoctorTitleRule(targetTaskName);
  return Boolean(
    sourceRuleMatch &&
      targetRuleMatch &&
      sourceRuleMatch.canonicalTaskKey === targetRuleMatch.canonicalTaskKey
  );
};

const hasTimeDoctorResourceMatch = (
  decision: Pick<TimeDoctorImportDecisionItem, "resourceId">,
  assessment: Pick<TimeDoctorDecisionAssessment, "targetTask"> &
    Partial<Pick<TimeDoctorDecisionAssessment, "targetAssignment">>
) => {
  if (!assessment.targetTask) return false;
  if (assessment.targetAssignment) return isPlannedTaskAssignment(assessment.targetAssignment);
  return assessment.targetTask.assignedResources?.includes(decision.resourceId) ?? false;
};

const pickAutoTargetTaskId = (
  candidates: TimeDoctorTaskMatchCandidate[],
  options?: { tasksById?: Map<string, Task>; dateKeys?: string[] }
): string | null => {
  const autoEligibleCandidates = candidates.filter(candidate => {
    const task = options?.tasksById?.get(candidate.id);
    return !(candidate.scope === "project" && task?.status === "done");
  });
  const exactCandidates = autoEligibleCandidates.filter(candidate => candidate.kind === "exact");
  const literalExactCandidates = getLiteralExactCandidates(exactCandidates);
  const highConfidenceSimilar = autoEligibleCandidates.filter(
    candidate => candidate.kind === "similar" && candidate.score >= HIGH_CONFIDENCE_MATCH_SCORE
  );
  if (literalExactCandidates.length === 1) return literalExactCandidates[0].id;
  if (literalExactCandidates.length > 1) {
    return pickDateSafeExactTargetTaskId(literalExactCandidates, options);
  }
  if (exactCandidates.length === 1) return exactCandidates[0].id;
  if (exactCandidates.length > 1) {
    const nearestExactTargetTaskId = pickDateSafeExactTargetTaskId(exactCandidates, options);
    if (nearestExactTargetTaskId) return nearestExactTargetTaskId;
  }
  if (exactCandidates.length === 0 && highConfidenceSimilar.length === 1) return highConfidenceSimilar[0].id;
  return null;
};

const buildTargetEvaluation = (
  decision: TimeDoctorImportDecisionItem,
  tasksById: Map<string, Task>,
  groupsById: Map<string, Group>,
  assignmentByKey: Map<string, TaskAssignment>,
  options: { forceAppendSourceRows?: boolean } = {},
): RowTargetEvaluation => {
  const targetTask = decision.selectedTargetTaskId ? tasksById.get(decision.selectedTargetTaskId) || null : null;
  const targetAssignment = targetTask
    ? assignmentByKey.get(`${targetTask.id}|${decision.resourceId}`) || null
    : null;

  const recordedSourceRowIds = new Set(
    Object.values(targetAssignment?.actualProvenance ?? {})
      .flat()
      .map(ref => ref.sourceRowId),
  );
  const sourceRows = (decision.sourceRows ?? []).filter(row => !recordedSourceRowIds.has(row.sourceRowId));
  const isTimeTracker = Boolean(decision.sourceRows?.some(row => row.timeTracker));
  const incomingDaily = sourceRows.length > 0
    ? sourceRows.reduce<Record<string, number>>((daily, row) => {
        daily[row.dateKey] = roundHoursValue(
          (daily[row.dateKey] ?? 0) + row.hours,
          TIME_DOCTOR_IMPORTED_HOURS_PRECISION,
        );
        return daily;
      }, {})
    : (decision.sourceRows?.length ?? 0) > 0
      ? {}
      : decision.incomingDaily;

  const targetGroupName = targetTask
    ? groupsById.get(targetTask.groupId)?.name || "—"
    : decision.groupNameHint;

  if (!targetTask) {
    const mergedDaily = { ...incomingDaily };
    const dateKeys = Object.keys(mergedDaily).sort();
    const mergedActualHours = roundHoursValue(
      Object.values(mergedDaily).reduce((sum, value) => sum + value, 0),
      TIME_DOCTOR_IMPORTED_HOURS_PRECISION
    );
    return {
      targetTask: null,
      targetAssignment: null,
      targetGroupName,
      duplicateDateKeys: [],
      conflictDateKeys: [],
      newDateKeys: dateKeys,
      legacyUndatedHours: 0,
      mergedDaily,
      mergedActualHours,
      appliedDaily: mergedDaily,
      appliedSourceRows: sourceRows,
    };
  }

  const existingDaily = targetAssignment?.actualDaily ? { ...targetAssignment.actualDaily } : {};
  const legacyUndatedHours = isTimeTracker && targetAssignment
    ? Math.max(0, getTimeTrackerReviewAssignmentResidualHours(targetAssignment))
    : getLegacyUndatedActualHours(targetAssignment, existingDaily);
  const legacyFallbackDateKey = legacyUndatedHours > 0 ? getLegacyUndatedFallbackDateKey(targetTask) : null;
  if (legacyFallbackDateKey) {
    existingDaily[legacyFallbackDateKey] = roundHoursValue(
      (existingDaily[legacyFallbackDateKey] || 0) + legacyUndatedHours,
      TIME_DOCTOR_IMPORTED_HOURS_PRECISION
    );
  }
  const duplicateDateKeys: string[] = [];
  const conflictDateKeys: string[] = [];
  const newDateKeys: string[] = [];

  Object.keys(incomingDaily).sort().forEach(dateKey => {
    const incoming = incomingDaily[dateKey] || 0;
    if (Object.prototype.hasOwnProperty.call(existingDaily, dateKey)) {
      const existing = existingDaily[dateKey] || 0;
      if (!options.forceAppendSourceRows && Math.abs(existing - incoming) < 0.01) {
        duplicateDateKeys.push(dateKey);
      } else {
        conflictDateKeys.push(dateKey);
      }
      return;
    }
    newDateKeys.push(dateKey);
  });

  const mergedDaily: Record<string, number> = { ...existingDaily };
  const safeTimeTrackerCollisionDates = new Set(conflictDateKeys.filter(dateKey => {
    if (legacyUndatedHours > 0 && legacyFallbackDateKey === dateKey) return false;
    const rows = sourceRows.filter(row => row.dateKey === dateKey);
    return rows.length > 0 && rows.every(row => row.timeTracker && (
      row.timeTracker.reference === null || !hasForeignTimeTrackerReviewContribution(row, targetAssignment)
    ));
  }));

  newDateKeys.forEach(dateKey => {
    mergedDaily[dateKey] = incomingDaily[dateKey] || 0;
  });

  conflictDateKeys.forEach(dateKey => {
    const existing = existingDaily[dateKey] || 0;
    const incoming = incomingDaily[dateKey] || 0;
    if (decision.collisionPolicy === "sum" || (!decision.collisionPolicy && safeTimeTrackerCollisionDates.has(dateKey))) {
      mergedDaily[dateKey] = roundHoursValue(existing + incoming, TIME_DOCTOR_IMPORTED_HOURS_PRECISION);
      return;
    }
    if (decision.collisionPolicy === "replace") {
      mergedDaily[dateKey] = incoming;
    }
  });

  if (isTimeTracker) Object.keys(incomingDaily).forEach(dateKey => {
    if (conflictDateKeys.includes(dateKey) && !safeTimeTrackerCollisionDates.has(dateKey) && !decision.collisionPolicy) return;
    mergedDaily[dateKey] = getTimeTrackerReviewCellHours(
      existingDaily[dateKey] ?? 0, targetAssignment?.actualProvenance?.[dateKey] ?? [],
      sourceRows.filter(row => row.dateKey === dateKey), incomingDaily[dateKey] > 0 ? decision.collisionPolicy : null,
    );
  });

  const mergedActualHours = isTimeTracker ? getTimeTrackerReviewAssignmentHours({
    taskId: targetTask.id, resourceId: decision.resourceId, units: targetAssignment?.units ?? 0,
    actualHours: targetAssignment?.actualHours ?? 0,
    actualDaily: mergedDaily, actualProvenance: appendTimeTrackerReviewReferences({
      assignment: targetAssignment ?? undefined, rows: sourceRows, policy: decision.collisionPolicy,
    }),
  }) : roundHoursValue(
    Object.values(mergedDaily).reduce((sum, value) => sum + value, 0),
    TIME_DOCTOR_IMPORTED_HOURS_PRECISION
  );

  const appliedDaily: Record<string, number> = {};
  Object.keys(mergedDaily)
    .sort()
    .forEach(dateKey => {
      const existing = existingDaily[dateKey];
      const nextValue = mergedDaily[dateKey];
      if (existing === undefined || roundHoursValue(existing) !== roundHoursValue(nextValue)
        || (isTimeTracker && Object.prototype.hasOwnProperty.call(incomingDaily, dateKey))) {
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
    legacyUndatedHours,
    mergedDaily,
    mergedActualHours,
    appliedDaily,
    appliedSourceRows: sourceRows.filter(row => Object.prototype.hasOwnProperty.call(appliedDaily, row.dateKey) || (row.timeTracker && !row.timeTracker.reference)),
    sourceCollisionSafe: conflictDateKeys.length > 0 && safeTimeTrackerCollisionDates.size === conflictDateKeys.length,
  };
};

const buildAdministrativeEvaluation = (
  decision: TimeDoctorImportDecisionItem,
  facts: readonly AdministrativeWorkloadFact[]
): RowTargetEvaluation => {
  const recordedSourceRowIds = new Set(
    facts.flatMap(fact => (fact.provenance ?? []).map(source => source.sourceRowId))
  );
  const allSourceRows = decision.sourceRows ?? [];
  const appliedSourceRows = allSourceRows.filter(row => !recordedSourceRowIds.has(row.sourceRowId));
  const appliedDaily = appliedSourceRows.length > 0
    ? appliedSourceRows.reduce<Record<string, number>>((daily, row) => {
        daily[row.dateKey] = roundHoursValue(
          (daily[row.dateKey] ?? 0) + row.hours,
          TIME_DOCTOR_IMPORTED_HOURS_PRECISION
        );
        return daily;
      }, {})
    : allSourceRows.length > 0
      ? {}
      : { ...decision.incomingDaily };
  const appliedDateKeys = new Set(Object.keys(appliedDaily));
  const duplicateDateKeys = Array.from(
    new Set(allSourceRows.filter(row => !appliedDateKeys.has(row.dateKey)).map(row => row.dateKey))
  ).sort();
  const newDateKeys = Object.keys(appliedDaily).sort();
  const isTimeTracker = allSourceRows.some(row => row.timeTracker);
  const existingDaily: Record<string, number> = {};
  const actualProvenance: NonNullable<TaskAssignment["actualProvenance"]> = {};
  if (isTimeTracker) facts.forEach(fact => {
    if (fact.resourceId !== decision.resourceId || fact.category !== decision.administrativeCategory) return;
    const dateKey = formatProjectDateKey(new Date(fact.date));
    existingDaily[dateKey] = roundHoursValue((existingDaily[dateKey] ?? 0) + fact.hours);
    actualProvenance[dateKey] = [...(actualProvenance[dateKey] ?? []), ...(fact.provenance ?? [])];
  });
  const targetAssignment: TaskAssignment | null = isTimeTracker ? {
    taskId: "", resourceId: decision.resourceId, units: 0,
    actualHours: sumDailyHours(existingDaily), actualDaily: existingDaily, actualProvenance,
  } : null;
  const conflictDateKeys = isTimeTracker
    ? newDateKeys.filter(dateKey => (existingDaily[dateKey] ?? 0) > 0 && appliedDaily[dateKey] > 0)
    : [];
  const safeCollisionDates = new Set(conflictDateKeys.filter(dateKey => appliedSourceRows
    .filter(row => row.dateKey === dateKey).every(row => !hasForeignTimeTrackerReviewContribution(row, targetAssignment))));
  const mergedDaily = { ...appliedDaily };
  if (isTimeTracker) newDateKeys.forEach(dateKey => {
    const incoming = appliedDaily[dateKey];
    const existing = existingDaily[dateKey] ?? 0;
    mergedDaily[dateKey] = conflictDateKeys.includes(dateKey) && !safeCollisionDates.has(dateKey) && !decision.collisionPolicy
        ? existing
        : getTimeTrackerReviewCellHours(existing, actualProvenance[dateKey] ?? [], appliedSourceRows.filter(row => row.dateKey === dateKey), incoming > 0 ? decision.collisionPolicy : null);
  });
  const mergedActualHours = roundHoursValue(
    Object.values(mergedDaily).reduce((sum, hours) => sum + hours, 0),
    TIME_DOCTOR_IMPORTED_HOURS_PRECISION
  );
  return {
    targetTask: null,
    targetAssignment,
    targetGroupName: "Админка",
    duplicateDateKeys,
    conflictDateKeys,
    newDateKeys: isTimeTracker ? newDateKeys.filter(dateKey => !(existingDaily[dateKey] > 0)) : newDateKeys,
    legacyUndatedHours: 0,
    mergedDaily,
    mergedActualHours,
    appliedDaily,
    appliedSourceRows,
    sourceCollisionSafe: conflictDateKeys.length > 0 && conflictDateKeys.length === safeCollisionDates.size,
  };
};

export const assessTimeDoctorDecision = (
  decision: TimeDoctorImportDecisionItem,
  preview: Pick<
    TimeDoctorImportPreview,
    "tasksSnapshot" | "assignmentsSnapshot" | "administrativeWorkloadFactsSnapshot" | "groupsSnapshot"
  > & Partial<Pick<TimeDoctorImportPreview, "decisions" | "timeTracker" | "timeTrackerBasePrepared">>,
  options: { batchContinuation?: boolean } = {},
): TimeDoctorDecisionAssessment => {
  const prepared = prepareTimeTrackerReviewBase({
    ...preview,
    decisions: preview.decisions?.map(item => item.id === decision.id ? decision : item) ?? [decision],
  });
  const tasksById = new Map(prepared.tasksSnapshot.map(task => [task.id, task]));
  const groupsById = new Map(prepared.groupsSnapshot.map(group => [group.id, group]));
  const assignmentByKey = buildAssignmentMap(prepared.assignmentsSnapshot);

  const base = decision.administrativeCategory
    ? buildAdministrativeEvaluation(decision, prepared.administrativeWorkloadFactsSnapshot ?? [])
    : buildTargetEvaluation(decision, tasksById, groupsById, assignmentByKey, {
        forceAppendSourceRows: options.batchContinuation || Boolean(preview.timeTracker),
      });
  const requiresCollisionPolicy =
    decision.include &&
    (base.targetTask !== null || Boolean(decision.administrativeCategory && decision.sourceRows?.some(row => row.timeTracker))) &&
    base.conflictDateKeys.length > 0 &&
    !base.sourceCollisionSafe &&
    !options.batchContinuation;

  return {
    ...base,
    requiresCollisionPolicy,
    hasBlockingCollisionPolicy: requiresCollisionPolicy && !decision.collisionPolicy,
  };
};

type SimulatedTimeDoctorDecision = {
  decision: TimeDoctorImportDecisionItem;
  effectiveDecision: TimeDoctorImportDecisionItem;
  assessment: TimeDoctorDecisionAssessment;
  effectiveResourceId: string;
  targetKey: string;
  dateKey: string;
  rowNumber: number;
  existingHours: number;
  resultingHours: number;
  applied: boolean;
};

type TimeDoctorAffectedMetric = {
  resourceId: string;
  existingHours: number;
  existingAmount: number;
  resultingHours: number;
  resultingAmount: number;
};

export const getTimeDoctorEffectiveTargetIdentityKey = (
  decision: TimeDoctorImportDecisionItem,
  effectiveResourceId = decision.resourceId,
) => {
  if (decision.administrativeCategory) {
    return `administrative:${effectiveResourceId}:${decision.administrativeCategory}`;
  }
  if (decision.selectedTargetTaskId) return `task:${decision.selectedTargetTaskId}`;

  const sourceIdentity = decision.sourceRows?.some(row => row.timeTracker) && decision.targetIdentityKey
    ? `${decision.targetIdentityKey}|resource:${effectiveResourceId}`
    : [
    normalizeTaskMatchKey(decision.sourceProjectName),
    normalizeTaskMatchKey(decision.sourceTaskName),
    effectiveResourceId,
  ].join("|");
  if (decision.selectedCatalogTaskTypeId) {
    return `${sourceIdentity}|catalog:${decision.selectedCatalogTaskTypeId}`;
  }

  const newTaskName = (decision.newTaskName ?? decision.effectiveTaskName).trim();
  return `${sourceIdentity}|new:${normalizeTaskMatchKey(newTaskName || decision.effectiveTaskName)}`;
};

export const getTimeDoctorDecisionBatchKey = (
  decision: TimeDoctorImportDecisionItem,
  effectiveResourceId = decision.resourceId,
) => {
  const dateKey = decision.sourceRows?.[0]?.dateKey ?? decision.dateKeys[0] ?? "";
  return `${getTimeDoctorEffectiveTargetIdentityKey(decision, effectiveResourceId)}|resource:${effectiveResourceId}|date:${dateKey}`;
};

const createSimulatedTimeDoctorTask = ({
  decision,
  taskId,
  groupId,
}: {
  decision: TimeDoctorImportDecisionItem;
  taskId: string;
  groupId: string;
}): Task => {
  const startDate = parseDateKey(decision.dateKeys[0] ?? "") ?? new Date(0);
  return {
    id: taskId,
    name: (decision.newTaskName ?? decision.effectiveTaskName).trim() || decision.effectiveTaskName,
    startDate,
    duration: 1,
    dependencies: [],
    status: decision.completionAction === "mark-done" ? "done" : "todo",
    groupId,
    parentId: null,
    isParent: false,
    isCollapsed: false,
    level: 0,
    order: 0,
    progress: decision.completionAction === "mark-done" ? 100 : 0,
    assignedResources: [decision.resourceId],
  };
};

const simulateTimeDoctorDecisions = ({
  preview,
  resolveResourceId,
}: {
  preview: TimeDoctorImportPreview;
  resolveResourceId?: ResolveResourceId;
}) => {
  const prepared = prepareTimeTrackerReviewBase(preview);
  const tasksById = new Map(prepared.tasksSnapshot.map(task => [task.id, task]));
  const groupsById = new Map(prepared.groupsSnapshot.map(group => [group.id, group]));
  const assignmentByKey = buildAssignmentMap(prepared.assignmentsSnapshot);
  const createdTargetIdByIdentity = new Map<string, string>();
  let administrativeFacts = prepared.administrativeWorkloadFactsSnapshot ?? [];
  const appliedBatchDateKeys = new Set<string>();
  const steps: SimulatedTimeDoctorDecision[] = [];

  preview.decisions.forEach(decision => {
    const effectiveResourceId = resolveResourceId ? resolveResourceId(decision.resourceId) : decision.resourceId;
    const targetIdentityKey = getTimeDoctorEffectiveTargetIdentityKey(decision, effectiveResourceId);
    const batchKey = getTimeDoctorDecisionBatchKey(decision, effectiveResourceId);
    const isBatchContinuation = appliedBatchDateKeys.has(batchKey);
    const simulatedTargetId = decision.selectedTargetTaskId
      ? null
      : createdTargetIdByIdentity.get(targetIdentityKey) ?? null;
    const effectiveDecision: TimeDoctorImportDecisionItem = {
      ...decision,
      resourceId: effectiveResourceId,
      selectedTargetTaskId: decision.selectedTargetTaskId ?? simulatedTargetId,
      // A later source row from the same current file continues the already
      // resolved daily batch. It must append to that batch, not collide with it.
      collisionPolicy: isBatchContinuation ? "sum" : decision.collisionPolicy,
    };
    const base = effectiveDecision.administrativeCategory
      ? buildAdministrativeEvaluation(
          effectiveDecision,
          administrativeFacts
        )
      : buildTargetEvaluation(effectiveDecision, tasksById, groupsById, assignmentByKey, {
          forceAppendSourceRows: isBatchContinuation || Boolean(preview.timeTracker),
        });
    const requiresCollisionPolicy =
      effectiveDecision.include &&
      (base.targetTask !== null || Boolean(effectiveDecision.administrativeCategory && effectiveDecision.sourceRows?.some(row => row.timeTracker))) &&
      base.conflictDateKeys.length > 0 &&
      !base.sourceCollisionSafe &&
      !isBatchContinuation;
    const assessment: TimeDoctorDecisionAssessment = {
      ...base,
      requiresCollisionPolicy,
      hasBlockingCollisionPolicy: requiresCollisionPolicy && !effectiveDecision.collisionPolicy,
    };
    const sourceRow = effectiveDecision.sourceRows?.[0];
    const dateKey = sourceRow?.dateKey ?? effectiveDecision.dateKeys[0] ?? "";
    const rowNumber = sourceRow?.rowNumber ?? Number.MAX_SAFE_INTEGER;
    const targetAssignmentDateHours = dateKey
      ? assessment.targetAssignment?.actualDaily?.[dateKey]
      : undefined;
    const existingHours = Number.isFinite(targetAssignmentDateHours)
      ? targetAssignmentDateHours!
      : assessment.legacyUndatedHours > 0 && dateKey && Object.prototype.hasOwnProperty.call(assessment.mergedDaily, dateKey)
        ? assessment.legacyUndatedHours
        : 0;
    const resultingHours = dateKey && Object.prototype.hasOwnProperty.call(assessment.mergedDaily, dateKey)
      ? assessment.mergedDaily[dateKey] ?? existingHours
      : existingHours;
    const hasAppliedHours = Object.values(assessment.appliedDaily).some(hours => Number.isFinite(hours) && hours >= 0)
      || Boolean(effectiveDecision.sourceRows?.some(row => row.timeTracker?.previous && !row.timeTracker.reference));
    const canMaterializeTarget =
      effectiveDecision.administrativeCategory ||
      assessment.targetTask ||
      effectiveDecision.createNewTaskConfirmed ||
      Boolean(effectiveDecision.selectedCatalogTaskTypeId);
    const applied = Boolean(
      effectiveDecision.include &&
      !assessment.hasBlockingCollisionPolicy &&
      hasAppliedHours &&
      canMaterializeTarget
    );

    let targetKey = effectiveDecision.administrativeCategory
      ? `admin:${effectiveResourceId}:${effectiveDecision.administrativeCategory}`
      : assessment.targetTask?.id ?? `new:${targetIdentityKey}`;

    if (applied && effectiveDecision.administrativeCategory && effectiveDecision.sourceRows?.some(row => row.timeTracker)) {
      const category = effectiveDecision.administrativeCategory;
      const provenance = appendTimeTrackerReviewReferences({
        assignment: assessment.targetAssignment ?? undefined, rows: assessment.appliedSourceRows,
        policy: effectiveDecision.collisionPolicy,
      });
      Object.entries(assessment.mergedDaily).forEach(([dateKey, hours]) => {
        administrativeFacts = administrativeFacts.filter(fact => fact.resourceId !== effectiveResourceId
          || fact.category !== category || formatProjectDateKey(new Date(fact.date)) !== dateKey);
        const refs = provenance?.[dateKey] ?? [];
        if (hours || refs.length) administrativeFacts.push({
          id: `review-admin:${effectiveResourceId}:${category}:${dateKey}`, resourceId: effectiveResourceId,
          category, date: parseProjectDateKey(dateKey), hours, provenance: refs,
        });
      });
    }
    if (applied && !effectiveDecision.administrativeCategory) {
      let targetTask = assessment.targetTask;
      if (!targetTask) {
        const simulatedTaskId = `td-simulated-target-${createdTargetIdByIdentity.size + 1}`;
        targetTask = createSimulatedTimeDoctorTask({
          decision: effectiveDecision,
          taskId: simulatedTaskId,
          groupId: preview.groupsSnapshot[0]?.id ?? "td-simulated-group",
        });
        tasksById.set(targetTask.id, targetTask);
        createdTargetIdByIdentity.set(targetIdentityKey, targetTask.id);
        targetKey = targetTask.id;
      }
      assignmentByKey.set(`${targetTask.id}|${effectiveResourceId}`, {
        taskId: targetTask.id,
        resourceId: effectiveResourceId,
        units: assessment.targetAssignment?.units ?? 100,
        actualHours: assessment.mergedActualHours,
        actualDaily: { ...assessment.mergedDaily },
        actualProvenance: preview.timeTracker ? appendTimeTrackerReviewReferences({
          assignment: assessment.targetAssignment ?? undefined, rows: assessment.appliedSourceRows,
          policy: effectiveDecision.collisionPolicy,
        }) : assessment.targetAssignment?.actualProvenance,
      });
    }
    if (applied) appliedBatchDateKeys.add(batchKey);

    steps.push({
      decision,
      effectiveDecision,
      assessment,
      effectiveResourceId,
      targetKey,
      dateKey,
      rowNumber,
      existingHours,
      resultingHours,
      applied,
    });
  });

  return steps;
};

export const buildTimeDoctorMaterializationPlan = (preview: TimeDoctorImportPreview) => {
  const aliases = new Map(preview.newResources.map(r => [r.id, r.matchedResourceId || r.id]));
  const steps = simulateTimeDoctorDecisions({ preview, resolveResourceId: id => aliases.get(id) || id });
  const appliedDecisionIds = new Set(steps.filter(step => step.applied).map(step => step.decision.id));
  const decisions = preview.decisions.filter(decision => appliedDecisionIds.has(decision.id));
  const resourceIds = new Set(decisions.map(decision => decision.resourceId));
  return {
    decisions,
    decisionIds: new Set(decisions.map(decision => decision.id)),
    resourceIds,
    newResources: preview.newResources.filter(resource => resourceIds.has(resource.id)),
  };
};

export type TimeDoctorNewTargetAggregate = {
  plannedHours: number;
  dateKeys: string[];
};

export const buildTimeDoctorNewTargetAggregates = (preview: TimeDoctorImportPreview) => {
  const aggregatesByTargetIdentity = new Map<string, TimeDoctorNewTargetAggregate>();
  const aliases = new Map(preview.newResources.map(r => [r.id, r.matchedResourceId || r.id]));
  buildTimeDoctorMaterializationPlan(preview).decisions.forEach(decision => {
    if (
      decision.administrativeCategory ||
      decision.selectedTargetTaskId ||
      decision.selectedCatalogTaskTypeId ||
      !decision.createNewTaskConfirmed
    ) {
      return;
    }
    const targetIdentityKey = getTimeDoctorEffectiveTargetIdentityKey(decision, aliases.get(decision.resourceId));
    const current = aggregatesByTargetIdentity.get(targetIdentityKey) ?? { plannedHours: 0, dateKeys: [] };
    aggregatesByTargetIdentity.set(targetIdentityKey, {
      plannedHours: roundHoursValue(
        current.plannedHours + decision.totalHours,
        TIME_DOCTOR_IMPORTED_HOURS_PRECISION,
      ),
      dateKeys: Array.from(new Set([...current.dateKeys, ...decision.dateKeys])).sort(),
    });
  });
  return aggregatesByTargetIdentity;
};

export const buildTimeDoctorNewTargetPlannedHours = (preview: TimeDoctorImportPreview) => {
  return new Map(
    Array.from(buildTimeDoctorNewTargetAggregates(preview)).map(([targetIdentityKey, aggregate]) => [
      targetIdentityKey,
      aggregate.plannedHours,
    ])
  );
};

const getResourceDisplayName = (resource: Resource) => {
  const fullName = `${resource.firstName} ${resource.lastName}`.trim();
  return fullName || resource.nickname || "Без имени";
};

const getTimeDoctorResourceName = (
  resourceId: string,
  resource: Resource | null,
  newResource: TimeDoctorImportNewResource | null,
  fallbackName: string
) => {
  if (resource) return getResourceDisplayName(resource);
  if (newResource) {
    const fullName = `${newResource.firstName} ${newResource.lastName}`.trim();
    return fullName || newResource.nickname || newResource.sourceName || fallbackName || "Без имени";
  }
  return fallbackName || resourceId || "Без имени";
};

const getEffectiveTimeDoctorRate = ({
  resourceId,
  resource,
  newResource,
  resourceRates,
  date,
}: {
  resourceId: string;
  resource: Resource | null;
  newResource: TimeDoctorImportNewResource | null;
  resourceRates: ResourceRateEntry[];
  date: Date;
}) => {
  const rateEntries = resourceRates
    .filter((entry) => entry.resourceId === resourceId)
    .filter((entry) => entry.effectiveDate instanceof Date && !Number.isNaN(entry.effectiveDate.getTime()));
  const matchedRate = findEffectiveEntry(rateEntries, date, entry => entry.effectiveDate);
  if (matchedRate && typeof matchedRate.hourlyRate === "number") return matchedRate.hourlyRate;
  if (resource && typeof resource.hourlyRate === "number") return resource.hourlyRate;
  if (newResource && typeof newResource.hourlyRate === "number") return newResource.hourlyRate;
  return 0;
};

export const buildTimeDoctorImportEffectSummary = ({
  preview,
  resources,
  resourceRates,
  originalRates = resourceRates,
}: {
  preview: TimeDoctorImportPreview;
  resources: Resource[];
  resourceRates: ResourceRateEntry[];
  originalRates?: ResourceRateEntry[];
}): TimeDoctorImportEffectSummary => {
  const resourceById = new Map(resources.map((resource) => [resource.id, resource]));
  const resultingResources = originalRates === resourceRates ? resourceById :
    new Map(withChangedActiveRates(resources, originalRates, resourceRates).map(resource => [resource.id, resource]));
  const newResourceById = new Map(preview.newResources.map((resource) => [resource.id, resource]));
  const resolveResourceId = (resourceId: string) =>
    newResourceById.get(resourceId)?.matchedResourceId || resourceId;
  const steps = simulateTimeDoctorDecisions({ preview, resolveResourceId });
  const prepared = prepareTimeTrackerReviewBase(preview);
  const incomingByResource = new Map<string, { hours: number; amount: number }>();
  const affectedByKey = new Map<string, TimeDoctorAffectedMetric>();
  const metricMoney = (value: number) => preview.timeTracker ? value : roundMoneyValue(value);
  const exactCellHours = (hours: number, refs: ActualWorkSourceRef[] = []) => {
    const seconds = refs.filter(ref => ref.source === "time-tracker").reduce((sum, ref) => sum + ref.seconds, 0);
    return seconds / 3600 + roundHoursValue(hours - roundHoursValue(seconds / 3600));
  };
  const administrativeCurrentHours = new Map<string, number>();
  (prepared.administrativeWorkloadFactsSnapshot ?? []).forEach(fact => {
    const factDate = fact.date instanceof Date ? fact.date : new Date(fact.date);
    if (Number.isNaN(factDate.getTime())) return;
    const key = `${fact.resourceId}|${fact.category}|${preview.timeTracker ? formatProjectDateKey(factDate) : formatDateKey(factDate)}`;
    administrativeCurrentHours.set(key, roundHoursValue(
      (administrativeCurrentHours.get(key) ?? 0) + Math.max(0, fact.hours),
      TIME_DOCTOR_IMPORTED_HOURS_PRECISION,
    ));
  });
  if (preview.timeTracker) {
    const originalHoursByCell = new Map<string, number>();
    preview.assignmentsSnapshot.forEach(assignment => {
      Object.entries(assignment.actualDaily ?? {}).forEach(([dateKey, hours]) => {
        originalHoursByCell.set(`${assignment.taskId}|${assignment.resourceId}|${dateKey}`, exactCellHours(hours, assignment.actualProvenance?.[dateKey]));
      });
    });
    (preview.administrativeWorkloadFactsSnapshot ?? []).forEach(fact => {
      const factDate = fact.date instanceof Date ? fact.date : new Date(fact.date);
      if (Number.isNaN(factDate.getTime())) return;
      const key = `admin:${fact.resourceId}:${fact.category}|${fact.resourceId}|${formatProjectDateKey(factDate)}`;
      originalHoursByCell.set(key, (originalHoursByCell.get(key) ?? 0) + exactCellHours(fact.hours, fact.provenance));
    });
    steps.filter(step => step.applied).forEach(step => {
      (step.decision.sourceRows ?? []).forEach(row => {
        const old = row.timeTracker?.previous;
        if (!old) return;
        const date = parseDateKey(old.dateKey);
        if (!date) return;
        const targetKey = old.taskId ?? `admin:${old.resourceId}:${old.category}`;
        const key = `${targetKey}|${old.resourceId}|${old.dateKey}`;
        const rate = getEffectiveTimeDoctorRate({ resourceId: old.resourceId, resource: resultingResources.get(old.resourceId) ?? null, newResource: null, resourceRates, date });
        const oldRate = getEffectiveTimeDoctorRate({ resourceId: old.resourceId, resource: resourceById.get(old.resourceId) ?? null, newResource: null, resourceRates: originalRates, date });
        const originalHours = originalHoursByCell.get(key) ?? 0;
        const metric = affectedByKey.get(key) ?? {
          resourceId: old.resourceId, existingHours: originalHours, existingAmount: metricMoney(originalHours * oldRate),
          resultingHours: originalHours, resultingAmount: metricMoney(originalHours * rate),
        };
        metric.resultingHours -= old.reference.seconds / 3600;
        metric.resultingAmount = metricMoney(metric.resultingHours * rate);
        affectedByKey.set(key, metric);
      });
    });
  }
  const decisionEffects: TimeDoctorImportDecisionEffect[] = [];

  steps.forEach(step => {
    const date = parseDateKey(step.dateKey);
    if (!date) return;
    const decision = step.decision;
    const newResource = newResourceById.get(decision.resourceId) || null;
    const resource = resourceById.get(step.effectiveResourceId) || null;
    const resourceName = getTimeDoctorResourceName(
      step.effectiveResourceId,
      resource,
      newResource,
      decision.resourceName,
    );
    const rate = getEffectiveTimeDoctorRate({
      resourceId: step.effectiveResourceId,
      resource: resultingResources.get(step.effectiveResourceId) ?? null,
      newResource,
      resourceRates,
      date,
    });
    const incomingHours = decision.incomingDaily[step.dateKey] ?? decision.totalHours;
    let existingHours = step.existingHours;
    let resultingHours = step.resultingHours;
    if (decision.administrativeCategory && !preview.timeTracker) {
      const adminKey = `${step.effectiveResourceId}|${decision.administrativeCategory}|${step.dateKey}`;
      existingHours = administrativeCurrentHours.get(adminKey) ?? 0;
      resultingHours = step.applied
        ? roundHoursValue(existingHours + incomingHours, TIME_DOCTOR_IMPORTED_HOURS_PRECISION)
        : existingHours;
      if (step.applied) administrativeCurrentHours.set(adminKey, resultingHours);
    } else if (!step.applied) {
      resultingHours = existingHours;
    }
    if (preview.timeTracker) {
      const oldRefs = step.assessment.targetAssignment?.actualProvenance?.[step.dateKey] ?? [];
      existingHours = exactCellHours(existingHours, oldRefs);
      const nextRefs = appendTimeTrackerReviewReferences({
        assignment: step.assessment.targetAssignment ?? undefined, rows: step.assessment.appliedSourceRows,
        policy: step.effectiveDecision.collisionPolicy,
      });
      resultingHours = step.applied ? exactCellHours(resultingHours, nextRefs?.[step.dateKey]) : existingHours;
    }
    if (step.applied && preview.timeTracker) {
      const previousHoursAtTarget = (decision.sourceRows ?? []).reduce((hours, row) => {
        const old = row.timeTracker?.previous;
        if (!old || old.resourceId !== step.effectiveResourceId || old.dateKey !== step.dateKey) return hours;
        const sameTarget = decision.administrativeCategory
          ? old.taskId === null && old.category === decision.administrativeCategory
          : old.taskId === step.assessment.targetTask?.id;
        return hours + (sameTarget ? old.reference.seconds / 3600 : 0);
      }, 0);
      existingHours += previousHoursAtTarget;
    }
    const incomingAmount = metricMoney(incomingHours * rate);
    const previousRate = getEffectiveTimeDoctorRate({
      resourceId: step.effectiveResourceId, resource, newResource, resourceRates: originalRates, date,
    });
    const existingAmount = metricMoney(existingHours * previousRate);
    const resultingAmount = metricMoney(resultingHours * rate);
    const deltaHours = roundHoursValue(resultingHours - existingHours, TIME_DOCTOR_IMPORTED_HOURS_PRECISION);
    const deltaAmount = roundMoneyValue(resultingAmount - existingAmount);

    decisionEffects.push({
      decisionId: decision.id,
      rowNumber: step.rowNumber,
      dateKey: step.dateKey,
      resourceId: step.effectiveResourceId,
      resourceName,
      incomingHours,
      incomingAmount: roundMoneyValue(incomingAmount),
      existingHours,
      existingAmount: roundMoneyValue(existingAmount),
      resultingHours,
      resultingAmount: roundMoneyValue(resultingAmount),
      deltaHours,
      deltaAmount,
      assessment: step.assessment,
      applied: step.applied,
    });

    const incoming = incomingByResource.get(step.effectiveResourceId) ?? { hours: 0, amount: 0 };
    incoming.hours = preview.timeTracker ? incoming.hours + incomingHours : roundHoursValue(incoming.hours + incomingHours, TIME_DOCTOR_IMPORTED_HOURS_PRECISION);
    incoming.amount = metricMoney(incoming.amount + incomingAmount);
    incomingByResource.set(step.effectiveResourceId, incoming);

    if (!step.applied) return;

    const affectedKey = `${step.targetKey}|${step.effectiveResourceId}|${step.dateKey}`;
    const existingAffected = affectedByKey.get(affectedKey);
    if (existingAffected) {
      existingAffected.resultingHours = resultingHours;
      existingAffected.resultingAmount = resultingAmount;
    } else {
      affectedByKey.set(affectedKey, {
        resourceId: step.effectiveResourceId,
        existingHours,
        existingAmount,
        resultingHours,
        resultingAmount,
      });
    }
  });

  const affectedByResource = new Map<string, TimeDoctorAffectedMetric[]>();
  affectedByKey.forEach(value => {
    const items = affectedByResource.get(value.resourceId) ?? [];
    items.push(value);
    affectedByResource.set(value.resourceId, items);
  });
  const resourceIds = new Set([...incomingByResource.keys(), ...affectedByResource.keys()]);
  const rows = Array.from(resourceIds).map(resourceId => {
    const newResource = Array.from(newResourceById.values()).find(item => (item.matchedResourceId || item.id) === resourceId) ?? null;
    const resource = resourceById.get(resourceId) || null;
    const incoming = incomingByResource.get(resourceId) ?? { hours: 0, amount: 0 };
    const affected = affectedByResource.get(resourceId) ?? [];
    const rawExistingHours = affected.reduce((sum, item) => sum + item.existingHours, 0);
    const rawExistingAmount = affected.reduce((sum, item) => sum + item.existingAmount, 0);
    const rawResultingHours = affected.reduce((sum, item) => sum + item.resultingHours, 0);
    const rawResultingAmount = affected.reduce((sum, item) => sum + item.resultingAmount, 0);
    const existingHours = roundHoursValue(rawExistingHours, 4);
    const existingAmount = roundMoneyValue(rawExistingAmount);
    const resultingHours = roundHoursValue(rawResultingHours, 4);
    const resultingAmount = roundMoneyValue(rawResultingAmount);
    return {
      resourceId,
      resourceName: getTimeDoctorResourceName(resourceId, resource, newResource, ""),
      hours: roundHoursValue(preview.timeTracker ? rawResultingHours - rawExistingHours : resultingHours - existingHours, 4),
      amount: roundMoneyValue(preview.timeTracker ? rawResultingAmount - rawExistingAmount : resultingAmount - existingAmount),
      incomingHours: roundHoursValue(incoming.hours, 4),
      incomingAmount: roundMoneyValue(incoming.amount),
      existingHours,
      existingAmount,
      resultingHours,
      resultingAmount,
    };
  }).sort((left, right) =>
    Math.abs(right.amount) - Math.abs(left.amount) ||
    Math.abs(right.hours) - Math.abs(left.hours) ||
    left.resourceName.localeCompare(right.resourceName, "ru")
  );

  const exactIncoming = [...incomingByResource.values()];
  const exactAffected = [...affectedByKey.values()];
  const rawExistingHours = preview.timeTracker ? exactAffected.reduce((sum, item) => sum + item.existingHours, 0) : rows.reduce((sum, row) => sum + row.existingHours, 0);
  const rawExistingAmount = preview.timeTracker ? exactAffected.reduce((sum, item) => sum + item.existingAmount, 0) : rows.reduce((sum, row) => sum + row.existingAmount, 0);
  const rawResultingHours = preview.timeTracker ? exactAffected.reduce((sum, item) => sum + item.resultingHours, 0) : rows.reduce((sum, row) => sum + row.resultingHours, 0);
  const rawResultingAmount = preview.timeTracker ? exactAffected.reduce((sum, item) => sum + item.resultingAmount, 0) : rows.reduce((sum, row) => sum + row.resultingAmount, 0);
  const incomingHours = roundHoursValue(preview.timeTracker ? exactIncoming.reduce((sum, item) => sum + item.hours, 0) : rows.reduce((sum, row) => sum + row.incomingHours, 0), 4);
  const incomingAmount = roundMoneyValue(preview.timeTracker ? exactIncoming.reduce((sum, item) => sum + item.amount, 0) : rows.reduce((sum, row) => sum + row.incomingAmount, 0));
  const existingHours = roundHoursValue(rawExistingHours, 4);
  const existingAmount = roundMoneyValue(rawExistingAmount);
  const resultingHours = roundHoursValue(rawResultingHours, 4);
  const resultingAmount = roundMoneyValue(rawResultingAmount);

  return {
    totalHours: roundHoursValue(preview.timeTracker ? rawResultingHours - rawExistingHours : resultingHours - existingHours, 4),
    totalAmount: roundMoneyValue(preview.timeTracker ? rawResultingAmount - rawExistingAmount : resultingAmount - existingAmount),
    incomingHours,
    incomingAmount,
    existingHours,
    existingAmount,
    resultingHours,
    resultingAmount,
    employeeCount: rows.length,
    rows,
    decisionEffects,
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
  preview: Pick<
    TimeDoctorImportPreview,
    "tasksSnapshot" | "assignmentsSnapshot" | "groupsSnapshot" | "resourcesSnapshot" | "taskPassportsSnapshot"
  >;
  preserveInclude?: boolean;
}): TimeDoctorImportDecisionItem => {
  const taskMatchIndex = buildTimeDoctorTaskMatchIndex(
    preview.tasksSnapshot,
    preview.assignmentsSnapshot,
    preview.groupsSnapshot,
    preview.resourcesSnapshot
  );
  const targetCandidates = buildTaskMatchCandidatesForResource({
    sourceTaskName: decision.sourceTaskName,
    effectiveTaskName: decision.effectiveTaskName,
    sourceResourceName: decision.resourceName,
    resourceId: effectiveResourceId,
    tasks: preview.tasksSnapshot,
    assignments: preview.assignmentsSnapshot,
    groups: preview.groupsSnapshot,
    resources: preview.resourcesSnapshot,
    taskMatchIndex,
  });
  const selectedTargetExists =
    decision.selectedTargetTaskId && taskMatchIndex.tasksById.has(decision.selectedTargetTaskId);
  const selectedCatalogTaskTypeId = decision.selectedCatalogTaskTypeId;
  const tasksById = taskMatchIndex.tasksById;
  const autoTargetOptions = { tasksById, dateKeys: decision.dateKeys };
  const resourceAutoTargetTaskId = pickAutoTargetTaskId(targetCandidates, autoTargetOptions);
  const projectWideCandidates =
    selectedCatalogTaskTypeId || selectedTargetExists || resourceAutoTargetTaskId
      ? []
      : buildProjectWideAutoTargetCandidates({
          sourceTaskName: decision.sourceTaskName,
          effectiveTaskName: decision.effectiveTaskName,
          sourceResourceName: decision.resourceName,
          excludeTaskIds: new Set(targetCandidates.map(candidate => candidate.id)),
          taskMatchIndex,
        });
  const nextSelectedTargetTaskId =
    selectedCatalogTaskTypeId
      ? null
      : selectedTargetExists
        ? decision.selectedTargetTaskId
        : resourceAutoTargetTaskId ?? pickAutoTargetTaskId(projectWideCandidates, autoTargetOptions);

  const groupsById = taskMatchIndex.groupsById;
  const nextGroupNameHint = nextSelectedTargetTaskId
    ? groupsById.get(tasksById.get(nextSelectedTargetTaskId)?.groupId || "")?.name || decision.groupNameHint
    : decision.groupNameHint;
    const selectedTargetChanged = nextSelectedTargetTaskId !== decision.selectedTargetTaskId;

  const nextDecisionBase: TimeDoctorImportDecisionItem = {
    ...decision,
    targetCandidates,
    selectedTargetTaskId: nextSelectedTargetTaskId,
    selectedCatalogTaskTypeId: selectedTargetChanged ? null : selectedCatalogTaskTypeId,
    createNewTaskConfirmed: selectedTargetChanged || selectedCatalogTaskTypeId ? false : decision.createNewTaskConfirmed,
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
  return new Map(
    simulateTimeDoctorDecisions({ preview, resolveResourceId })
      .map(step => [step.decision.id, step.assessment])
  );
};

export const deriveTimeDoctorDecisionHeuristic = (
  decision: TimeDoctorImportDecisionItem,
  assessment: Pick<TimeDoctorDecisionAssessment, "duplicateDateKeys" | "conflictDateKeys" | "newDateKeys">
): TimeDoctorDecisionHeuristic => {
  if (decision.isForeignProject && !decision.include) {
    return {
      suggestedInclude: false,
      canOverride: true,
      skipKind: "other-project",
      skipReason: `Другой проект Time Doctor: ${decision.sourceProjectName}. Включите вручную, если хотите добавить в текущий проект.`,
    };
  }

  if (decision.administrativeCategory) {
    if (
      assessment.newDateKeys.length === 0 &&
      assessment.conflictDateKeys.length === 0 &&
      assessment.duplicateDateKeys.length > 0
    ) {
      return {
        suggestedInclude: false,
        canOverride: false,
        skipKind: "duplicate",
        skipReason: "Дубликат: эти строки уже записаны в административный факт.",
      };
    }
    return {
      suggestedInclude: true,
      canOverride: true,
      skipKind: null,
      skipReason: null,
    };
  }

  if (decision.selectedTargetTaskId === null) {
    if (decision.selectedCatalogTaskTypeId) {
      return {
        suggestedInclude: true,
        canOverride: true,
        skipKind: null,
        skipReason: null,
      };
    }
    if (decision.createNewTaskConfirmed) {
      return {
        suggestedInclude: true,
        canOverride: true,
        skipKind: null,
        skipReason: null,
      };
    }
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

const getTimeDoctorDecisionReviewDescriptor = (
  decision: TimeDoctorImportDecisionItem,
  assessment: Pick<TimeDoctorDecisionAssessment, "targetTask" | "targetAssignment">
) => {
  if (!decision.include) {
    return {
      bucket: "skipped" as const,
      reason: null,
      isBlocking: false,
    };
  }

  if (decision.administrativeCategory) {
    return {
      bucket: "exact-match" as const,
      reason: "Факт будет записан в административный контур без задачи Ганта.",
      isBlocking: false,
    };
  }

  if (!decision.selectedTargetTaskId || !assessment.targetTask) {
    return {
      bucket: "needs-review" as const,
      reason: "Не выбрана задача для склейки.",
      isBlocking: true,
    };
  }

  if (!hasTimeDoctorResourceMatch(decision, assessment)) {
    return {
      bucket: "needs-review" as const,
      reason: "Исполнитель не совпадает с выбранной задачей.",
      isBlocking: false,
    };
  }

  if (!hasStrictTimeDoctorTitleMatch(decision.effectiveTaskName, assessment.targetTask.name)) {
    return {
      bucket: "needs-review" as const,
      reason: `Название не совпадает: импорт «${decision.effectiveTaskName.trim()}», задача в проекте «${assessment.targetTask.name.trim()}».`,
      isBlocking: false,
    };
  }

  const targetDateKeys = getTaskWorkingDates(assessment.targetTask).map(formatDateKey);
  if (targetDateKeys.length === 0) {
    return {
      bucket: "needs-review" as const,
      reason: "У выбранной задачи нет даты в проекте.",
      isBlocking: false,
    };
  }

  if (decision.dateKeys.every(dateKey => targetDateKeys.includes(dateKey))) {
    return {
      bucket: "exact-match" as const,
      reason: null,
      isBlocking: false,
    };
  }

  return {
    bucket: "matched-except-date" as const,
    reason: `Дата не совпадает: Time Doctor ${formatReviewDateKeys(decision.dateKeys)}, задача в проекте ${formatReviewDateKeys(
      targetDateKeys
    )}.`,
    isBlocking: false,
  };
};

export const getBlockingTimeDoctorReviewDecisionIds = (
  decisions: TimeDoctorImportDecisionItem[],
  assessments: Map<string, Pick<TimeDoctorDecisionAssessment, "targetTask" | "targetAssignment">>
) =>
  decisions.flatMap(decision => {
    if (!decision.include) return [];
    const assessment = assessments.get(decision.id);
    if (!assessment) return [decision.id];
    if (decision.administrativeCategory) return [];
    if (getTimeDoctorNewTaskNameError(decision)) return [decision.id];
    if (decision.selectedCatalogTaskTypeId || decision.createNewTaskConfirmed) return [];
    return getTimeDoctorDecisionReviewDescriptor(decision, assessment).isBlocking ? [decision.id] : [];
  });

export const hasBlockingTimeDoctorReviewDecisions = (
  decisions: TimeDoctorImportDecisionItem[],
  assessments: Map<string, Pick<TimeDoctorDecisionAssessment, "targetTask" | "targetAssignment">>
) => getBlockingTimeDoctorReviewDecisionIds(decisions, assessments).length > 0;

export const getTimeDoctorNewTaskNameError = (decision: TimeDoctorImportDecisionItem) => {
  if (!decision.createNewTaskConfirmed) return null;
  const newTaskName = (decision.newTaskName ?? decision.effectiveTaskName).trim();
  if (!newTaskName) return "Введите название новой задачи.";
  return null;
};

export const getTimeDoctorDecisionReviewBucket = (
  decision: TimeDoctorImportDecisionItem,
  assessment: Pick<TimeDoctorDecisionAssessment, "targetTask" | "targetAssignment">
): TimeDoctorDecisionReviewBucket => getTimeDoctorDecisionReviewDescriptor(decision, assessment).bucket;

const formatReviewDateKey = (dateKey: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  const [, year, month, day] = match;
  return `${day}.${month}.${year.slice(-2)}`;
};

const formatReviewDateKeys = (dateKeys: string[]) => {
  const uniqueDateKeys = Array.from(new Set(dateKeys)).sort();
  if (uniqueDateKeys.length === 0) return "нет даты";
  if (uniqueDateKeys.length === 1) return formatReviewDateKey(uniqueDateKeys[0]);
  return `${formatReviewDateKey(uniqueDateKeys[0])} - ${formatReviewDateKey(
    uniqueDateKeys[uniqueDateKeys.length - 1]
  )}`;
};

export const getTimeDoctorDecisionReviewReason = (
  decision: TimeDoctorImportDecisionItem,
  assessment: Pick<TimeDoctorDecisionAssessment, "targetTask" | "targetAssignment">
) => {
  return getTimeDoctorDecisionReviewDescriptor(decision, assessment).reason;
};

export const deriveTimeDoctorCompletedConflicts = (
  preview: TimeDoctorImportPreview,
  resolutionByKey?: Record<string, TimeDoctorCompletedResolution>,
  resolveResourceId?: ResolveResourceId
): TimeDoctorCompletedConflict[] => {
  const tasksById = new Map(preview.tasksSnapshot.map(task => [task.id, task]));
  const conflicts: TimeDoctorCompletedConflict[] = [];

  simulateTimeDoctorDecisions({ preview, resolveResourceId }).forEach(step => {
    const { decision, assessment, effectiveResourceId } = step;
    if (!step.applied || !decision.selectedTargetTaskId) return;
    if (tasksById.get(decision.selectedTargetTaskId)?.status !== "done") return;
    const targetTask = assessment.targetTask;
    if (!targetTask) return;

    const effectDateKeys = Object.keys(assessment.appliedDaily).sort();
    if (effectDateKeys.length === 0) return;

    const key = `${targetTask.id}|${effectiveResourceId}|${decision.id}`;
    conflicts.push({
      key,
      decisionId: decision.id,
      taskId: targetTask.id,
      taskName: targetTask.name,
      resourceId: effectiveResourceId,
      resourceName: decision.resourceName,
      groupName: assessment.targetGroupName,
      dateKeys: effectDateKeys,
      totalHours: roundHoursValue(
        effectDateKeys.reduce((sum, dateKey) => sum + (assessment.appliedDaily[dateKey] || 0), 0),
        TIME_DOCTOR_IMPORTED_HOURS_PRECISION
      ),
      addedDaily: { ...assessment.appliedDaily },
      mergedDaily: { ...assessment.mergedDaily },
      mergedActualHours: assessment.mergedActualHours,
      resolution: resolutionByKey?.[targetTask.id] ?? resolutionByKey?.[key] ?? "reopen",
      planHours: targetTask.work ?? 0,
      actualHoursBefore: assessment.targetAssignment?.actualHours ?? 0,
      appliedSourceRows: assessment.appliedSourceRows.map(row => ({ ...row })),
    });
  });

  return conflicts;
};

export const buildTimeDoctorImportPreview = ({
  csvText,
  fileName,
  sourceHash = null,
  columnOverrides = {},
  tasks,
  assignments,
  administrativeWorkloadFacts = [],
  groups,
  resources,
  timeDoctorProjectName,
  importGroupLabel,
  getMappedGroupName,
  sourceRowIdentities = [],
}: BuildPreviewParams): TimeDoctorImportPreview => {
  const tasksSnapshot = cloneTasks(tasks);
  const assignmentsSnapshot = cloneAssignments(assignments);
  const administrativeWorkloadFactsSnapshot = administrativeWorkloadFacts.map(fact => ({
    ...fact,
    date: new Date(fact.date),
    provenance: fact.provenance?.map(source => ({ ...source })),
  }));
  const groupsSnapshot = groups.map(group => ({ ...group }));
  const resourcesSnapshot = resources.map(resource => ({
    ...resource,
    aliases: resource.aliases ? [...resource.aliases] : undefined,
  }));
  const taskMatchIndex = buildTimeDoctorTaskMatchIndex(
    tasksSnapshot,
    assignmentsSnapshot,
    groupsSnapshot,
    resourcesSnapshot
  );
  const preview = createEmptyPreview({
    fileName,
    sourceHash,
    rawCsvText: csvText,
    columnOverrides,
    tasksSnapshot,
    assignmentsSnapshot,
    administrativeWorkloadFactsSnapshot,
    groupsSnapshot,
    resourcesSnapshot,
    taskPassportsSnapshot: {},
  });

  const rows = parseCsvText(csvText);
  if (rows.length === 0) {
    return preview;
  }
  const profile = createTimeDoctorImportProfile({
    resources,
    timeDoctorProjectName,
  });
  const resolution = resolveImportColumns({
    rows,
    profile,
    overrides: columnOverrides,
  });
  preview.availableColumns = resolution.availableColumns;
  preview.columnResolutions = profile.roles
    .map(config => resolution.columns[config.role])
    .filter((item): item is ColumnResolution => Boolean(item));
  preview.columnIssues = resolution.issues;
  preview.hasBlockingColumnIssues = hasBlockingColumnIssues(resolution.issues);

  const projectIndex = resolution.resolvedColumnMap.project;
  const taskIndex = resolution.resolvedColumnMap.task;
  const userIndex = resolution.resolvedColumnMap.user;
  const dateIndex = resolution.resolvedColumnMap.date;
  const timeIndex = resolution.resolvedColumnMap.time;
  if (
    projectIndex === undefined ||
    taskIndex === undefined ||
    userIndex === undefined ||
    dateIndex === undefined ||
    timeIndex === undefined
  ) {
    return preview;
  }

  const blocked: TimeDoctorImportBlockedItem[] = [];
  const groupedRows = new Map<string, MutableGroupedRow>();
  const newResources: TimeDoctorImportNewResource[] = [];
  const newResourceByKey = new Map<string, TimeDoctorImportNewResource>();
  const resolvedResourceByUserKey = new Map<string, Resource | TimeDoctorImportNewResource>();
  const selectedProjectKey = normalizeLookupKey(timeDoctorProjectName);
  const sourceIdentityByRowNumber = new Map(sourceRowIdentities.map(identity => [identity.rowNumber, identity]));
  const externalResourceIds = new Set<string>();

  const findResourceByUserName = (userName: string) => {
    return resolveUniquePersonIdentity(userName, resources).matchedIdentity;
  };

  const getOrCreateNewResource = (userName: string, identityKey = normalizeLookupKey(userName)) => {
    const key = identityKey;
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
      hourlyRate: 0,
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

  const resolveResourceByUserName = (userName: string, identity?: TimeTrackerReviewRowIdentity) => {
    const key = identity ? `time-tracker:${identity.resourceIdentityKey}` : normalizeLookupKey(userName);
    const cached = resolvedResourceByUserKey.get(key);
    if (cached) return cached;
    const resolved = identity
      ? resources.find(resource => resource.id === identity.resourceId) || getOrCreateNewResource(userName, key)
      : findResourceByUserName(userName) || getOrCreateNewResource(userName);
    if (identity && "sourceName" in resolved) externalResourceIds.add(resolved.id);
    resolvedResourceByUserKey.set(key, resolved);
    return resolved;
  };

  let blockedIndex = 0;
  const firstDataRowNumber = rows.length - resolution.dataRows.length + 1;
  resolution.dataRows.forEach((row, rowIndex) => {
    const rowNumber = firstDataRowNumber + rowIndex;
    const sourceIdentity = sourceIdentityByRowNumber.get(rowNumber);
    const project = normalizeTextValue(row[projectIndex] || "");
    const taskName = normalizeTextValue(row[taskIndex] || "");
    const userName = normalizeTextValue(row[userIndex] || "");
    const dateRaw = normalizeTextValue(row[dateIndex] || "");
    const timeRaw = normalizeTextValue(row[timeIndex] || "");

    const pushBlocked = (skipKind: TimeDoctorSkipKind, reason: string) => {
      blockedIndex += 1;
      blocked.push({
        id: `blocked-${blockedIndex}`,
        rowNumber,
        seconds: Math.max(0, Math.round((parseImportDuration(timeRaw) ?? 0) * 3600)),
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

    const date = parseTimeDoctorImportDate(dateRaw);
    if (!date) {
      pushBlocked("invalid-date", "Некорректная дата");
      return;
    }

    const isExplicitRemoval = /^0+:0+(?::0+)?$/.test(timeRaw) && sourceIdentity?.sourceRow.hours === 0
      && sourceIdentity.sourceRow.timeTracker?.reference === null
      && Boolean(sourceIdentity.sourceRow.timeTracker.previous);
    const hours = isExplicitRemoval ? 0 : parseImportDuration(timeRaw);
    if (hours === null || !Number.isFinite(hours) || hours < 0) {
      pushBlocked("invalid-time", "Некорректное время");
      return;
    }

    const resolvedResource = resolveResourceByUserName(userName, sourceIdentity);
    const resourceName = `${resolvedResource.firstName} ${resolvedResource.lastName}`.trim() || userName;
    const dateKey = formatDateKey(date);
    const sourceProjectName = project;
    const sourceProjectKey = normalizeLookupKey(sourceProjectName);
    const groupedKey = sourceIdentity?.targetIdentityKey ?? `${sourceProjectKey}|${normalizeLookupKey(taskName)}|${resolvedResource.id}`;
    const grouped =
      groupedRows.get(groupedKey) ||
      {
        targetIdentityKey: groupedKey,
        sourceProjectName,
        isForeignProject: sourceProjectKey !== selectedProjectKey,
        taskName,
        resourceId: resolvedResource.id,
        resourceName,
        daily: new Map<string, number>(),
        sourceRows: [],
      };

    const mergedHours = roundHoursValue(
      (grouped.daily.get(dateKey) || 0) + hours,
      TIME_DOCTOR_IMPORTED_HOURS_PRECISION
    );
    grouped.daily.set(dateKey, mergedHours);
    grouped.sourceRows.push(sourceIdentity ? { ...sourceIdentity.sourceRow } : {
      sourceRowId: `${sourceHash ?? "unverified"}:row-${rowNumber}`,
      rowNumber,
      dateKey,
      hours,
    });
    groupedRows.set(groupedKey, grouped);
  });

  const buildNewResourceCandidates = (sourceName: string) => {
    const matches = rankPersonIdentityMatches(sourceName, resources).map(match => ({
      resource: match.identity,
      score: match.score,
      isExact: match.isExact,
    }));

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

    const matchedResourceId = resolveUniquePersonIdentity(sourceName, resources).matchedIdentity?.id ?? null;

    return { candidates, matchedResourceId };
  };

  const newResourcesWithMatches = newResources.map(resource => {
    const { candidates, matchedResourceId } = buildNewResourceCandidates(resource.sourceName);
    const acceptedMatchedResourceId = externalResourceIds.has(resource.id) ? null : matchedResourceId;
    const matchedResource = acceptedMatchedResourceId ? resources.find(item => item.id === acceptedMatchedResourceId) || null : null;
    const nicknameAction: TimeDoctorImportNewResource["nicknameAction"] =
      matchedResource && (matchedResource.nickname || "").trim().length > 0 ? "keep" : "update";
    return {
      ...resource,
      matchedResourceId: acceptedMatchedResourceId,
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
    const taskRuleMatch = matchTimeDoctorTitleRule(grouped.taskName);
    const effectiveTaskName = taskRuleMatch?.canonicalTaskName || grouped.taskName;
    const administrativeCategory = getAdministrativeTimeDoctorCategory(grouped.taskName);
    const candidates = administrativeCategory
      ? []
      : buildTaskMatchCandidatesForResource({
          sourceTaskName: grouped.taskName,
          effectiveTaskName,
          sourceResourceName: grouped.resourceName,
          resourceId: grouped.resourceId,
          tasks: tasksSnapshot,
          assignments: assignmentsSnapshot,
          groups: groupsSnapshot,
          resources: resourcesSnapshot,
          taskMatchIndex,
        });
    grouped.sourceRows
      .slice()
      .sort((left, right) => left.rowNumber - right.rowNumber)
      .forEach(sourceRow => {
        const dateKeys = [sourceRow.dateKey];
        const incomingDaily = { [sourceRow.dateKey]: sourceRow.hours };
        const autoTargetOptions = { tasksById, dateKeys };
        const resourceAutoTargetTaskId = pickAutoTargetTaskId(candidates, autoTargetOptions);
        const hasResourceLiteralCandidates = getLiteralExactCandidates(candidates).length > 0;
        const projectWideCandidates = administrativeCategory || resourceAutoTargetTaskId || hasResourceLiteralCandidates
          ? []
          : buildProjectWideAutoTargetCandidates({
              sourceTaskName: grouped.taskName,
              effectiveTaskName,
              sourceResourceName: grouped.resourceName,
              excludeTaskIds: new Set(candidates.map(candidate => candidate.id)),
              taskMatchIndex,
            });
        const rawSelectedTargetTaskId =
          resourceAutoTargetTaskId ?? pickAutoTargetTaskId(projectWideCandidates, autoTargetOptions);
        const selectedTargetTaskId = administrativeCategory ? null : rawSelectedTargetTaskId;
        const shouldCreateNewTaskByDefault =
          !administrativeCategory &&
          !selectedTargetTaskId &&
          candidates.length === 0 &&
          projectWideCandidates.length === 0;

        decisionIndex += 1;
        const mappedGroupName = getMappedGroupName(grouped.taskName);
        const recurringGroupName = getRecurringTimeDoctorGroupName(grouped.taskName);
        const initialGroupName = selectedTargetTaskId
          ? groupsById.get((tasksById.get(selectedTargetTaskId)?.groupId || ""))?.name ||
            taskRuleMatch?.canonicalGroupName ||
            mappedGroupName ||
            recurringGroupName ||
            importGroupLabel
          : taskRuleMatch?.canonicalGroupName || mappedGroupName || recurringGroupName || importGroupLabel;

        const decisionBase: TimeDoctorImportDecisionItem = {
          id: `td-decision-${decisionIndex}`,
          targetIdentityKey: grouped.targetIdentityKey,
          sourceTaskName: grouped.taskName,
          effectiveTaskName,
          newTaskName: effectiveTaskName,
          taskRuleMatch,
          resourceId: grouped.resourceId,
          resourceName: grouped.resourceName,
          sourceProjectName: grouped.sourceProjectName,
          isForeignProject: grouped.isForeignProject,
          incomingDaily,
          sourceRows: [{ ...sourceRow }],
          dateKeys,
          totalHours: sourceRow.hours,
          administrativeCategory,
          selectedTargetTaskId,
          selectedCatalogTaskTypeId: null,
          createNewTaskConfirmed: shouldCreateNewTaskByDefault,
          targetCandidates: candidates,
          include: !grouped.isForeignProject,
          canOverride: true,
          autoSkipKind: null,
          autoSkipReason: null,
          collisionPolicy: null,
          groupNameHint: initialGroupName,
          completionAction: "none",
        };

        const assessment = administrativeCategory
          ? buildAdministrativeEvaluation(decisionBase, administrativeWorkloadFactsSnapshot)
          : buildTargetEvaluation(decisionBase, tasksById, groupsById, assignmentByKey, { forceAppendSourceRows: Boolean(sourceRow.timeTracker) });
        const heuristic = deriveTimeDoctorDecisionHeuristic(decisionBase, assessment);

        decisions.push({
          ...decisionBase,
          include: heuristic.suggestedInclude,
          canOverride: heuristic.canOverride,
          autoSkipKind: heuristic.skipKind,
          autoSkipReason: heuristic.skipReason,
        });
      });
    });

  decisions.sort((a, b) => {
    const leftRow = a.sourceRows?.[0]?.rowNumber ?? Number.MAX_SAFE_INTEGER;
    const rightRow = b.sourceRows?.[0]?.rowNumber ?? Number.MAX_SAFE_INTEGER;
    return leftRow - rightRow || a.id.localeCompare(b.id);
  });

  return {
    ...preview,
    decisions,
    blocked,
    newResources: newResourcesWithMatches,
    taskPassportsSnapshot: collectTimeDoctorTaskPassports(decisions, taskMatchIndex),
  };
};
