import { withTrialCapacity } from "./trialCapacity";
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
  ScenarioCatalog,
  ScenarioLine,
  ServiceExpense,
  TaskType,
  WorkNorm,
} from "@/lib/types";
import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import { formatWorkHours } from "@/lib/workHoursFormat";
import { buildScenarioMethodologyScopeFingerprint } from "@/lib/scenarios/methodologyProtocol";
import { calculateScenarioCosts, calculateScenarioFixedCosts, reconcileScenarioMoneyParts, roundScenarioMoney, type ScenarioCostTotals } from "./costs";
import { formatProjectDateKey, parseProjectDateKey, createProjectDate, getProjectDateParts, DEFAULT_PROJECT_REPORTING_TIMEZONE } from "@/lib/schedule/projectTimeZone";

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
  serviceExpenses: ServiceExpense[];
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

const toIsoMonth = (date: Date): string => formatProjectDateKey(date).slice(0, 7);
const parseIsoMonth = (value: string): Date => parseProjectDateKey(`${value}-01`);
const getMonthLabel = (monthKey: string): string =>
  parseIsoMonth(monthKey).toLocaleDateString("ru-RU", { month: "short", year: "2-digit", timeZone: DEFAULT_PROJECT_REPORTING_TIMEZONE });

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

const monthEndDate = (monthStart: Date): Date => {
  const { year, month } = getProjectDateParts(monthStart);
  return createProjectDate(year, month, 0);
};
const enumerateMonthsInclusive = (startDate: Date, finishDate: Date): Date[] => {
  const { year, month } = getProjectDateParts(startDate);
  const finish = normalizeDate(finishDate);
  const result: Date[] = [];
  for (let index = month - 1, current = createProjectDate(year, index, 1); current <= finish;
    current = createProjectDate(year, ++index, 1)) result.push(current);
  return result;
};
const getMonthRangeOverlapDaysInclusive = (monthStart: Date, rangeStart: Date, rangeFinish: Date): number => {
  const start = Math.max(normalizeDate(monthStart).getTime(), normalizeDate(rangeStart).getTime());
  const end = Math.min(monthEndDate(monthStart).getTime(), normalizeDate(rangeFinish).getTime());
  return end < start ? 0 : Math.floor((end - start) / DAY_MS) + 1;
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
  catalog: ScenarioCatalog,
  datedCosts?: ScenarioCostTotals | null,
): ScenarioRoleBreakdown[] => {
  const roleMap = new Map<string, RoleBucket>();
  const resourcesById = new Map(catalog.resources.map(resource => [resource.id, resource]));
  const roleById = new Map(catalog.roles.map(role => [role.id, role]));
  const linesById = new Map(resolvedLines.map(item => [item.line.id, item]));
  const datedRows = datedCosts?.taskLaborCosts?.flatMap(cost => {
    const item = linesById.get(cost.lineId);
    if (!item) return [];
    const resolvedResource = resourcesById.get(cost.resourceId ?? "") ?? null;
    return [{ ...item, resolvedResource, ...resolveRoleInfo(item.line, item.taskType, resolvedResource, roleById),
      hours: cost.hours, laborCost: cost.cost }];
  });
  (datedRows ?? resolvedLines).forEach(item => {
    const bucket = getRoleBucket(roleMap, item.roleId, item.roleName, item.roleColor);
    bucket.workHours += item.hours;
    bucket.laborCost += item.laborCost;
    if (item.resolvedResource?.id) {
      bucket.resourceIds.add(item.resolvedResource.id);
    }
  });

  Object.entries(datedCosts?.administrativeLaborCosts ?? {}).forEach(([resourceId, cost]) => {
    if (cost <= 0) return;
    const resource = resourcesById.get(resourceId);
    const roleId = resource?.roleId ?? UNASSIGNED_ROLE_ID;
    const role = roleById.get(roleId);
    const bucket = getRoleBucket(roleMap, roleId, role?.name ?? UNASSIGNED_ROLE_NAME, role?.color ?? UNASSIGNED_ROLE_COLOR);
    bucket.laborCost += cost;
    bucket.resourceIds.add(resourceId);
  });
  if (datedCosts && !datedCosts.issues.length) {
    const buckets = [...roleMap.values()];
    const amounts = reconcileScenarioMoneyParts(buckets.map(bucket => bucket.laborCost), datedCosts.laborCost);
    buckets.forEach((bucket, index) => { bucket.laborCost = amounts[index]; });
  }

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

const buildScheduleCashFlow = (
  schedule: ScenarioCalculatedSchedule | null,
  catalog: ScenarioCatalog,
  startDate: Date,
  finishDate: Date,
  serviceExpenses: ServiceExpense[],
  estimatedLaborCost: number,
  laborCost: number,
  serviceCost: number,
): ScenarioCashFlowMonth[] => {
  const months = enumerateMonthsInclusive(startDate, finishDate);
  const rows = months.map(monthStart => {
    const monthKey = toIsoMonth(monthStart);
    const startKey = formatProjectDateKey(startDate);
    const finishKey = formatProjectDateKey(finishDate);
    const first = `${monthKey}-01`;
    const last = formatProjectDateKey(monthEndDate(monthStart));
    const range = { startDate: first < startKey ? startKey : first, endDate: last > finishKey ? finishKey : last };
    const totals = schedule ? calculateScenarioCosts({ schedule, catalog, serviceExpenses, ...range })
      : calculateScenarioFixedCosts({ catalog, serviceExpenses, ...range });
    const estimatedShare = getMonthRangeOverlapDaysInclusive(monthStart, startDate, finishDate) / getScenarioRangeDays(startDate, finishDate);
    const teamCost = roundScenarioMoney(totals.laborCost + (schedule ? 0 : estimatedLaborCost * estimatedShare));
    return { monthKey, monthLabel: getMonthLabel(monthKey), teamCost, serviceCost: totals.serviceCost,
      totalCost: totals.totalCost === null ? Number.NaN : teamCost + totals.serviceCost };
  });
  const labor = reconcileScenarioMoneyParts(rows.map(row => row.teamCost), laborCost);
  const services = reconcileScenarioMoneyParts(rows.map(row => row.serviceCost), serviceCost);
  return rows.map((row, index) => ({ ...row, teamCost: labor[index], serviceCost: services[index],
    totalCost: Number.isFinite(row.totalCost) ? roundScenarioMoney(labor[index] + services[index]) : row.totalCost }));
};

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
    serviceExpenses,
    calculatedSchedule,
  } = params;
  const calendarDays = Math.max(1, Math.round(calculatedSchedule?.totalCalendarDays ?? metrics.forecastCalendarDurationDays));
  const durationDays = Math.max(1, Math.round(calculatedSchedule?.totalDurationDays ?? metrics.forecastDurationDays));
  const activeWeeks = Math.max(1 / 7, calendarDays / 7);
  const resolvedLines = resolveLineRows(lines, startDate, catalog);
  const estimatedLaborCost = resolvedLines.reduce((sum, item) => sum + item.laborCost, 0);
  const finishDate = calculatedSchedule ? parseProjectDateKey(calculatedSchedule.forecastFinish) : normalizeDate(metrics.forecastFinish);
  const fixed = calculateScenarioFixedCosts({ catalog, serviceExpenses, startDate, endDate: finishDate });
  const dated = calculatedSchedule ? calculateScenarioCosts({ schedule: calculatedSchedule, catalog, serviceExpenses,
    startDate: formatProjectDateKey(startDate), endDate: formatProjectDateKey(finishDate) }) : null;
  const laborCost = dated?.laborCost ?? roundScenarioMoney(estimatedLaborCost + fixed.laborCost);
  const roleBreakdown = buildRoleBreakdown(resolvedLines, startDate, activeWeeks, catalog, dated ?? { ...fixed, laborCost });
  const teamCapacityCost = roleBreakdown.reduce((sum, role) => sum + role.capacityCost, 0);
  const recurringServiceCost = dated?.serviceCost ?? fixed.serviceCost;
  const totalBudget = dated ? dated.totalCost ?? Number.NaN : fixed.totalCost === null ? Number.NaN : laborCost + recurringServiceCost;
  const cashFlow = buildScheduleCashFlow(calculatedSchedule ?? null, catalog, startDate, finishDate, serviceExpenses, estimatedLaborCost, laborCost, recurringServiceCost);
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
    completeness: (dated?.issues.length || fixed.issues.length || resolvedLines.some(item => item.hours > 0 && !item.resolvedResource)) ? "partial" : "complete",
    costSource: calculatedSchedule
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
  const rows = items.map(({ scenario, metrics }) => {
    const startDate = getScenarioStartDate(scenario, projectStartDate);
    return buildScenarioComparisonRow({
      scenarioId: scenario.id,
      scenarioName: scenario.name,
      lines: scenario.lines,
      metrics,
      startDate,
      catalog: withTrialCapacity(catalog, scenario.planningConstraint),
      serviceExpenses,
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
