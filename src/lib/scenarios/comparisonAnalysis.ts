import type { ScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";
import {
  getEffectiveLoadForDate,
  getEffectiveRateForDate,
} from "@/lib/scenarios/catalogSync";
import {
  getScenarioLineRate,
  getScenarioLineTotalHours,
} from "@/lib/scenarios/lineMath";
import type {
  Resource,
  Scenario,
  ScenarioCalculatedSchedule,
  ScenarioCalculatedSlot,
  ScenarioCatalog,
  ScenarioLine,
  ServiceExpense,
  TaskType,
  WorkNorm,
} from "@/lib/types";
import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import { formatWorkHours } from "@/lib/workHoursFormat";
import { buildScenarioMethodologyScopeFingerprint } from "@/lib/scenarios/methodologyProtocol";

export type TopMetric = "balance" | "duration" | "budget" | "cost_per_percent";

export type ScenarioDelta = {
  budget: number;
  durationDays: number;
  calendarDays: number;
  finishDateDays: number;
  costPerPercent: number;
};

export type ScenarioBottleneckInsight = {
  roleId: string;
  roleName: string;
  roleColor: string;
  kind: "shortage" | "surplus";
  message: string;
  currentWeeklyCapacityHours: number;
  requiredWeeklyCapacityHours: number;
  deltaWeeklyHours: number;
  schedulePressure: number;
};

export type ScenarioRoleBreakdown = {
  roleId: string;
  roleName: string;
  roleColor: string;
  headcount: number;
  weeklyLoadHours: number;
  weeklyCapacityCost: number;
  capacityCost: number;
  workHours: number;
  laborCost: number;
  resourceIds: string[];
  requiredWeeklyCapacityHours: number;
  currentWeeklyCapacityHours: number;
  utilizationRate: number;
  schedulePressure: number;
  weeklyShortageHours: number;
  weeklySurplusHours: number;
  demandHours: number;
};

export type ScenarioCashFlowMonth = {
  monthKey: string;
  monthLabel: string;
  teamCost: number;
  serviceCost: number;
  totalCost: number;
};

export type ScenarioComparisonRow = {
  scenarioId: string;
  scenarioName: string;
  startDate: Date;
  finishDate: Date;
  durationDays: number;
  calendarDays: number;
  totalHours: number;
  laborCost: number;
  teamCapacityCost: number;
  recurringServiceCost: number;
  totalBudget: number;
  costPerPercent: number;
  balanceScore: number;
  roleBreakdown: ScenarioRoleBreakdown[];
  cashFlow: ScenarioCashFlowMonth[];
  totalHeadcount: number;
  totalWeeklyLoadHours: number;
  totalWeeklyCapacityCost: number;
  totalRequiredWeeklyCapacityHours: number;
  totalWeeklyShortageHours: number;
  maxSchedulePressure: number;
  bottleneckInsights: ScenarioBottleneckInsight[];
  teamHealthScore: number;
  delta: ScenarioDelta;
  forecastLedger: ForecastLedger;
};

export type ForecastLedger = {
  scenarioId: string;
  scopeHash: string;
  inputRevision: string;
  formulaVersion: "forecast-ledger/v1";
  plannedHours: number;
  laborCost: number;
  serviceCost: number;
  totalCost: number;
  costPerPercent: number;
  completeness: "complete" | "partial";
  costSource: "cycle-budget" | "dated-schedule" | "estimated-start-rate";
};

export type ScenarioComparisonInputItem = {
  scenario: Scenario;
  metrics: ScenarioMetrics;
};

export type BuildScenarioComparisonRowsParams = {
  items: ScenarioComparisonInputItem[];
  catalog: ScenarioCatalog;
  serviceExpenses: ServiceExpense[];
  projectStartDate: Date;
  baselineScenarioId?: string | null;
};

export type BuildScenarioComparisonRowParams = {
  scenarioId: string;
  scenarioName: string;
  lines: ScenarioLine[];
  metrics: ScenarioMetrics;
  startDate: Date;
  catalog: ScenarioCatalog;
  monthlyServiceBase: number;
  calculatedSchedule?: ScenarioCalculatedSchedule | null;
};

type ResolvedLine = {
  line: ScenarioLine;
  taskType: TaskType | null;
  norm: WorkNorm | null;
  roleId: string;
  roleName: string;
  roleColor: string;
  resolvedResource: Resource | null;
  hours: number;
  rate: number;
  laborCost: number;
};

type RoleBucket = {
  roleName: string;
  roleColor: string;
  workHours: number;
  laborCost: number;
  resourceIds: Set<string>;
  weeklyCapacityHours: number;
  weeklyCapacityCost: number;
};

const UNASSIGNED_ROLE_ID = "unassigned";
const UNASSIGNED_ROLE_NAME = "Без роли";
const UNASSIGNED_ROLE_COLOR = "#9CA3AF";
const DAY_MS = 24 * 60 * 60 * 1000;

const normalizeDate = normalizeToLocalMidnight;

const ensureNonNegative = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0);

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const toIsoMonth = (date: Date): string => {
  const normalized = normalizeDate(date);
  const month = String(normalized.getMonth() + 1).padStart(2, "0");
  return `${normalized.getFullYear()}-${month}`;
};

