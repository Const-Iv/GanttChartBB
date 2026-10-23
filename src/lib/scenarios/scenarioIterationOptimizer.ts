import { buildScenarioUnitDependencies, getScenarioDependencyEarliestStart, isScenarioDependencySatisfied,
  type ScenarioUnitDependency } from "./dependencyPolicy";
import { PLANNING_COMPACTION_PASSES_PER_CANDIDATE } from "@/lib/planning-optimization/limits";
import { toReportingCalendarDate } from "@/lib/reportingCalendar";
import { getEffectiveRateForDate } from "@/lib/scenarios/catalogSync";
import { resolveResourceCalendarForDate } from "@/lib/resources/resourceCalendar";
import { calculateScenarioCosts, calculateScenarioFixedCosts } from "./costs";
import { getScenarioLineUnits } from "@/lib/scenarios/lineMath";
import { normalizeScenarioPlanningConstraint, type ScenarioPlanningContext } from "@/lib/scenarios/planningConstraints";
import { summarizeScenarioSchedule } from "@/lib/scenarios/scheduleSummary";
import workHours from "../../../backend/src/lib/taskWorkEstimate";
import {
  buildScenarioUnitOrderPlan,
  getScenarioUnitKey,
  normalizeScenarioActiveBlockLimit,
} from "@/lib/scenarios/scenarioSchedulingOrder";
import {
  addProjectCalendarDays,
  formatProjectDateKey,
  getProjectCalendarDayOfWeek,
  normalizeProjectDate,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";
import type {
  ScenarioBudgetLimit,
  ScenarioCalculatedSchedule,
  ScenarioCalculatedSlot,
  ScenarioCalculationIteration,
  ScenarioCalculationIterationChange,
  ScenarioCatalog,
  ScenarioCycleBudgetDiagnostic,
  ScenarioLine,
  ServiceExpense,
} from "@/lib/types";

const EPSILON = 0.001;
const SYNTHETIC_CYCLE_DAYS = 28;
const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];
const DEFAULT_WEEKLY_HOURS = 40;
const NO_RESOURCE_KEY = "__no_resource__";

type BudgetCycle = {
  id: string;
  label: string;
  startDate: Date;
  endDate: Date;
  isSynthetic: boolean;
  budgetLimit: number | null;
};

type BudgetLedger = {
  cycle: BudgetCycle;
  budgetLimit: number;
  serviceCost: number;
  laborCost: number;
};

type BudgetState = {
  budgetLimit: number | null;
  fixedCosts: (startDate: Date, endDate: Date) => ReturnType<typeof calculateScenarioFixedCosts>;
  cycles: BudgetCycle[];
  ledgers: Map<string, BudgetLedger>;
};

type UnitDependencyMap = Map<string, ScenarioUnitDependency[]>;

type SlotBlockMetadata = {
  blockKey: string | null;
};

type OptimizationContext = {
  lines: ScenarioLine[];
  startDate: Date;
  catalog: ScenarioCatalog;
  planningContext: ScenarioPlanningContext;
  unfixableErrorCount: number;
  dependencyKeysByUnitKey: UnitDependencyMap;
  blockMetadataByUnitKey: Map<string, SlotBlockMetadata>;
};

type OptimizationResult = {
  schedule: ScenarioCalculatedSchedule;
  iterations: ScenarioCalculationIteration[];
};

const normalizeDate = (date: Date): Date =>
  normalizeProjectDate(date) ?? new Date(Number.NaN);

const normalizeReportingBoundary = (value: Date): Date =>
  toReportingCalendarDate(value) ?? normalizeDate(new Date(value));

const addDays = (date: Date, days: number): Date =>
  addProjectCalendarDays(date, days) ?? new Date(Number.NaN);

const formatDateKey = formatProjectDateKey;
const parseDateKey = parseProjectDateKey;

const getSlotKey = (slot: Pick<ScenarioCalculatedSlot, "lineId" | "unitIndex">): string =>
  getScenarioUnitKey(slot.lineId, slot.unitIndex);

const getResourceKey = (resourceId: string | null): string => resourceId ?? NO_RESOURCE_KEY;

