import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import type { ScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";
import { calculateScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";
import {
  buildScenarioComparisonRow,
  calculateMonthlyServiceBase,
  type ScenarioComparisonRow,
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

export type OptimizerLimits = {
  maxAddedResourcesPerRole: number;
  minLoadHoursPerWeek: number;
  maxLoadHoursPerWeek: number;
  loadStepHoursPerWeek: number;
  maxIterations: number;
  maxCandidatesPerIteration: number;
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
  after: ScenarioComparisonRow;
  actions: OptimizationAction[];
  applyPatch: OptimizationApplyPatch;
  v1LimitNote: string;
};

type CandidateState = {
  lines: ScenarioLine[];
  resources: Resource[];
  resourceRates: ResourceRateEntry[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
  addedResourcesByRole: Record<string, number>;
};

type CandidateEvaluation = {
  state: CandidateState;
  row: ScenarioComparisonRow;
  objective: number[];
  actions: OptimizationAction[];
};

const DEFAULT_LIMITS: OptimizerLimits = {
  maxAddedResourcesPerRole: 3,
  minLoadHoursPerWeek: 10,
  maxLoadHoursPerWeek: 40,
  loadStepHoursPerWeek: 5,
  maxIterations: 24,
  maxCandidatesPerIteration: 24,
};

const normalizeDate = normalizeToLocalMidnight;

const mergeLimits = (limits?: Partial<OptimizerLimits>): OptimizerLimits => ({
  ...DEFAULT_LIMITS,
  ...limits,
});

const cloneLines = (lines: ScenarioLine[]): ScenarioLine[] =>
  lines.map(line => ({
    ...line,
    assignments: (line.assignments || []).map(assignment => ({ ...assignment })),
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
  addedResourcesByRole: { ...state.addedResourcesByRole },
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
  const roleId = taskType?.preferredRoleIds?.[0] ?? null;
  return resolveDefaultResourceByRole(roleId, resources);
};

const resolveLineRoleId = (
  line: ScenarioLine,
  taskTypesById: Map<string, TaskType>,
  resolvedResource: Resource | null
): string => {
  if (resolvedResource?.roleId) return resolvedResource.roleId;
  const taskType = taskTypesById.get(line.taskTypeId) ?? null;
  return taskType?.preferredRoleIds?.[0] ?? "unassigned";
};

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
  const metrics: ScenarioMetrics = calculateScenarioMetrics(state.lines, context);
  return buildScenarioComparisonRow({
    scenarioId: params.scenarioId,
    scenarioName: params.scenarioName,
    lines: state.lines,
    metrics,
    startDate: params.startDate,
    catalog: scenarioCatalog,
    monthlyServiceBase: params.monthlyServiceBase,
  });
};

const compareObjectives = (left: number[], right: number[]): number => {
  const maxLength = Math.max(left.length, right.length);
  for (let index = 0; index < maxLength; index += 1) {
    const l = left[index] ?? 0;
    const r = right[index] ?? 0;
    if (Math.abs(l - r) <= 1e-9) continue;
    return l < r ? -1 : 1;
  }
  return 0;
};

const computeObjective = (
  row: ScenarioComparisonRow,
  mode: ScenarioOptimizationMode,
  anchor: { budget: number; duration: number }
): number[] => {
  if (mode === "duration") {
    return [row.durationDays, row.totalBudget];
  }
  if (mode === "budget") {
    return [row.totalBudget, row.durationDays];
  }
  const budgetDenominator = anchor.budget > 0 ? anchor.budget : 1;
  const durationDenominator = anchor.duration > 0 ? anchor.duration : 1;
  const budgetNorm = row.totalBudget / budgetDenominator;
  const durationNorm = row.durationDays / durationDenominator;
  const score = 0.5 * budgetNorm + 0.5 * durationNorm;
  return [score, row.durationDays, row.totalBudget];
};

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[middle - 1] + sorted[middle]) / 2;
  }
  return sorted[middle];
};

const resolveDefaultHireRate = (
  roleId: string,
  state: CandidateState,
  startDate: Date
): number => {
  const roleRates = state.resources
    .filter(resource => resource.roleId === roleId && resource.isActive !== false)
    .map(resource =>
      getEffectiveRateForDate(resource.id, startDate, state.resourceRates, state.resources)
    )
    .filter(value => Number.isFinite(value) && value > 0);
  if (roleRates.length > 0) return median(roleRates);
  const globalRates = state.resources
    .filter(resource => resource.isActive !== false)
    .map(resource =>
      getEffectiveRateForDate(resource.id, startDate, state.resourceRates, state.resources)
    )
    .filter(value => Number.isFinite(value) && value > 0);
  const fallback = median(globalRates);
  return fallback > 0 ? fallback : 1000;
};

const buildStateKey = (
  state: CandidateState,
  startDate: Date,
  taskTypesById: Map<string, TaskType>
): string => {
  const resourcesById = new Map(state.resources.map(resource => [resource.id, resource]));
  const assignmentKey = state.lines
    .map(line => {
      const resolved = resolveLineResource(line, taskTypesById, resourcesById, state.resources);
      return `${line.id}:${resolved?.id ?? "none"}`;
    })
    .sort()
    .join("|");
  const loadsKey = state.resources
    .map(resource => {
      const load = getEffectiveLoadForDate(resource.id, startDate, state.resourceLoads, state.resources);
      return `${resource.id}:${load.toFixed(2)}`;
    })
    .sort()
    .join("|");
  const addedResources = state.resources
    .filter(resource => resource.id.startsWith("opt-hire-"))
    .map(resource => resource.id)
    .sort()
    .join("|");
  return `${assignmentKey}#${loadsKey}#${addedResources}`;
};

const generateNeighbors = (
  current: CandidateEvaluation,
  params: {
    startDate: Date;
    baseCatalog: ScenarioCatalog;
    limits: OptimizerLimits;
    mode: ScenarioOptimizationMode;
  }
): Array<{ state: CandidateState; actions: OptimizationAction[] }> => {
  const { startDate, baseCatalog, limits } = params;
  const neighbors: Array<{ state: CandidateState; actions: OptimizationAction[] }> = [];
  const taskTypesById = new Map(baseCatalog.taskTypes.map(taskType => [taskType.id, taskType]));
  const roleById = new Map(baseCatalog.roles.map(role => [role.id, role.name]));
  const resourcesById = new Map(current.state.resources.map(resource => [resource.id, resource]));

  const lineDescriptors = current.state.lines
    .map(line => {
      const taskType = taskTypesById.get(line.taskTypeId) ?? null;
      const norm =
        (line.workNormId ? baseCatalog.workNorms.find(item => item.id === line.workNormId) : null) ??
        (taskType ? baseCatalog.workNorms.find(item => item.taskTypeId === taskType.id) ?? null : null);
      const resource = resolveLineResource(line, taskTypesById, resourcesById, current.state.resources);
      const roleId = resolveLineRoleId(line, taskTypesById, resource);
      const hours = getScenarioLineTotalHours(line, norm as WorkNorm | null, baseCatalog.workNorms);
      return {
        line,
        resource,
        roleId,
        hours: Number.isFinite(hours) ? Math.max(0, hours) : 0,
        title: getLineTitle(line, taskTypesById),
      };
    })
    .filter(item => item.hours > 0);

  const usedResources = [...new Set(lineDescriptors.map(item => item.resource?.id).filter(Boolean))] as string[];
  usedResources.forEach(resourceId => {
    const currentLoad = getEffectiveLoadForDate(
      resourceId,
      startDate,
      current.state.resourceLoads,
      current.state.resources
    );
    const resource = resourcesById.get(resourceId) ?? null;
    if (!resource) return;

    const increaseLoad = currentLoad + limits.loadStepHoursPerWeek;
    if (increaseLoad <= limits.maxLoadHoursPerWeek + 1e-9) {
      const next = cloneState(current.state);
      next.resourceLoads = upsertLoadAtDate(next.resourceLoads, resourceId, startDate, increaseLoad);
      neighbors.push({
        state: next,
        actions: [
          ...current.actions,
          {
            type: "load_change",
            resourceId,
            resourceName: getResourceDisplayName(resource),
            from: currentLoad,
            to: increaseLoad,
          },
        ],
      });
    }

    const decreaseLoad = currentLoad - limits.loadStepHoursPerWeek;
    if (decreaseLoad >= limits.minLoadHoursPerWeek - 1e-9) {
      const next = cloneState(current.state);
      next.resourceLoads = upsertLoadAtDate(next.resourceLoads, resourceId, startDate, decreaseLoad);
      neighbors.push({
        state: next,
        actions: [
          ...current.actions,
          {
            type: "load_change",
            resourceId,
            resourceName: getResourceDisplayName(resource),
            from: currentLoad,
            to: decreaseLoad,
          },
        ],
      });
    }
  });

  const linesByRole = new Map<string, typeof lineDescriptors>();
  lineDescriptors.forEach(item => {
    const list = linesByRole.get(item.roleId) ?? [];
    list.push(item);
    linesByRole.set(item.roleId, list);
  });

  linesByRole.forEach((itemsByRole, roleId) => {
    const activeRoleResources = current.state.resources
      .filter(resource => resource.roleId === roleId && resource.isActive !== false)
      .map(resource => ({
        resource,
        rate: getEffectiveRateForDate(
          resource.id,
          startDate,
          current.state.resourceRates,
          current.state.resources
        ),
      }))
      .sort((a, b) => a.rate - b.rate);
    const cheapest = activeRoleResources[0]?.resource ?? null;
    if (cheapest) {
      const targetLine = itemsByRole
        .filter(item => (item.resource?.id ?? null) !== cheapest.id)
        .sort((a, b) => b.hours - a.hours)[0];
      if (targetLine) {
        const next = cloneState(current.state);
        next.lines = setLineAssignment(next.lines, targetLine.line.id, cheapest.id);
        neighbors.push({
          state: next,
          actions: [
            ...current.actions,
            {
              type: "reassign_line",
              lineId: targetLine.line.id,
              lineTitle: targetLine.title,
              fromResourceId: targetLine.resource?.id ?? null,
              fromResourceName: getResourceDisplayName(targetLine.resource),
              toResourceId: cheapest.id,
              toResourceName: getResourceDisplayName(cheapest),
              roleName: roleById.get(roleId) ?? "Без роли",
            },
          ],
        });
      }
    }

    const addedCount = current.state.addedResourcesByRole[roleId] ?? 0;
    if (addedCount >= limits.maxAddedResourcesPerRole) return;
    const targetLine = [...itemsByRole].sort((a, b) => b.hours - a.hours)[0];
    if (!targetLine) return;

    const newHireIndex = addedCount + 1;
    const newResourceId = `opt-hire-${roleId}-${newHireIndex}`;
    if (current.state.resources.some(resource => resource.id === newResourceId)) return;
    const roleName = roleById.get(roleId) ?? "Без роли";
    const hourlyRate = resolveDefaultHireRate(roleId, current.state, startDate);
    const maxUnits = 40;
    const newResource: Resource = {
      id: newResourceId,
      firstName: "Новый",
      lastName: roleName,
      nickname: "",
      roleId: roleId === "unassigned" ? null : roleId,
      color: targetLine.resource?.color ?? "#E5E7EB",
      maxUnits,
      hourlyRate,
      isActive: true,
    };

    const next = cloneState(current.state);
    next.resources.push(newResource);
    next.resourceRates = upsertRateAtDate(next.resourceRates, newResourceId, startDate, hourlyRate);
    next.resourceLoads = upsertLoadAtDate(next.resourceLoads, newResourceId, startDate, maxUnits);
    next.resourceCalendars = upsertCalendar(next.resourceCalendars, newResourceId, 8);
    next.lines = setLineAssignment(next.lines, targetLine.line.id, newResourceId);
    next.addedResourcesByRole[roleId] = newHireIndex;

    neighbors.push({
      state: next,
      actions: [
        ...current.actions,
        {
          type: "add_hire",
          roleId,
          roleName,
          resourceId: newResourceId,
          resourceName: getResourceDisplayName(newResource),
          hourlyRate,
          loadHoursPerWeek: maxUnits,
        },
        {
          type: "reassign_line",
          lineId: targetLine.line.id,
          lineTitle: targetLine.title,
          fromResourceId: targetLine.resource?.id ?? null,
          fromResourceName: getResourceDisplayName(targetLine.resource),
          toResourceId: newResourceId,
          toResourceName: getResourceDisplayName(newResource),
          roleName,
        },
      ],
    });
  });

  if (params.mode === "budget") {
    neighbors.sort((a, b) => a.actions.length - b.actions.length);
  }

  return neighbors.slice(0, Math.max(1, limits.maxCandidatesPerIteration));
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

  const resourcesUpsert = afterState.resources.filter(
    resource => !beforeResourcesById.has(resource.id)
  );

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

  const resourceLoadsUpsert: ResourceLoadEntry[] = changedLoadResources.map(resourceId => {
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
      const beforeResolved = resolveLineResource(
        beforeLine,
        taskTypesById,
        beforeResourcesById,
        beforeState.resources
      );
      const afterResolved = resolveLineResource(
        line,
        taskTypesById,
        afterResourcesById,
        afterState.resources
      );
      const beforeId = beforeResolved?.id ?? null;
      const afterId = afterResolved?.id ?? null;
      if (beforeId === afterId) return null;
      return {
        lineId: line.id,
        resourceId: afterId,
      };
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
    addedResourcesByRole: {},
  };

  const evaluatorParams = {
    scenarioId: params.scenario.id,
    scenarioName: params.scenario.name,
    startDate,
    baseCatalog: params.catalog,
    monthlyServiceBase,
  };

  const beforeRow = evaluateCandidate(evaluatorParams, baseState);
  const balanceAnchor = {
    budget: params.baselineForBalance?.totalBudget ?? beforeRow.totalBudget,
    duration: params.baselineForBalance?.durationDays ?? beforeRow.durationDays,
  };

  let current: CandidateEvaluation = {
    state: baseState,
    row: beforeRow,
    objective: computeObjective(beforeRow, params.mode, balanceAnchor),
    actions: [],
  };

  const taskTypesById = new Map(params.catalog.taskTypes.map(taskType => [taskType.id, taskType]));
  const visited = new Set<string>([buildStateKey(baseState, startDate, taskTypesById)]);

  for (let iteration = 0; iteration < limits.maxIterations; iteration += 1) {
    const neighbors = generateNeighbors(current, {
      startDate,
      baseCatalog: params.catalog,
      limits,
      mode: params.mode,
    });
    let bestNeighbor: CandidateEvaluation | null = null;

    for (const neighbor of neighbors) {
      const key = buildStateKey(neighbor.state, startDate, taskTypesById);
      if (visited.has(key)) continue;
      visited.add(key);
      const row = evaluateCandidate(evaluatorParams, neighbor.state);
      const objective = computeObjective(row, params.mode, balanceAnchor);
      const evaluated: CandidateEvaluation = {
        state: neighbor.state,
        row,
        objective,
        actions: neighbor.actions,
      };
      if (!bestNeighbor) {
        bestNeighbor = evaluated;
        continue;
      }
      if (compareObjectives(evaluated.objective, bestNeighbor.objective) < 0) {
        bestNeighbor = evaluated;
      }
    }

    if (!bestNeighbor) break;
    const candidate = bestNeighbor;
    if (compareObjectives(candidate.objective, current.objective) >= 0) break;
    current = candidate;
  }

  const improved = compareObjectives(current.objective, computeObjective(beforeRow, params.mode, balanceAnchor)) < 0;
  const applyPatch = buildApplyPatch(startDate, baseState, current.state, params.catalog);

  return {
    mode: params.mode,
    improved,
    before: beforeRow,
    after: current.row,
    actions: current.actions,
    applyPatch,
    v1LimitNote:
      "v1 ограничение: оптимизация работает в модели `1 строка сценария = 1 исполнитель`; multi-assignee параллелизация вынесена в v2.",
  };
};