const parseIsoMonth = (value: string): Date => {
  const [yearRaw, monthRaw] = value.split("-").map(Number);
  const year = Number.isFinite(yearRaw) ? yearRaw : 1970;
  const month = Number.isFinite(monthRaw) ? monthRaw : 1;
  return new Date(year, Math.max(0, month - 1), 1);
};

const getMonthLabel = (monthKey: string): string =>
  parseIsoMonth(monthKey).toLocaleDateString("ru-RU", { month: "short", year: "2-digit" });

const getScenarioStartDate = (scenario: Scenario, fallback: Date): Date => {
  const raw = scenario.startDate;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return normalizeDate(raw);
  if (typeof raw === "string") {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return normalizeDate(parsed);
  }
  return normalizeDate(fallback);
};

const getScenarioRangeDays = (startDate: Date, finishDate: Date): number => {
  const start = normalizeDate(startDate).getTime();
  const finish = normalizeDate(finishDate).getTime();
  if (finish < start) return 1;
  return Math.max(1, Math.floor((finish - start) / DAY_MS) + 1);
};

const parseDateKey = (dateKey: string): Date => {
  const [yearRaw, monthRaw, dayRaw] = dateKey.split("-").map(Number);
  const year = Number.isFinite(yearRaw) ? yearRaw : 1970;
  const month = Number.isFinite(monthRaw) ? monthRaw : 1;
  const day = Number.isFinite(dayRaw) ? dayRaw : 1;
  return normalizeDate(new Date(year, Math.max(0, month - 1), Math.max(1, day)));
};

const enumerateMonthsInclusive = (startDate: Date, finishDate: Date): Date[] => {
  const start = normalizeDate(startDate);
  const finish = normalizeDate(finishDate);
  const current = new Date(start.getFullYear(), start.getMonth(), 1);
  const result: Date[] = [];
  while (current.getTime() <= finish.getTime()) {
    result.push(new Date(current));
    current.setMonth(current.getMonth() + 1);
  }
  return result;
};

const getMonthRangeOverlapDaysInclusive = (monthStart: Date, rangeStart: Date, rangeFinish: Date): number => {
  const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0);
  const start = Math.max(normalizeDate(monthStart).getTime(), normalizeDate(rangeStart).getTime());
  const end = Math.min(normalizeDate(monthEnd).getTime(), normalizeDate(rangeFinish).getTime());
  if (end < start) return 0;
  return Math.floor((end - start) / DAY_MS) + 1;
};