const getDayReduction = (previousFinish: string, nextFinish: string): number => {
  const previousTime = parseDateKey(previousFinish).getTime();
  const nextTime = parseDateKey(nextFinish).getTime();
  return Math.max(0, Math.ceil((previousTime - nextTime) / (24 * 60 * 60 * 1000)));
};

const getResourceName = (resourceId: string | null, catalog: ScenarioCatalog): string => {
  if (!resourceId) return "Без исполнителя";
  const resource = catalog.resources.find((item) => item.id === resourceId) ?? null;
  if (!resource) return resourceId;
  const fullName = `${resource.firstName ?? ""} ${resource.lastName ?? ""}`.trim();
  return fullName || resource.nickname || resource.id;
};

const getTaskTitle = (lineId: string, lines: ScenarioLine[], catalog: ScenarioCatalog): string => {
  const line = lines.find((item) => item.id === lineId) ?? null;
  if (!line) return lineId;
  if (line.title?.trim()) return line.title.trim();
  const taskType = catalog.taskTypes.find((item) => item.id === line.taskTypeId) ?? null;
  return taskType?.name ?? lineId;
};

const getResourceCalendarForDate = (
  resourceId: string | null,
  date: Date,
  catalog: ScenarioCatalog
): { workingDays: number[]; workingHoursPerDay: number; exceptions: Array<{ startDate: Date; endDate: Date }> } => {
  if (!resourceId) {
    return {
      workingDays: DEFAULT_WORKING_DAYS,
      workingHoursPerDay: DEFAULT_WEEKLY_HOURS / DEFAULT_WORKING_DAYS.length,
      exceptions: [],
    };
  }

  const calendar = resolveResourceCalendarForDate(resourceId, date, {
    resourceCalendars: catalog.resourceCalendars,
    resources: catalog.resources,
    resourceLoads: catalog.resourceLoads,
    administrativeWorkloadNorms: catalog.administrativeWorkloadNorms ?? [],
  });
  return {
    workingDays: calendar.workingDays,
    workingHoursPerDay: calendar.workingHoursPerDay,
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
): boolean => {
  const dayOfWeek = getProjectCalendarDayOfWeek(date);
  return dayOfWeek !== null &&
    calendar.workingDays.includes(dayOfWeek) &&
    !calendar.exceptions.some((exception) => isDateInRange(date, exception.startDate, exception.endDate));
};

const getNextWorkingDay = (
  date: Date,
  resourceId: string | null,
  catalog: ScenarioCatalog
): Date => {
  let current = normalizeDate(date);
  for (let guard = 0; guard < 370; guard += 1) {
    const calendar = getResourceCalendarForDate(resourceId, current, catalog);
    if (isWorkingDate(current, calendar)) return current;
    current = addDays(current, 1);
  }
  return current;
};

const buildBlockMetadataByUnitKey = (lines: ScenarioLine[]): Map<string, SlotBlockMetadata> => {
  const unitCountByLineId = new Map<string, number>();
  lines.forEach((line) => {
    unitCountByLineId.set(line.id, Math.max(0, Math.round(getScenarioLineUnits(line))));
  });
  const orderPlan = buildScenarioUnitOrderPlan(lines, (line) => unitCountByLineId.get(line.id) ?? 0);
  const result = new Map<string, SlotBlockMetadata>();
  orderPlan.metadataByUnitKey.forEach((metadata, unitKey) => {
    result.set(unitKey, { blockKey: metadata.blockKey });
  });
  return result;
};

const budgetCycleFromLimit = (limit: ScenarioBudgetLimit): BudgetCycle | null => {
  const startDate = parseDateKey(limit.startDate);
  const endDate = parseDateKey(limit.endDate);
  if (endDate.getTime() < startDate.getTime()) return null;
  return {
    id: limit.id,
    label: limit.label,
    startDate,
    endDate,
    isSynthetic: false,
    budgetLimit: limit.budget,
  };
};

const buildInitialCycles = (planningContext: ScenarioPlanningContext, startDate: Date): BudgetCycle[] => {
  const constraint = normalizeScenarioPlanningConstraint(planningContext.planningConstraint);
  const budgetLimitCycles = (constraint.budgetLimits ?? [])
    .map(budgetCycleFromLimit)
    .filter((cycle): cycle is BudgetCycle => cycle !== null)
    .sort((left, right) => left.startDate.getTime() - right.startDate.getTime());
  const cycles = (budgetLimitCycles.length > 0 ? budgetLimitCycles : planningContext.reportingPeriods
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
    .sort((left, right) => left.startDate.getTime() - right.startDate.getTime()));

  if (cycles.length === 0) {
    const start = normalizeDate(startDate);
    return [
      {
        id: "synthetic-cycle-1",
        label: "Цикл 1",
        startDate: start,
        endDate: addDays(start, SYNTHETIC_CYCLE_DAYS - 1),
        isSynthetic: true,
        budgetLimit: null,
      },
    ];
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

const ensureCycleForDate = (state: BudgetState, date: Date): BudgetLedger | null => {
  const normalizedDate = normalizeDate(date);
  while (
    state.budgetLimit !== null &&
    normalizedDate.getTime() > state.cycles[state.cycles.length - 1].endDate.getTime()
  ) {
    const previous = state.cycles[state.cycles.length - 1];
    const start = addDays(previous.endDate, 1);
    const syntheticIndex = state.cycles.length + 1;
    state.cycles.push({
      id: `synthetic-cycle-${syntheticIndex}`,
      label: `Цикл ${syntheticIndex}`,
      startDate: start,
      endDate: addDays(start, SYNTHETIC_CYCLE_DAYS - 1),
      isSynthetic: true,
      budgetLimit: null,
    });
  }

  const cycle = state.cycles.find(
    (item) =>
      normalizedDate.getTime() >= item.startDate.getTime() &&
      normalizedDate.getTime() <= item.endDate.getTime()
  );
  if (!cycle) return null;

  const existing = state.ledgers.get(cycle.id);
  if (existing) return existing;

  const budgetLimit = cycle.budgetLimit ?? state.budgetLimit;
  if (budgetLimit === null) return null;
  const fixed = state.fixedCosts(cycle.startDate, cycle.endDate);
  const ledger = {
    cycle,
    budgetLimit,
    serviceCost: fixed.serviceCost,
    laborCost: fixed.totalCost === null ? Number.POSITIVE_INFINITY : fixed.laborCost,
  };
  state.ledgers.set(cycle.id, ledger);
  return ledger;
};

const createBudgetState = (
  planningContext: ScenarioPlanningContext,
  startDate: Date,
  slots: ScenarioCalculatedSlot[],
  catalog: ScenarioCatalog
): BudgetState | null => {
  const constraint = normalizeScenarioPlanningConstraint(planningContext.planningConstraint);
  const budgetLimits = constraint.budgetLimits ?? [];
  const hasBudget =
    (constraint.mode === "cycle_budget" || constraint.mode === "budget_deadline") &&
    (
      (typeof constraint.cycleBudget === "number" &&
        Number.isFinite(constraint.cycleBudget) &&
        constraint.cycleBudget > 0) ||
      budgetLimits.length > 0
    );
  if (!hasBudget) return null;

  const state: BudgetState = {
    budgetLimit:
      typeof constraint.cycleBudget === "number" &&
      Number.isFinite(constraint.cycleBudget) &&
      constraint.cycleBudget > 0
        ? constraint.cycleBudget
        : null,
    fixedCosts: (start, end) => calculateScenarioFixedCosts({ catalog,
      serviceExpenses: constraint.includeServices === false ? [] : planningContext.serviceExpenses,
      startDate: start < startDate ? startDate : start, endDate: end }),
    cycles: buildInitialCycles(planningContext, startDate),
    ledgers: new Map(),
  };

  slots.forEach((slot) => {
    if (!slot.resourceId) return;
    Object.entries(slot.hoursPerDay).forEach(([dateKey, hours]) => {
      const date = parseDateKey(dateKey);
      const rate = getEffectiveRateForDate(slot.resourceId ?? "", date, catalog.resourceRates, catalog.resources);
      const ledger = ensureCycleForDate(state, date);
      if (ledger) ledger.laborCost += Number(hours) * rate;
    });
  });

  const finish = slots.reduce((date, slot) => slot.endDate > date ? slot.endDate : date, formatDateKey(startDate));
  ensureCycleForDate(state, parseDateKey(finish));
  state.cycles.forEach(cycle => {
    if (cycle.endDate >= startDate && formatDateKey(cycle.startDate) <= finish) {
      ensureCycleForDate(state, cycle.startDate < startDate ? startDate : cycle.startDate);
    }
  });

  return state;
};

const buildCycleBudgetDiagnostics = (state: BudgetState | null): ScenarioCycleBudgetDiagnostic[] | undefined => {
  if (!state) return undefined;
  return [...state.ledgers.values()]
    .sort((left, right) => left.cycle.startDate.getTime() - right.cycle.startDate.getTime())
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
};

const cloneBudgetState = (state: BudgetState | null): BudgetState | null => {
  if (!state) return null;
  return {
    budgetLimit: state.budgetLimit,
    fixedCosts: state.fixedCosts,
    cycles: state.cycles.map((cycle) => ({ ...cycle })),
    ledgers: new Map(
      [...state.ledgers.entries()].map(([key, ledger]) => [
        key,
        {
          ...ledger,
          cycle: { ...ledger.cycle },
        },
      ])
    ),
  };
};

const buildDailyResourceUsage = (
  slots: ScenarioCalculatedSlot[],
  resourceId: string | null
): Map<string, number> => {
  const usage = new Map<string, number>();
  const resourceKey = getResourceKey(resourceId);
  slots.forEach((slot) => {
    if (getResourceKey(slot.resourceId) !== resourceKey) return;
    Object.entries(slot.hoursPerDay).forEach(([dateKey, hours]) => {
      usage.set(dateKey, (usage.get(dateKey) ?? 0) + Number(hours));
    });
  });
  return usage;
};

const calculateEarliestStartForSlot = (
  slot: ScenarioCalculatedSlot,
  slotsByUnitKey: Map<string, ScenarioCalculatedSlot>,
  dependencyKeysByUnitKey: UnitDependencyMap,
  startDate: Date,
  catalog: ScenarioCatalog,
  earliestStartDate?: string | null,
): Date => {
  let earliest = normalizeDate(startDate);
  if (earliestStartDate && parseDateKey(earliestStartDate) > earliest) earliest = parseDateKey(earliestStartDate);
  const dependencyKeys = dependencyKeysByUnitKey.get(getSlotKey(slot)) ?? [];
  dependencyKeys.forEach((edge) => {
    const dependencySlot = slotsByUnitKey.get(edge.key);
    if (!dependencySlot) return;
    const requiredStart = getScenarioDependencyEarliestStart(edge, dependencySlot, slot.totalHours, date => {
      const calendar = getResourceCalendarForDate(slot.resourceId, date, catalog);
      return isWorkingDate(date, calendar) ? calendar.workingHoursPerDay : 0;
    });
    if (requiredStart.getTime() > earliest.getTime()) {
      earliest = requiredStart;
    }
  });
  return getNextWorkingDay(earliest, slot.resourceId, catalog);
};

const buildCompactedSlot = (
  slot: ScenarioCalculatedSlot,
  earliestStart: Date,
  otherSlots: ScenarioCalculatedSlot[],
  startDate: Date,
  catalog: ScenarioCatalog,
  planningContext: ScenarioPlanningContext
): ScenarioCalculatedSlot | null => {
  const dailyUsage = buildDailyResourceUsage(otherSlots, slot.resourceId);
  const budgetState = createBudgetState(planningContext, startDate, otherSlots, catalog);
  const candidateBudgetState = cloneBudgetState(budgetState);
  const hoursPerDay: Record<string, number> = {};
  let remainingHours = slot.totalHours;
  let current = getNextWorkingDay(earliestStart, slot.resourceId, catalog);

  for (let guard = 0; remainingHours > 0 && guard < 4000; guard += 1) {
    const calendar = getResourceCalendarForDate(slot.resourceId, current, catalog);
    if (!isWorkingDate(current, calendar) || calendar.workingHoursPerDay <= 0) {
      current = getNextWorkingDay(addDays(current, 1), slot.resourceId, catalog);
      continue;
    }

    const dateKey = formatDateKey(current);
    const usedHours = dailyUsage.get(dateKey) ?? 0;
    let availableHours = Math.max(0, calendar.workingHoursPerDay - usedHours);
    if (availableHours <= 0) {
      current = getNextWorkingDay(addDays(current, 1), slot.resourceId, catalog);
      continue;
    }

    if (candidateBudgetState && slot.resourceId) {
      const rate = getEffectiveRateForDate(slot.resourceId, current, catalog.resourceRates, catalog.resources);
      if (rate > EPSILON) {
        const ledger = ensureCycleForDate(candidateBudgetState, current);
        if (ledger) {
          const remainingBudget = ledger.budgetLimit - ledger.serviceCost - ledger.laborCost;
          availableHours = Math.min(availableHours, Math.max(0, remainingBudget / rate));
          if (availableHours <= 0) {
            current = getNextWorkingDay(addDays(ledger.cycle.endDate, 1), slot.resourceId, catalog);
            continue;
          }
        }
      }
    }

    const assignedHours = Math.min(remainingHours, availableHours);
    hoursPerDay[dateKey] = (hoursPerDay[dateKey] ?? 0) + assignedHours;
    dailyUsage.set(dateKey, usedHours + assignedHours);
    if (candidateBudgetState && slot.resourceId) {
      const rate = getEffectiveRateForDate(slot.resourceId, current, catalog.resourceRates, catalog.resources);
      const ledger = ensureCycleForDate(candidateBudgetState, current);
      if (ledger) ledger.laborCost += assignedHours * rate;
    }
    remainingHours -= assignedHours;
    if (workHours.sameHours(slot.totalHours, slot.totalHours - remainingHours)) remainingHours = 0;
    if (remainingHours > 0) {
      current = getNextWorkingDay(addDays(current, 1), slot.resourceId, catalog);
    }
  }

  if (remainingHours > 0) return null;

  const dateKeys = Object.keys(hoursPerDay).sort();
  const startKey = dateKeys[0] ?? formatDateKey(earliestStart);
  const endKey = dateKeys[dateKeys.length - 1] ?? startKey;

  return {
    ...slot,
    startDate: startKey,
    endDate: endKey,
    hoursPerDay,
  };
};

const hasDependencyViolation = (
  slots: ScenarioCalculatedSlot[],
  dependencyKeysByUnitKey: UnitDependencyMap
): boolean => {
  const slotsByUnitKey = new Map(slots.map((slot) => [getSlotKey(slot), slot]));
  return slots.some((slot) => {
    const dependencyKeys = dependencyKeysByUnitKey.get(getSlotKey(slot)) ?? [];
    return dependencyKeys.some((edge) => {
      const dependencySlot = slotsByUnitKey.get(edge.key);
      if (!dependencySlot) return false;
      return !isScenarioDependencySatisfied(edge, dependencySlot, slot);
    });
  });
};

const hasResourceOverload = (slots: ScenarioCalculatedSlot[], catalog: ScenarioCatalog): boolean => {
  const usageByResourceDay = new Map<string, number>();
  slots.forEach((slot) => {
    Object.entries(slot.hoursPerDay).forEach(([dateKey, hours]) => {
      const key = `${getResourceKey(slot.resourceId)}::${dateKey}`;
      usageByResourceDay.set(key, (usageByResourceDay.get(key) ?? 0) + Number(hours));
    });
  });

  return [...usageByResourceDay.entries()].some(([key, hours]) => {
    const [resourceKey, dateKey] = key.split("::");
    const resourceId = resourceKey === NO_RESOURCE_KEY ? null : resourceKey;
    const calendar = getResourceCalendarForDate(resourceId, parseDateKey(dateKey), catalog);
    return hours > calendar.workingHoursPerDay + EPSILON;
  });
};

const hasBudgetViolation = (
  slots: ScenarioCalculatedSlot[],
  startDate: Date,
  catalog: ScenarioCatalog,
  planningContext: ScenarioPlanningContext
): boolean => {
  const diagnostics = buildCycleBudgetDiagnostics(createBudgetState(planningContext, startDate, slots, catalog));
  return (diagnostics ?? []).some((cycle) => cycle.remainingBudget < -EPSILON);
};

const hasWipViolation = (
  slots: ScenarioCalculatedSlot[],
  planningContext: ScenarioPlanningContext,
  blockMetadataByUnitKey: Map<string, SlotBlockMetadata>
): boolean => {
  const constraint = normalizeScenarioPlanningConstraint(planningContext.planningConstraint);
  const activeBlockLimit = normalizeScenarioActiveBlockLimit(constraint.activeBlockLimitPerResource);
  const intervalsByResourceBlock = new Map<string, { resourceKey: string; blockKey: string; start: Date; end: Date }>();

  slots.forEach((slot) => {
    const blockKey = blockMetadataByUnitKey.get(getSlotKey(slot))?.blockKey;
    if (!blockKey) return;
    const resourceKey = getResourceKey(slot.resourceId);
    const intervalKey = `${resourceKey}::${blockKey}`;
    const start = parseDateKey(slot.startDate);
    const end = parseDateKey(slot.endDate);
    const existing = intervalsByResourceBlock.get(intervalKey);
    if (!existing) {
      intervalsByResourceBlock.set(intervalKey, { resourceKey, blockKey, start, end });
      return;
    }
    if (start.getTime() < existing.start.getTime()) existing.start = start;
    if (end.getTime() > existing.end.getTime()) existing.end = end;
  });

  const intervals = [...intervalsByResourceBlock.values()];
  if (slots.length === 0) return false;
  const earliestSlotDate = slots.reduce((earliest, slot) => slot.startDate < earliest ? slot.startDate : earliest, slots[0].startDate);
  const summary = summarizeScenarioSchedule({ startDate: parseDateKey(earliestSlotDate), slots });
  let current = parseDateKey(summary.forecastStart);
  const finish = parseDateKey(summary.forecastFinish);
  for (let guard = 0; current.getTime() <= finish.getTime() && guard < 4000; guard += 1) {
    const activeCountByResource = new Map<string, number>();
    intervals.forEach((interval) => {
      if (current.getTime() < interval.start.getTime() || current.getTime() > interval.end.getTime()) return;
      activeCountByResource.set(interval.resourceKey, (activeCountByResource.get(interval.resourceKey) ?? 0) + 1);
    });
    if ([...activeCountByResource.values()].some((count) => count > activeBlockLimit)) return true;
    current = addDays(current, 1);
  }
  return false;
};

const isScheduleFeasible = (
  slots: ScenarioCalculatedSlot[],
  context: OptimizationContext
): boolean =>
  !hasDependencyViolation(slots, context.dependencyKeysByUnitKey) &&
  !hasResourceOverload(slots, context.catalog) &&
  !hasBudgetViolation(slots, context.startDate, context.catalog, context.planningContext) &&
  !hasWipViolation(slots, context.planningContext, context.blockMetadataByUnitKey);

export const isScenarioScheduleWithinFixedConstraints = (input: {
  schedule: ScenarioCalculatedSchedule; lines: ScenarioLine[]; startDate: Date;
  catalog: ScenarioCatalog; planningContext: ScenarioPlanningContext;
}): boolean => isScheduleFeasible(input.schedule.slots, {
  ...input, unfixableErrorCount: 0, dependencyKeysByUnitKey: buildScenarioUnitDependencies(input.lines),
  blockMetadataByUnitKey: buildBlockMetadataByUnitKey(input.lines),
});

const isSlotImproved = (candidate: ScenarioCalculatedSlot, current: ScenarioCalculatedSlot): boolean => {
  const candidateStart = parseDateKey(candidate.startDate).getTime();
  const currentStart = parseDateKey(current.startDate).getTime();
  const candidateEnd = parseDateKey(candidate.endDate).getTime();
  const currentEnd = parseDateKey(current.endDate).getTime();
  return candidateEnd <= currentEnd && (candidateStart < currentStart || candidateEnd < currentEnd);
};

const rebuildSchedule = (
  schedule: ScenarioCalculatedSchedule,
  slots: ScenarioCalculatedSlot[],
  startDate: Date,
  catalog: ScenarioCatalog,
  planningContext: ScenarioPlanningContext
): ScenarioCalculatedSchedule => {
  const summary = summarizeScenarioSchedule({ startDate, slots });
  const budgetDiagnostics = buildCycleBudgetDiagnostics(createBudgetState(planningContext, startDate, slots, catalog));
  const budgetFeasible = (budgetDiagnostics ?? []).every((cycle) => cycle.remainingBudget >= -EPSILON);
  const targetDeadline =
    schedule.optimizationDiagnostics?.targetDeadline ??
    normalizeScenarioPlanningConstraint(planningContext.planningConstraint).targetDeadline ??
    null;
  const deadlineFeasible =
    !targetDeadline || parseDateKey(summary.forecastFinish).getTime() <= parseDateKey(targetDeadline).getTime();

  return {
    ...schedule,
    slots,
    totalDurationDays: summary.totalDurationDays,
    totalCalendarDays: summary.totalCalendarDays,
    forecastStart: summary.forecastStart,
    forecastFinish: summary.forecastFinish,
    cycleBudgetDiagnostics: budgetDiagnostics ?? schedule.cycleBudgetDiagnostics,
    deadlineDiagnostics: targetDeadline
      ? {
          ...(schedule.deadlineDiagnostics ?? {
            recommendations: [],
            applyPatch: null,
            budgetDeltaPerWeek: 0,
          }),
          targetDate: targetDeadline,
          feasible: deadlineFeasible,
          forecastFinish: summary.forecastFinish,
          recommendations: deadlineFeasible ? [] : schedule.deadlineDiagnostics?.recommendations ?? [],
          applyPatch: deadlineFeasible ? null : schedule.deadlineDiagnostics?.applyPatch ?? null,
          budgetDeltaPerWeek: deadlineFeasible ? 0 : schedule.deadlineDiagnostics?.budgetDeltaPerWeek ?? 0,
        }
      : null,
    optimizationDiagnostics: schedule.optimizationDiagnostics
      ? {
          ...schedule.optimizationDiagnostics,
          feasible: budgetFeasible && deadlineFeasible,
          budgetFeasible,
          deadlineFeasible,
          forecastFinish: summary.forecastFinish,
          targetDeadline,
        }
      : schedule.optimizationDiagnostics,
  };
};

const buildIteration = (
  schedule: ScenarioCalculatedSchedule,
  planningContext: ScenarioPlanningContext | undefined,
  catalog: ScenarioCatalog,
  iteration: number,
  unfixableErrorCount: number,
  movedSlotCount: number,
  baselineForecastFinish: string,
  previousForecastFinish: string,
  changes: ScenarioCalculationIterationChange[]
): ScenarioCalculationIteration => {
  const constraint = planningContext?.planningConstraint
    ? normalizeScenarioPlanningConstraint(planningContext.planningConstraint)
    : null;
  return {
    iteration,
    activeBlockLimitPerResource: constraint
      ? normalizeScenarioActiveBlockLimit(constraint.activeBlockLimitPerResource)
      : null,
    forecastFinish: schedule.forecastFinish,
    totalDurationDays: schedule.totalDurationDays,
    totalCalendarDays: schedule.totalCalendarDays,
    estimatedCost: getScheduleEstimatedCost(schedule, catalog, planningContext?.serviceExpenses),
    feasible: schedule.optimizationDiagnostics?.feasible ?? unfixableErrorCount === 0,
    budgetFeasible: schedule.optimizationDiagnostics?.budgetFeasible ?? true,
    deadlineFeasible: schedule.optimizationDiagnostics?.deadlineFeasible ?? true,
    unfixableErrorCount,
    movedSlotCount,
    iterationReductionDays: getDayReduction(previousForecastFinish, schedule.forecastFinish),
    totalReductionDays: getDayReduction(baselineForecastFinish, schedule.forecastFinish),
    changes,
  };
};

export const getScheduleEstimatedCost = (
  schedule: ScenarioCalculatedSchedule,
  catalog: ScenarioCatalog,
  serviceExpenses: ServiceExpense[] = [],
): number => {
  return calculateScenarioCosts({ schedule, catalog, serviceExpenses }).totalCost ?? Number.POSITIVE_INFINITY;
};

export const optimizeScenarioScheduleWithinFixedConstraints = ({
  schedule,
  lines,
  startDate,
  catalog,
  planningContext,
  unfixableErrorCount,
}: {
  schedule: ScenarioCalculatedSchedule;
  lines: ScenarioLine[];
  startDate: Date;
  catalog: ScenarioCatalog;
  planningContext: ScenarioPlanningContext;
  unfixableErrorCount: number;
}): OptimizationResult => {
  const context: OptimizationContext = {
    lines,
    startDate,
    catalog,
    planningContext,
    unfixableErrorCount,
    dependencyKeysByUnitKey: buildScenarioUnitDependencies(lines),
    blockMetadataByUnitKey: buildBlockMetadataByUnitKey(lines),
  };
  let currentSchedule = rebuildSchedule(schedule, schedule.slots, startDate, catalog, planningContext);
  const baselineForecastFinish = currentSchedule.forecastFinish;
  const iterations = [
    buildIteration(
      currentSchedule,
      planningContext,
      catalog,
      1,
      unfixableErrorCount,
      0,
      baselineForecastFinish,
      currentSchedule.forecastFinish,
      []
    ),
  ];

  for (let pass = 1; pass <= PLANNING_COMPACTION_PASSES_PER_CANDIDATE; pass += 1) {
    let movedSlotCount = 0;
    const iterationChanges: ScenarioCalculationIterationChange[] = [];
    const previousForecastFinish = currentSchedule.forecastFinish;
    let nextSlots = [...currentSchedule.slots];
    const orderedSlots = [...nextSlots].sort((left, right) => {
      const startDelta = left.startDate.localeCompare(right.startDate);
      if (startDelta !== 0) return startDelta;
      const endDelta = left.endDate.localeCompare(right.endDate);
      if (endDelta !== 0) return endDelta;
      return getSlotKey(left).localeCompare(getSlotKey(right));
    });

    orderedSlots.forEach((slot) => {
      const slotKey = getSlotKey(slot);
      const currentIndex = nextSlots.findIndex((item) => getSlotKey(item) === slotKey);
      if (currentIndex < 0) return;
      const currentSlot = nextSlots[currentIndex];
      const otherSlots = nextSlots.filter((item) => getSlotKey(item) !== slotKey);
      const slotsByUnitKey = new Map(otherSlots.map((item) => [getSlotKey(item), item]));
      const earliestStart = calculateEarliestStartForSlot(
        currentSlot,
        slotsByUnitKey,
        context.dependencyKeysByUnitKey,
        startDate,
        catalog,
        lines.find(line => line.id === currentSlot.lineId)?.earliestStartDate,
      );
      if (earliestStart.getTime() >= parseDateKey(currentSlot.startDate).getTime()) return;

      const candidate = buildCompactedSlot(currentSlot, earliestStart, otherSlots, startDate, catalog, planningContext);
      if (!candidate || !isSlotImproved(candidate, currentSlot)) return;
      const candidateSlots = [...otherSlots, candidate];
      if (!isScheduleFeasible(candidateSlots, context)) return;
      nextSlots = candidateSlots;
      movedSlotCount += 1;
      iterationChanges.push({
        lineId: currentSlot.lineId,
        unitIndex: currentSlot.unitIndex,
        taskTitle: getTaskTitle(currentSlot.lineId, lines, catalog),
        previousStartDate: currentSlot.startDate,
        previousEndDate: currentSlot.endDate,
        nextStartDate: candidate.startDate,
        nextEndDate: candidate.endDate,
        previousResourceId: currentSlot.resourceId,
        nextResourceId: candidate.resourceId,
        previousResourceName: getResourceName(currentSlot.resourceId, catalog),
        nextResourceName: getResourceName(candidate.resourceId, catalog),
        resourceChanged: currentSlot.resourceId !== candidate.resourceId,
      });
    });

    currentSchedule = rebuildSchedule(currentSchedule, nextSlots, startDate, catalog, planningContext);
    iterations.push(
      buildIteration(
        currentSchedule,
        planningContext,
        catalog,
        iterations.length + 1,
        unfixableErrorCount,
        movedSlotCount,
        baselineForecastFinish,
        previousForecastFinish,
        iterationChanges
      )
    );

    if (movedSlotCount === 0) break;
  }

  return {
    schedule: currentSchedule,
    iterations,
  };
};
