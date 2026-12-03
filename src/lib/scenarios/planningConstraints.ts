import workHours from "../../../backend/src/lib/taskWorkEstimate";
import { getCalendarDaySpanInclusive, normalizeToLocalMidnight } from "@/lib/dateUtils";
import { resolveResourceCalendarForDate } from "@/lib/resources/resourceCalendar";
import { formatReportingDateKey, normalizeReportingDate } from "@/lib/reportingCalendar";
import { createScheduleInputHash } from "@/lib/scenarios/calculateResourceBasedSchedule";
import { calculateResourceBasedSchedule } from "@/lib/scenarios/calculateResourceBasedSchedule";
import { getEffectiveLoadForDate, getEffectiveRateForDate } from "@/lib/scenarios/catalogSync";
import {
  getScenarioLineHoursPerUnit,
  getScenarioLineTotalHours,
  getScenarioLineUnits,
} from "@/lib/scenarios/lineMath";
import { summarizeScenarioSchedule } from "@/lib/scenarios/scheduleSummary";
import {
  buildScenarioUnitOrderPlan,
  getScenarioUnitKey,
  normalizeScenarioActiveBlockLimit,
  normalizeScenarioInterchangeableRoleIds,
} from "@/lib/scenarios/scenarioSchedulingOrder";
import { formatWorkHours } from "@/lib/workHoursFormat";
import type {
  DependencyType,
  AdministrativeWorkloadNorm,
  ReportingPeriod,
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ResourceRateEntry,
  Role,
  ScenarioBudgetLimit,
  ScenarioCalculatedSchedule,
  ScenarioCalculatedSlot,
  ScenarioCatalog,
  ScenarioDeadlineDiagnostics,
  ScenarioDeadlineRecommendation,
  ScenarioOptimizationDiagnostic,
  ScenarioOptimizationDiagnostics,
  ScenarioOptimizationRecommendation,
  ScenarioLine,
  ScenarioPlanningMode,
  ScenarioPlanningConstraint,
  ServiceExpense,
  TaskType,
  WorkNorm,
} from "@/lib/types";

import { getScenarioDependencyEarliestStart } from "./dependencyPolicy";
import { calculateScenarioFixedCosts } from "./costs";

const EPSILON = 0.001;
const SYNTHETIC_CYCLE_DAYS = 28;
const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];
const DEFAULT_WEEKLY_HOURS = 40;
const DEFAULT_ROLE_COLOR = "#8B5CF6";
const UNORDERED_SEQUENCE_ORDER = Number.MAX_SAFE_INTEGER;
const NO_RESOURCE_KEY = "__no_resource__";

type ScheduleContext = {
  projectStartDate: Date;
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
  resources: Resource[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
  administrativeWorkloadNorms?: AdministrativeWorkloadNorm[];
};

type BudgetCycle = {
  id: string;
  label: string;
  startDate: Date;
  endDate: Date;
  isSynthetic: boolean;
  budgetLimit: number | null;
};

type CycleLedger = {
  cycle: BudgetCycle;
  budgetLimit: number;
  serviceCost: number;
  laborCost: number;
};

type BudgetTaskUnit = {
  lineId: string;
  unitIndex: number;
  resourceId: string | null;
  explicitResourceId: string | null;
  originalResourceId: string | null;
  roleId: string | null;
  totalHours: number;
  earliestStartDate: Date | null;
  dependencies: Array<{ predecessorLineId: string; type: DependencyType; lag: number }>;
  blockKey: string | null;
  blockOrder: number | null;
  lineOrder: number;
  sequenceOrder: number | null;
};

type ResourceState = {
  currentDate: Date;
  remainingHoursInDay: number;
};

type OptimizedPlanningMode = Extract<ScenarioPlanningMode, "none" | "cycle_budget" | "deadline" | "budget_deadline">;

type OptimizedCandidatePlan = {
  unit: BudgetTaskUnit;
  resourceId: string | null;
  startDate: string;
  endDate: string;
  finishDate: Date;
  hoursPerDay: Record<string, number>;
  resourceState: ResourceState;
  ledgers: Map<string, CycleLedger>;
  cycles: BudgetCycle[];
  cost: number;
  budgetBlocked: boolean;
  warnings: string[];
};

export type ScenarioPlanningContext = {
  planningConstraint?: ScenarioPlanningConstraint | null;
  reportingPeriods: ReportingPeriod[];
  serviceExpenses: ServiceExpense[];
};

export type ScenarioCycleBudgetTotals = {
  laborCost: number;
  serviceCost: number;
  totalCost: number;
};

export type ApplyScenarioPlanningConstraintParams = ScenarioPlanningContext & {
  lines: ScenarioLine[];
  startDate: Date;
  catalog: ScenarioCatalog;
  baseSchedule: ScenarioCalculatedSchedule;
};

const normalizeDate = normalizeToLocalMidnight;

const normalizeReportingBoundary = (value: Date): Date =>
  normalizeReportingDate(value) ?? normalizeDate(new Date(value));

const isFinitePositive = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

const isFiniteNonNegative = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

const formatDateKey = (date: Date): string => {
  const normalized = normalizeDate(date);
  return `${normalized.getFullYear()}-${String(normalized.getMonth() + 1).padStart(2, "0")}-${String(normalized.getDate()).padStart(2, "0")}`;
};

const parseDateValue = (value: Date | string | null | undefined): Date | null => {
  if (!value) return null;
  const dateKeyMatch = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  const parsed = dateKeyMatch
    ? new Date(Number(dateKeyMatch[1]), Number(dateKeyMatch[2]) - 1, Number(dateKeyMatch[3]))
    : value instanceof Date
      ? value
      : new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return normalizeDate(parsed);
};

const normalizeScenarioBudgetLimits = (limits: unknown): ScenarioBudgetLimit[] => {
  if (!Array.isArray(limits)) return [];
  return limits
    .map((limit): ScenarioBudgetLimit | null => {
      if (!limit || typeof limit !== "object") return null;
      const record = limit as Record<string, unknown>;
      const startDate = typeof record.startDate === "string" ? record.startDate : "";
      const endDate = typeof record.endDate === "string" ? record.endDate : "";
      const start = parseDateValue(startDate);
      const end = parseDateValue(endDate);
      if (!start || !end || end.getTime() < start.getTime() || !isFiniteNonNegative(record.budget)) {
        return null;
      }
      const id = typeof record.id === "string" && record.id.trim() ? record.id.trim() : `${startDate}:${endDate}`;
      const label = typeof record.label === "string" && record.label.trim() ? record.label.trim() : id;
      return {
        id,
        label,
        startDate: formatDateKey(start),
        endDate: formatDateKey(end),
        budget: record.budget,
      };
    })
    .filter((limit): limit is ScenarioBudgetLimit => limit !== null)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id));
};

export const getScenarioCycleBudgetTotals = (
  schedule:
    | Pick<ScenarioCalculatedSchedule, "planningMode" | "cycleBudgetDiagnostics">
    | null
    | undefined
): ScenarioCycleBudgetTotals | null => {
  if (
    (schedule?.planningMode !== "cycle_budget" && schedule?.planningMode !== "budget_deadline") ||
    !schedule.cycleBudgetDiagnostics?.length
  ) {
    return null;
  }

  return schedule.cycleBudgetDiagnostics.reduce<ScenarioCycleBudgetTotals>(
    (summary, cycle) => ({
      laborCost: summary.laborCost + (Number.isFinite(cycle.laborCost) ? cycle.laborCost : 0),
      serviceCost: summary.serviceCost + (Number.isFinite(cycle.serviceCost) ? cycle.serviceCost : 0),
      totalCost: summary.totalCost + (Number.isFinite(cycle.totalCost) ? cycle.totalCost : 0),
    }),
    {
      laborCost: 0,
      serviceCost: 0,
      totalCost: 0,
    }
  );
};

const parseDateKey = (dateKey: string): Date => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const addDays = (date: Date, days: number): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

export const normalizeScenarioPlanningConstraint = (
  value?: ScenarioPlanningConstraint | null
): ScenarioPlanningConstraint => {
  const mode = value?.mode ?? "none";
  return {
    mode,
    ...(value?.trialWeeklyHours ? { trialWeeklyHours: value.trialWeeklyHours } : {}),
    cycleBudget: isFinitePositive(value?.cycleBudget) ? value.cycleBudget : null,
    budgetLimits: normalizeScenarioBudgetLimits(value?.budgetLimits),
    targetDeadline: typeof value?.targetDeadline === "string" ? value.targetDeadline : null,
    cycleSource: "project_reporting_periods",
    includeServices: value?.includeServices !== false,
    activeBlockLimitPerResource: normalizeScenarioActiveBlockLimit(value?.activeBlockLimitPerResource),
    interchangeableRoleIds: normalizeScenarioInterchangeableRoleIds(value?.interchangeableRoleIds),
  };
};