const resolveDefaultResourceForRole = (
  preferredRoleId: string | null,
  resources: Resource[]
): Resource | null => {
  if (!preferredRoleId) return null;
  return resources.find(resource => resource.roleId === preferredRoleId && resource.isActive !== false) ?? null;
};

const resolveLineResource = (
  line: ScenarioLine,
  taskType: TaskType | null,
  resourcesById: Map<string, Resource>,
  resources: Resource[]
): Resource | null => {
  const explicitResourceId = line.assignments?.[0]?.resourceId ?? null;
  if (explicitResourceId) {
    const explicit = resourcesById.get(explicitResourceId) ?? null;
    if (explicit && explicit.isActive !== false) return explicit;
  }
  const preferredRoleId = line.roleId ?? taskType?.preferredRoleIds?.[0] ?? null;
  return resolveDefaultResourceForRole(preferredRoleId, resources);
};

const resolveRoleInfo = (
  line: ScenarioLine,
  taskType: TaskType | null,
  resource: Resource | null,
  roleById: Map<string, { name: string; color: string }>
): { roleId: string; roleName: string; roleColor: string } => {
  const roleId =
    resource?.roleId ??
    line.roleId ??
    taskType?.preferredRoleIds?.[0] ??
    UNASSIGNED_ROLE_ID;
  const roleEntry = roleById.get(roleId);
  return {
    roleId,
    roleName: roleEntry?.name ?? UNASSIGNED_ROLE_NAME,
    roleColor: roleEntry?.color ?? UNASSIGNED_ROLE_COLOR,
  };
};

const resolveLineRows = (
  lines: ScenarioLine[],
  startDate: Date,
  catalog: ScenarioCatalog
): ResolvedLine[] => {
  const taskTypeById = new Map(catalog.taskTypes.map(taskType => [taskType.id, taskType]));
  const roleById = new Map(catalog.roles.map(role => [role.id, { name: role.name, color: role.color }]));
  const resourcesById = new Map(catalog.resources.map(resource => [resource.id, resource]));

  return lines
    .map(line => {
      const taskType = taskTypeById.get(line.taskTypeId) ?? null;
      const norm =
        (line.workNormId ? catalog.workNorms.find(item => item.id === line.workNormId) : null) ??
        (taskType ? catalog.workNorms.find(item => item.taskTypeId === taskType.id) ?? null : null);
      const resolvedResource = resolveLineResource(line, taskType, resourcesById, catalog.resources);
      const roleInfo = resolveRoleInfo(line, taskType, resolvedResource, roleById);
      const hours = ensureNonNegative(getScenarioLineTotalHours(line, norm, catalog.workNorms));
      const rate = ensureNonNegative(
        getScenarioLineRate(line, taskType, catalog.resources, catalog.resourceRates, startDate)
      );
      const laborCost = hours * rate;
      return {
        line,
        taskType,
        norm,
        roleId: roleInfo.roleId,
        roleName: roleInfo.roleName,
        roleColor: roleInfo.roleColor,
        resolvedResource,
        hours,
        rate,
        laborCost,
      };
    })
    .filter(item => item.hours > 0);
};

const getRoleBucket = (
  roleMap: Map<string, RoleBucket>,
  roleId: string,
  roleName: string,
  roleColor: string
): RoleBucket => {
  const existing = roleMap.get(roleId);
  if (existing) return existing;
  const created: RoleBucket = {
    roleName,
    roleColor,
    workHours: 0,
    laborCost: 0,
    resourceIds: new Set<string>(),
    weeklyCapacityHours: 0,
    weeklyCapacityCost: 0,
  };
  roleMap.set(roleId, created);
  return created;
};

