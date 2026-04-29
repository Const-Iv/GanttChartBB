import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import type { ScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";
import { calculateScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";
import { calculateResourceBasedSchedule } from "@/lib/scenarios/calculateResourceBasedSchedule";
import {
  buildScenarioComparisonRow,
  calculateMonthlyServiceBase,
  type ScenarioBottleneckInsight,
  type ScenarioComparisonRow,
  type ScenarioRoleBreakdown,
} from "@/lib/scenarios/comparisonAnalysis";
import {
  getEffectiveLoadForDate,
  getEffectiveRateForDate,
} from "@/lib/scenarios/catalogSync";
import { getScenarioLineTotalHours } from "@/lib/scenarios/lineMath";
import type {
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ResourceRateEntry,
  Scenario,
  ScenarioAssignment,
  ScenarioCatalog,
  ScenarioLine,
  ServiceExpense,
  TaskType,
  WorkNorm,
} from "@/lib/types";

export type ScenarioOptimizationMode = "duration" | "budget" | "balance";

export type OptimizationAction =
  | {
      type: "load_change";
      resourceId: string;
      resourceName: string;
      from: number;
      to: number;
    }
  | {
      type: "add_hire";
      roleId: string;
      roleName: string;
      resourceId: string;
      resourceName: string;
      hourlyRate: number;
      loadHoursPerWeek: number;
    }
  | {
      type: "reassign_line";
      lineId: string;
      lineTitle: string;
      fromResourceId: string | null;
      fromResourceName: string;
      toResourceId: string | null;
      toResourceName: string;
      roleName: string;
    };

export type OptimizationApplyPatch = {
  resourcesUpsert: Resource[];
  resourceRatesUpsert: ResourceRateEntry[];
  resourceLoadsUpsert: ResourceLoadEntry[];
  resourceCalendarsUpsert: ResourceCalendar[];
  lineAssignments: Array<{ lineId: string; resourceId: string | null }>;
};

export type RoleOptimizationRecommendation = {
  roleId: string;
  roleName: string;
  roleColor: string;
  currentHeadcount: number;
  targetHeadcount: number;
  currentWeeklyCapacityHours: number;
  targetWeeklyCapacityHours: number;
  requiredWeeklyCapacityHours: number;
  currentUtilizationRate: number;
  targetUtilizationRate: number;
  weeklyCapacityDeltaHours: number;
  weeklyCostDelta: number;
};

export type BottleneckInsight = {
  roleId: string;
  roleName: string;
  roleColor: string;
  message: string;
  currentWeeklyCapacityHours: number;
  targetWeeklyCapacityHours: number;
  requiredWeeklyCapacityHours: number;
  estimatedDurationDeltaDays: number;
  estimatedBudgetDelta: number;
};

export type ScenarioOptimizationCandidate = {
  id: string;
  label: string;
  summary: string;
  row: ScenarioComparisonRow;
  actions: OptimizationAction[];
  recommendations: RoleOptimizationRecommendation[];
  bottleneckInsights: BottleneckInsight[];
  applyPatch: OptimizationApplyPatch;
  isParetoOptimal: boolean;
};

export type ScenarioOptimizationFrontier = {
  candidates: ScenarioOptimizationCandidate[];
  cheapest: ScenarioOptimizationCandidate | null;
  fastest: ScenarioOptimizationCandidate | null;
  balanced: ScenarioOptimizationCandidate | null;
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
  mode: ScenarioOptimizationMode;
  baselineForBalance?: ScenarioComparisonRow | null;
  limits?: Partial<OptimizerLimits>;
};

export type ScenarioOptimizationResult = {
  mode: ScenarioOptimizationMode;
  improved: boolean;
  before: ScenarioComparisonRow;
  frontier: ScenarioOptimizationFrontier;
  selectedCandidate: ScenarioOptimizationCandidate | null;
  v1LimitNote: string;
};

type CandidateState = {
  lines: ScenarioLine[];
  resources: Resource[];
  resourceRates: ResourceRateEntry[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
};

type RoleTarget = {
  roleId: string;
  targetWeeklyCapacityHours: number;
  targetHeadcount: number;
};

type CandidateBlueprint = {
  id: string;
  label: string;
  summary: string;
  targets: Map<string, RoleTarget>;
};

type RoleLineDescriptor = {
  line: ScenarioLine;
  hours: number;
  resource: Resource | null;
  roleId: string;
  roleName: string;
};

type CandidateRolePool = {
  resources: Resource[];
  loads: Record<string, number>;
};

const DEFAULT_LIMITS: OptimizerLimits = {
  maxAddedResourcesPerRole: 2,
  minLoadHoursPerWeek: 10,
  maxLoadHoursPerWeek: 40,
  loadStepHoursPerWeek: 5,
  maxRolesToOptimize: 3,
  accelerationFactors: [1.15, 1.35, 1.6],
};

const normalizeDate = normalizeToLocalMidnight;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const parseDateKey = (dateKey: string): Date => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, Math.max(0, month - 1), day);
};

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

const cloneState = (state: CandidateState): CandidateState => ({
  lines: cloneLines(state.lines),
  resources: state.resources.map(resource => ({ ...resource })),
  resourceRates: state.resourceRates.map(rate => ({ ...rate })),
  resourceLoads: state.resourceLoads.map(load => ({ ...load })),
  resourceCalendars: state.resourceCalendars.map(calendar => ({
    ...calendar,
    workingDays: [...calendar.workingDays],
    exceptions: calendar.exceptions.map(exception => ({ ...exception })),
  })),
});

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

const resolveLineRoleId = (
  line: ScenarioLine,
  taskTypesById: Map<string, TaskType>,
  resource: Resource | null
): string => resource?.roleId ?? line.roleId ?? taskTypesById.get(line.taskTypeId)?.preferredRoleIds?.[0] ?? "unassigned";

const upsertLoadAtDate = (
  entries: ResourceLoadEntry[],
  resourceId: string,
  date: Date,
  maxUnits: number
): ResourceLoadEntry[] => {
  const normalized = normalizeDate(date);
  const index = entries.findIndex(
    entry =>
      entry.resourceId === resourceId &&
      normalizeDate(new Date(entry.effectiveDate)).getTime() === normalized.getTime()
  );
  if (index >= 0) {
    return entries.map((entry, idx) => (idx === index ? { ...entry, maxUnits } : entry));
  }
  return [
    ...entries,
    {
      id: `opt-load-${resourceId}-${normalized.getTime()}`,
      resourceId,
      effectiveDate: normalized,
      maxUnits,
    },
  ];
};

const upsertRateAtDate = (
  entries: ResourceRateEntry[],
  resourceId: string,
  date: Date,
  hourlyRate: number
): ResourceRateEntry[] => {
  const normalized = normalizeDate(date);
  const index = entries.findIndex(
    entry =>
      entry.resourceId === resourceId &&
      normalizeDate(new Date(entry.effectiveDate)).getTime() === normalized.getTime()
  );
  if (index >= 0) {
    return entries.map((entry, idx) => (idx === index ? { ...entry, hourlyRate } : entry));
  }
  return [
    ...entries,
    {
      id: `opt-rate-${resourceId}-${normalized.getTime()}`,
      resourceId,
      effectiveDate: normalized,
      hourlyRate,
    },
  ];
};

const upsertCalendar = (
  calendars: ResourceCalendar[],
  resourceId: string,
  workingHoursPerDay = 8
): ResourceCalendar[] => {
  const existing = calendars.find(calendar => calendar.resourceId === resourceId) ?? null;
  if (existing) {
    return calendars.map(calendar =>
      calendar.resourceId === resourceId
        ? { ...calendar, workingDays: [...calendar.workingDays], exceptions: [...calendar.exceptions] }
        : calendar
    );
  }
  return [
    ...calendars,
    {
      resourceId,
      workingDays: [1, 2, 3, 4, 5],
      workingHoursPerDay,
      exceptions: [],
    },
  ];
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

const buildCandidateCatalog = (baseCatalog: ScenarioCatalog, state: CandidateState): ScenarioCatalog => ({
  roles: baseCatalog.roles.map(role => ({ ...role })),
  taskTypes: baseCatalog.taskTypes.map(taskType => ({
    ...taskType,
    preferredRoleIds: [...taskType.preferredRoleIds],
  })),
  workNorms: baseCatalog.workNorms.map(norm => ({ ...norm })),
  resources: state.resources.map(resource => ({ ...resource })),
  resourceRates: state.resourceRates.map(rate => ({ ...rate })),
  resourceLoads: state.resourceLoads.map(load => ({ ...load })),
  resourcePayments: baseCatalog.resourcePayments.map(payment => ({ ...payment })),
  resourceCalendars: state.resourceCalendars.map(calendar => ({
    ...calendar,
    workingDays: [...calendar.workingDays],
    exceptions: calendar.exceptions.map(exception => ({ ...exception })),
  })),
});

const evaluateCandidate = (
  params: {
    scenarioId: string;
    scenarioName: string;
    startDate: Date;
    baseCatalog: ScenarioCatalog;
    monthlyServiceBase: number;
  },
  state: CandidateState
): ScenarioComparisonRow => {
  const scenarioCatalog = buildCandidateCatalog(params.baseCatalog, state);
  const context = {
    projectStartDate: params.startDate,
    groups: [{ id: "group-scenario-optimizer" }],
    taskTypes: scenarioCatalog.taskTypes,
    workNorms: scenarioCatalog.workNorms,
    resources: scenarioCatalog.resources,
    resourceLoads: scenarioCatalog.resourceLoads,
    resourceCalendars: scenarioCatalog.resourceCalendars,
  };
  const previewMetrics = calculateScenarioMetrics(state.lines, context);
  const resourceSchedule = calculateResourceBasedSchedule(state.lines, {
    projectStartDate: params.startDate,
    taskTypes: scenarioCatalog.taskTypes,
    workNorms: scenarioCatalog.workNorms,
    resources: scenarioCatalog.resources,
    resourceLoads: scenarioCatalog.resourceLoads,
    resourceCalendars: scenarioCatalog.resourceCalendars,
  });
  const metrics: ScenarioMetrics = {
    ...previewMetrics,
    forecastStart: parseDateKey(resourceSchedule.forecastStart),
    forecastFinish: parseDateKey(resourceSchedule.forecastFinish),
    forecastDurationDays: Math.max(1, resourceSchedule.totalDurationDays),
    forecastCalendarDurationDays: Math.max(1, resourceSchedule.totalCalendarDays),
  };
  return buildScenarioComparisonRow({
    scenarioId: params.scenarioId,
    scenarioName: params.scenarioName,
    lines: state.lines,
    metrics,
    startDate: params.startDate,
    catalog: scenarioCatalog,
    monthlyServiceBase: params.monthlyServiceBase,
    calculatedSchedule: resourceSchedule,
  });
};

const resolveDefaultHireRate = (
  roleId: string,
  state: CandidateState,
  startDate: Date
): number => {
  const roleRates = state.resources
    .filter(resource => resource.roleId === roleId && resource.isActive !== false)
    .map(resource => getEffectiveRateForDate(resource.id, startDate, state.resourceRates, state.resources))
    .filter(value => Number.isFinite(value) && value > 0);
  if (roleRates.length > 0) {
    return roleRates.sort((a, b) => a - b)[Math.floor((roleRates.length - 1) / 2)];
  }
  const globalRates = state.resources
    .filter(resource => resource.isActive !== false)
    .map(resource => getEffectiveRateForDate(resource.id, startDate, state.resourceRates, state.resources))
    .filter(value => Number.isFinite(value) && value > 0);
  if (globalRates.length > 0) {
    return globalRates.sort((a, b) => a - b)[Math.floor((globalRates.length - 1) / 2)];
  }
  return 100;
};

const buildBaseTargets = (
  before: ScenarioComparisonRow,
  limits: OptimizerLimits
): Map<string, RoleTarget> =>
  new Map(
    before.roleBreakdown.map(role => [
      role.roleId,
      {
        roleId: role.roleId,
        targetWeeklyCapacityHours: clamp(
          role.currentWeeklyCapacityHours || role.requiredWeeklyCapacityHours,
          role.workHours > 0 ? limits.minLoadHoursPerWeek : 0,
          Math.max(limits.maxLoadHoursPerWeek * Math.max(1, role.headcount), role.requiredWeeklyCapacityHours)
        ),
        targetHeadcount: Math.max(role.workHours > 0 ? 1 : 0, role.headcount),
      },
    ])
  );

const cloneTargets = (targets: Map<string, RoleTarget>): Map<string, RoleTarget> =>
  new Map([...targets.entries()].map(([key, value]) => [key, { ...value }]));

const roundToStep = (value: number, step: number) => Math.ceil(value / step) * step;

const buildBlueprints = (
  before: ScenarioComparisonRow,
  limits: OptimizerLimits
): CandidateBlueprint[] => {
  const base = buildBaseTargets(before, limits);
  const blueprints: CandidateBlueprint[] = [];

  const constrainedRoles = before.roleBreakdown
    .filter(
      role =>
        role.workHours > 0 &&
        (role.weeklyShortageHours > 0.01 || role.currentWeeklyCapacityHours <= 0 || role.utilizationRate >= 0.75)
    )
    .sort((a, b) => {
      if (Math.abs(b.schedulePressure - a.schedulePressure) > 1e-9) {
        return b.schedulePressure - a.schedulePressure;
      }
      return b.demandHours - a.demandHours;
    })
    .slice(0, limits.maxRolesToOptimize);
  const surplusRoles = before.roleBreakdown
    .filter(role => role.weeklySurplusHours > limits.loadStepHoursPerWeek)
    .sort((a, b) => b.weeklySurplusHours - a.weeklySurplusHours);

  const cheaperTargets = cloneTargets(base);
  surplusRoles.forEach(role => {
    const target = cheaperTargets.get(role.roleId);
    if (!target) return;
    const desired = Math.max(
      role.requiredWeeklyCapacityHours,
      role.currentWeeklyCapacityHours - role.weeklySurplusHours
    );
    target.targetWeeklyCapacityHours = roundToStep(
      clamp(desired, role.workHours > 0 ? limits.minLoadHoursPerWeek : 0, role.currentWeeklyCapacityHours),
      limits.loadStepHoursPerWeek
    );
    target.targetHeadcount = Math.max(
      role.workHours > 0 ? 1 : 0,
      Math.ceil(target.targetWeeklyCapacityHours / limits.maxLoadHoursPerWeek)
    );
  });
  blueprints.push({
    id: "cheaper",
    label: "Дешевле",
    summary:
      surplusRoles.length > 0
        ? "Срезает резервные часы и выбирает более дешевых исполнителей."
        : "Проверяет более дешевых исполнителей без изменения целевой мощности.",
    targets: cheaperTargets,
  });

  constrainedRoles.forEach((role, index) => {
    limits.accelerationFactors.forEach((factor, factorIndex) => {
      const targets = cloneTargets(base);
      const target = targets.get(role.roleId);
      if (!target) return;
      const acceleratedWeekly = roundToStep(
        Math.max(
          role.currentWeeklyCapacityHours + limits.loadStepHoursPerWeek,
          role.requiredWeeklyCapacityHours * factor
        ),
        limits.loadStepHoursPerWeek
      );
      target.targetWeeklyCapacityHours = clamp(
        acceleratedWeekly,
        limits.minLoadHoursPerWeek,
        limits.maxLoadHoursPerWeek * (role.headcount + limits.maxAddedResourcesPerRole)
      );
      target.targetHeadcount = Math.max(
        1,
        Math.ceil(target.targetWeeklyCapacityHours / limits.maxLoadHoursPerWeek)
      );
      blueprints.push({
        id: `faster-${index}-${factorIndex}`,
        label: `Быстрее: ${role.roleName}`,
        summary: `Усиливает роль ${role.roleName} до ${target.targetWeeklyCapacityHours} ч/нед.`,
        targets,
      });
    });
  });

  if (constrainedRoles.length > 0) {
    const targets = cloneTargets(base);
    constrainedRoles.slice(0, 2).forEach(role => {
      const target = targets.get(role.roleId);
      if (!target) return;
      const desired = roundToStep(
        Math.max(
          role.currentWeeklyCapacityHours + limits.loadStepHoursPerWeek,
          role.requiredWeeklyCapacityHours * 1.2
        ),
        limits.loadStepHoursPerWeek
      );
      target.targetWeeklyCapacityHours = clamp(
        desired,
        limits.minLoadHoursPerWeek,
        limits.maxLoadHoursPerWeek * (role.headcount + limits.maxAddedResourcesPerRole)
      );
      target.targetHeadcount = Math.max(
        1,
        Math.ceil(target.targetWeeklyCapacityHours / limits.maxLoadHoursPerWeek)
      );
    });
    blueprints.push({
      id: "balanced",
      label: "Баланс",
      summary: "Поджимает дефицит узких ролей без экстремального роста бюджета.",
      targets,
    });
  }

  return blueprints;
};

const buildRoleLineDescriptors = (
  state: CandidateState,
  baseCatalog: ScenarioCatalog
): Map<string, RoleLineDescriptor[]> => {
  const taskTypesById = new Map(baseCatalog.taskTypes.map(taskType => [taskType.id, taskType]));
  const resourcesById = new Map(state.resources.map(resource => [resource.id, resource]));
  const roleNamesById = new Map(baseCatalog.roles.map(role => [role.id, role.name]));
  const result = new Map<string, RoleLineDescriptor[]>();

  state.lines.forEach(line => {
    const taskType = taskTypesById.get(line.taskTypeId) ?? null;
    const norm =
      (line.workNormId ? baseCatalog.workNorms.find(item => item.id === line.workNormId) : null) ??
      (taskType ? baseCatalog.workNorms.find(item => item.taskTypeId === taskType.id) ?? null : null);
    const hours = getScenarioLineTotalHours(line, norm as WorkNorm | null, baseCatalog.workNorms);
    if (hours <= 0) return;
    const resource = resolveLineResource(line, taskTypesById, resourcesById, state.resources);
    const roleId = resolveLineRoleId(line, taskTypesById, resource);
    const list = result.get(roleId) ?? [];
    list.push({
      line,
      hours,
      resource,
      roleId,
      roleName: roleNamesById.get(roleId) ?? "Без роли",
    });
    result.set(roleId, list);
  });

  result.forEach(list => list.sort((a, b) => b.hours - a.hours));
  return result;
};

const getOrCreateRolePool = (
  next: CandidateState,
  baseState: CandidateState,
  roleId: string,
  roleName: string,
  startDate: Date,
  limits: OptimizerLimits,
  targetHeadcount: number
): CandidateRolePool => {
  const existingResources = next.resources
    .filter(resource => resource.roleId === roleId && resource.isActive !== false)
    .sort((a, b) => {
      const rateA = getEffectiveRateForDate(a.id, startDate, next.resourceRates, next.resources);
      const rateB = getEffectiveRateForDate(b.id, startDate, next.resourceRates, next.resources);
      return rateA - rateB;
    });

  const selected = existingResources.slice(0, Math.max(0, targetHeadcount));

  while (selected.length < targetHeadcount) {
    const hireIndex = selected.length + 1;
    const newResourceId = `opt-hire-${roleId}-${hireIndex}`;
    if (next.resources.some(resource => resource.id === newResourceId)) {
      break;
    }
    const hourlyRate = resolveDefaultHireRate(roleId, baseState, startDate);
    const newResource: Resource = {
      id: newResourceId,
      firstName: "Новый",
      lastName: roleName,
      nickname: "",
      roleId: roleId === "unassigned" ? null : roleId,
      color: selected[0]?.color ?? "#E5E7EB",
      maxUnits: limits.maxLoadHoursPerWeek,
      hourlyRate,
      isActive: true,
    };
    next.resources.push(newResource);
    next.resourceRates = upsertRateAtDate(next.resourceRates, newResourceId, startDate, hourlyRate);
    next.resourceCalendars = upsertCalendar(next.resourceCalendars, newResourceId, 8);
    selected.push(newResource);
  }

  return { resources: selected, loads: {} };
};

const distributeLoads = (
  pool: CandidateRolePool,
  targetWeeklyCapacityHours: number,
  limits: OptimizerLimits
): CandidateRolePool => {
  if (pool.resources.length === 0) return pool;
  const perResourceBase = targetWeeklyCapacityHours / pool.resources.length;
  let remaining = targetWeeklyCapacityHours;

  pool.resources.forEach((resource, index) => {
    const resourcesLeft = pool.resources.length - index;
    const targetForResource =
      resourcesLeft === 1
        ? remaining
        : Math.min(
            limits.maxLoadHoursPerWeek,
            Math.max(
              pool.resources.length === 1 ? 0 : limits.minLoadHoursPerWeek,
              roundToStep(perResourceBase, limits.loadStepHoursPerWeek)
            )
          );
    const normalized = clamp(targetForResource, 0, limits.maxLoadHoursPerWeek);
    pool.loads[resource.id] = normalized;
    remaining -= normalized;
  });

  if (remaining > 0) {
    for (const resource of pool.resources) {
      const current = pool.loads[resource.id] ?? 0;
      const spare = limits.maxLoadHoursPerWeek - current;
      if (spare <= 0) continue;
      const delta = Math.min(spare, remaining);
      pool.loads[resource.id] = current + delta;
      remaining -= delta;
      if (remaining <= 0) break;
    }
  }

  return pool;
};

const rebalanceRoleAssignments = (
  next: CandidateState,
  roleLines: RoleLineDescriptor[],
  pool: CandidateRolePool
): ScenarioLine[] => {
  if (pool.resources.length === 0) return next.lines;
  const loadByResourceId = new Map(pool.resources.map(resource => [resource.id, 0]));
  let lines = next.lines;

  roleLines.forEach(descriptor => {
    const targetResource = [...loadByResourceId.entries()]
      .sort((a, b) => a[1] - b[1])[0]?.[0] ?? pool.resources[0]?.id ?? null;
    if (!targetResource) return;
    loadByResourceId.set(targetResource, (loadByResourceId.get(targetResource) ?? 0) + descriptor.hours);
    lines = setLineAssignment(lines, descriptor.line.id, targetResource);
  });

  return lines;
};

const materializeState = (
  baseState: CandidateState,
  baseCatalog: ScenarioCatalog,
  startDate: Date,
  limits: OptimizerLimits,
  targets: Map<string, RoleTarget>
): CandidateState => {
  const next = cloneState(baseState);
  const roleNamesById = new Map(baseCatalog.roles.map(role => [role.id, role.name]));
  const roleLines = buildRoleLineDescriptors(baseState, baseCatalog);

  targets.forEach(target => {
    const roleName = roleNamesById.get(target.roleId) ?? "Без роли";
    const descriptors = roleLines.get(target.roleId) ?? [];
    if (descriptors.length === 0) return;

    const boundedHeadcount = Math.min(
      Math.max(1, target.targetHeadcount),
      Math.max(1, descriptors.length, next.resources.filter(resource => resource.roleId === target.roleId).length + limits.maxAddedResourcesPerRole)
    );
    const boundedCapacity = clamp(
      target.targetWeeklyCapacityHours,
      limits.minLoadHoursPerWeek,
      boundedHeadcount * limits.maxLoadHoursPerWeek
    );
    const pool = distributeLoads(
      getOrCreateRolePool(next, baseState, target.roleId, roleName, startDate, limits, boundedHeadcount),
      boundedCapacity,
      limits
    );

    pool.resources.forEach(resource => {
      const maxUnits = pool.loads[resource.id] ?? limits.minLoadHoursPerWeek;
      next.resourceLoads = upsertLoadAtDate(next.resourceLoads, resource.id, startDate, maxUnits);
    });

    next.lines = rebalanceRoleAssignments(next, descriptors, pool);
  });

  return next;
};

const buildApplyPatch = (
  startDate: Date,
  beforeState: CandidateState,
  afterState: CandidateState,
  baseCatalog: ScenarioCatalog
): OptimizationApplyPatch => {
  const taskTypesById = new Map(baseCatalog.taskTypes.map(taskType => [taskType.id, taskType]));
  const beforeResourcesById = new Map(beforeState.resources.map(resource => [resource.id, resource]));
  const afterResourcesById = new Map(afterState.resources.map(resource => [resource.id, resource]));

  const resourcesUpsert = afterState.resources.filter(resource => !beforeResourcesById.has(resource.id));
  const resourceRatesUpsert = afterState.resourceRates.filter(rate =>
    resourcesUpsert.some(resource => resource.id === rate.resourceId)
  );
  const resourceCalendarsUpsert = afterState.resourceCalendars.filter(calendar =>
    resourcesUpsert.some(resource => resource.id === calendar.resourceId)
  );

  const changedLoadResources = afterState.resources
    .map(resource => resource.id)
    .filter(resourceId => {
      const beforeLoad = getEffectiveLoadForDate(
        resourceId,
        startDate,
        beforeState.resourceLoads,
        beforeState.resources
      );
      const afterLoad = getEffectiveLoadForDate(
        resourceId,
        startDate,
        afterState.resourceLoads,
        afterState.resources
      );
      return Math.abs(beforeLoad - afterLoad) > 1e-9;
    });

  const resourceLoadsUpsert = changedLoadResources.map(resourceId => {
    const effectiveLoad = getEffectiveLoadForDate(
      resourceId,
      startDate,
      afterState.resourceLoads,
      afterState.resources
    );
    const existing = afterState.resourceLoads.find(
      entry =>
        entry.resourceId === resourceId &&
        normalizeDate(new Date(entry.effectiveDate)).getTime() === normalizeDate(startDate).getTime()
    );
    return (
      existing ?? {
        id: `opt-apply-load-${resourceId}-${normalizeDate(startDate).getTime()}`,
        resourceId,
        effectiveDate: normalizeDate(startDate),
        maxUnits: effectiveLoad,
      }
    );
  });

  const lineAssignments = afterState.lines
    .map(line => {
      const beforeLine = beforeState.lines.find(item => item.id === line.id) ?? null;
      if (!beforeLine) return null;
      const beforeResolved = resolveLineResource(beforeLine, taskTypesById, beforeResourcesById, beforeState.resources);
      const afterResolved = resolveLineResource(line, taskTypesById, afterResourcesById, afterState.resources);
      const beforeId = beforeResolved?.id ?? null;
      const afterId = afterResolved?.id ?? null;
      if (beforeId === afterId) return null;
      return { lineId: line.id, resourceId: afterId };
    })
    .filter(Boolean) as Array<{ lineId: string; resourceId: string | null }>;

  return {
    resourcesUpsert,
    resourceRatesUpsert,
    resourceLoadsUpsert,
    resourceCalendarsUpsert,
    lineAssignments,
  };
};

const buildActions = (
  beforeState: CandidateState,
  afterState: CandidateState,
  baseCatalog: ScenarioCatalog,
  startDate: Date
): OptimizationAction[] => {
  const actions: OptimizationAction[] = [];
  const taskTypesById = new Map(baseCatalog.taskTypes.map(taskType => [taskType.id, taskType]));
  const roleNameById = new Map(baseCatalog.roles.map(role => [role.id, role.name]));
  const beforeResourcesById = new Map(beforeState.resources.map(resource => [resource.id, resource]));
  const afterResourcesById = new Map(afterState.resources.map(resource => [resource.id, resource]));

  afterState.resources
    .filter(resource => !beforeResourcesById.has(resource.id))
    .forEach(resource => {
      actions.push({
        type: "add_hire",
        roleId: resource.roleId ?? "unassigned",
        roleName: roleNameById.get(resource.roleId ?? "unassigned") ?? "Без роли",
        resourceId: resource.id,
        resourceName: getResourceDisplayName(resource),
        hourlyRate: getEffectiveRateForDate(resource.id, startDate, afterState.resourceRates, afterState.resources),
        loadHoursPerWeek: getEffectiveLoadForDate(resource.id, startDate, afterState.resourceLoads, afterState.resources),
      });
    });

  afterState.resources.forEach(resource => {
    const beforeLoad = getEffectiveLoadForDate(resource.id, startDate, beforeState.resourceLoads, beforeState.resources);
    const afterLoad = getEffectiveLoadForDate(resource.id, startDate, afterState.resourceLoads, afterState.resources);
    if (Math.abs(beforeLoad - afterLoad) <= 1e-9) return;
    actions.push({
      type: "load_change",
      resourceId: resource.id,
      resourceName: getResourceDisplayName(resource),
      from: beforeLoad,
      to: afterLoad,
    });
  });

  afterState.lines.forEach(line => {
    const beforeLine = beforeState.lines.find(item => item.id === line.id) ?? null;
    if (!beforeLine) return;
    const beforeResolved = resolveLineResource(beforeLine, taskTypesById, beforeResourcesById, beforeState.resources);
    const afterResolved = resolveLineResource(line, taskTypesById, afterResourcesById, afterState.resources);
    const beforeId = beforeResolved?.id ?? null;
    const afterId = afterResolved?.id ?? null;
    if (beforeId === afterId) return;
    const roleId = afterResolved?.roleId ?? beforeResolved?.roleId ?? "unassigned";
    actions.push({
      type: "reassign_line",
      lineId: line.id,
      lineTitle: getLineTitle(line, taskTypesById),
      fromResourceId: beforeId,
      fromResourceName: getResourceDisplayName(beforeResolved),
      toResourceId: afterId,
      toResourceName: getResourceDisplayName(afterResolved),
      roleName: roleNameById.get(roleId) ?? "Без роли",
    });
  });

  return actions;
};

const byRoleId = <T extends { roleId: string }>(items: T[]) => new Map(items.map(item => [item.roleId, item]));

const buildRecommendations = (
  before: ScenarioComparisonRow,
  after: ScenarioComparisonRow
): RoleOptimizationRecommendation[] => {
  const beforeByRole = byRoleId(before.roleBreakdown);
  const afterByRole = byRoleId(after.roleBreakdown);
  const roleIds = new Set<string>([...beforeByRole.keys(), ...afterByRole.keys()]);

  return [...roleIds]
    .map(roleId => {
      const beforeRole = beforeByRole.get(roleId);
      const afterRole = afterByRole.get(roleId);
      if (!beforeRole || !afterRole) return null;
      return {
        roleId,
        roleName: afterRole.roleName,
        roleColor: afterRole.roleColor,
        currentHeadcount: beforeRole.headcount,
        targetHeadcount: afterRole.headcount,
        currentWeeklyCapacityHours: beforeRole.currentWeeklyCapacityHours,
        targetWeeklyCapacityHours: afterRole.currentWeeklyCapacityHours,
        requiredWeeklyCapacityHours: afterRole.requiredWeeklyCapacityHours,
        currentUtilizationRate: beforeRole.utilizationRate,
        targetUtilizationRate: afterRole.utilizationRate,
        weeklyCapacityDeltaHours: afterRole.currentWeeklyCapacityHours - beforeRole.currentWeeklyCapacityHours,
        weeklyCostDelta: afterRole.weeklyCapacityCost - beforeRole.weeklyCapacityCost,
      };
    })
    .filter((item): item is RoleOptimizationRecommendation => Boolean(item))
    .filter(item => Math.abs(item.weeklyCapacityDeltaHours) > 0.01 || item.currentHeadcount !== item.targetHeadcount)
    .sort((a, b) => Math.abs(b.weeklyCapacityDeltaHours) - Math.abs(a.weeklyCapacityDeltaHours));
};

const buildInsightMessage = (
  beforeInsight: ScenarioBottleneckInsight,
  beforeRole: ScenarioRoleBreakdown | null,
  afterRole: ScenarioRoleBreakdown | null,
  candidate: ScenarioComparisonRow,
  before: ScenarioComparisonRow
): BottleneckInsight => {
  const currentWeeklyCapacityHours = beforeRole?.currentWeeklyCapacityHours ?? beforeInsight.currentWeeklyCapacityHours;
  const targetWeeklyCapacityHours = afterRole?.currentWeeklyCapacityHours ?? currentWeeklyCapacityHours;
  const requiredWeeklyCapacityHours = afterRole?.requiredWeeklyCapacityHours ?? beforeInsight.requiredWeeklyCapacityHours;
  const durationDelta = candidate.durationDays - before.durationDays;
  const budgetDelta = candidate.totalBudget - before.totalBudget;
  const message =
    targetWeeklyCapacityHours > currentWeeklyCapacityHours
      ? `${beforeInsight.roleName}: усиление роли снимает bottleneck и меняет срок на ${durationDelta} дн.`
      : `${beforeInsight.roleName}: роль остаётся ограничением, выгода ограничена.`;

  return {
    roleId: beforeInsight.roleId,
    roleName: beforeInsight.roleName,
    roleColor: beforeInsight.roleColor,
    message,
    currentWeeklyCapacityHours,
    targetWeeklyCapacityHours,
    requiredWeeklyCapacityHours,
    estimatedDurationDeltaDays: durationDelta,
    estimatedBudgetDelta: budgetDelta,
  };
};

const buildBottleneckDetails = (
  before: ScenarioComparisonRow,
  candidate: ScenarioComparisonRow
): BottleneckInsight[] => {
  const beforeByRole = byRoleId(before.roleBreakdown);
  const afterByRole = byRoleId(candidate.roleBreakdown);
  return before.bottleneckInsights.map(insight =>
    buildInsightMessage(
      insight,
      beforeByRole.get(insight.roleId) ?? null,
      afterByRole.get(insight.roleId) ?? null,
      candidate,
      before
    )
  );
};

const dominates = (left: ScenarioComparisonCandidateComparable, right: ScenarioComparisonCandidateComparable) =>
  left.durationDays <= right.durationDays &&
  left.totalBudget <= right.totalBudget &&
  (left.durationDays < right.durationDays || left.totalBudget < right.totalBudget);

type ScenarioComparisonCandidateComparable = Pick<ScenarioComparisonRow, "durationDays" | "totalBudget">;

const markPareto = (candidates: ScenarioOptimizationCandidate[]): ScenarioOptimizationCandidate[] =>
  candidates.map(candidate => {
    const isParetoOptimal = !candidates.some(other => other.id !== candidate.id && dominates(other.row, candidate.row));
    return { ...candidate, isParetoOptimal };
  });

const selectBalancedCandidate = (
  candidates: ScenarioOptimizationCandidate[],
  before: ScenarioComparisonRow,
  anchor?: ScenarioComparisonRow | null
): ScenarioOptimizationCandidate | null => {
  if (candidates.length === 0) return null;
  const budgetBase = anchor?.totalBudget ?? before.totalBudget ?? 1;
  const durationBase = anchor?.durationDays ?? before.durationDays ?? 1;
  const score = (row: ScenarioComparisonRow) =>
    row.totalBudget / Math.max(1, budgetBase) + row.durationDays / Math.max(1, durationBase);
  const beforeScore = score(before);
  const selected = [...candidates].sort((a, b) => {
    const scoreA = score(a.row);
    const scoreB = score(b.row);
    return scoreA - scoreB;
  })[0] ?? null;
  if (!selected || score(selected.row) >= beforeScore - 0.001) return null;
  return selected;
};

const hasBudgetImprovement = (candidate: ScenarioOptimizationCandidate, before: ScenarioComparisonRow) =>
  candidate.row.totalBudget < before.totalBudget - 0.01;

const hasDurationImprovement = (candidate: ScenarioOptimizationCandidate, before: ScenarioComparisonRow) =>
  candidate.row.durationDays < before.durationDays;

const hasAnyImprovement = (candidate: ScenarioOptimizationCandidate, before: ScenarioComparisonRow) =>
  hasBudgetImprovement(candidate, before) || hasDurationImprovement(candidate, before);

const serializeApplyPatch = (candidate: ScenarioOptimizationCandidate): string =>
  JSON.stringify({
    durationDays: candidate.row.durationDays,
    totalBudget: Math.round(candidate.row.totalBudget * 100) / 100,
    resources: candidate.applyPatch.resourcesUpsert.map(resource => resource.id).sort(),
    loads: candidate.applyPatch.resourceLoadsUpsert
      .map(load => [
        load.resourceId,
        normalizeDate(new Date(load.effectiveDate)).getTime(),
        Math.round(load.maxUnits * 100) / 100,
      ])
      .sort(),
    assignments: candidate.applyPatch.lineAssignments
      .map(assignment => [assignment.lineId, assignment.resourceId])
      .sort(),
  });

const dedupeCandidates = (candidates: ScenarioOptimizationCandidate[]): ScenarioOptimizationCandidate[] => {
  const seen = new Set<string>();
  return candidates.filter(candidate => {
    const key = serializeApplyPatch(candidate);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const optimizeScenarioTeam = (params: OptimizeScenarioParams): ScenarioOptimizationResult => {
  const limits = mergeLimits(params.limits);
  const startDate = parseScenarioStartDate(params.scenario, params.projectStartDate);
  const monthlyServiceBase = calculateMonthlyServiceBase(params.serviceExpenses);

  const baseState: CandidateState = {
    lines: cloneLines(params.scenario.lines),
    resources: params.catalog.resources.map(resource => ({ ...resource })),
    resourceRates: params.catalog.resourceRates.map(rate => ({ ...rate })),
    resourceLoads: params.catalog.resourceLoads.map(load => ({ ...load })),
    resourceCalendars: params.catalog.resourceCalendars.map(calendar => ({
      ...calendar,
      workingDays: [...calendar.workingDays],
      exceptions: calendar.exceptions.map(exception => ({ ...exception })),
    })),
  };

  const evaluatorParams = {
    scenarioId: params.scenario.id,
    scenarioName: params.scenario.name,
    startDate,
    baseCatalog: params.catalog,
    monthlyServiceBase,
  };

  const before = evaluateCandidate(evaluatorParams, baseState);
  const blueprints = buildBlueprints(before, limits);

  const evaluatedCandidates = dedupeCandidates(
    blueprints
      .map(blueprint => {
        const nextState = materializeState(baseState, params.catalog, startDate, limits, blueprint.targets);
        const row = evaluateCandidate(evaluatorParams, nextState);
        const applyPatch = buildApplyPatch(startDate, baseState, nextState, params.catalog);
        const actions = buildActions(baseState, nextState, params.catalog, startDate);
        return {
          id: blueprint.id,
          label: blueprint.label,
          summary: blueprint.summary,
          row,
          actions,
          recommendations: buildRecommendations(before, row),
          bottleneckInsights: buildBottleneckDetails(before, row),
          applyPatch,
          isParetoOptimal: false,
        } satisfies ScenarioOptimizationCandidate;
      })
      .filter(candidate => candidate.actions.length > 0 && hasAnyImprovement(candidate, before))
  );

  const paretoCandidates = markPareto(evaluatedCandidates).filter(candidate => candidate.isParetoOptimal);
  const frontierCandidates = paretoCandidates.length > 0 ? paretoCandidates : markPareto(evaluatedCandidates);

  const cheapest =
    [...frontierCandidates].sort((a, b) => a.row.totalBudget - b.row.totalBudget || a.row.durationDays - b.row.durationDays)[0] ??
    null;
  const fastest =
    [...frontierCandidates].sort((a, b) => a.row.durationDays - b.row.durationDays || a.row.totalBudget - b.row.totalBudget)[0] ??
    null;
  const balanced = selectBalancedCandidate(frontierCandidates, before, params.baselineForBalance);

  const selectedCandidate =
    params.mode === "budget"
      ? cheapest && hasBudgetImprovement(cheapest, before)
        ? cheapest
        : null
      : params.mode === "duration"
      ? fastest && hasDurationImprovement(fastest, before)
        ? fastest
        : null
      : balanced && hasAnyImprovement(balanced, before)
      ? balanced
      : null;

  const improved = selectedCandidate
    ? selectedCandidate.row.durationDays < before.durationDays || selectedCandidate.row.totalBudget < before.totalBudget
    : false;

  return {
    mode: params.mode,
    improved,
    before,
    frontier: {
      candidates: frontierCandidates,
      cheapest,
      fastest,
      balanced,
    },
    selectedCandidate: selectedCandidate ?? null,
    v1LimitNote:
      "v1 ограничение: оптимизация остаётся в модели `1 строка сценария = 1 исполнитель`; multi-assignee параллелизация и персональные графики вынесены в v2.",
  };
};