export const createScenarioPlanningHashExtra = ({
  planningConstraint,
  reportingPeriods,
  serviceExpenses,
}: ScenarioPlanningContext) => {
  const constraint = normalizeScenarioPlanningConstraint(planningConstraint);
  return {
    planningConstraint: constraint,
    schedulingPolicy: {
      activeBlockLimitPerResource: constraint.activeBlockLimitPerResource,
      interchangeableRoleIds: constraint.interchangeableRoleIds,
    },
    reportingPeriods: reportingPeriods
      .filter((period) => period.kind === "cycle")
      .map((period) => ({
        id: period.id,
        label: period.label,
        startDate: formatReportingDateKey(period.startDate),
        endDate: formatReportingDateKey(period.endDate),
      }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    budgetLimits: (constraint.budgetLimits ?? []).map((limit) => ({
      id: limit.id,
      label: limit.label,
      startDate: limit.startDate,
      endDate: limit.endDate,
      budget: limit.budget,
    })),
    serviceExpenses: serviceExpenses
      .filter((expense) => expense.kind === "plan")
      .map((expense) => ({
        id: expense.id,
        amount: expense.amount,
        date: formatDateKey(normalizeDate(expense.date)),
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
};

export const applyScenarioPlanningConstraints = ({
  lines,
  startDate,
  catalog,
  baseSchedule,
  planningConstraint,
  reportingPeriods,
  serviceExpenses,
}: ApplyScenarioPlanningConstraintParams): ScenarioCalculatedSchedule => {
  const constraint = normalizeScenarioPlanningConstraint(planningConstraint);
  const hashExtra = createScenarioPlanningHashExtra({
    planningConstraint: constraint,
    reportingPeriods,
    serviceExpenses,
  });
  const scheduleContext = { ...buildScheduleContext(startDate, catalog), resourceRates: catalog.resourceRates,
    schedulingPolicy: constraint };
  const inputHash = createScheduleInputHash(lines, startDate, scheduleContext, hashExtra);

  const hasBudgetConstraint =
    (constraint.mode === "cycle_budget" || constraint.mode === "budget_deadline") &&
    (isFinitePositive(constraint.cycleBudget) || (constraint.budgetLimits ?? []).length > 0);
  const hasDeadlineConstraint =
    (constraint.mode === "deadline" || constraint.mode === "budget_deadline") &&
    Boolean(constraint.targetDeadline);
  const hasInterchangeableRolePolicy = (constraint.interchangeableRoleIds ?? []).length > 0;

  if (hasBudgetConstraint || hasDeadlineConstraint || hasInterchangeableRolePolicy) {
    return calculateOptimizedPlanningSchedule({
      lines,
      startDate,
      catalog,
      reportingPeriods,
      serviceExpenses,
      constraint,
      inputHash,
      baseSchedule,
    });
  }

  return {
    ...baseSchedule,
    inputHash,
    planningMode: "none",
    cycleBudgetDiagnostics: undefined,
    deadlineDiagnostics: null,
    optimizationDiagnostics: null,
    planningWarnings: undefined,
  };
};

const buildScheduleContext = (startDate: Date, catalog: ScenarioCatalog): ScheduleContext => ({
  projectStartDate: startDate,
  taskTypes: catalog.taskTypes,
  workNorms: catalog.workNorms,
  resources: catalog.resources,
  resourceLoads: catalog.resourceLoads,
  resourceCalendars: catalog.resourceCalendars,
  administrativeWorkloadNorms: catalog.administrativeWorkloadNorms ?? [],
});

export const getScenarioPlanningInputHash = (lines: ScenarioLine[], startDate: Date, catalog: ScenarioCatalog,
  planningContext: ScenarioPlanningContext): string => createScheduleInputHash(lines, startDate, {
  ...buildScheduleContext(startDate, catalog), resourceRates: catalog.resourceRates,
  schedulingPolicy: normalizeScenarioPlanningConstraint(planningContext.planningConstraint),
}, createScenarioPlanningHashExtra(planningContext));

const getResourceCalendarForDate = (
  resourceId: string | null,
  date: Date,
  context: Pick<ScheduleContext, "resourceCalendars" | "resources" | "resourceLoads" | "administrativeWorkloadNorms">
) => {
  if (!resourceId) {
    return {
      workingDays: DEFAULT_WORKING_DAYS,
      workingHoursPerDay: DEFAULT_WEEKLY_HOURS / DEFAULT_WORKING_DAYS.length,
      weeklyHours: DEFAULT_WEEKLY_HOURS,
      exceptions: [] as Array<{ startDate: Date; endDate: Date }>,
    };
  }

  const calendar = resolveResourceCalendarForDate(resourceId, date, {
    resourceCalendars: context.resourceCalendars,
    resources: context.resources,
    resourceLoads: context.resourceLoads,
    administrativeWorkloadNorms: context.administrativeWorkloadNorms ?? [],
  });
  return {
    workingDays: calendar.workingDays,
    workingHoursPerDay: calendar.workingHoursPerDay,
    weeklyHours: calendar.workingHoursPerDay * calendar.workingDays.length,
    exceptions: calendar.exceptions.map((exception) => ({
      startDate: normalizeDate(exception.startDate),
      endDate: normalizeDate(exception.endDate),
    })),
  };
};

const isDateInRange = (date: Date, start: Date, end: Date): boolean => {
  const time = normalizeDate(date).getTime();
  return time >= normalizeDate(start).getTime() && time <= normalizeDate(end).getTime();
};

const isWorkingDate = (
  date: Date,
  calendar: { workingDays: number[]; exceptions: Array<{ startDate: Date; endDate: Date }> }
): boolean =>
  calendar.workingDays.includes(date.getDay()) &&
  !calendar.exceptions.some((exception) => isDateInRange(date, exception.startDate, exception.endDate));

const getNextWorkingDay = (
  date: Date,
  calendar: { workingDays: number[]; exceptions: Array<{ startDate: Date; endDate: Date }> }
): Date => {
  let current = normalizeDate(date);
  for (let guard = 0; guard < 370; guard += 1) {
    if (isWorkingDate(current, calendar)) return current;
    current = addDays(current, 1);
  }
  return current;
};

const buildBudgetTaskUnits = (
  lines: ScenarioLine[],
  catalog: ScenarioCatalog,
  constraint: ScenarioPlanningConstraint
): { units: BudgetTaskUnit[]; unitsByLineId: Map<string, BudgetTaskUnit[]> } => {
  const units: BudgetTaskUnit[] = [];
  const unitsByLineId = new Map<string, BudgetTaskUnit[]>();
  const unitCountByLineId = new Map<string, number>();
  const interchangeableRoleIds = new Set(constraint.interchangeableRoleIds ?? []);

  lines.forEach((line) => {
    const unitsRaw = getScenarioLineUnits(line);
    const unitCount = Number.isFinite(unitsRaw) ? Math.max(0, Math.round(unitsRaw)) : 0;
    unitCountByLineId.set(line.id, unitCount);
  });

  const unitOrderPlan = buildScenarioUnitOrderPlan(
    lines,
    (line) => unitCountByLineId.get(line.id) ?? 0
  );

  lines.forEach((line, lineOrder) => {
    const unitCount = unitCountByLineId.get(line.id) ?? 0;
    if (unitCount === 0) return;

    const taskType = catalog.taskTypes.find((item) => item.id === line.taskTypeId) ?? null;
    const norm = taskType ? catalog.workNorms.find((item) => item.taskTypeId === taskType.id) ?? null : null;
    const hoursPerUnit = getScenarioLineHoursPerUnit(line, norm, catalog.workNorms);
    if (hoursPerUnit <= 0 && !line.isMilestone) return;

    const originalResourceId = line.assignments?.[0]?.resourceId ?? null;
    const explicitResource = originalResourceId
      ? catalog.resources.find((resource) => resource.id === originalResourceId && resource.isActive !== false) ?? null
      : null;
    const roleId = explicitResource?.roleId ?? line.roleId ?? taskType?.preferredRoleIds?.[0] ?? null;
    const explicitResourceId = roleId && interchangeableRoleIds.has(roleId) ? null : originalResourceId;
    const lineUnits: BudgetTaskUnit[] = [];

    for (let unitIndex = 0; unitIndex < unitCount; unitIndex += 1) {
      const unitKey = getUnitKey({ lineId: line.id, unitIndex });
      const orderMetadata = unitOrderPlan.metadataByUnitKey.get(unitKey);
      const unit = {
        lineId: line.id,
        unitIndex,
        resourceId: explicitResourceId,
        explicitResourceId,
        originalResourceId,
        roleId,
        totalHours: line.isMilestone ? 0 : hoursPerUnit,
        earliestStartDate: line.earliestStartDate ? parseDateValue(line.earliestStartDate) : null,
        dependencies: (line.dependencies ?? []).map((dependency) => ({
          predecessorLineId: dependency.predecessorLineId,
          type: dependency.type,
          lag: dependency.lag || 0,
        })),
        blockKey: orderMetadata?.blockKey ?? null,
        blockOrder: orderMetadata?.blockOrder ?? null,
        lineOrder,
        sequenceOrder: orderMetadata?.sequenceOrder ?? null,
      };
      units.push(unit);
      lineUnits.push(unit);
    }

    unitsByLineId.set(line.id, lineUnits);
  });

  return { units, unitsByLineId };
};

const budgetCycleFromLimit = (limit: ScenarioBudgetLimit): BudgetCycle | null => {
  const startDate = parseDateValue(limit.startDate);
  const endDate = parseDateValue(limit.endDate);
  if (!startDate || !endDate || endDate.getTime() < startDate.getTime()) return null;
  return {
    id: limit.id,
    label: limit.label,
    startDate,
    endDate,
    isSynthetic: false,
    budgetLimit: limit.budget,
  };
};

const buildInitialCycles = (
  reportingPeriods: ReportingPeriod[],
  startDate: Date,
  budgetLimits: ScenarioBudgetLimit[] = []
): BudgetCycle[] => {
  const budgetLimitCycles = budgetLimits
    .map(budgetCycleFromLimit)
    .filter((cycle): cycle is BudgetCycle => cycle !== null)
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  const cycles = (budgetLimitCycles.length > 0 ? budgetLimitCycles : reportingPeriods
    .filter((period) => period.kind === "cycle")
    .map((period) => ({
      id: period.id,
      label: period.label,
      startDate: normalizeReportingBoundary(period.startDate),
      endDate: normalizeReportingBoundary(period.endDate),
      isSynthetic: false,
      budgetLimit: null,
    }))
    .filter((cycle) => cycle.endDate.getTime() >= cycle.startDate.getTime())
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime()));

  if (cycles.length === 0) {
    const start = normalizeDate(startDate);
    return [{
      id: "synthetic-cycle-1",
      label: "Цикл 1",
      startDate: start,
      endDate: addDays(start, SYNTHETIC_CYCLE_DAYS - 1),
      isSynthetic: true,
      budgetLimit: null,
    }];
  }

  const normalizedStart = normalizeDate(startDate);
  if (normalizedStart.getTime() < cycles[0].startDate.getTime()) {
    cycles.unshift({
      id: "synthetic-cycle-before-1",
      label: "До цикла 1",
      startDate: normalizedStart,
      endDate: addDays(cycles[0].startDate, -1),
      isSynthetic: true,
      budgetLimit: null,
    });
  }

  return cycles;
};

const ensureCycleForDate = (
  date: Date,
  cycles: BudgetCycle[],
  ledgers: Map<string, CycleLedger>,
  fallbackBudgetLimit: number | null,
  fixedCosts: (startDate: Date, endDate: Date) => ReturnType<typeof calculateScenarioFixedCosts>
): CycleLedger | null => {
  const normalizedDate = normalizeDate(date);
  while (
    fallbackBudgetLimit !== null &&
    normalizedDate.getTime() > cycles[cycles.length - 1].endDate.getTime()
  ) {
    const previous = cycles[cycles.length - 1];
    const start = addDays(previous.endDate, 1);
    const syntheticIndex = cycles.length + 1;
    cycles.push({
      id: `synthetic-cycle-${syntheticIndex}`,
      label: `Цикл ${syntheticIndex}`,
      startDate: start,
      endDate: addDays(start, SYNTHETIC_CYCLE_DAYS - 1),
      isSynthetic: true,
      budgetLimit: null,
    });
  }

  const cycle = cycles.find(
    (item) =>
      normalizedDate.getTime() >= item.startDate.getTime() &&
      normalizedDate.getTime() <= item.endDate.getTime()
  );
  if (!cycle) return null;

  const existing = ledgers.get(cycle.id);
  if (existing) return existing;

  const budgetLimit = cycle.budgetLimit ?? fallbackBudgetLimit;
  if (budgetLimit === null) return null;
  const fixed = fixedCosts(cycle.startDate, cycle.endDate);
  const ledger = {
    cycle,
    budgetLimit,
    serviceCost: fixed.serviceCost,
    laborCost: fixed.totalCost === null ? Number.POSITIVE_INFINITY : fixed.laborCost,
  };
  ledgers.set(cycle.id, ledger);
  return ledger;
};

const cloneResourceState = (state: ResourceState | undefined, fallbackDate: Date, fallbackHours: number): ResourceState => ({
  currentDate: state ? normalizeDate(state.currentDate) : normalizeDate(fallbackDate),
  remainingHoursInDay: state ? state.remainingHoursInDay : fallbackHours,
});

const cloneLedgers = (ledgers: Map<string, CycleLedger>): Map<string, CycleLedger> =>
  new Map(
    [...ledgers.entries()].map(([key, ledger]) => [
      key,
      {
        ...ledger,
        cycle: { ...ledger.cycle },
      },
    ])
  );

const cloneCycles = (cycles: BudgetCycle[]): BudgetCycle[] =>
  cycles.map((cycle) => ({ ...cycle }));

const getUnitKey = (unit: Pick<BudgetTaskUnit, "lineId" | "unitIndex">): string =>
  getScenarioUnitKey(unit.lineId, unit.unitIndex);

const buildUnitDependencyKeys = (
  units: BudgetTaskUnit[],
  unitsByLineId: Map<string, BudgetTaskUnit[]>
): Map<string, Set<string>> => {
  const result = new Map<string, Set<string>>();
  units.forEach((unit) => {
    const deps = new Set<string>();
    unit.dependencies.forEach((dependency) => {
      const predecessorUnits = unitsByLineId.get(dependency.predecessorLineId);
      const predecessor = predecessorUnits?.[Math.min(unit.unitIndex, predecessorUnits.length - 1)];
      if (predecessor) deps.add(getUnitKey(predecessor));
    });
    const sameLinePredecessor = unitsByLineId.get(unit.lineId)?.[unit.unitIndex - 1];
    if (sameLinePredecessor) deps.add(getUnitKey(sameLinePredecessor));
    result.set(getUnitKey(unit), deps);
  });
  return result;
};

const getResourceName = (resource: Resource | null | undefined): string => {
  if (!resource) return "Без исполнителя";
  const fullName = `${resource.firstName ?? ""} ${resource.lastName ?? ""}`.trim();
  return fullName || resource.nickname || resource.id;
};

const getEpicRoleResourceKey = (unit: BudgetTaskUnit): string | null =>
  unit.blockKey && unit.roleId ? `${unit.blockKey}::${unit.roleId}` : null;

const getCandidateResourceIds = (
  unit: BudgetTaskUnit,
  catalog: ScenarioCatalog,
  resourceIdByEpicRoleKey: Map<string, string | null>
): Array<string | null> => {
  if (unit.explicitResourceId) return [unit.explicitResourceId];
  const epicRoleResourceKey = getEpicRoleResourceKey(unit);
  if (epicRoleResourceKey && resourceIdByEpicRoleKey.has(epicRoleResourceKey)) {
    return [resourceIdByEpicRoleKey.get(epicRoleResourceKey) ?? null];
  }
  if (!unit.roleId) return [null];
  const pool = catalog.resources
    .filter((resource) => resource.roleId === unit.roleId && resource.isActive !== false)
    .sort((a, b) => {
      const rateA = getEffectiveRateForDate(a.id, new Date(0), catalog.resourceRates, catalog.resources);
      const rateB = getEffectiveRateForDate(b.id, new Date(0), catalog.resourceRates, catalog.resources);
      return rateA - rateB || a.id.localeCompare(b.id);
    });
  return pool.length > 0 ? pool.map((resource) => resource.id) : [null];
};

const calculateEarliestStartForUnit = (
  unit: BudgetTaskUnit,
  resourceId: string | null,
  startDate: Date,
  unitsByLineId: Map<string, BudgetTaskUnit[]>,
  unitFinishDates: Map<string, Date>,
  context: ScheduleContext,
  unitStartDates: Map<string, Date>,
): Date => {
  let earliestStart = unit.earliestStartDate
    ? normalizeDate(unit.earliestStartDate)
    : normalizeDate(startDate);
  if (earliestStart.getTime() < normalizeDate(startDate).getTime()) {
    earliestStart = normalizeDate(startDate);
  }
  const getCalendarAt = (date: Date) => getResourceCalendarForDate(resourceId, date, context);

  unit.dependencies.forEach((dependency) => {
    const predecessorUnits = unitsByLineId.get(dependency.predecessorLineId);
    const predecessor = predecessorUnits?.[Math.min(unit.unitIndex, predecessorUnits.length - 1)];
    if (!predecessor) return;
    const predecessorFinish = unitFinishDates.get(getUnitKey(predecessor));
    if (!predecessorFinish) return;
    const requiredStart = getScenarioDependencyEarliestStart(dependency, {
      startDate: formatDateKey(unitStartDates.get(getUnitKey(predecessor)) ?? predecessorFinish),
      endDate: formatDateKey(predecessorFinish),
    }, unit.totalHours, date => {
      const calendar = getCalendarAt(date);
      return isWorkingDate(date, calendar) ? calendar.workingHoursPerDay : 0;
    });
    if (requiredStart.getTime() > earliestStart.getTime()) {
      earliestStart = requiredStart;
    }
  });

  const sameLinePredecessor = unitsByLineId.get(unit.lineId)?.[unit.unitIndex - 1];
  if (sameLinePredecessor) {
    const previousFinish = unitFinishDates.get(getUnitKey(sameLinePredecessor));
    if (previousFinish && previousFinish.getTime() > earliestStart.getTime()) {
      earliestStart = normalizeDate(previousFinish);
    }
  }

  return earliestStart;
};

const getNextCycleStart = (ledger: CycleLedger): Date => addDays(ledger.cycle.endDate, 1);

const simulateOptimizedCandidate = ({
  unit,
  resourceId,
  earliestStart,
  context,
  resourceStates,
  ledgers,
  cycles,
  budgetLimit,
  fixedCosts,
  catalog,
  canStartOnDate,
}: {
  unit: BudgetTaskUnit;
  resourceId: string | null;
  earliestStart: Date;
  context: ScheduleContext;
  resourceStates: Map<string, ResourceState>;
  ledgers: Map<string, CycleLedger>;
  cycles: BudgetCycle[];
  budgetLimit: number | null;
  fixedCosts: (startDate: Date, endDate: Date) => ReturnType<typeof calculateScenarioFixedCosts>;
  catalog: ScenarioCatalog;
  canStartOnDate: (date: string) => boolean;
}): OptimizedCandidatePlan => {
  const nextLedgers = cloneLedgers(ledgers);
  const nextCycles = cloneCycles(cycles);
  const resourceKey = resourceId ?? NO_RESOURCE_KEY;
  const getCalendarAt = (date: Date) => getResourceCalendarForDate(resourceId, date, context);
  const firstCalendar = getCalendarAt(earliestStart);
  const firstWorkingDay = getNextWorkingDay(earliestStart, firstCalendar);
  const currentState = resourceStates.get(resourceKey);
  const state = cloneResourceState(
    currentState,
    firstWorkingDay,
    Math.max(0, getCalendarAt(firstWorkingDay).workingHoursPerDay)
  );
  const warnings: string[] = [];
  let budgetBlocked = false;

  if (firstWorkingDay.getTime() > state.currentDate.getTime()) {
    state.currentDate = firstWorkingDay;
    state.remainingHoursInDay = Math.max(0, getCalendarAt(firstWorkingDay).workingHoursPerDay);
  }

  if (unit.totalHours <= 0) {
    const markerDate = getNextWorkingDay(state.currentDate, getCalendarAt(state.currentDate));
    return {
      unit,
      resourceId,
      startDate: formatDateKey(markerDate),
      endDate: formatDateKey(markerDate),
      finishDate: markerDate,
      hoursPerDay: {},
      resourceState: state,
      ledgers: nextLedgers,
      cycles: nextCycles,
      cost: 0,
      budgetBlocked: false,
      warnings,
    };
  }

  const hoursPerDay: Record<string, number> = {};
  let remainingTaskHours = unit.totalHours;
  let cost = 0;
  let guard = 0;

  while (remainingTaskHours > 0 && guard < 4000) {
    guard += 1;
    const calendar = getCalendarAt(state.currentDate);
    const dailyCapacity = Math.max(0, calendar.workingHoursPerDay);
    if (dailyCapacity <= 0) {
      warnings.push("Для части команды не задана недельная загрузка: срок может быть неточным.");
      state.currentDate = addDays(state.currentDate, 1);
      state.remainingHoursInDay = 0;
      continue;
    }
    if (!isWorkingDate(state.currentDate, calendar)) {
      state.currentDate = getNextWorkingDay(state.currentDate, calendar);
      state.remainingHoursInDay = Math.max(0, getCalendarAt(state.currentDate).workingHoursPerDay);
      continue;
    }
    if (state.remainingHoursInDay > dailyCapacity) {
      state.remainingHoursInDay = dailyCapacity;
    }
    if (state.remainingHoursInDay <= 0) {
      const nextDay = getNextWorkingDay(addDays(state.currentDate, 1), getCalendarAt(addDays(state.currentDate, 1)));
      state.currentDate = nextDay;
      state.remainingHoursInDay = Math.max(0, getCalendarAt(nextDay).workingHoursPerDay);
      continue;
    }

    // A finished block still occupies its inclusive finishing day. Recheck
    // after budget/calendar jumps as well as at the initial candidate date.
    if (Object.keys(hoursPerDay).length === 0 && !canStartOnDate(formatDateKey(state.currentDate))) {
      const next = addDays(state.currentDate, 1);
      state.currentDate = getNextWorkingDay(next, getCalendarAt(next));
      state.remainingHoursInDay = Math.max(0, getCalendarAt(state.currentDate).workingHoursPerDay);
      continue;
    }

    const rate = resourceId
      ? getEffectiveRateForDate(resourceId, state.currentDate, catalog.resourceRates, catalog.resources)
      : 0;
    const cycleLedger = ensureCycleForDate(
      state.currentDate,
      nextCycles,
      nextLedgers,
      budgetLimit,
      fixedCosts
    );
    if (cycleLedger && cycleLedger.serviceCost > cycleLedger.budgetLimit + EPSILON) {
      budgetBlocked = true;
      warnings.push("Плановые сервисные расходы выше бюджета цикла: ограничение бюджета недостижимо.");
    }
    let affordableHours = Number.POSITIVE_INFINITY;
    if (cycleLedger && resourceId && rate > EPSILON) {
      const remainingBudget = cycleLedger.budgetLimit - cycleLedger.serviceCost - cycleLedger.laborCost;
      affordableHours = remainingBudget / rate;
      if (affordableHours <= 0) {
        budgetBlocked = true;
        const nextCycleDay = getNextCycleStart(cycleLedger);
        state.currentDate = getNextWorkingDay(nextCycleDay, getCalendarAt(nextCycleDay));
        state.remainingHoursInDay = Math.max(0, getCalendarAt(state.currentDate).workingHoursPerDay);
        continue;
      }
    }

    const hoursToAssign = Math.min(remainingTaskHours, state.remainingHoursInDay, affordableHours);
    if (hoursToAssign <= 0) {
      const nextDay = getNextWorkingDay(addDays(state.currentDate, 1), getCalendarAt(addDays(state.currentDate, 1)));
      state.currentDate = nextDay;
      state.remainingHoursInDay = Math.max(0, getCalendarAt(nextDay).workingHoursPerDay);
      continue;
    }

    const dateKey = formatDateKey(state.currentDate);
    hoursPerDay[dateKey] = (hoursPerDay[dateKey] ?? 0) + hoursToAssign;
    remainingTaskHours -= hoursToAssign;
    if (workHours.sameHours(unit.totalHours, unit.totalHours - remainingTaskHours)) remainingTaskHours = 0;
    state.remainingHoursInDay -= hoursToAssign;
    cost += hoursToAssign * rate;
    if (cycleLedger && resourceId && rate > EPSILON) {
      const ledger = ensureCycleForDate(state.currentDate, nextCycles, nextLedgers, budgetLimit, fixedCosts);
      if (ledger) ledger.laborCost += hoursToAssign * rate;
    }
  }

  if (remainingTaskHours > 0) {
    warnings.push("Часть работ не удалось разложить за 4000 рабочих шагов.");
  }

  const sortedDateKeys = Object.keys(hoursPerDay).sort();
  const startKey = sortedDateKeys[0] ?? formatDateKey(state.currentDate);
  const endKey = sortedDateKeys[sortedDateKeys.length - 1] ?? startKey;
  return {
    unit,
    resourceId,
    startDate: startKey,
    endDate: endKey,
    finishDate: parseDateKey(endKey),
    hoursPerDay,
    resourceState: state,
    ledgers: nextLedgers,
    cycles: nextCycles,
    cost,
    budgetBlocked,
    warnings,
  };
};

const getOptimizedResourceCurrentDate = (
  resourceId: string | null,
  startDate: Date,
  context: ScheduleContext,
  resourceStates: Map<string, ResourceState>
): Date => {
  const resourceKey = resourceId ?? NO_RESOURCE_KEY;
  const state = resourceStates.get(resourceKey);
  if (state) return normalizeDate(state.currentDate);
  return getNextWorkingDay(startDate, getResourceCalendarForDate(resourceId, startDate, context));
};

const buildOptimizedActiveBlocksByResource = (
  units: BudgetTaskUnit[],
  unitFinishDates: Map<string, Date>,
  selectedResourceByUnitKey: Map<string, string | null>,
  resourceIdByEpicRoleKey: Map<string, string | null>
): Map<string, Set<string>> => {
  const blockStatsByResource = new Map<string, Map<string, { scheduled: number; total: number }>>();

  units.forEach((unit) => {
    if (!unit.blockKey) return;
    const unitKey = getUnitKey(unit);
    const epicRoleResourceKey = getEpicRoleResourceKey(unit);
    const plannedResourceId =
      selectedResourceByUnitKey.get(unitKey) ??
      unit.explicitResourceId ??
      (epicRoleResourceKey ? resourceIdByEpicRoleKey.get(epicRoleResourceKey) : undefined);
    if (!plannedResourceId) return;
    const resourceKey = plannedResourceId ?? NO_RESOURCE_KEY;
    let blockStats = blockStatsByResource.get(resourceKey);
    if (!blockStats) {
      blockStats = new Map();
      blockStatsByResource.set(resourceKey, blockStats);
    }
    const stats = blockStats.get(unit.blockKey) ?? { scheduled: 0, total: 0 };
    stats.total += 1;
    if (unitFinishDates.has(unitKey)) {
      stats.scheduled += 1;
    }
    blockStats.set(unit.blockKey, stats);
  });

  const activeBlocksByResource = new Map<string, Set<string>>();
  blockStatsByResource.forEach((blockStats, resourceKey) => {
    const activeBlocks = new Set<string>();
    blockStats.forEach((stats, blockKey) => {
      if (stats.scheduled > 0 && stats.scheduled < stats.total) {
        activeBlocks.add(blockKey);
      }
    });
    activeBlocksByResource.set(resourceKey, activeBlocks);
  });
  return activeBlocksByResource;
};

const buildOptimizedActiveAvailableResourceKeys = ({
  readyUnits,
  catalog,
  startDate,
  context,
  unitsByLineId,
  unitFinishDates,
  unitStartDates,
  resourceStates,
  activeBlocksByResource,
  resourceIdByEpicRoleKey,
}: {
  readyUnits: BudgetTaskUnit[];
  catalog: ScenarioCatalog;
  startDate: Date;
  context: ScheduleContext;
  unitsByLineId: Map<string, BudgetTaskUnit[]>;
  unitFinishDates: Map<string, Date>;
  unitStartDates: Map<string, Date>;
  resourceStates: Map<string, ResourceState>;
  activeBlocksByResource: Map<string, Set<string>>;
  resourceIdByEpicRoleKey: Map<string, string | null>;
}): Set<string> => {
  const activeAvailableResourceKeys = new Set<string>();

  readyUnits.forEach((unit) => {
    const blockKey = unit.blockKey;
    if (!blockKey) return;
    getCandidateResourceIds(unit, catalog, resourceIdByEpicRoleKey).forEach((resourceId) => {
      const resourceKey = resourceId ?? NO_RESOURCE_KEY;
      const activeBlocks = activeBlocksByResource.get(resourceKey) ?? new Set<string>();
      if (!activeBlocks.has(blockKey)) return;
      const earliestStart = calculateEarliestStartForUnit(unit, resourceId, startDate, unitsByLineId, unitFinishDates, context, unitStartDates);
      const resourceCurrentDate = getOptimizedResourceCurrentDate(resourceId, startDate, context, resourceStates);
      if (earliestStart.getTime() <= resourceCurrentDate.getTime()) {
        activeAvailableResourceKeys.add(resourceKey);
      }
    });
  });

  return activeAvailableResourceKeys;
};

const getOptimizedClosurePriority = ({
  unit,
  resourceId,
  earliestStart,
  startDate,
  context,
  resourceStates,
  activeBlocksByResource,
  activeAvailableResourceKeys,
  activeBlockLimitPerResource,
}: {
  unit: BudgetTaskUnit;
  resourceId: string | null;
  earliestStart: Date;
  startDate: Date;
  context: ScheduleContext;
  resourceStates: Map<string, ResourceState>;
  activeBlocksByResource: Map<string, Set<string>>;
  activeAvailableResourceKeys: Set<string>;
  activeBlockLimitPerResource: number;
}): { blockedByWip: boolean; priority: number[] } => {
  const resourceKey = resourceId ?? NO_RESOURCE_KEY;
  const activeBlocks = activeBlocksByResource.get(resourceKey) ?? new Set<string>();
  const isActiveBlock = Boolean(unit.blockKey && activeBlocks.has(unit.blockKey));
  const resourceCurrentDate = getOptimizedResourceCurrentDate(resourceId, startDate, context, resourceStates);
  const availableNow = earliestStart.getTime() <= resourceCurrentDate.getTime();
  let priorityClass: number;
  let blockedByWip = false;

  if (!unit.blockKey) {
    priorityClass = availableNow ? 1 : 3;
  } else if (isActiveBlock) {
    priorityClass = availableNow ? 0 : 2;
  } else if (activeAvailableResourceKeys.has(resourceKey)) {
    priorityClass = 4;
    blockedByWip = true;
  } else if (activeBlocks.size >= activeBlockLimitPerResource) {
    priorityClass = 4;
    blockedByWip = true;
  } else {
    priorityClass = availableNow ? 1 : 3;
  }

  return {
    blockedByWip,
    priority: [
      priorityClass,
    ],
  };
};

const getCandidateScore = (
  plan: OptimizedCandidatePlan,
  mode: OptimizedPlanningMode,
  targetDate: Date | null,
  resourceHours: Map<string, number>,
  catalog: ScenarioCatalog,
  closurePriority: number[]
): number[] => {
  const resource = plan.resourceId ? catalog.resources.find((item) => item.id === plan.resourceId) ?? null : null;
  const projectedHours = (plan.resourceId ? resourceHours.get(plan.resourceId) ?? 0 : 0) + plan.unit.totalHours;
  const weeklyCapacity = resource ? Math.max(EPSILON, resource.maxUnits || DEFAULT_WEEKLY_HOURS) : DEFAULT_WEEKLY_HOURS;
  const utilizationScore = projectedHours / weeklyCapacity;
  const finishTime = plan.finishDate.getTime();
  const deadlineMissDays = targetDate
    ? Math.max(0, Math.ceil((plan.finishDate.getTime() - targetDate.getTime()) / (24 * 60 * 60 * 1000)))
    : 0;

  if (mode === "deadline") {
    return [
      deadlineMissDays,
      ...closurePriority,
      plan.cost,
      finishTime,
      utilizationScore,
      plan.unit.lineOrder,
      plan.unit.unitIndex,
    ];
  }
  if (mode === "budget_deadline") {
    return [
      deadlineMissDays,
      ...closurePriority,
      plan.cost,
      finishTime,
      utilizationScore,
      plan.unit.lineOrder,
      plan.unit.unitIndex,
    ];
  }
  return [
    ...closurePriority,
    finishTime,
    utilizationScore,
    plan.cost,
    plan.unit.lineOrder,
    plan.unit.unitIndex,
  ];
};

const compareScores = (left: number[], right: number[]): number => {
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const delta = (left[index] ?? 0) - (right[index] ?? 0);
    if (Math.abs(delta) > EPSILON) return delta;
  }
  return 0;
};

const buildCycleBudgetDiagnostics = (ledgers: Map<string, CycleLedger>) =>
  [...ledgers.values()]
    .sort((a, b) => a.cycle.startDate.getTime() - b.cycle.startDate.getTime())
    .map((ledger) => {
      const totalCost = ledger.serviceCost + ledger.laborCost;
      return {
        cycleId: ledger.cycle.id,
        cycleLabel: ledger.cycle.label,
        startDate: formatDateKey(ledger.cycle.startDate),
        endDate: formatDateKey(ledger.cycle.endDate),
        budgetLimit: ledger.budgetLimit,
        serviceCost: ledger.serviceCost,
        laborCost: ledger.laborCost,
        totalCost,
        remainingBudget: ledger.budgetLimit - totalCost,
        isSynthetic: ledger.cycle.isSynthetic,
      };
    });

const buildIdleWindowDiagnostics = (
  slots: ScenarioCalculatedSlot[],
  startDate: Date,
  catalog: ScenarioCatalog,
  context: ScheduleContext
): ScenarioOptimizationDiagnostic[] => {
  const firstSlotByResource = new Map<string, string>();
  slots.forEach((slot) => {
    if (!slot.resourceId) return;
    const current = firstSlotByResource.get(slot.resourceId);
    if (!current || slot.startDate < current) {
      firstSlotByResource.set(slot.resourceId, slot.startDate);
    }
  });

  const diagnostics: ScenarioOptimizationDiagnostic[] = [];
  catalog.resources
    .filter((resource) => resource.isActive !== false && firstSlotByResource.has(resource.id))
    .forEach((resource) => {
      const firstSlot = firstSlotByResource.get(resource.id);
      if (!firstSlot) return;
      let current = normalizeDate(startDate);
      const finish = parseDateKey(firstSlot);
      let idleHours = 0;
      let idleWorkingDays = 0;
      while (current.getTime() < finish.getTime()) {
        const calendar = getResourceCalendarForDate(resource.id, current, context);
        if (isWorkingDate(current, calendar) && calendar.workingHoursPerDay > EPSILON) {
          idleWorkingDays += 1;
          idleHours += calendar.workingHoursPerDay;
        }
        current = addDays(current, 1);
      }
      if (idleHours <= EPSILON) return;
      diagnostics.push({
        kind: "idle_window" as const,
        severity: "info" as const,
        resourceId: resource.id,
        roleId: resource.roleId ?? null,
        date: firstSlot,
        message: `${getResourceName(resource)} простаивает до первой задачи ${idleWorkingDays} раб. дн. (${formatWorkHours(idleHours)} ч доступной мощности).`,
      });
    });
  return diagnostics;
};

const buildOptimizationRecommendations = ({
  mode,
  budgetFeasible,
  deadlineFeasible,
  targetDate,
  scheduleFinish,
  deadlineDiagnostics,
  lockedAssignmentBlockers,
  budgetBlockedByLimit,
}: {
  mode: OptimizedPlanningMode;
  budgetFeasible: boolean;
  deadlineFeasible: boolean;
  targetDate: Date | null;
  scheduleFinish: string;
  deadlineDiagnostics: ScenarioDeadlineDiagnostics | null;
  lockedAssignmentBlockers: ScenarioOptimizationDiagnostic[];
  budgetBlockedByLimit: boolean;
}): ScenarioOptimizationRecommendation[] => {
  const recommendations: ScenarioOptimizationRecommendation[] = [];
  if (
    (!budgetFeasible && (mode === "cycle_budget" || mode === "budget_deadline")) ||
    (mode === "budget_deadline" && !deadlineFeasible && budgetBlockedByLimit)
  ) {
    recommendations.push({
      type: "increase_budget",
      message: budgetBlockedByLimit && deadlineFeasible === false
        ? "Увеличить бюджет цикла: текущий лимит сдвигает готовые задачи за дедлайн."
        : "Увеличить бюджет цикла или убрать плановые сервисные расходы, которые уже превышают лимит.",
    });
  }
  if (!deadlineFeasible && targetDate) {
    const deadlineDeltaDays = Math.max(
      0,
      Math.ceil((parseDateKey(scheduleFinish).getTime() - targetDate.getTime()) / (24 * 60 * 60 * 1000))
    );
    recommendations.push({
      type: "extend_deadline",
      deadlineDeltaDays,
      message: `Сдвинуть дедлайн минимум на ${deadlineDeltaDays} календ. дн. или усилить узкие роли.`,
    });
  }
  deadlineDiagnostics?.recommendations.forEach((recommendation) => {
    recommendations.push({
      type: "add_capacity",
      roleId: recommendation.roleId,
      additionalWeeklyHours: recommendation.additionalWeeklyHours,
      message: recommendation.message,
    });
  });
  lockedAssignmentBlockers.slice(0, 5).forEach((blocker) => {
    recommendations.push({
      type: "unlock_assignment",
      lineId: blocker.lineId,
      resourceId: blocker.resourceId,
      message: "Проверить закрепленное назначение: оно может блокировать более дешевую или раннюю раскладку.",
    });
  });
  return recommendations;
};

const calculateOptimizedPlanningSchedule = ({
  lines,
  startDate,
  catalog,
  reportingPeriods,
  serviceExpenses,
  constraint,
  inputHash,
  baseSchedule,
}: {
  lines: ScenarioLine[];
  startDate: Date;
  catalog: ScenarioCatalog;
  reportingPeriods: ReportingPeriod[];
  serviceExpenses: ServiceExpense[];
  constraint: ScenarioPlanningConstraint;
  inputHash: string;
  baseSchedule: ScenarioCalculatedSchedule;
}): ScenarioCalculatedSchedule => {
  const mode = constraint.mode as OptimizedPlanningMode;
  const budgetLimits = constraint.budgetLimits ?? [];
  const hasBudget =
    (mode === "cycle_budget" || mode === "budget_deadline") &&
    (isFinitePositive(constraint.cycleBudget) || budgetLimits.length > 0);
  const targetDate = mode === "deadline" || mode === "budget_deadline"
    ? parseDateValue(constraint.targetDeadline)
    : null;
  const context = buildScheduleContext(startDate, catalog);
  const budgetLimit = hasBudget && isFinitePositive(constraint.cycleBudget)
    ? constraint.cycleBudget
    : null;
  const activeBlockLimitPerResource = normalizeScenarioActiveBlockLimit(constraint.activeBlockLimitPerResource);
  const fixedCache = new Map<string, ReturnType<typeof calculateScenarioFixedCosts>>();
  const fixedCosts = (start: Date, end: Date) => {
    const key = `${formatDateKey(start)}:${formatDateKey(end)}`;
    if (!fixedCache.has(key)) fixedCache.set(key, calculateScenarioFixedCosts({ catalog,
      serviceExpenses: constraint.includeServices === false ? [] : serviceExpenses,
      startDate: start < startDate ? startDate : start, endDate: end }));
    return fixedCache.get(key)!;
  };
  let cycles = buildInitialCycles(reportingPeriods, startDate, budgetLimits);
  let ledgers = new Map<string, CycleLedger>();
  const { units, unitsByLineId } = buildBudgetTaskUnits(lines, catalog, constraint);
  const blockByUnitKey = new Map(units.map(unit => [getUnitKey(unit), unit.blockKey]));
  const dependencyKeys = buildUnitDependencyKeys(units, unitsByLineId);
  const remaining = new Map(units.map((unit) => [getUnitKey(unit), unit]));
  const unitFinishDates = new Map<string, Date>();
  const selectedResourceByUnitKey = new Map<string, string | null>();
  const resourceIdByEpicRoleKey = new Map<string, string | null>();
  const resourceStates = new Map<string, ResourceState>();
  const unitStartDates = new Map<string, Date>();
  const resourceHours = new Map<string, number>();
  const slots: ScenarioCalculatedSlot[] = [];
  const warnings = new Set<string>();
  const bottlenecks: ScenarioOptimizationDiagnostic[] = [];
  const autoAssignmentDiagnostics: ScenarioOptimizationDiagnostic[] = [];
  const lockedAssignmentBlockers: ScenarioOptimizationDiagnostic[] = [];

  if (units.length === 0) {
    return {
      calculatedAt: new Date().toISOString(),
      inputHash,
      slots: [],
      totalDurationDays: 0,
      totalCalendarDays: 0,
      forecastStart: formatDateKey(startDate),
      forecastFinish: formatDateKey(startDate),
      planningMode: mode,
      cycleBudgetDiagnostics: hasBudget ? [] : undefined,
      planningWarnings: ["Нет строк сценария для оптимизированного расчёта."],
      deadlineDiagnostics: targetDate
        ? {
            targetDate: formatDateKey(targetDate),
            feasible: true,
            forecastFinish: formatDateKey(startDate),
            recommendations: [],
            applyPatch: null,
            budgetDeltaPerWeek: 0,
          }
        : null,
      optimizationDiagnostics: {
        feasible: true,
        budgetFeasible: true,
        deadlineFeasible: true,
        forecastFinish: formatDateKey(startDate),
        targetDeadline: targetDate ? formatDateKey(targetDate) : null,
        bottlenecks: [],
        idleWindows: [],
        lockedAssignmentBlockers: [],
        recommendations: [],
      },
    };
  }

  let guard = 0;
  while (remaining.size > 0 && guard < units.length * 20) {
    guard += 1;
    const readyUnits = [...remaining.values()].filter((unit) => {
      const deps = dependencyKeys.get(getUnitKey(unit)) ?? new Set<string>();
      return [...deps].every((key) => unitFinishDates.has(key));
    });

    if (readyUnits.length === 0) {
      warnings.add("В сценарии найдена циклическая или неполная зависимость; часть задач запланирована по порядку строк.");
      const fallback = [...remaining.values()].sort((a, b) => {
        const aOrder = a.sequenceOrder ?? UNORDERED_SEQUENCE_ORDER;
        const bOrder = b.sequenceOrder ?? UNORDERED_SEQUENCE_ORDER;
        if (aOrder !== bOrder) return aOrder - bOrder;
        return a.lineOrder - b.lineOrder || a.unitIndex - b.unitIndex;
      })[0];
      if (!fallback) break;
      readyUnits.push(fallback);
    }

    const activeBlocksByResource = buildOptimizedActiveBlocksByResource(
      units,
      unitFinishDates,
      selectedResourceByUnitKey,
      resourceIdByEpicRoleKey
    );
    const activeAvailableResourceKeys = buildOptimizedActiveAvailableResourceKeys({
      readyUnits,
      catalog,
      startDate,
      context,
      unitsByLineId,
      unitFinishDates,
      unitStartDates,
      resourceStates,
      activeBlocksByResource,
      resourceIdByEpicRoleKey,
    });

    let selectedPlan: OptimizedCandidatePlan | null = null;
    let selectedScore: number[] | null = null;
      for (const unit of readyUnits) {
        for (const resourceId of getCandidateResourceIds(unit, catalog, resourceIdByEpicRoleKey)) {
          const earliestStart = calculateEarliestStartForUnit(unit, resourceId, startDate, unitsByLineId, unitFinishDates, context, unitStartDates);
          const closurePriority = getOptimizedClosurePriority({
            unit,
            resourceId,
            earliestStart,
            startDate,
            context,
            resourceStates,
            activeBlocksByResource,
            activeAvailableResourceKeys,
            activeBlockLimitPerResource,
          });
          if (closurePriority.blockedByWip) {
            continue;
          }
          const plan = simulateOptimizedCandidate({
            unit,
            resourceId,
            earliestStart,
            context,
            resourceStates,
            ledgers,
            cycles,
            budgetLimit,
            fixedCosts,
            catalog,
            canStartOnDate: date => {
              if (!unit.blockKey) return true;
              const blocks = new Set(activeBlocksByResource.get(resourceId ?? NO_RESOURCE_KEY));
              for (const slot of slots) {
                if (slot.resourceId !== resourceId || slot.totalHours <= 0 || slot.startDate > date || slot.endDate < date) continue;
                const block = blockByUnitKey.get(getScenarioUnitKey(slot.lineId, slot.unitIndex));
                if (block) blocks.add(block);
              }
              return blocks.has(unit.blockKey) || blocks.size < activeBlockLimitPerResource;
            },
          });
          const score = getCandidateScore(plan, mode, targetDate, resourceHours, catalog, closurePriority.priority);
          if (!selectedScore || compareScores(score, selectedScore) < 0) {
            selectedPlan = plan;
            selectedScore = score;
          }
        }
      }


    const plan = selectedPlan as OptimizedCandidatePlan | null;
    if (!plan) break;
    const resourceKey = plan.resourceId ?? NO_RESOURCE_KEY;
    remaining.delete(getUnitKey(plan.unit));
    unitFinishDates.set(getUnitKey(plan.unit), parseDateKey(plan.endDate));
    unitStartDates.set(getUnitKey(plan.unit), parseDateKey(plan.startDate));
    selectedResourceByUnitKey.set(getUnitKey(plan.unit), plan.resourceId);
    const epicRoleResourceKey = getEpicRoleResourceKey(plan.unit);
    if (epicRoleResourceKey && !resourceIdByEpicRoleKey.has(epicRoleResourceKey)) {
      resourceIdByEpicRoleKey.set(epicRoleResourceKey, plan.resourceId);
    }
    resourceStates.set(resourceKey, plan.resourceState);
    ledgers = plan.ledgers;
    cycles = plan.cycles;
    plan.warnings.forEach((warning) => warnings.add(warning));
    if (plan.budgetBlocked) {
      bottlenecks.push({
        kind: "budget_limit",
        severity: "info",
        lineId: plan.unit.lineId,
        resourceId: plan.resourceId,
        roleId: plan.unit.roleId,
        date: plan.startDate,
        message: "Задача была сдвинута из-за исчерпания бюджета цикла.",
      });
    }
    if (!plan.resourceId) {
      bottlenecks.push({
        kind: "unassigned",
        severity: "warning",
        lineId: plan.unit.lineId,
        roleId: plan.unit.roleId,
        message: "Для строки не найден активный исполнитель подходящей роли.",
      });
    }
    if (!plan.unit.explicitResourceId && plan.resourceId) {
      const resource = catalog.resources.find((item) => item.id === plan.resourceId) ?? null;
      autoAssignmentDiagnostics.push({
        kind: "auto_assignment",
        severity: "info",
        lineId: plan.unit.lineId,
        resourceId: plan.resourceId,
        roleId: plan.unit.roleId,
        date: plan.startDate,
        message: `Строка без исполнителя назначена автоматически: ${getResourceName(resource)}.`,
      });
    }
    if (plan.unit.explicitResourceId && targetDate && plan.finishDate.getTime() > targetDate.getTime()) {
      const resource = catalog.resources.find((item) => item.id === plan.resourceId) ?? null;
      lockedAssignmentBlockers.push({
        kind: "locked_assignment",
        severity: "blocking",
        lineId: plan.unit.lineId,
        resourceId: plan.resourceId,
        roleId: plan.unit.roleId,
        date: plan.endDate,
        message: `Закрепленное назначение ${getResourceName(resource)} финиширует позже дедлайна.`,
      });
    }
    if (plan.resourceId) {
      resourceHours.set(plan.resourceId, (resourceHours.get(plan.resourceId) ?? 0) + plan.unit.totalHours);
    }
    slots.push({
      lineId: plan.unit.lineId,
      unitIndex: plan.unit.unitIndex,
      resourceId: plan.resourceId,
      startDate: plan.startDate,
      endDate: plan.endDate,
      hoursPerDay: plan.hoursPerDay,
      totalHours: plan.unit.totalHours,
    });
  }

  const scheduleSummary = summarizeScenarioSchedule({ startDate, slots });
  if (hasBudget) {
    ensureCycleForDate(parseDateKey(scheduleSummary.forecastFinish), cycles, ledgers, budgetLimit, fixedCosts);
    cycles.forEach(cycle => {
      if (cycle.endDate >= startDate && formatDateKey(cycle.startDate) <= scheduleSummary.forecastFinish) {
        ensureCycleForDate(cycle.startDate < startDate ? startDate : cycle.startDate, cycles, ledgers, budgetLimit, fixedCosts);
      }
    });
  }
  const cycleBudgetDiagnostics = hasBudget ? buildCycleBudgetDiagnostics(ledgers) : undefined;
  const budgetFeasible = !hasBudget || (cycleBudgetDiagnostics ?? []).every((cycle) => cycle.remainingBudget >= -EPSILON);
  const deadlineFeasible = !targetDate || parseDateKey(scheduleSummary.forecastFinish).getTime() <= targetDate.getTime();
  const deadlineDiagnostics = targetDate
    ? deadlineFeasible
      ? {
          targetDate: formatDateKey(targetDate),
          feasible: true,
          forecastFinish: scheduleSummary.forecastFinish,
          recommendations: [],
          applyPatch: null,
          budgetDeltaPerWeek: 0,
        }
      : calculateDeadlineDiagnostics({
          lines,
          startDate,
          catalog,
          targetDate,
          baseSchedule: {
            ...baseSchedule,
            forecastFinish: scheduleSummary.forecastFinish,
            slots,
            totalDurationDays: scheduleSummary.totalDurationDays,
            totalCalendarDays: scheduleSummary.totalCalendarDays,
            forecastStart: scheduleSummary.forecastStart,
          },
        })
    : null;
  if (targetDate && !deadlineFeasible) {
    bottlenecks.push({
      kind: "deadline_limit",
      severity: "blocking",
      date: scheduleSummary.forecastFinish,
      message: `Оптимизированный финиш ${scheduleSummary.forecastFinish} позже дедлайна ${formatDateKey(targetDate)}.`,
    });
  }
  const idleWindows = buildIdleWindowDiagnostics(slots, startDate, catalog, context);
  const recommendations = buildOptimizationRecommendations({
    mode,
    budgetFeasible,
    deadlineFeasible,
    targetDate,
    scheduleFinish: scheduleSummary.forecastFinish,
    deadlineDiagnostics,
    lockedAssignmentBlockers,
    budgetBlockedByLimit: bottlenecks.some((item) => item.kind === "budget_limit"),
  });
  const optimizationDiagnostics: ScenarioOptimizationDiagnostics = {
    feasible: budgetFeasible && deadlineFeasible,
    budgetFeasible,
    deadlineFeasible,
    forecastFinish: scheduleSummary.forecastFinish,
    targetDeadline: targetDate ? formatDateKey(targetDate) : null,
    bottlenecks: [...bottlenecks, ...autoAssignmentDiagnostics].slice(0, 200),
    idleWindows: idleWindows.slice(0, 100),
    lockedAssignmentBlockers: lockedAssignmentBlockers.slice(0, 100),
    recommendations,
  };

  return {
    calculatedAt: new Date().toISOString(),
    inputHash,
    slots,
    totalDurationDays: scheduleSummary.totalDurationDays,
    totalCalendarDays: scheduleSummary.totalCalendarDays,
    forecastStart: scheduleSummary.forecastStart,
    forecastFinish: scheduleSummary.forecastFinish,
    unfixableErrors: baseSchedule.unfixableErrors,
    planningMode: mode,
    cycleBudgetDiagnostics,
    planningWarnings: warnings.size > 0 ? [...warnings] : undefined,
    deadlineDiagnostics,
    optimizationDiagnostics,
  };
};

const getLineRoleId = (
  line: ScenarioLine,
  taskTypesById: Map<string, TaskType>,
  resourcesById: Map<string, Resource>
): string | null => {
  const explicitResourceId = line.assignments?.[0]?.resourceId ?? null;
  const explicitRoleId = explicitResourceId ? resourcesById.get(explicitResourceId)?.roleId ?? null : null;
  if (explicitRoleId) return explicitRoleId;
  if (line.roleId) return line.roleId;
  return taskTypesById.get(line.taskTypeId)?.preferredRoleIds?.[0] ?? null;
};

const getRoleName = (roleId: string, rolesById: Map<string, Role>): string =>
  rolesById.get(roleId)?.name ?? "Роль без названия";

const getMedianRoleRate = (roleId: string, resources: Resource[]): number => {
  const rates = resources
    .filter((resource) => resource.roleId === roleId && resource.hourlyRate > 0)
    .map((resource) => resource.hourlyRate)
    .sort((a, b) => a - b);
  if (rates.length === 0) return 0;
  return rates[Math.floor(rates.length / 2)];
};

const roundHours = (hours: number): number => Math.ceil(hours / 5) * 5;

const calculateDeadlineDiagnostics = ({
  lines,
  startDate,
  catalog,
  targetDate,
  baseSchedule,
}: {
  lines: ScenarioLine[];
  startDate: Date;
  catalog: ScenarioCatalog;
  targetDate: Date | null;
  baseSchedule: ScenarioCalculatedSchedule;
}): ScenarioDeadlineDiagnostics | null => {
  if (!targetDate) return null;

  const targetKey = formatDateKey(targetDate);
  const currentFinish = parseDateKey(baseSchedule.forecastFinish);
  if (currentFinish.getTime() <= targetDate.getTime()) {
    return {
      targetDate: targetKey,
      feasible: true,
      forecastFinish: baseSchedule.forecastFinish,
      recommendations: [],
      applyPatch: null,
      budgetDeltaPerWeek: 0,
    };
  }

  const taskTypesById = new Map(catalog.taskTypes.map((taskType) => [taskType.id, taskType]));
  const resourcesById = new Map(catalog.resources.map((resource) => [resource.id, resource]));
  const rolesById = new Map(catalog.roles.map((role) => [role.id, role]));
  const roleHours = new Map<string, number>();

  lines.forEach((line) => {
    const roleId = getLineRoleId(line, taskTypesById, resourcesById);
    if (!roleId) return;
    const taskType = taskTypesById.get(line.taskTypeId) ?? null;
    const norm = taskType ? catalog.workNorms.find((item) => item.taskTypeId === taskType.id) ?? null : null;
    const hours = getScenarioLineTotalHours(line, norm, catalog.workNorms);
    roleHours.set(roleId, (roleHours.get(roleId) ?? 0) + hours);
  });

  const windowWeeks = Math.max(getCalendarDaySpanInclusive(startDate, targetDate) / 7, 1 / 7);
  const recommendations: ScenarioDeadlineRecommendation[] = [];

  roleHours.forEach((hours, roleId) => {
    const currentWeeklyCapacityHours = catalog.resources
      .filter((resource) => resource.roleId === roleId && resource.isActive !== false)
      .reduce(
        (sum, resource) =>
          sum + getEffectiveLoadForDate(resource.id, startDate, catalog.resourceLoads, catalog.resources),
        0
      );
    const requiredWeeklyCapacityHours = hours / windowWeeks;
    const shortage = requiredWeeklyCapacityHours - currentWeeklyCapacityHours;
    if (shortage <= EPSILON) return;
    const additionalWeeklyHours = roundHours(shortage);
    const roleName = getRoleName(roleId, rolesById);
    recommendations.push({
      roleId,
      roleName,
      additionalWeeklyHours,
      currentWeeklyCapacityHours,
      requiredWeeklyCapacityHours,
      message: `Добавить роль ${roleName} на ${formatWorkHours(additionalWeeklyHours)} ч/нед.`,
    });
  });

  if (recommendations.length === 0) {
    return {
      targetDate: targetKey,
      feasible: false,
      forecastFinish: baseSchedule.forecastFinish,
      recommendations: [],
      applyPatch: null,
      budgetDeltaPerWeek: 0,
      blockingReason: "Срок ограничен зависимостями или неделимыми строками: добавление часов роли не снимет блокировку без дробления работ или изменения зависимостей.",
    };
  }

  const virtualResources: Resource[] = [];
  const virtualLoads: ResourceLoadEntry[] = [];
  const virtualRates: ResourceRateEntry[] = [];
  const virtualCalendars: ResourceCalendar[] = [];
  let budgetDeltaPerWeek = 0;

  recommendations.forEach((recommendation) => {
    const role = rolesById.get(recommendation.roleId) ?? null;
    const resourceId = `scenario-deadline-${recommendation.roleId}`;
    const rate = getMedianRoleRate(recommendation.roleId, catalog.resources);
    budgetDeltaPerWeek += recommendation.additionalWeeklyHours * rate;
    virtualResources.push({
      id: resourceId,
      firstName: "Deadline",
      lastName: recommendation.roleName,
      roleId: recommendation.roleId,
      color: role?.color ?? DEFAULT_ROLE_COLOR,
      maxUnits: recommendation.additionalWeeklyHours,
      hourlyRate: rate,
      isActive: true,
    });
    virtualLoads.push({
      id: `${resourceId}-load`,
      resourceId,
      effectiveDate: normalizeDate(startDate),
      maxUnits: recommendation.additionalWeeklyHours,
    });
    virtualRates.push({
      id: `${resourceId}-rate`,
      resourceId,
      effectiveDate: normalizeDate(startDate),
      hourlyRate: rate,
    });
    virtualCalendars.push({
      resourceId,
      workingDays: DEFAULT_WORKING_DAYS,
      workingHoursPerDay: recommendation.additionalWeeklyHours / DEFAULT_WORKING_DAYS.length,
      exceptions: [],
    });
  });

  const virtualCatalog: ScenarioCatalog = {
    ...catalog,
    resources: [...catalog.resources, ...virtualResources],
    resourceLoads: [...catalog.resourceLoads, ...virtualLoads],
    resourceRates: [...catalog.resourceRates, ...virtualRates],
    resourceCalendars: [...catalog.resourceCalendars, ...virtualCalendars],
  };
  const lineAssignments = buildDeadlineLineAssignments(lines, virtualCatalog);
  const virtualLines = lines.map((line) => {
    const resourceId = lineAssignments.get(line.id);
    return resourceId ? { ...line, assignments: [{ resourceId }] } : line;
  });
  const virtualSchedule = calculateResourceBasedSchedule(virtualLines, buildScheduleContext(startDate, virtualCatalog));
  const feasible = parseDateKey(virtualSchedule.forecastFinish).getTime() <= targetDate.getTime();

  return {
    targetDate: targetKey,
    feasible,
    forecastFinish: virtualSchedule.forecastFinish,
    recommendations,
    applyPatch: {
      resources: virtualResources,
      resourceRates: virtualRates,
      resourceLoads: virtualLoads,
      resourceCalendars: virtualCalendars,
      lineAssignments: [...lineAssignments.entries()].map(([lineId, resourceId]) => ({ lineId, resourceId })),
    },
    budgetDeltaPerWeek,
    blockingReason: feasible
      ? undefined
      : "Даже с виртуальным усилением срок не достигается: вероятна serial-chain блокировка, дробление строк или изменение зависимостей даст больший эффект, чем добавление часов.",
  };
};

const buildDeadlineLineAssignments = (
  lines: ScenarioLine[],
  catalog: ScenarioCatalog
): Map<string, string> => {
  const taskTypesById = new Map(catalog.taskTypes.map((taskType) => [taskType.id, taskType]));
  const resourcesById = new Map(catalog.resources.map((resource) => [resource.id, resource]));
  const resourcesByRole = new Map<string, Resource[]>();
  catalog.resources
    .filter((resource) => resource.roleId && resource.isActive !== false)
    .forEach((resource) => {
      const roleId = resource.roleId;
      if (!roleId) return;
      resourcesByRole.set(roleId, [...(resourcesByRole.get(roleId) ?? []), resource]);
    });

  const loadByResourceId = new Map<string, number>();
  const assignments = new Map<string, string>();

  lines.forEach((line) => {
    const roleId = getLineRoleId(line, taskTypesById, resourcesById);
    if (!roleId) {
      const explicitResourceId = line.assignments?.[0]?.resourceId ?? null;
      if (explicitResourceId) assignments.set(line.id, explicitResourceId);
      return;
    }
    const pool = resourcesByRole.get(roleId) ?? [];
    if (pool.length === 0) return;
    const selected = pool
      .slice()
      .sort((a, b) => {
        const aCapacity = Math.max(a.maxUnits || DEFAULT_WEEKLY_HOURS, EPSILON);
        const bCapacity = Math.max(b.maxUnits || DEFAULT_WEEKLY_HOURS, EPSILON);
        const aUtilization = (loadByResourceId.get(a.id) ?? 0) / aCapacity;
        const bUtilization = (loadByResourceId.get(b.id) ?? 0) / bCapacity;
        if (Math.abs(aUtilization - bUtilization) > EPSILON) {
          return aUtilization - bUtilization;
        }
        return bCapacity - aCapacity;
      })[0];
    assignments.set(line.id, selected.id);
    const taskType = taskTypesById.get(line.taskTypeId) ?? null;
    const norm = taskType ? catalog.workNorms.find((item) => item.taskTypeId === taskType.id) ?? null : null;
    const lineHours = getScenarioLineTotalHours(line, norm, catalog.workNorms);
    loadByResourceId.set(selected.id, (loadByResourceId.get(selected.id) ?? 0) + lineHours);
  });

  return assignments;
};