const buildRoleBreakdown = (
  resolvedLines: ResolvedLine[],
  startDate: Date,
  activeWeeks: number,
  catalog: ScenarioCatalog
): ScenarioRoleBreakdown[] => {
  const roleMap = new Map<string, RoleBucket>();

  resolvedLines.forEach(item => {
    const bucket = getRoleBucket(roleMap, item.roleId, item.roleName, item.roleColor);
    bucket.workHours += item.hours;
    bucket.laborCost += item.laborCost;
    if (item.resolvedResource?.id) {
      bucket.resourceIds.add(item.resolvedResource.id);
    }
  });

  roleMap.forEach((bucket, roleId) => {
    const roleResources =
      bucket.resourceIds.size > 0
        ? [...bucket.resourceIds]
        : catalog.resources
            .filter(resource => resource.roleId === roleId && resource.isActive !== false)
            .slice(0, 1)
            .map(resource => resource.id);

    roleResources.forEach(resourceId => {
      const weeklyCapacityHours = ensureNonNegative(
        getEffectiveLoadForDate(resourceId, startDate, catalog.resourceLoads, catalog.resources)
      );
      const weeklyRate = ensureNonNegative(
        getEffectiveRateForDate(resourceId, startDate, catalog.resourceRates, catalog.resources)
      );
      bucket.weeklyCapacityHours += weeklyCapacityHours;
      bucket.weeklyCapacityCost += weeklyCapacityHours * weeklyRate;
      bucket.resourceIds.add(resourceId);
    });
  });

  return [...roleMap.entries()]
    .map(([roleId, bucket]) => {
      const requiredWeeklyCapacityHours = activeWeeks > 0 ? bucket.workHours / activeWeeks : bucket.workHours;
      const currentWeeklyCapacityHours = bucket.weeklyCapacityHours;
      const utilizationRate =
        currentWeeklyCapacityHours > 0 ? requiredWeeklyCapacityHours / currentWeeklyCapacityHours : requiredWeeklyCapacityHours > 0 ? Number.POSITIVE_INFINITY : 0;
      const weeklyShortageHours = Math.max(0, requiredWeeklyCapacityHours - currentWeeklyCapacityHours);
      const weeklySurplusHours = Math.max(0, currentWeeklyCapacityHours - requiredWeeklyCapacityHours);
      const schedulePressure =
        currentWeeklyCapacityHours > 0
          ? requiredWeeklyCapacityHours / currentWeeklyCapacityHours
          : requiredWeeklyCapacityHours > 0
          ? 999
          : 0;

      return {
        roleId,
        roleName: bucket.roleName,
        roleColor: bucket.roleColor,
        headcount: bucket.resourceIds.size,
        weeklyLoadHours: currentWeeklyCapacityHours,
        weeklyCapacityCost: bucket.weeklyCapacityCost,
        capacityCost: bucket.weeklyCapacityCost * activeWeeks,
        workHours: bucket.workHours,
        laborCost: bucket.laborCost,
        resourceIds: [...bucket.resourceIds],
        requiredWeeklyCapacityHours,
        currentWeeklyCapacityHours,
        utilizationRate,
        schedulePressure,
        weeklyShortageHours,
        weeklySurplusHours,
        demandHours: bucket.workHours,
      };
    })
    .sort((a, b) => {
      if (Math.abs(b.schedulePressure - a.schedulePressure) > 1e-9) {
        return b.schedulePressure - a.schedulePressure;
      }
      return b.capacityCost - a.capacityCost;
    });
};

const buildBottleneckInsights = (roleBreakdown: ScenarioRoleBreakdown[]): ScenarioBottleneckInsight[] =>
  roleBreakdown
    .filter(role => role.weeklyShortageHours > 0.01 || role.weeklySurplusHours > 0.01)
    .map(role => {
      const isShortage = role.weeklyShortageHours >= role.weeklySurplusHours;
      const kind: ScenarioBottleneckInsight["kind"] = isShortage ? "shortage" : "surplus";
      const deltaWeeklyHours = isShortage ? role.weeklyShortageHours : -role.weeklySurplusHours;
      const message = isShortage
        ? `${role.roleName} ограничивает срок: не хватает ${formatWorkHours(role.weeklyShortageHours)} ч/нед`
        : `${role.roleName} имеет резерв ${formatWorkHours(role.weeklySurplusHours)} ч/нед`;
      return {
        roleId: role.roleId,
        roleName: role.roleName,
        roleColor: role.roleColor,
        kind,
        message,
        currentWeeklyCapacityHours: role.currentWeeklyCapacityHours,
        requiredWeeklyCapacityHours: role.requiredWeeklyCapacityHours,
        deltaWeeklyHours,
        schedulePressure: role.schedulePressure,
      };
    })
    .sort((a, b) => Math.abs(b.deltaWeeklyHours) - Math.abs(a.deltaWeeklyHours))
    .slice(0, 3);

