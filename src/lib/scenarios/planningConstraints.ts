import {
  findEffectiveEntry,
  getCalendarDaySpanInclusive,
  normalizeToLocalMidnight,
} from "@/lib/dateUtils";
import { createScheduleInputHash } from "@/lib/scenarios/calculateResourceBasedSchedule";
import { calculateResourceBasedSchedule } from "@/lib/scenarios/calculateResourceBasedSchedule";
import { getEffectiveLoadForDate, getEffectiveRateForDate } from "@/lib/scenarios/catalogSync";
import { calculateMonthlyServiceBase } from "@/lib/scenarios/comparisonAnalysis";
import {
  getScenarioLineHoursPerUnit,
  getScenarioLineTotalHours,
  getScenarioLineUnits,
} from "@/lib/scenarios/lineMath";
import { summarizeScenarioSchedule } from "@/lib/scenarios/scheduleSummary";
import type {
  DependencyType,
  ReportingPeriod,
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ResourceRateEntry,
  Role,
  ScenarioCalculatedSchedule,
  ScenarioCalculatedSlot,
  ScenarioCatalog,
  ScenarioDeadlineDiagnostics,
  ScenarioDeadlineRecommendation,
  ScenarioLine,
  ScenarioPlanningConstraint,
  ServiceExpense,
  TaskType,
  WorkNorm,
} from "@/lib/types";

const EPSILON = 0.001;
const AVERAGE_MONTH_DAYS = 30.4375;
const SYNTHETIC_CYCLE_DAYS = 28;
const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];
const DEFAULT_WEEKLY_HOURS = 40;
const DEFAULT_ROLE_COLOR = "#8B5CF6";

type ScheduleContext = {
  projectStartDate: Date;
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
  resources: Resource[];
  resourceLoads: ResourceLoadEntry[];
  resourceCalendars: ResourceCalendar[];
};

type BudgetCycle = {
  id: string;
  label: string;
  startDate: Date;
  endDate: Date;
  isSynthetic: boolean;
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
  totalHours: number;
  dependencies: Array<{ predecessorLineId: string; type: DependencyType; lag: number }>;
  lineOrder: number;
};

