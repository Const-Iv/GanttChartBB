import {
  addProjectCalendarDays,
  formatProjectDateKey,
  isProjectDateKey,
  normalizeProjectDate,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";
import type { ScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";
import { calculateScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";
import {
  normalizeScenarioPlanningConstraint,
} from "@/lib/scenarios/planningConstraints";
import { calculateScenarioScheduleIteratively } from "@/lib/scenarios/scenarioPageSeams";
import {
  buildScenarioComparisonRow,
  calculateMonthlyServiceBase,
  type ScenarioComparisonRow,
} from "@/lib/scenarios/comparisonAnalysis";
import { getEffectiveRateForDate } from "@/lib/scenarios/catalogSync";
import { getScenarioLineTotalHours } from "@/lib/scenarios/lineMath";
import { runPlanningOptimization } from "@/lib/planning-optimization/protocol";
import { PLANNING_COMPACTION_PASSES_PER_CANDIDATE } from "@/lib/planning-optimization/limits";
import { buildSemanticHash, stableSerialize } from "@/lib/planning-optimization/stableHash";
import { getEffectiveWipValues } from "@/lib/planning-optimization/leverRegistry";
import {
  buildPlanningStopDiagnostics,
  type PlanningDiagnosticEvidence,
} from "@/lib/planning-optimization/diagnostics";
import {
  buildPlanningContribution,
  buildPlanningRiskProfile,
} from "@/lib/planning-optimization/risk";
import type {
  PlanningCandidateEvaluation,
  PlanningOptimizationCheckpoint,
  PlanningOptimizationReceipt,
  PlanningScheduleContinuation,
} from "@/lib/planning-optimization/types";
import {
  buildScenarioMethodologyFrontier,
  buildScenarioMethodologyScopeFingerprint,
  type ScenarioMethodologyFrontier,
} from "@/lib/scenarios/methodologyProtocol";
import type {
  Resource,
  ReportingPeriod,
  Scenario,
  ScenarioAssignment,
  ScenarioCalculatedSchedule,
  ScenarioCatalog,
  ScenarioLine,
  ScenarioPlanningConstraint,
  ServiceExpense,
  TaskType,
} from "@/lib/types";

export type ScenarioOptimizationMode = "duration" | "budget" | "balance";

export type ScenarioWhatIfChangeType =
  | "budget"
  | "deadline"
  | "wip"
  | "start"
  | "assignment"
  | "schedule_policy";

export type ScenarioWhatIfChange = {
  type: ScenarioWhatIfChangeType;
  label: string;
  before: string;
  after: string;
  lineId?: string;
  roleId?: string | null;
  resourceId?: string | null;
};

export type ScenarioWhatIfLineMove = {
  lineId: string;
  title: string;
  beforeStart: string | null;
  beforeFinish: string | null;
  afterStart: string | null;
  afterFinish: string | null;
  startDeltaDays: number | null;
  finishDeltaDays: number | null;
  beforeResource: string;
  afterResource: string;
};

export type ScenarioWhatIfIteration = {
  index: number;
  title: string;
  summary: string;
  changes: ScenarioWhatIfChange[];
  lineMoves: ScenarioWhatIfLineMove[];
};

export type ScenarioWhatIfAlternative = {
  id: string;
  label: string;
  summary: string;
  mode: ScenarioOptimizationMode;
  lines: ScenarioLine[];
  planningConstraint: ScenarioPlanningConstraint;
  startDate: Date;
  calculatedSchedule: ScenarioCalculatedSchedule;
  row: ScenarioComparisonRow;
  changes: ScenarioWhatIfChange[];
  iterationCount: number;
  iterations: ScenarioWhatIfIteration[];
  tocNotes: string[];
  trizNotes: string[];
  isParetoOptimal: boolean;
};

export type ScenarioOptimizationFrontier = {
  candidates: ScenarioWhatIfAlternative[];
  alternatives: ScenarioWhatIfAlternative[];
  cheapest: ScenarioWhatIfAlternative | null;
  fastest: ScenarioWhatIfAlternative | null;
  balanced: ScenarioWhatIfAlternative | null;
};

export type OptimizerLimits = {
  maxAddedResourcesPerRole: number;
  minLoadHoursPerWeek: number;
  maxLoadHoursPerWeek: number;
  loadStepHoursPerWeek: number;
  maxRolesToOptimize: number;
  accelerationFactors: number[];
};

export type OptimizeScenarioParams = {
  scenario: Scenario;
  projectStartDate: Date;
  catalog: ScenarioCatalog;
  serviceExpenses: ServiceExpense[];
  reportingPeriods?: ReportingPeriod[];
  mode: ScenarioOptimizationMode;
  baselineForBalance?: ScenarioComparisonRow | null;
  limits?: Partial<OptimizerLimits>;
  projectId?: string;
  projectRevision?: number;
  checkpoint?: PlanningOptimizationCheckpoint<ScenarioWhatIfAlternative, PlanningScheduleContinuation> | null;
  inspectCheckpointOnly?: boolean;
};

export type ScenarioOptimizationResult = {
  mode: ScenarioOptimizationMode;
  improved: boolean;
  before: ScenarioComparisonRow;
  frontier: ScenarioOptimizationFrontier;
  methodology: ScenarioMethodologyFrontier;
  selectedCandidate: ScenarioWhatIfAlternative | null;
  selectedAlternative: ScenarioWhatIfAlternative | null;
  fallbackMessage: string | null;
  v1LimitNote: string;
  optimizationReceipt: PlanningOptimizationReceipt<ScenarioWhatIfAlternative, PlanningScheduleContinuation>;
};

const DEFAULT_LIMITS: OptimizerLimits = {
  maxAddedResourcesPerRole: 2,
  minLoadHoursPerWeek: 10,
  maxLoadHoursPerWeek: 40,
  loadStepHoursPerWeek: 5,
  maxRolesToOptimize: 3,
  accelerationFactors: [1.15, 1.35, 1.6],
};

const DAY_MS = 24 * 60 * 60 * 1000;

const normalizeDate = (date: Date): Date =>
  normalizeProjectDate(date) ?? new Date(Number.NaN);

const parseDateKey = parseProjectDateKey;

const mergeLimits = (limits?: Partial<OptimizerLimits>): OptimizerLimits => ({
  ...DEFAULT_LIMITS,
  ...limits,
});

const cloneAssignments = (assignments?: ScenarioAssignment[]): ScenarioAssignment[] =>
  (assignments || []).map(assignment => ({ ...assignment }));

const cloneLines = (lines: ScenarioLine[]): ScenarioLine[] =>
  lines.map(line => ({
    ...line,
    assignments: cloneAssignments(line.assignments),
    dependencies: (line.dependencies || []).map(dependency => ({ ...dependency })),
  }));

const parseScenarioStartDate = (scenario: Scenario, fallback: Date): Date => {
  if (scenario.startDate instanceof Date && !Number.isNaN(scenario.startDate.getTime())) {
    return normalizeDate(scenario.startDate);
  }
  if (typeof scenario.startDate === "string") {
    const parsed = new Date(scenario.startDate);
    if (!Number.isNaN(parsed.getTime())) return normalizeDate(parsed);
  }
  return normalizeDate(fallback);
};

const getResourceDisplayName = (resource: Resource | null): string => {
  if (!resource) return "—";
  const fullName = `${resource.firstName} ${resource.lastName}`.trim();
  return fullName || resource.nickname || resource.id;
};

const getLineTitle = (line: ScenarioLine, taskTypesById: Map<string, TaskType>): string => {
  const custom = (line.title || "").trim();
  if (custom) return custom;
  const taskType = taskTypesById.get(line.taskTypeId) ?? null;
  return taskType?.name || "Строка сценария";
};

const resolveDefaultResourceByRole = (
  roleId: string | null,
  resources: Resource[]
): Resource | null => {
  if (!roleId) return null;
  return resources.find(resource => resource.roleId === roleId && resource.isActive !== false) ?? null;
};

const resolveLineResource = (
  line: ScenarioLine,
  taskTypesById: Map<string, TaskType>,
  resourcesById: Map<string, Resource>,
  resources: Resource[]
): Resource | null => {
  const explicitResourceId = line.assignments?.[0]?.resourceId ?? null;
  if (explicitResourceId) {
    const explicit = resourcesById.get(explicitResourceId) ?? null;
    if (explicit && explicit.isActive !== false) return explicit;
  }
  const taskType = taskTypesById.get(line.taskTypeId) ?? null;
  const roleId = line.roleId ?? taskType?.preferredRoleIds?.[0] ?? null;
  return resolveDefaultResourceByRole(roleId, resources);
};

const setLineAssignment = (lines: ScenarioLine[], lineId: string, resourceId: string | null): ScenarioLine[] =>
  lines.map(line =>
    line.id === lineId
      ? {
          ...line,
          assignments: resourceId ? [{ resourceId }] : [],
        }
      : line
  );

export type ScenarioWhatIfBlueprint = {
  id: string;
  label: string;
  summary: string;
  lines: ScenarioLine[];
  startDate: Date;
  planningConstraint: ScenarioPlanningConstraint;
  changes: ScenarioWhatIfChange[];
};

const clonePlanningConstraint = (
  constraint?: ScenarioPlanningConstraint | null
): ScenarioPlanningConstraint => {
  const normalized = normalizeScenarioPlanningConstraint(constraint);
  return {
    ...normalized,
    targetDeadline:
      normalized.targetDeadline && isProjectDateKey(normalized.targetDeadline)
        ? normalized.targetDeadline
        : null,
    interchangeableRoleIds: [...(normalized.interchangeableRoleIds ?? [])],
  };
};

const formatDateKey = formatProjectDateKey;

const formatScenarioValue = (value: number | string | null | undefined): string => {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") return Number.isFinite(value) ? String(Math.round(value * 100) / 100) : "—";
  return value;
};

const getScenarioLineRole = (
  line: ScenarioLine,
  taskTypesById: Map<string, TaskType>,
  resourcesById: Map<string, Resource>
): string | null => {
  const explicitResourceId = line.assignments?.[0]?.resourceId ?? null;
  const explicitRoleId = explicitResourceId ? resourcesById.get(explicitResourceId)?.roleId ?? null : null;
  return explicitRoleId ?? line.roleId ?? taskTypesById.get(line.taskTypeId)?.preferredRoleIds?.[0] ?? null;
};

const getLineWorkHours = (
  line: ScenarioLine,
  catalog: ScenarioCatalog,
  taskTypesById: Map<string, TaskType>
): number => {
  const taskType = taskTypesById.get(line.taskTypeId) ?? null;
  const norm =
    (line.workNormId ? catalog.workNorms.find(item => item.id === line.workNormId) : null) ??
    (taskType ? catalog.workNorms.find(item => item.taskTypeId === taskType.id) ?? null : null);
  return Math.max(0, getScenarioLineTotalHours(line, norm, catalog.workNorms));
};

const getActiveRoleResources = (
  roleId: string | null,
  catalog: ScenarioCatalog,
  startDate: Date
): Resource[] => {
  if (!roleId) return [];
  return catalog.resources
    .filter(resource => resource.roleId === roleId && resource.isActive !== false)
    .sort((left, right) => {
      const rateLeft = getEffectiveRateForDate(left.id, startDate, catalog.resourceRates, catalog.resources);
      const rateRight = getEffectiveRateForDate(right.id, startDate, catalog.resourceRates, catalog.resources);
      return rateLeft - rateRight || left.id.localeCompare(right.id);
    });
};

const createAssignmentChange = ({
  line,
  roleId,
  before,
  after,
  taskTypesById,
}: {
  line: ScenarioLine;
  roleId: string | null;
  before: Resource | null;
  after: Resource;
  taskTypesById: Map<string, TaskType>;
}): ScenarioWhatIfChange => ({
  type: "assignment",
  label: getLineTitle(line, taskTypesById),
  before: getResourceDisplayName(before),
  after: getResourceDisplayName(after),
  lineId: line.id,
  roleId,
  resourceId: after.id,
});

const buildCheaperAssignmentsBlueprint = ({
  scenario,
  catalog,
  startDate,
  planningConstraint,
}: {
  scenario: Scenario;
  catalog: ScenarioCatalog;
  startDate: Date;
  planningConstraint: ScenarioPlanningConstraint;
}): ScenarioWhatIfBlueprint | null => {
  const taskTypesById = new Map(catalog.taskTypes.map(taskType => [taskType.id, taskType]));
  const resourcesById = new Map(catalog.resources.map(resource => [resource.id, resource]));
  let lines = cloneLines(scenario.lines);
  const changes: ScenarioWhatIfChange[] = [];

  scenario.lines.forEach(line => {
    const roleId = getScenarioLineRole(line, taskTypesById, resourcesById);
    const pool = getActiveRoleResources(roleId, catalog, startDate);
    const cheapest = pool[0] ?? null;
    if (!cheapest) return;
    const current = resolveLineResource(line, taskTypesById, resourcesById, catalog.resources);
    if (current?.id === cheapest.id) return;
    lines = setLineAssignment(lines, line.id, cheapest.id);
    changes.push(createAssignmentChange({ line, roleId, before: current, after: cheapest, taskTypesById }));
  });

  if (changes.length === 0) return null;
  return {
    id: "cheaper-existing-team",
    label: "Дешевле: существующая команда",
    summary: "Проверяет более дешевых сотрудников той же роли без изменения ставок и доступности.",
    lines,
    startDate,
    planningConstraint,
    changes,
  };
};

const buildSpreadAssignmentsBlueprint = ({
  scenario,
  catalog,
  startDate,
  planningConstraint,
}: {
  scenario: Scenario;
  catalog: ScenarioCatalog;
  startDate: Date;
  planningConstraint: ScenarioPlanningConstraint;
}): ScenarioWhatIfBlueprint | null => {
  const taskTypesById = new Map(catalog.taskTypes.map(taskType => [taskType.id, taskType]));
  const resourcesById = new Map(catalog.resources.map(resource => [resource.id, resource]));
  const projectedHoursByResourceId = new Map<string, number>();
  let lines = cloneLines(scenario.lines);
  const changes: ScenarioWhatIfChange[] = [];

  [...scenario.lines]
    .map(line => ({
      line,
      roleId: getScenarioLineRole(line, taskTypesById, resourcesById),
      hours: getLineWorkHours(line, catalog, taskTypesById),
    }))
    .sort((left, right) => right.hours - left.hours)
    .forEach(({ line, roleId, hours }) => {
      const pool = getActiveRoleResources(roleId, catalog, startDate);
      if (pool.length < 2) return;
      const target = [...pool].sort((left, right) => {
        const loadLeft = projectedHoursByResourceId.get(left.id) ?? 0;
        const loadRight = projectedHoursByResourceId.get(right.id) ?? 0;
        if (Math.abs(loadLeft - loadRight) > 0.001) return loadLeft - loadRight;
        const rateLeft = getEffectiveRateForDate(left.id, startDate, catalog.resourceRates, catalog.resources);
        const rateRight = getEffectiveRateForDate(right.id, startDate, catalog.resourceRates, catalog.resources);
        return rateLeft - rateRight || left.id.localeCompare(right.id);
      })[0];
      if (!target) return;
      projectedHoursByResourceId.set(target.id, (projectedHoursByResourceId.get(target.id) ?? 0) + hours);
      const current = resolveLineResource(line, taskTypesById, resourcesById, catalog.resources);
      if (current?.id === target.id) return;
      lines = setLineAssignment(lines, line.id, target.id);
      changes.push(createAssignmentChange({ line, roleId, before: current, after: target, taskTypesById }));
    });

  if (changes.length === 0) return null;
  return {
    id: "faster-spread-existing-team",
    label: "Быстрее: распределить роль",
    summary: "Распределяет строки между существующими сотрудниками той же роли, чтобы снизить очередь на одном исполнителе.",
    lines,
    startDate,
    planningConstraint,
    changes,
  };
};

const buildWipBlueprint = ({
  scenario,
  startDate,
  planningConstraint,
  nextWip,
  id,
  label,
  summary,
}: {
  scenario: Scenario;
  startDate: Date;
  planningConstraint: ScenarioPlanningConstraint;
  nextWip: number;
  id: string;
  label: string;
  summary: string;
}): ScenarioWhatIfBlueprint | null => {
  const currentWip = planningConstraint.activeBlockLimitPerResource ?? 5;
  if (nextWip === currentWip) return null;
  return {
    id,
    label,
    summary,
    lines: cloneLines(scenario.lines),
    startDate,
    planningConstraint: {
      ...planningConstraint,
      activeBlockLimitPerResource: nextWip,
      interchangeableRoleIds: [...(planningConstraint.interchangeableRoleIds ?? [])],
    },
    changes: [{
      type: "wip",
      label: "WIP на сотрудника",
      before: formatScenarioValue(currentWip),
      after: formatScenarioValue(nextWip),
    }],
  };
};

const buildStartBlueprint = ({
  scenario,
  startDate,
  projectStartDate,
  planningConstraint,
}: {
  scenario: Scenario;
  startDate: Date;
  projectStartDate: Date;
  planningConstraint: ScenarioPlanningConstraint;
}): ScenarioWhatIfBlueprint | null => {
  const normalizedProjectStart = normalizeDate(projectStartDate);
  if (startDate.getTime() <= normalizedProjectStart.getTime()) return null;
  return {
    id: "earlier-project-start",
    label: "Быстрее: старт проекта",
    summary: "Проверяет более ранний старт сценария без изменения работ и каталога.",
    lines: cloneLines(scenario.lines),
    startDate: normalizedProjectStart,
    planningConstraint,
    changes: [{
      type: "start",
      label: "Старт сценария",
      before: formatDateKey(startDate),
      after: formatDateKey(normalizedProjectStart),
    }],
  };
};

const buildBudgetRelaxBlueprint = ({
  scenario,
  startDate,
  planningConstraint,
  factor,
}: {
  scenario: Scenario;
  startDate: Date;
  planningConstraint: ScenarioPlanningConstraint;
  factor: number;
}): ScenarioWhatIfBlueprint | null => {
  const currentBudget = planningConstraint.cycleBudget;
  if (!currentBudget || currentBudget <= 0) return null;
  const nextBudget = Math.ceil((currentBudget * factor) / 1000) * 1000;
  if (nextBudget <= currentBudget) return null;
  return {
    id: `budget-relax-${Math.round((factor - 1) * 100)}`,
    label: `Быстрее: бюджет +${Math.round((factor - 1) * 100)}%`,
    summary: "Проверяет, снимает ли бюджет цикла ограничение потока.",
    lines: cloneLines(scenario.lines),
    startDate,
    planningConstraint: {
      ...planningConstraint,
      cycleBudget: nextBudget,
      interchangeableRoleIds: [...(planningConstraint.interchangeableRoleIds ?? [])],
    },
    changes: [{
      type: "budget",
      label: "Бюджет цикла",
      before: formatScenarioValue(currentBudget),
      after: formatScenarioValue(nextBudget),
    }],
  };
};

const buildDeadlineRelaxBlueprint = ({
  scenario,
  startDate,
  planningConstraint,
  days,
}: {
  scenario: Scenario;
  startDate: Date;
  planningConstraint: ScenarioPlanningConstraint;
  days: number;
}): ScenarioWhatIfBlueprint | null => {
  if (!planningConstraint.targetDeadline) return null;
  const currentDate = parseDateKey(planningConstraint.targetDeadline);
  const nextDate = addProjectCalendarDays(currentDate, days);
  if (!nextDate) return null;
  return {
    id: `deadline-relax-${days}`,
    label: `Дешевле: дедлайн +${days} дн.`,
    summary: "Проверяет, позволяет ли более свободный дедлайн выбрать дешевле без изменения каталога.",
    lines: cloneLines(scenario.lines),
    startDate,
    planningConstraint: {
      ...planningConstraint,
      targetDeadline: formatDateKey(nextDate),
      interchangeableRoleIds: [...(planningConstraint.interchangeableRoleIds ?? [])],
    },
    changes: [{
      type: "deadline",
      label: "Дедлайн сценария",
      before: planningConstraint.targetDeadline,
      after: formatDateKey(nextDate),
    }],
  };
};

const combineBlueprints = (
  first: ScenarioWhatIfBlueprint | null,
  second: ScenarioWhatIfBlueprint | null,
  id: string,
  label: string,
  summary: string
): ScenarioWhatIfBlueprint | null => {
  if (!first || !second) return null;
  const secondLineById = new Map(second.lines.map(line => [line.id, line]));
  const lines = first.lines.map(line => secondLineById.get(line.id) ?? line);
  return {
    id,
    label,
    summary,
    lines,
    startDate: first.startDate.getTime() <= second.startDate.getTime() ? first.startDate : second.startDate,
    planningConstraint: {
      ...first.planningConstraint,
      ...second.planningConstraint,
      interchangeableRoleIds: [...(first.planningConstraint.interchangeableRoleIds ?? [])],
    },
    changes: [...first.changes, ...second.changes],
  };
};

const buildWhatIfSchedule = ({
  lines,
  startDate,
  catalog,
  planningConstraint,
  reportingPeriods,
  serviceExpenses,
  seedSchedule,
}: {
  lines: ScenarioLine[];
  startDate: Date;
  catalog: ScenarioCatalog;
  planningConstraint: ScenarioPlanningConstraint;
  reportingPeriods: ReportingPeriod[];
  serviceExpenses: ServiceExpense[];
  seedSchedule?: ScenarioCalculatedSchedule | null;
}): ScenarioCalculatedSchedule => {
  const parsedTargetDeadline = planningConstraint.targetDeadline
    ? parseDateKey(planningConstraint.targetDeadline)
    : null;
  const targetDeadline = parsedTargetDeadline && !Number.isNaN(parsedTargetDeadline.getTime())
    ? parsedTargetDeadline
    : null;
  const result = calculateScenarioScheduleIteratively(
    lines,
    startDate,
    catalog,
    targetDeadline,
    { planningConstraint, reportingPeriods, serviceExpenses },
    seedSchedule,
  );
  if (!result) {
    throw new Error("Optimization candidate has no schedulable scope.");
  }
  return {
    ...result.schedule,
    unfixableErrors: result.unfixableErrors.length > 0 ? result.unfixableErrors : undefined,
  };
};

const buildWhatIfRow = ({
  scenarioId,
  scenarioName,
  lines,
  startDate,
  catalog,
  serviceExpenses,
  schedule,
}: {
  scenarioId: string;
  scenarioName: string;
  lines: ScenarioLine[];
  startDate: Date;
  catalog: ScenarioCatalog;
  serviceExpenses: ServiceExpense[];
  schedule: ScenarioCalculatedSchedule;
}): ScenarioComparisonRow => {
  const previewMetrics = calculateScenarioMetrics(lines, {
    projectStartDate: startDate,
    groups: [{ id: "group-scenario-what-if" }],
    taskTypes: catalog.taskTypes,
    workNorms: catalog.workNorms,
    resources: catalog.resources,
    resourceLoads: catalog.resourceLoads,
    resourceCalendars: catalog.resourceCalendars,
  });
  const metrics: ScenarioMetrics = {
    ...previewMetrics,
    forecastStart: parseDateKey(schedule.forecastStart),
    forecastFinish: parseDateKey(schedule.forecastFinish),
    forecastDurationDays: Math.max(1, schedule.totalDurationDays),
    forecastCalendarDurationDays: Math.max(1, schedule.totalCalendarDays),
  };
  return buildScenarioComparisonRow({
    scenarioId,
    scenarioName,
    lines,
    metrics,
    startDate,
    catalog,
    monthlyServiceBase: calculateMonthlyServiceBase(serviceExpenses),
    calculatedSchedule: schedule,
  });
};

type ScenarioWhatIfLineWindow = {
  start: Date;
  finish: Date;
  resourceIds: Set<string>;
};

const parseScheduleDate = (value: string): Date => parseDateKey(value.slice(0, 10));

const getScheduleLineWindows = (schedule: ScenarioCalculatedSchedule): Map<string, ScenarioWhatIfLineWindow> => {
  const windows = new Map<string, ScenarioWhatIfLineWindow>();
  schedule.slots.forEach(slot => {
    const start = parseScheduleDate(slot.startDate);
    const finish = parseScheduleDate(slot.endDate);
    const existing = windows.get(slot.lineId);
    if (!existing) {
      windows.set(slot.lineId, {
        start,
        finish,
        resourceIds: new Set(slot.resourceId ? [slot.resourceId] : []),
      });
      return;
    }
    if (start.getTime() < existing.start.getTime()) existing.start = start;
    if (finish.getTime() > existing.finish.getTime()) existing.finish = finish;
    if (slot.resourceId) existing.resourceIds.add(slot.resourceId);
  });
  return windows;
};

const getDateDeltaDays = (after: Date | null, before: Date | null): number | null => {
  if (!after || !before) return null;
  return Math.round((normalizeDate(after).getTime() - normalizeDate(before).getTime()) / DAY_MS);
};

const formatResourceIds = (
  resourceIds: Set<string>,
  resourcesById: Map<string, Resource>
): string => {
  const names = [...resourceIds]
    .map(resourceId => getResourceDisplayName(resourcesById.get(resourceId) ?? null))
    .filter(name => name !== "—");
  return names.length > 0 ? names.join(", ") : "—";
};

const getLineResourceReportName = ({
  line,
  window,
  taskTypesById,
  resourcesById,
  catalog,
}: {
  line: ScenarioLine;
  window: ScenarioWhatIfLineWindow | null;
  taskTypesById: Map<string, TaskType>;
  resourcesById: Map<string, Resource>;
  catalog: ScenarioCatalog;
}): string => {
  const resolved = resolveLineResource(line, taskTypesById, resourcesById, catalog.resources);
  if (resolved) return getResourceDisplayName(resolved);
  return window ? formatResourceIds(window.resourceIds, resourcesById) : "—";
};

const buildWhatIfLineMoves = ({
  beforeLines,
  afterLines,
  beforeSchedule,
  afterSchedule,
  catalog,
}: {
  beforeLines: ScenarioLine[];
  afterLines: ScenarioLine[];
  beforeSchedule: ScenarioCalculatedSchedule;
  afterSchedule: ScenarioCalculatedSchedule;
  catalog: ScenarioCatalog;
}): ScenarioWhatIfLineMove[] => {
  const taskTypesById = new Map(catalog.taskTypes.map(taskType => [taskType.id, taskType]));
  const resourcesById = new Map(catalog.resources.map(resource => [resource.id, resource]));
  const beforeLineById = new Map(beforeLines.map(line => [line.id, line]));
  const beforeWindows = getScheduleLineWindows(beforeSchedule);
  const afterWindows = getScheduleLineWindows(afterSchedule);

  return afterLines
    .map(line => {
      const beforeLine = beforeLineById.get(line.id) ?? line;
      const beforeWindow = beforeWindows.get(line.id) ?? null;
      const afterWindow = afterWindows.get(line.id) ?? null;
      const beforeResource = getLineResourceReportName({
        line: beforeLine,
        window: beforeWindow,
        taskTypesById,
        resourcesById,
        catalog,
      });
      const afterResource = getLineResourceReportName({
        line,
        window: afterWindow,
        taskTypesById,
        resourcesById,
        catalog,
      });
      const startDeltaDays = getDateDeltaDays(afterWindow?.start ?? null, beforeWindow?.start ?? null);
      const finishDeltaDays = getDateDeltaDays(afterWindow?.finish ?? null, beforeWindow?.finish ?? null);
      const changed =
        beforeResource !== afterResource ||
        (startDeltaDays !== null && startDeltaDays !== 0) ||
        (finishDeltaDays !== null && finishDeltaDays !== 0);

      if (!changed) return null;
      return {
        lineId: line.id,
        title: getLineTitle(line, taskTypesById),
        beforeStart: beforeWindow ? formatDateKey(beforeWindow.start) : null,
        beforeFinish: beforeWindow ? formatDateKey(beforeWindow.finish) : null,
        afterStart: afterWindow ? formatDateKey(afterWindow.start) : null,
        afterFinish: afterWindow ? formatDateKey(afterWindow.finish) : null,
        startDeltaDays,
        finishDeltaDays,
        beforeResource,
        afterResource,
      };
    })
    .filter((move): move is ScenarioWhatIfLineMove => Boolean(move))
    .sort((left, right) => {
      const leftDelta = Math.max(Math.abs(left.startDeltaDays ?? 0), Math.abs(left.finishDeltaDays ?? 0));
      const rightDelta = Math.max(Math.abs(right.startDeltaDays ?? 0), Math.abs(right.finishDeltaDays ?? 0));
      return rightDelta - leftDelta || left.title.localeCompare(right.title);
    });
};

const calculateWhatIfBalanceScore = (row: ScenarioComparisonRow, before: ScenarioComparisonRow): number =>
  row.totalBudget / Math.max(1, before.totalBudget) +
  row.durationDays / Math.max(1, before.durationDays);

const buildTocNotes = (
  row: ScenarioComparisonRow,
  changes: ScenarioWhatIfChange[]
): string[] => {
  const notes = [
    "TOC: найденное изменение проверяет constraint сценария, а не локальную занятость всех сотрудников.",
  ];
  const bottleneck = row.bottleneckInsights[0];
  if (bottleneck) {
    notes.push(`Узкое место: ${bottleneck.roleName} (${bottleneck.message}).`);
  }
  if (changes.some(change => change.type === "wip")) {
    notes.push("Drum-Buffer-Rope: WIP используется как rope, чтобы управлять запуском новых блоков.");
  }
  if (changes.some(change => change.type === "budget" || change.type === "deadline")) {
    notes.push("Policy constraint: бюджет/дедлайн проверены как управленческие правила, которые можно осознанно пересмотреть.");
  }
  return notes;
};

const buildTrizNotes = (changes: ScenarioWhatIfChange[]): string[] => {
  const notes = [
    "TRIZ: противоречие `улучшить результат` vs `не менять каталог` решено переносом изменения в копируемый сценарий.",
  ];
  if (changes.some(change => change.type === "assignment")) {
    notes.push("Принцип 24, посредник: назначение меняется в сценарии, а каталог остается read-only источником правды.");
  }
  if (changes.some(change => change.type === "wip")) {
    notes.push("Принцип 15, динамичность: WIP варьируется как режим расчета, не как постоянное правило проекта.");
  }
  return notes;
};

const CHANGE_TYPE_ORDER: ScenarioWhatIfChangeType[] = [
  "assignment",
  "wip",
  "budget",
  "deadline",
  "start",
  "schedule_policy",
];

const getIterationTitle = (type: ScenarioWhatIfChangeType): string => {
  if (type === "assignment") return "Переназначение строк";
  if (type === "wip") return "Пересмотр WIP";
  if (type === "budget") return "Пересмотр бюджета цикла";
  if (type === "deadline") return "Пересмотр дедлайна";
  if (type === "start") return "Пересмотр старта";
  return "Пересчет порядка запуска";
};

const formatWhatIfCount = (count: number, one: string, few: string, many: string): string => {
  const absolute = Math.abs(count);
  const mod100 = absolute % 100;
  if (mod100 >= 11 && mod100 <= 14) return `${count} ${many}`;
  const mod10 = absolute % 10;
  if (mod10 === 1) return `${count} ${one}`;
  if (mod10 >= 2 && mod10 <= 4) return `${count} ${few}`;
  return `${count} ${many}`;
};

const getIterationSummary = (type: ScenarioWhatIfChangeType, changes: ScenarioWhatIfChange[]): string => {
  if (type === "assignment") {
    return `Проверены назначения на существующих сотрудников той же роли: ${formatWhatIfCount(
      changes.length,
      "строка",
      "строки",
      "строк"
    )}.`;
  }
  if (type === "wip") return "Проверено, как ограничение WIP меняет поток запуска работ.";
  if (type === "budget") return "Проверено, является ли бюджет цикла управленческим ограничением.";
  if (type === "deadline") return "Проверено, дает ли более свободный дедлайн лучший бюджет или баланс.";
  if (type === "start") return "Проверено, дает ли более ранний старт лучший срок без изменения состава работ.";
  return "Проверен рассчитанный порядок запуска строк внутри сценария.";
};

const pickIterationLineMoves = (
  changes: ScenarioWhatIfChange[],
  lineMoves: ScenarioWhatIfLineMove[]
): ScenarioWhatIfLineMove[] => {
  const lineIds = new Set(changes.map(change => change.lineId).filter((lineId): lineId is string => Boolean(lineId)));
  if (lineIds.size === 0) return lineMoves.slice(0, 12);
  const directMoves = lineMoves.filter(move => lineIds.has(move.lineId));
  return directMoves.length > 0 ? directMoves : lineMoves.slice(0, 12);
};

const buildWhatIfIterations = (
  changes: ScenarioWhatIfChange[],
  lineMoves: ScenarioWhatIfLineMove[]
): ScenarioWhatIfIteration[] => {
  const grouped = new Map<ScenarioWhatIfChangeType, ScenarioWhatIfChange[]>();
  changes.forEach(change => {
    const existing = grouped.get(change.type) ?? [];
    existing.push(change);
    grouped.set(change.type, existing);
  });

  return CHANGE_TYPE_ORDER
    .flatMap(type => {
      const group = grouped.get(type);
      return group && group.length > 0 ? [{ type, changes: group }] : [];
    })
    .map((iteration, index) => ({
      index: index + 1,
      title: getIterationTitle(iteration.type),
      summary: getIterationSummary(iteration.type, iteration.changes),
      changes: iteration.changes,
      lineMoves: pickIterationLineMoves(iteration.changes, lineMoves),
    }));
};

const createWhatIfAlternative = ({
  blueprint,
  mode,
  before,
  beforeSchedule,
  beforeLines,
  catalog,
  serviceExpenses,
  reportingPeriods,
  scenarioId,
  scenarioName,
  seedSchedule,
}: {
  blueprint: ScenarioWhatIfBlueprint;
  mode: ScenarioOptimizationMode;
  before: ScenarioComparisonRow;
  beforeSchedule: ScenarioCalculatedSchedule;
  beforeLines: ScenarioLine[];
  catalog: ScenarioCatalog;
  serviceExpenses: ServiceExpense[];
  reportingPeriods: ReportingPeriod[];
  scenarioId: string;
  scenarioName: string;
  seedSchedule?: ScenarioCalculatedSchedule | null;
}): ScenarioWhatIfAlternative => {
  const calculatedSchedule = buildWhatIfSchedule({
    lines: blueprint.lines,
    startDate: blueprint.startDate,
    catalog,
    planningConstraint: blueprint.planningConstraint,
    reportingPeriods,
    serviceExpenses,
    seedSchedule,
  });
  const rowBase = buildWhatIfRow({
    scenarioId,
    scenarioName,
    lines: blueprint.lines,
    startDate: blueprint.startDate,
    catalog,
    serviceExpenses,
    schedule: calculatedSchedule,
  });
  const row: ScenarioComparisonRow = {
    ...rowBase,
    balanceScore: calculateWhatIfBalanceScore(rowBase, before),
  };
  const lineMoves = buildWhatIfLineMoves({
    beforeLines,
    afterLines: blueprint.lines,
    beforeSchedule,
    afterSchedule: calculatedSchedule,
    catalog,
  });
  const iterations = buildWhatIfIterations(blueprint.changes, lineMoves);
  return {
    id: blueprint.id,
    label: blueprint.label,
    summary: blueprint.summary,
    mode,
    lines: blueprint.lines,
    planningConstraint: blueprint.planningConstraint,
    startDate: blueprint.startDate,
    calculatedSchedule,
    row,
    changes: blueprint.changes,
    iterationCount: iterations.length,
    iterations,
    tocNotes: buildTocNotes(row, blueprint.changes),
    trizNotes: buildTrizNotes(blueprint.changes),
    isParetoOptimal: false,
  };
};

const serializeWhatIfBlueprint = (blueprint: ScenarioWhatIfBlueprint): string =>
  stableSerialize({
    startDate: blueprint.startDate,
    planningConstraint: blueprint.planningConstraint,
    assignments: blueprint.lines
      .map(line => [line.id, line.roleId ?? null, line.assignments?.[0]?.resourceId ?? null])
      .sort(),
  });

const dedupeWhatIfBlueprints = (blueprints: ScenarioWhatIfBlueprint[]): ScenarioWhatIfBlueprint[] => {
  const seen = new Set<string>();
  return blueprints.filter(blueprint => {
    const key = serializeWhatIfBlueprint(blueprint);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const sortWhatIfAlternatives = (
  alternatives: ScenarioWhatIfAlternative[],
  mode: ScenarioOptimizationMode
): ScenarioWhatIfAlternative[] => {
  const byFinish = (left: ScenarioWhatIfAlternative, right: ScenarioWhatIfAlternative) =>
    left.row.finishDate.getTime() - right.row.finishDate.getTime() ||
    left.row.durationDays - right.row.durationDays ||
    left.row.totalBudget - right.row.totalBudget;
  const byBudget = (left: ScenarioWhatIfAlternative, right: ScenarioWhatIfAlternative) =>
    left.row.totalBudget - right.row.totalBudget ||
    left.row.finishDate.getTime() - right.row.finishDate.getTime();
  const byBalance = (left: ScenarioWhatIfAlternative, right: ScenarioWhatIfAlternative) =>
    left.row.balanceScore - right.row.balanceScore ||
    left.row.totalBudget - right.row.totalBudget ||
    left.row.finishDate.getTime() - right.row.finishDate.getTime();

  return [...alternatives].sort(mode === "duration" ? byFinish : mode === "budget" ? byBudget : byBalance);
};

const buildFallbackMessage = (
  mode: ScenarioOptimizationMode,
  before: ScenarioComparisonRow
): string => {
  const target =
    mode === "duration"
      ? "срок"
      : mode === "budget"
      ? "бюджет"
      : "баланс срока и бюджета";
  const bottleneck = before.bottleneckInsights[0]?.roleName;
  return bottleneck
    ? `Альтернативы, улучшающие ${target}, не найдены. Главный ограничитель: ${bottleneck}; доступные без изменения каталога рычаги уже проверены. Каталог, ставки, доступность и объем работ не изменялись.`
    : `Альтернативы, улучшающие ${target}, не найдены в рамках scenario-only рычагов. Каталог, ставки, доступность и объем работ не изменялись.`;
};

export const optimizeScenarioTeam = (params: OptimizeScenarioParams): ScenarioOptimizationResult => {
  const limits = mergeLimits(params.limits);
  const startDate = parseScenarioStartDate(params.scenario, params.projectStartDate);
  const planningConstraint = clonePlanningConstraint(params.scenario.planningConstraint);
  const reportingPeriods = params.reportingPeriods ?? [];
  const baseSchedule = buildWhatIfSchedule({
    lines: params.scenario.lines,
    startDate,
    catalog: params.catalog,
    planningConstraint,
    reportingPeriods,
    serviceExpenses: params.serviceExpenses,
  });
  const beforeBase = buildWhatIfRow({
    scenarioId: params.scenario.id,
    scenarioName: params.scenario.name,
    lines: params.scenario.lines,
    startDate,
    catalog: params.catalog,
    serviceExpenses: params.serviceExpenses,
    schedule: baseSchedule,
  });
  const before: ScenarioComparisonRow = {
    ...beforeBase,
    balanceScore: calculateWhatIfBalanceScore(beforeBase, beforeBase),
  };

  const cheaper = buildCheaperAssignmentsBlueprint({
    scenario: params.scenario,
    catalog: params.catalog,
    startDate,
    planningConstraint,
  });
  const spread = buildSpreadAssignmentsBlueprint({
    scenario: params.scenario,
    catalog: params.catalog,
    startDate,
    planningConstraint,
  });
  const currentWip = planningConstraint.activeBlockLimitPerResource ?? 5;
  const wipBlueprints = getEffectiveWipValues({
    maximum: limits.maxLoadHoursPerWeek,
    scopeSize: Math.max(1, params.scenario.lines.length),
  }).map(nextWip => buildWipBlueprint({
    scenario: params.scenario,
    startDate,
    planningConstraint,
    nextWip,
    id: `wip-${nextWip}`,
    label: nextWip < currentWip ? `Фокус: WIP ${nextWip}` : `Параллельность: WIP ${nextWip}`,
    summary: "Проверяет одно из всех различимых ограничений WIP для текущего объёма работ.",
  })).filter((item): item is ScenarioWhatIfBlueprint => Boolean(item));
  const wipParallel = wipBlueprints.find(blueprint => {
    const value = Number(blueprint.planningConstraint.activeBlockLimitPerResource ?? currentWip);
    return value > currentWip;
  }) ?? null;
  const earlierStart = buildStartBlueprint({
    scenario: params.scenario,
    startDate,
    projectStartDate: params.projectStartDate,
    planningConstraint,
  });
  const budgetPlus15 = buildBudgetRelaxBlueprint({
    scenario: params.scenario,
    startDate,
    planningConstraint,
    factor: 1.15,
  });
  const budgetPlus30 = buildBudgetRelaxBlueprint({
    scenario: params.scenario,
    startDate,
    planningConstraint,
    factor: 1.3,
  });
  const deadlinePlus7 = buildDeadlineRelaxBlueprint({
    scenario: params.scenario,
    startDate,
    planningConstraint,
    days: 7,
  });
  const deadlinePlus14 = buildDeadlineRelaxBlueprint({
    scenario: params.scenario,
    startDate,
    planningConstraint,
    days: 14,
  });

  const blueprints = [
    cheaper,
    spread,
    ...wipBlueprints,
    earlierStart,
    budgetPlus15,
    budgetPlus30,
    deadlinePlus7,
    deadlinePlus14,
    combineBlueprints(spread, wipParallel, "spread-wip-parallel", "Быстрее: распределение + WIP", "Совмещает распределение роли и более свободный WIP."),
    combineBlueprints(cheaper, deadlinePlus7, "cheaper-deadline-relax", "Дешевле: команда + дедлайн", "Совмещает более дешевые назначения и проверку мягкого дедлайна."),
    combineBlueprints(spread, budgetPlus15, "spread-budget-relax", "Быстрее: команда + бюджет", "Совмещает распределение роли и проверку бюджетного ограничения."),
  ].filter((item): item is ScenarioWhatIfBlueprint => Boolean(item));

  const uniqueBlueprints = dedupeWhatIfBlueprints(blueprints);

  const scopeFingerprint = buildScenarioMethodologyScopeFingerprint(params.scenario.lines).hash;
  const toProtocolEvaluation = (
    candidateId: string,
    alternative: ScenarioWhatIfAlternative,
    previous: PlanningScheduleContinuation | null = null,
  ): PlanningCandidateEvaluation<ScenarioWhatIfAlternative, PlanningScheduleContinuation> => {
    const iterations = alternative.calculatedSchedule.iterationDiagnostics?.iterations ?? [];
    const lastIteration = iterations.at(-1) ?? null;
    const errorCount = alternative.calculatedSchedule.unfixableErrors?.length ?? 0;
    const metrics = {
      durationDays: alternative.row.durationDays,
      totalBudget: alternative.row.totalBudget,
      finishDate: alternative.row.finishDate.toISOString(),
      balanceScore: alternative.row.balanceScore,
    };
    const resourceHours = new Map<string, number>();
    alternative.calculatedSchedule.slots.forEach(slot => {
      if (!slot.resourceId) return;
      resourceHours.set(slot.resourceId, (resourceHours.get(slot.resourceId) ?? 0) + slot.totalHours);
    });
    const allHours = [...resourceHours.values()].reduce((sum, hours) => sum + hours, 0);
    const maxResourceHours = Math.max(0, ...resourceHours.values());
    const deadlineSlackDays = alternative.planningConstraint.targetDeadline
      ? getDateDeltaDays(
          parseDateKey(alternative.planningConstraint.targetDeadline),
          alternative.row.finishDate
        )
      : null;
    const budgetReserve = alternative.calculatedSchedule.cycleBudgetDiagnostics?.length
      ? Math.min(...alternative.calculatedSchedule.cycleBudgetDiagnostics.map(item => item.remainingBudget))
      : null;
    const evidence: PlanningDiagnosticEvidence = {};
    const errors = alternative.calculatedSchedule.unfixableErrors ?? [];
    const cycles = errors.filter(error => error.type === "cyclic_dependency");
    if (cycles.length > 0) {
      evidence.dependency_cycle = {
        affectedObjectIds: cycles.map(error => error.lineId),
        currentValue: cycles.length,
        requiredChange: "разорвать цикл",
        direction: "change",
        evidence: cycles.map(error => error.message),
      };
    }
    const overloads = errors.filter(error => error.type === "overload");
    if (overloads.length > 0) {
      evidence.resource_capacity_shortage = {
        affectedObjectIds: overloads.map(error => error.resourceId ?? error.lineId),
        currentValue: overloads[0]?.details.dailyHours ?? null,
        requiredChange: overloads[0]?.details.maxDailyHours ?? null,
        direction: "increase",
        evidence: overloads.map(error => error.message),
      };
    }
    const unassigned = alternative.calculatedSchedule.optimizationDiagnostics?.bottlenecks
      .filter(item => item.kind === "unassigned") ?? [];
    if (unassigned.length > 0) {
      evidence.required_role_unavailable = {
        affectedObjectIds: unassigned.map(item => item.lineId ?? item.roleId ?? "unknown"),
        currentValue: "нет доступного исполнителя",
        requiredChange: null,
        direction: "change",
        evidence: unassigned.map(item => item.message),
      };
    }
    if (deadlineSlackDays !== null && deadlineSlackDays < 0) {
      evidence.deadline_unreachable_in_checked_space = {
        affectedObjectIds: [alternative.id],
        currentValue: alternative.calculatedSchedule.forecastFinish,
        requiredChange: Math.abs(deadlineSlackDays),
        direction: "increase",
        provenRange: { min: Math.abs(deadlineSlackDays), max: null },
        evidence: [alternative.calculatedSchedule.deadlineDiagnostics?.blockingReason ?? "Проверенный вариант не укладывается в дедлайн."],
      };
    }
    if (budgetReserve !== null && budgetReserve < 0) {
      evidence.budget_deficit = {
        affectedObjectIds: alternative.calculatedSchedule.cycleBudgetDiagnostics
          ?.filter(item => item.remainingBudget < 0).map(item => item.cycleId) ?? [],
        currentValue: budgetReserve,
        requiredChange: Math.abs(budgetReserve),
        direction: "increase",
        provenRange: { min: Math.abs(budgetReserve), max: null },
        evidence: alternative.calculatedSchedule.cycleBudgetDiagnostics
          ?.filter(item => item.remainingBudget < 0)
          .map(item => `${item.cycleLabel}: дефицит ${Math.abs(item.remainingBudget)}`) ?? [],
      };
    }
    if (
      alternative.row.durationDays === before.durationDays &&
      Math.abs(alternative.row.totalBudget - before.totalBudget) < 0.01
    ) {
      evidence.objective_plateau = {
        affectedObjectIds: [alternative.id],
        currentValue: "без улучшения",
        requiredChange: null,
        direction: "none",
        evidence: ["Проверенный вариант не изменил срок и бюджет относительно текущего плана."],
      };
    }
    const repairAttemptsUsed = (previous?.repairAttemptsUsed ?? 0) +
      (alternative.calculatedSchedule.repairDiagnostics?.attemptsUsed ?? 0);
    const compactionPassesUsed = (previous?.compactionPassesUsed ?? 0) +
      (alternative.calculatedSchedule.iterationDiagnostics?.passesUsed ?? Math.max(0, iterations.length - 1));
    const needsContinuation = Boolean(
      alternative.calculatedSchedule.repairDiagnostics?.capWasPauseReason ||
      alternative.calculatedSchedule.iterationDiagnostics?.capWasPauseReason
    );
    return {
      candidateId,
      semanticStateHash: buildSemanticHash({
        slots: alternative.calculatedSchedule.slots,
        metrics: alternative.row,
      }),
      metrics,
      valid: errorCount === 0,
      result: alternative,
      continuation: needsContinuation ? {
        schedule: alternative.calculatedSchedule,
        repairAttemptsUsed,
        compactionPassesUsed,
      } : null,
      needsContinuation,
      stopCode: null,
      counters: {
        repairAttemptsUsed,
        repairAttemptsLimit: alternative.calculatedSchedule.repairDiagnostics?.attemptsLimit ?? 50,
        compactionPassesUsed,
        compactionPassesLimit: PLANNING_COMPACTION_PASSES_PER_CANDIDATE,
      },
      progress: {
        version: 1,
        errorsBefore: errorCount,
        errorsAfter: errorCount,
        movedSlots: lastIteration?.movedSlotCount ?? alternative.iterations.flatMap(iteration => iteration.lineMoves).length,
        finishDeltaDays: alternative.row.durationDays - before.durationDays,
        costDelta: alternative.row.totalBudget - before.totalBudget,
        frontierDelta: 0,
      },
      risk: buildPlanningRiskProfile({
        hardBlockerCount: errorCount,
        deadlineSlackDays,
        budgetReserve,
        resourceConcentrationPercent: allHours > 0 ? (maxResourceHours / allHours) * 100 : null,
      }),
      contribution: buildPlanningContribution({
        baseline: {
          durationDays: before.durationDays,
          totalBudget: before.totalBudget,
          finishDate: before.finishDate.toISOString(),
          balanceScore: before.balanceScore,
        },
        candidate: metrics,
        source: "optimizer",
      }),
      diagnostics: buildPlanningStopDiagnostics(evidence),
    };
  };
  const baselineAlternative: ScenarioWhatIfAlternative = {
    id: "baseline",
    label: "Текущий план",
    summary: "Текущий план до изменений.",
    mode: params.mode,
    lines: cloneLines(params.scenario.lines),
    planningConstraint,
    startDate,
    calculatedSchedule: baseSchedule,
    row: before,
    changes: [],
    iterationCount: 0,
    iterations: [],
    tocNotes: buildTocNotes(before, []),
    trizNotes: [],
    isParetoOptimal: true,
  };
  const blueprintsById = new Map(uniqueBlueprints.map(blueprint => [blueprint.id, blueprint]));
  const protocolResult = runPlanningOptimization({
    problem: {
      kind: "scenario",
      projectId: params.projectId ?? params.scenario.id,
      projectRevision: params.projectRevision ?? 0,
      input: {
        scenario: params.scenario,
        projectStartDate: params.projectStartDate,
        catalog: params.catalog,
        serviceExpenses: params.serviceExpenses,
        reportingPeriods,
        limits,
      },
      scopeFingerprint,
      allowedLeverCodes: ["assignment", "wip", "budget", "deadline", "start", "schedule_policy"],
    },
    baseline: toProtocolEvaluation("baseline", baselineAlternative),
    candidates: uniqueBlueprints.map(blueprint => ({
      id: blueprint.id,
      label: blueprint.label,
      layer: blueprint.changes.length > 1 ? 1 : 0,
      leverCodes: [...new Set(blueprint.changes.map(change => change.type))],
      scopeFingerprint: buildScenarioMethodologyScopeFingerprint(blueprint.lines).hash,
      payload: blueprint.id,
    })),
    evaluate: ({ candidate, previous }) => {
      const blueprint = blueprintsById.get(candidate.id);
      if (!blueprint) throw new Error(`Unknown optimization candidate: ${candidate.id}`);
      const alternative = createWhatIfAlternative({
        blueprint,
        mode: params.mode,
        before,
        beforeSchedule: baseSchedule,
        beforeLines: params.scenario.lines,
        catalog: params.catalog,
        serviceExpenses: params.serviceExpenses,
        reportingPeriods,
        scenarioId: params.scenario.id,
        scenarioName: params.scenario.name,
        seedSchedule: previous?.schedule ?? null,
      });
      return toProtocolEvaluation(candidate.id, alternative, previous);
    },
    checkpoint: params.checkpoint,
    policy: { candidateBlocksPerRun: params.inspectCheckpointOnly ? 0 : 8, displayLimit: 8 },
  });
  const allAlternatives = protocolResult.checkedCandidates
    .filter(candidate => !candidate.isBaseline)
    .map(candidate => ({ ...candidate.result, isParetoOptimal: candidate.isParetoOptimal }));
  const alternativesByProtocolId = new Map(allAlternatives.map(alternative => [alternative.id, alternative]));
  const filteredAlternatives = sortWhatIfAlternatives(
    protocolResult.frontier
      .filter(candidate => !candidate.isBaseline)
      .map(candidate => alternativesByProtocolId.get(candidate.candidateId))
      .filter((candidate): candidate is ScenarioWhatIfAlternative => Boolean(candidate)),
    params.mode
  ).slice(0, protocolResult.receipt.runCounters.displayLimit);

  const baselineScopeHash = scopeFingerprint;
  const methodology = buildScenarioMethodologyFrontier({
    baselineScopeHash,
    candidates: [baselineAlternative, ...allAlternatives].map(alternative => ({
      id: alternative.id,
      label: alternative.label,
      scopeHash: buildScenarioMethodologyScopeFingerprint(alternative.lines).hash,
      durationDays: alternative.row.durationDays,
      totalBudget: alternative.row.totalBudget,
      finishDate: alternative.row.finishDate,
      balanceScore: alternative.row.balanceScore,
    })),
  });
  const cheapestId = protocolResult.selectedByMode.budget;
  const fastestId = protocolResult.selectedByMode.duration;
  const balancedId = protocolResult.selectedByMode.balance;
  const cheapest = cheapestId ? alternativesByProtocolId.get(cheapestId) ?? null : null;
  const fastest = fastestId ? alternativesByProtocolId.get(fastestId) ?? null : null;
  const balanced = balancedId ? alternativesByProtocolId.get(balancedId) ?? null : null;
  const selectedId = protocolResult.selectedByMode[params.mode];
  const selectedCandidate = selectedId ? alternativesByProtocolId.get(selectedId) ?? null : null;

  const improved = Boolean(selectedCandidate);

  return {
    mode: params.mode,
    improved,
    before,
    frontier: {
      candidates: filteredAlternatives,
      alternatives: allAlternatives,
      cheapest,
      fastest,
      balanced,
    },
    methodology,
    selectedCandidate: selectedCandidate ?? null,
    selectedAlternative: selectedCandidate ?? null,
    fallbackMessage: selectedCandidate ? null : buildFallbackMessage(params.mode, before),
    v1LimitNote:
      "Оптимизатор показывает лучший среди проверенных вариантов; каталог, ставки, доступность, нормы и объем работ не меняются.",
    optimizationReceipt: protocolResult.receipt,
  };
};