const buildCashFlow = (
  startDate: Date,
  finishDate: Date,
  laborCost: number,
  monthlyServiceBase: number
): ScenarioCashFlowMonth[] => {
  const totalDays = getScenarioRangeDays(startDate, finishDate);
  const months = enumerateMonthsInclusive(startDate, finishDate);
  return months.map(monthStart => {
    const overlapDays = getMonthRangeOverlapDaysInclusive(monthStart, startDate, finishDate);
    const teamCost = totalDays > 0 ? (laborCost * overlapDays) / totalDays : 0;
    const serviceCost = monthlyServiceBase;
    return {
      monthKey: toIsoMonth(monthStart),
      monthLabel: getMonthLabel(toIsoMonth(monthStart)),
      teamCost,
      serviceCost,
      totalCost: teamCost + serviceCost,
    };
  });
};

const getCycleBudgetTotals = (
  schedule: ScenarioCalculatedSchedule | null | undefined
): { laborCost: number; serviceCost: number; totalCost: number } | null => {
  if (
    (schedule?.planningMode !== "cycle_budget" && schedule?.planningMode !== "budget_deadline") ||
    !schedule.cycleBudgetDiagnostics?.length
  ) {
    return null;
  }

  return schedule.cycleBudgetDiagnostics.reduce(
    (summary, cycle) => ({
      laborCost: summary.laborCost + ensureNonNegative(cycle.laborCost),
      serviceCost: summary.serviceCost + ensureNonNegative(cycle.serviceCost),
      totalCost: summary.totalCost + ensureNonNegative(cycle.totalCost),
    }),
    { laborCost: 0, serviceCost: 0, totalCost: 0 }
  );
};

const buildCycleBudgetCashFlow = (
  schedule: ScenarioCalculatedSchedule,
  fallbackStartDate: Date,
  fallbackFinishDate: Date
): ScenarioCashFlowMonth[] => {
  const monthMap = new Map<string, ScenarioCashFlowMonth>();
  enumerateMonthsInclusive(fallbackStartDate, fallbackFinishDate).forEach(monthStart => {
    const monthKey = toIsoMonth(monthStart);
    monthMap.set(monthKey, {
      monthKey,
      monthLabel: getMonthLabel(monthKey),
      teamCost: 0,
      serviceCost: 0,
      totalCost: 0,
    });
  });

  schedule.cycleBudgetDiagnostics?.forEach(cycle => {
    const monthKey = toIsoMonth(parseDateKey(cycle.startDate));
    const existing =
      monthMap.get(monthKey) ?? {
        monthKey,
        monthLabel: getMonthLabel(monthKey),
        teamCost: 0,
        serviceCost: 0,
        totalCost: 0,
      };
    const teamCost = existing.teamCost + ensureNonNegative(cycle.laborCost);
    const serviceCost = existing.serviceCost + ensureNonNegative(cycle.serviceCost);
    monthMap.set(monthKey, {
      ...existing,
      teamCost,
      serviceCost,
      totalCost: teamCost + serviceCost,
    });
  });

  return [...monthMap.values()].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
};

const calculateSlotLaborCost = (
  slot: ScenarioCalculatedSlot,
  catalog: ScenarioCatalog
): number => {
  if (!slot.resourceId) return 0;
  const rate = ensureNonNegative(
    getEffectiveRateForDate(slot.resourceId, parseDateKey(slot.startDate), catalog.resourceRates, catalog.resources)
  );
  return ensureNonNegative(slot.totalHours) * rate;
};