type ResourceState = {
  currentDate: Date;
  remainingHoursInDay: number;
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

const isFinitePositive = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

const formatDateKey = (date: Date): string => {
  const normalized = normalizeDate(date);
  return `${normalized.getFullYear()}-${String(normalized.getMonth() + 1).padStart(2, "0")}-${String(normalized.getDate()).padStart(2, "0")}`;
};

const parseDateValue = (value: Date | string | null | undefined): Date | null => {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return normalizeDate(parsed);
};

export const getScenarioCycleBudgetTotals = (
  schedule:
    | Pick<ScenarioCalculatedSchedule, "planningMode" | "cycleBudgetDiagnostics">
    | null
    | undefined
): ScenarioCycleBudgetTotals | null => {
  if (schedule?.planningMode !== "cycle_budget" || !schedule.cycleBudgetDiagnostics?.length) {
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

const normalizeEffectiveDate = (value: Date | string): Date => {
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date(0) : normalizeDate(parsed);
};

export const normalizeScenarioPlanningConstraint = (
  value?: ScenarioPlanningConstraint | null
): ScenarioPlanningConstraint => {
  const mode = value?.mode ?? "none";
  return {
    mode,
    cycleBudget: isFinitePositive(value?.cycleBudget) ? value.cycleBudget : null,
    targetDeadline: typeof value?.targetDeadline === "string" ? value.targetDeadline : null,
    cycleSource: "project_reporting_periods",
    includeServices: value?.includeServices !== false,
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
    reportingPeriods: reportingPeriods
      .filter((period) => period.kind === "cycle")
      .map((period) => ({
        id: period.id,
        label: period.label,
        startDate: formatDateKey(normalizeDate(period.startDate)),
        endDate: formatDateKey(normalizeDate(period.endDate)),
      }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate)),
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
  const scheduleContext = buildScheduleContext(startDate, catalog);
  const inputHash = createScheduleInputHash(lines, startDate, scheduleContext, hashExtra);

  if (constraint.mode === "cycle_budget" && isFinitePositive(constraint.cycleBudget)) {
    return calculateCycleBudgetSchedule({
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

  if (constraint.mode === "deadline" && constraint.targetDeadline) {
    return {
      ...baseSchedule,
      inputHash,
      planningMode: "deadline",
      planningWarnings: [
        ...(baseSchedule.planningWarnings ?? []),
      ],
      deadlineDiagnostics: calculateDeadlineDiagnostics({
      lines,
      startDate,
      catalog,
      targetDate: parseDateValue(constraint.targetDeadline),
      baseSchedule,
    }),
    };
  }

  return {
    ...baseSchedule,
    inputHash,
    planningMode: "none",
    cycleBudgetDiagnostics: undefined,
    deadlineDiagnostics: null,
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
});

const getResourceCalendarForDate = (
  resourceId: string | null,
  date: Date,
  context: Pick<ScheduleContext, "resourceCalendars" | "resources" | "resourceLoads">
) => {
  if (!resourceId) {
    return {
      workingDays: DEFAULT_WORKING_DAYS,
      workingHoursPerDay: DEFAULT_WEEKLY_HOURS / DEFAULT_WORKING_DAYS.length,
      weeklyHours: DEFAULT_WEEKLY_HOURS,
      exceptions: [] as Array<{ startDate: Date; endDate: Date }>,
    };
  }

  const existing = context.resourceCalendars.find((calendar) => calendar.resourceId === resourceId);
  const resource = context.resources.find((item) => item.id === resourceId);
  const workingDays = existing?.workingDays?.length ? existing.workingDays : DEFAULT_WORKING_DAYS;
  const loadsForResource = context.resourceLoads.filter((entry) => entry.resourceId === resourceId);
  const matchedLoad = findEffectiveEntry(loadsForResource, date, (entry) =>
    normalizeEffectiveDate(entry.effectiveDate)
  );
  const weeklyHours = isFinitePositive(matchedLoad?.maxUnits)
    ? matchedLoad.maxUnits
    : isFinitePositive(resource?.maxUnits)
      ? resource.maxUnits
      : DEFAULT_WEEKLY_HOURS;

  return {
    workingDays,
    workingHoursPerDay: workingDays.length > 0 ? weeklyHours / workingDays.length : 0,
    weeklyHours,
    exceptions: (existing?.exceptions ?? []).map((exception) => ({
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

const getDefaultResourceId = (taskType: TaskType | null, resources: Resource[]): string | null => {
  const preferredRoleId = taskType?.preferredRoleIds?.[0] ?? null;
  if (!preferredRoleId) return null;
  return resources.find((resource) => resource.roleId === preferredRoleId && resource.isActive !== false)?.id ?? null;
};

const buildBudgetTaskUnits = (
  lines: ScenarioLine[],
  catalog: ScenarioCatalog
): { units: BudgetTaskUnit[]; unitsByLineId: Map<string, BudgetTaskUnit[]> } => {
  const units: BudgetTaskUnit[] = [];
  const unitsByLineId = new Map<string, BudgetTaskUnit[]>();

  lines.forEach((line, lineOrder) => {
    const unitsRaw = getScenarioLineUnits(line);
    const unitCount = Number.isFinite(unitsRaw) ? Math.max(0, Math.round(unitsRaw)) : 0;
    if (unitCount === 0) return;

    const taskType = catalog.taskTypes.find((item) => item.id === line.taskTypeId) ?? null;
    const norm = taskType ? catalog.workNorms.find((item) => item.taskTypeId === taskType.id) ?? null : null;
    const hoursPerUnit = getScenarioLineHoursPerUnit(line, norm, catalog.workNorms);
    if (hoursPerUnit <= 0 && !line.isMilestone) return;

    const explicitResourceId = line.assignments?.[0]?.resourceId ?? null;
    const resourceId = explicitResourceId || getDefaultResourceId(taskType, catalog.resources);
    const lineUnits: BudgetTaskUnit[] = [];

    for (let unitIndex = 0; unitIndex < unitCount; unitIndex += 1) {
      const unit = {
        lineId: line.id,
        unitIndex,
        resourceId,
        totalHours: line.isMilestone ? 0 : hoursPerUnit,
        dependencies: (line.dependencies ?? []).map((dependency) => ({
          predecessorLineId: dependency.predecessorLineId,
          type: dependency.type,
          lag: dependency.lag || 0,
        })),
        lineOrder,
      };
      units.push(unit);
      lineUnits.push(unit);
    }

    unitsByLineId.set(line.id, lineUnits);
  });

  return { units, unitsByLineId };
};

const sortBudgetTaskUnits = (
  units: BudgetTaskUnit[],
  unitsByLineId: Map<string, BudgetTaskUnit[]>
): BudgetTaskUnit[] => {
  const remaining = [...units];
  const visited = new Set<string>();
  const result: BudgetTaskUnit[] = [];
  const getKey = (unit: BudgetTaskUnit) => `${unit.lineId}-${unit.unitIndex}`;

  const dependencies = new Map<string, Set<string>>();
  for (const unit of units) {
    const deps = new Set<string>();
    for (const dependency of unit.dependencies) {
      const predecessorUnits = unitsByLineId.get(dependency.predecessorLineId);
      if (!predecessorUnits) continue;
      const predecessor = predecessorUnits[Math.min(unit.unitIndex, predecessorUnits.length - 1)];
      if (predecessor) deps.add(getKey(predecessor));
    }
    if (unit.unitIndex > 0) {
      const lineUnits = unitsByLineId.get(unit.lineId);
      const predecessor = lineUnits?.[unit.unitIndex - 1];
      if (predecessor) deps.add(getKey(predecessor));
    }
    dependencies.set(getKey(unit), deps);
  }

  while (remaining.length > 0) {
    const ready = remaining.filter((unit) => {
      const deps = dependencies.get(getKey(unit)) ?? new Set<string>();
      return [...deps].every((depKey) => visited.has(depKey));
    });

    if (ready.length === 0) {
      const fallback = remaining.shift();
      if (!fallback) break;
      visited.add(getKey(fallback));
      result.push(fallback);
      continue;
    }

    ready.sort((a, b) => a.lineOrder - b.lineOrder || a.unitIndex - b.unitIndex);
    const next = ready[0];
    visited.add(getKey(next));
    result.push(next);
    const index = remaining.findIndex((unit) => getKey(unit) === getKey(next));
    if (index >= 0) remaining.splice(index, 1);
  }

  return result;
};

const buildInitialCycles = (reportingPeriods: ReportingPeriod[], startDate: Date): BudgetCycle[] => {
  const cycles = reportingPeriods
    .filter((period) => period.kind === "cycle")
    .map((period) => ({
      id: period.id,
      label: period.label,
      startDate: normalizeDate(period.startDate),
      endDate: normalizeDate(period.endDate),
      isSynthetic: false,
    }))
    .filter((cycle) => cycle.endDate.getTime() >= cycle.startDate.getTime())
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

  if (cycles.length === 0) {
    const start = normalizeDate(startDate);
    return [{
      id: "synthetic-cycle-1",
      label: "Цикл 1",
      startDate: start,
      endDate: addDays(start, SYNTHETIC_CYCLE_DAYS - 1),
      isSynthetic: true,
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
    });
  }

  return cycles;
};

const ensureCycleForDate = (
  date: Date,
  cycles: BudgetCycle[],
  ledgers: Map<string, CycleLedger>,
  budgetLimit: number,
  monthlyServiceBase: number
): CycleLedger => {
  const normalizedDate = normalizeDate(date);
  while (normalizedDate.getTime() > cycles[cycles.length - 1].endDate.getTime()) {
    const previous = cycles[cycles.length - 1];
    const start = addDays(previous.endDate, 1);
    const syntheticIndex = cycles.length + 1;
    cycles.push({
      id: `synthetic-cycle-${syntheticIndex}`,
      label: `Цикл ${syntheticIndex}`,
      startDate: start,
      endDate: addDays(start, SYNTHETIC_CYCLE_DAYS - 1),
      isSynthetic: true,
    });
  }

  const cycle = cycles.find(
    (item) =>
      normalizedDate.getTime() >= item.startDate.getTime() &&
      normalizedDate.getTime() <= item.endDate.getTime()
  ) ?? cycles[cycles.length - 1];

  const existing = ledgers.get(cycle.id);
  if (existing) return existing;

  const cycleDays = getCalendarDaySpanInclusive(cycle.startDate, cycle.endDate);
  const serviceCost = (monthlyServiceBase * cycleDays) / AVERAGE_MONTH_DAYS;
  const ledger = {
    cycle,
    budgetLimit,
    serviceCost,
    laborCost: 0,
  };
  ledgers.set(cycle.id, ledger);
  return ledger;
};

const calculateCycleBudgetSchedule = ({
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
  const budgetLimit = Math.max(0, constraint.cycleBudget ?? 0);
  const context = buildScheduleContext(startDate, catalog);
  const monthlyServiceBase = constraint.includeServices === false ? 0 : calculateMonthlyServiceBase(serviceExpenses);
  const cycles = buildInitialCycles(reportingPeriods, startDate);
  const ledgers = new Map<string, CycleLedger>();
  const warnings = new Set<string>();
  const slots: ScenarioCalculatedSlot[] = [];
  const { units, unitsByLineId } = buildBudgetTaskUnits(lines, catalog);
  const sortedUnits = sortBudgetTaskUnits(units, unitsByLineId);
  const resourceStates = new Map<string, ResourceState>();
  const unitFinishDates = new Map<string, Date>();
  const noResourceKey = "__no_resource__";
  const getUnitKey = (lineId: string, unitIndex: number) => `${lineId}-${unitIndex}`;

  if (sortedUnits.length === 0) {
    return {
      calculatedAt: new Date().toISOString(),
      inputHash,
      slots: [],
      totalDurationDays: 0,
      totalCalendarDays: 0,
      forecastStart: formatDateKey(startDate),
      forecastFinish: formatDateKey(startDate),
      planningMode: "cycle_budget",
      cycleBudgetDiagnostics: [],
      planningWarnings: ["Нет строк сценария для бюджетного расчёта."],
      deadlineDiagnostics: null,
    };
  }

  for (const unit of sortedUnits) {
    const resourceKey = unit.resourceId ?? noResourceKey;
    const getCalendarAt = (date: Date) => getResourceCalendarForDate(unit.resourceId, date, context);
    let earliestStartFromDeps = normalizeDate(startDate);

    for (const dependency of unit.dependencies) {
      const predecessorUnits = unitsByLineId.get(dependency.predecessorLineId);
      if (!predecessorUnits?.length) continue;
      const predecessorUnit = predecessorUnits[Math.min(unit.unitIndex, predecessorUnits.length - 1)];
      const predecessorFinish = unitFinishDates.get(getUnitKey(predecessorUnit.lineId, predecessorUnit.unitIndex));
      if (!predecessorFinish) continue;
      let constraintDate = normalizeDate(predecessorFinish);
      for (let index = 0; index < (dependency.lag || 0); index += 1) {
        constraintDate = getNextWorkingDay(addDays(constraintDate, 1), getCalendarAt(constraintDate));
      }
      if (constraintDate.getTime() > earliestStartFromDeps.getTime()) {
        earliestStartFromDeps = constraintDate;
      }
    }

    if (unit.unitIndex > 0) {
      const previousFinish = unitFinishDates.get(getUnitKey(unit.lineId, unit.unitIndex - 1));
      if (previousFinish && previousFinish.getTime() > earliestStartFromDeps.getTime()) {
        earliestStartFromDeps = normalizeDate(previousFinish);
      }
    }

    let state = resourceStates.get(resourceKey);
    if (!state) {
      const startCalendar = getCalendarAt(earliestStartFromDeps);
      const startDay = getNextWorkingDay(earliestStartFromDeps, startCalendar);
      state = {
        currentDate: startDay,
        remainingHoursInDay: Math.max(0, getCalendarAt(startDay).workingHoursPerDay),
      };
      resourceStates.set(resourceKey, state);
    }

    if (earliestStartFromDeps.getTime() > state.currentDate.getTime()) {
      const newDay = getNextWorkingDay(earliestStartFromDeps, getCalendarAt(earliestStartFromDeps));
      state.currentDate = newDay;
      state.remainingHoursInDay = Math.max(0, getCalendarAt(newDay).workingHoursPerDay);
    }

    if (unit.totalHours <= EPSILON) {
      const markerDate = getNextWorkingDay(state.currentDate, getCalendarAt(state.currentDate));
      const markerKey = formatDateKey(markerDate);
      slots.push({
        lineId: unit.lineId,
        unitIndex: unit.unitIndex,
        resourceId: unit.resourceId,
        startDate: markerKey,
        endDate: markerKey,
        hoursPerDay: {},
        totalHours: 0,
      });
      unitFinishDates.set(getUnitKey(unit.lineId, unit.unitIndex), markerDate);
      continue;
    }

    const currentDayCapacity = Math.max(0, getCalendarAt(state.currentDate).workingHoursPerDay);
    if (state.remainingHoursInDay > currentDayCapacity) {
      state.remainingHoursInDay = currentDayCapacity;
    }
    if (state.remainingHoursInDay <= EPSILON) {
      const nextDay = getNextWorkingDay(addDays(state.currentDate, 1), getCalendarAt(addDays(state.currentDate, 1)));
      state.currentDate = nextDay;
      state.remainingHoursInDay = Math.max(0, getCalendarAt(nextDay).workingHoursPerDay);
    }

    const hoursPerDay: Record<string, number> = {};
    let remainingTaskHours = unit.totalHours;
    let guard = 0;

    while (remainingTaskHours > EPSILON && guard < 4000) {
      guard += 1;
      const calendar = getCalendarAt(state.currentDate);
      const dailyCapacity = Math.max(0, calendar.workingHoursPerDay);

      if (dailyCapacity <= EPSILON) {
        warnings.add("Для части команды не задана недельная загрузка: бюджетный срок может быть неточным.");
        state.currentDate = addDays(state.currentDate, 1);
        continue;
      }

      if (!isWorkingDate(state.currentDate, calendar)) {
        const nextDay = getNextWorkingDay(state.currentDate, calendar);
        state.currentDate = nextDay;
        state.remainingHoursInDay = Math.max(0, getCalendarAt(nextDay).workingHoursPerDay);
        continue;
      }

      if (state.remainingHoursInDay <= EPSILON) {
        const nextDay = getNextWorkingDay(addDays(state.currentDate, 1), getCalendarAt(addDays(state.currentDate, 1)));
        state.currentDate = nextDay;
        state.remainingHoursInDay = Math.max(0, getCalendarAt(nextDay).workingHoursPerDay);
        continue;
      }

      const ledger = ensureCycleForDate(state.currentDate, cycles, ledgers, budgetLimit, monthlyServiceBase);
      if (ledger.serviceCost > budgetLimit + EPSILON) {
        warnings.add("Плановые сервисные расходы выше бюджета цикла: бюджет не может быть гарантирован.");
      }

      const rate = unit.resourceId
        ? getEffectiveRateForDate(unit.resourceId, state.currentDate, catalog.resourceRates, catalog.resources)
        : 0;

      if (!unit.resourceId) {
        warnings.add("Для части строк не выбран исполнитель: бюджет не может быть гарантирован.");
      } else if (rate <= EPSILON) {
        warnings.add("Для части исполнителей не задана ставка: бюджет не может быть гарантирован.");
      }

      const remainingBudget = budgetLimit - ledger.serviceCost - ledger.laborCost;
      const affordableHours = rate > EPSILON ? remainingBudget / rate : Number.POSITIVE_INFINITY;
      if (rate > EPSILON && affordableHours <= EPSILON) {
        const nextCycleDay = addDays(ledger.cycle.endDate, 1);
        state.currentDate = getNextWorkingDay(nextCycleDay, getCalendarAt(nextCycleDay));
        state.remainingHoursInDay = Math.max(0, getCalendarAt(state.currentDate).workingHoursPerDay);
        continue;
      }

      const hoursToAssign = Math.min(remainingTaskHours, state.remainingHoursInDay, affordableHours);
      if (hoursToAssign <= EPSILON) {
        const nextDay = getNextWorkingDay(addDays(state.currentDate, 1), getCalendarAt(addDays(state.currentDate, 1)));
        state.currentDate = nextDay;
        state.remainingHoursInDay = Math.max(0, getCalendarAt(nextDay).workingHoursPerDay);
        continue;
      }

      const dateKey = formatDateKey(state.currentDate);
      hoursPerDay[dateKey] = (hoursPerDay[dateKey] ?? 0) + hoursToAssign;
      remainingTaskHours -= hoursToAssign;
      state.remainingHoursInDay -= hoursToAssign;
      if (rate > EPSILON) {
        ledger.laborCost += hoursToAssign * rate;
      }
    }

    if (remainingTaskHours > EPSILON) {
      warnings.add("Часть работ не удалось строго разложить по бюджету за 4000 рабочих шагов; расчёт остановлен с текущей раскладкой.");
    }

    const sortedDateKeys = Object.keys(hoursPerDay).sort();
    const actualStartDate = sortedDateKeys[0] ?? formatDateKey(state.currentDate);
    const actualEndDate = sortedDateKeys[sortedDateKeys.length - 1] ?? actualStartDate;

    slots.push({
      lineId: unit.lineId,
      unitIndex: unit.unitIndex,
      resourceId: unit.resourceId,
      startDate: actualStartDate,
      endDate: actualEndDate,
      hoursPerDay,
      totalHours: unit.totalHours,
    });
    unitFinishDates.set(getUnitKey(unit.lineId, unit.unitIndex), parseDateKey(actualEndDate));
  }

  const scheduleSummary = summarizeScenarioSchedule({
    startDate,
    slots,
  });

  const cycleBudgetDiagnostics = [...ledgers.values()]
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

  return {
    calculatedAt: new Date().toISOString(),
    inputHash,
    slots,
    totalDurationDays: scheduleSummary.totalDurationDays,
    totalCalendarDays: scheduleSummary.totalCalendarDays,
    forecastStart: scheduleSummary.forecastStart,
    forecastFinish: scheduleSummary.forecastFinish,
    unfixableErrors: baseSchedule.unfixableErrors,
    planningMode: "cycle_budget",
    cycleBudgetDiagnostics,
    planningWarnings: warnings.size > 0 ? [...warnings] : undefined,
    deadlineDiagnostics: null,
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
      message: `Добавить роль ${roleName} на ${additionalWeeklyHours} ч/нед.`,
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