const calculateScheduleLaborCost = (
  schedule: ScenarioCalculatedSchedule | null | undefined,
  catalog: ScenarioCatalog
): number | null => {
  if (!schedule?.slots?.length) return null;
  return schedule.slots.reduce((sum, slot) => sum + calculateSlotLaborCost(slot, catalog), 0);
};

const buildScheduleCashFlow = (
  schedule: ScenarioCalculatedSchedule,
  catalog: ScenarioCatalog,
  startDate: Date,
  finishDate: Date,
  monthlyServiceBase: number
): ScenarioCashFlowMonth[] => {
  const monthMap = new Map<string, ScenarioCashFlowMonth>();
  enumerateMonthsInclusive(startDate, finishDate).forEach(monthStart => {
    const monthKey = toIsoMonth(monthStart);
    monthMap.set(monthKey, {
      monthKey,
      monthLabel: getMonthLabel(monthKey),
      teamCost: 0,
      serviceCost: monthlyServiceBase,
      totalCost: monthlyServiceBase,
    });
  });

  schedule.slots.forEach(slot => {
    const slotCost = calculateSlotLaborCost(slot, catalog);
    if (slotCost <= 0) return;
    const totalHours = ensureNonNegative(slot.totalHours);
    if (totalHours <= 0) return;
    Object.entries(slot.hoursPerDay).forEach(([dateKey, hours]) => {
      const dayHours = ensureNonNegative(hours);
      if (dayHours <= 0) return;
      const monthKey = toIsoMonth(parseDateKey(dateKey));
      const existing =
        monthMap.get(monthKey) ?? {
          monthKey,
          monthLabel: getMonthLabel(monthKey),
          teamCost: 0,
          serviceCost: monthlyServiceBase,
          totalCost: monthlyServiceBase,
        };
      const teamCost = existing.teamCost + (slotCost * dayHours) / totalHours;
      monthMap.set(monthKey, {
        ...existing,
        teamCost,
        totalCost: teamCost + existing.serviceCost,
      });
    });
  });

  return [...monthMap.values()].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
};

export const calculateMonthlyServiceBase = (serviceExpenses: ServiceExpense[]): number =>
  serviceExpenses
    .filter(expense => expense.kind === "plan")
    .reduce((sum, expense) => sum + ensureNonNegative(expense.amount), 0);

const createZeroDelta = (): ScenarioDelta => ({
  budget: 0,
  durationDays: 0,
  calendarDays: 0,
  finishDateDays: 0,
  costPerPercent: 0,
});

const normalizeValue = (value: number, min: number, max: number): number => {
  if (!Number.isFinite(value)) return 0;
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return 0;
  return (value - min) / (max - min);
};

const computeBalanceScores = (rows: ScenarioComparisonRow[]): ScenarioComparisonRow[] => {
  if (rows.length === 0) return rows;
  const minBudget = Math.min(...rows.map(row => row.totalBudget));
  const maxBudget = Math.max(...rows.map(row => row.totalBudget));
  const minDuration = Math.min(...rows.map(row => row.durationDays));
  const maxDuration = Math.max(...rows.map(row => row.durationDays));
  const minHealth = Math.min(...rows.map(row => row.teamHealthScore));
  const maxHealth = Math.max(...rows.map(row => row.teamHealthScore));
  return rows.map(row => {
    const budgetNorm = normalizeValue(row.totalBudget, minBudget, maxBudget);
    const durationNorm = normalizeValue(row.durationDays, minDuration, maxDuration);
    const healthNorm = normalizeValue(row.teamHealthScore, minHealth, maxHealth);
    const balanceScore = 0.45 * budgetNorm + 0.45 * durationNorm + 0.1 * healthNorm;
    return { ...row, balanceScore };
  });
};

const attachDeltas = (
  rows: ScenarioComparisonRow[],
  baselineScenarioId: string | null
): ScenarioComparisonRow[] => {
  if (rows.length === 0) return rows;
  const baseline =
    rows.find(row => row.scenarioId === baselineScenarioId) ??
    rows[0];
  if (!baseline) return rows;

  const baselineFinish = normalizeDate(baseline.finishDate).getTime();

  return rows.map(row => {
    const finishDiffDays = Math.round((normalizeDate(row.finishDate).getTime() - baselineFinish) / DAY_MS);
    return {
      ...row,
      delta: {
        budget: row.totalBudget - baseline.totalBudget,
        durationDays: row.durationDays - baseline.durationDays,
        calendarDays: row.calendarDays - baseline.calendarDays,
        finishDateDays: finishDiffDays,
        costPerPercent: row.costPerPercent - baseline.costPerPercent,
      },
    };
  });
};

export const buildScenarioComparisonRow = (
  params: BuildScenarioComparisonRowParams
): ScenarioComparisonRow => {
  const {
    scenarioId,
    scenarioName,
    lines,
    metrics,
    startDate,
    catalog,
    monthlyServiceBase,
    calculatedSchedule,
  } = params;
  const calendarDays = Math.max(1, Math.round(metrics.forecastCalendarDurationDays));
  const durationDays = Math.max(1, Math.round(metrics.forecastDurationDays));
  const activeWeeks = Math.max(1 / 7, calendarDays / 7);
  const resolvedLines = resolveLineRows(lines, startDate, catalog);
  const roleBreakdown = buildRoleBreakdown(resolvedLines, startDate, activeWeeks, catalog);
  const estimatedLaborCost = resolvedLines.reduce((sum, item) => sum + item.laborCost, 0);
  const teamCapacityCost = roleBreakdown.reduce((sum, role) => sum + role.capacityCost, 0);
  const finishDate = normalizeDate(metrics.forecastFinish);
  const cycleBudgetTotals = getCycleBudgetTotals(calculatedSchedule);
  const scheduledLaborCost = calculateScheduleLaborCost(calculatedSchedule, catalog);
  const laborCost = cycleBudgetTotals?.laborCost ?? scheduledLaborCost ?? estimatedLaborCost;
  const cashFlow = cycleBudgetTotals && calculatedSchedule
    ? buildCycleBudgetCashFlow(calculatedSchedule, startDate, finishDate)
    : calculatedSchedule
      ? buildScheduleCashFlow(calculatedSchedule, catalog, startDate, finishDate, monthlyServiceBase)
      : buildCashFlow(startDate, finishDate, laborCost, monthlyServiceBase);
  const recurringServiceCost =
    cycleBudgetTotals?.serviceCost ?? cashFlow.reduce((sum, month) => sum + month.serviceCost, 0);
  const totalBudget = cycleBudgetTotals?.totalCost ?? laborCost + recurringServiceCost;
  const scopeHash = buildScenarioMethodologyScopeFingerprint(lines).hash;
  const inputRevision = calculatedSchedule?.inputHash || scopeHash;
  const forecastLedger: ForecastLedger = {
    scenarioId,
    scopeHash,
    inputRevision,
    formulaVersion: "forecast-ledger/v1",
    plannedHours: metrics.totalHours,
    laborCost,
    serviceCost: recurringServiceCost,
    totalCost: totalBudget,
    costPerPercent: totalBudget / 100,
    completeness: resolvedLines.some(item => item.hours > 0 && !item.resolvedResource) ? "partial" : "complete",
    costSource: cycleBudgetTotals
      ? "cycle-budget"
      : calculatedSchedule
        ? "dated-schedule"
        : "estimated-start-rate",
  };
  const totalHeadcount = roleBreakdown.reduce((sum, role) => sum + role.headcount, 0);
  const totalWeeklyLoadHours = roleBreakdown.reduce((sum, role) => sum + role.currentWeeklyCapacityHours, 0);
  const totalWeeklyCapacityCost = roleBreakdown.reduce((sum, role) => sum + role.weeklyCapacityCost, 0);
  const totalRequiredWeeklyCapacityHours = roleBreakdown.reduce(
    (sum, role) => sum + role.requiredWeeklyCapacityHours,
    0
  );
  const totalWeeklyShortageHours = roleBreakdown.reduce((sum, role) => sum + role.weeklyShortageHours, 0);
  const maxSchedulePressure = roleBreakdown.reduce((max, role) => Math.max(max, role.schedulePressure), 0);
  const bottleneckInsights = buildBottleneckInsights(roleBreakdown);
  const teamHealthScore =
    clamp(maxSchedulePressure, 0, 999) +
    totalWeeklyShortageHours / Math.max(totalRequiredWeeklyCapacityHours, 1);

  return {
    scenarioId,
    scenarioName,
    startDate: normalizeDate(startDate),
    finishDate,
    durationDays,
    calendarDays,
    totalHours: forecastLedger.plannedHours,
    laborCost: forecastLedger.laborCost,
    teamCapacityCost,
    recurringServiceCost: forecastLedger.serviceCost,
    totalBudget: forecastLedger.totalCost,
    costPerPercent: forecastLedger.costPerPercent,
    balanceScore: 0,
    roleBreakdown,
    cashFlow,
    totalHeadcount,
    totalWeeklyLoadHours,
    totalWeeklyCapacityCost,
    totalRequiredWeeklyCapacityHours,
    totalWeeklyShortageHours,
    maxSchedulePressure,
    bottleneckInsights,
    teamHealthScore,
    delta: createZeroDelta(),
    forecastLedger,
  };
};

export const buildScenarioComparisonRows = (
  params: BuildScenarioComparisonRowsParams
): ScenarioComparisonRow[] => {
  const {
    items,
    catalog,
    serviceExpenses,
    projectStartDate,
    baselineScenarioId,
  } = params;
  const monthlyServiceBase = calculateMonthlyServiceBase(serviceExpenses);
  const rows = items.map(({ scenario, metrics }) => {
    const startDate = getScenarioStartDate(scenario, projectStartDate);
    return buildScenarioComparisonRow({
      scenarioId: scenario.id,
      scenarioName: scenario.name,
      lines: scenario.lines,
      metrics,
      startDate,
      catalog,
      monthlyServiceBase,
      calculatedSchedule: scenario.calculatedSchedule ?? null,
    });
  });

  const requestedBaseline = rows.find(row => row.scenarioId === baselineScenarioId) ?? rows[0] ?? null;
  const comparableRows = requestedBaseline
    ? rows.filter(row => row.forecastLedger.scopeHash === requestedBaseline.forecastLedger.scopeHash)
    : [];
  const withScores = computeBalanceScores(comparableRows);
  const baselineId = requestedBaseline?.scenarioId ?? null;
  return attachDeltas(withScores, baselineId);
};

export const getRowMetricValue = (row: ScenarioComparisonRow, metric: TopMetric): number => {
  switch (metric) {
    case "duration":
      return row.durationDays;
    case "budget":
      return row.totalBudget;
    case "cost_per_percent":
      return row.costPerPercent;
    case "balance":
    default:
      return row.balanceScore;
  }
};

export const selectTopScenarioRows = (
  rows: ScenarioComparisonRow[],
  metric: TopMetric,
  count = 2
): ScenarioComparisonRow[] => {
  if (rows.length <= 1) return [...rows];
  const sorted = [...rows].sort((a, b) => {
    const metricDiff = getRowMetricValue(a, metric) - getRowMetricValue(b, metric);
    if (Math.abs(metricDiff) > 1e-9) return metricDiff;
    return a.totalBudget - b.totalBudget;
  });
  return sorted.slice(0, Math.max(1, count));
};
