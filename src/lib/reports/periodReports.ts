import { collectSegmentWorkingDates } from "@/lib/gantt/segments";
import { buildAdministrativeWorkloadAnalytics } from "@/lib/administrativeWorkload";
import {
  findReportingEffectiveEntry,
  formatReportingDateKey,
  normalizeReportingDate,
  resolveReportingPeriodByIdOrDate,
} from "@/lib/reportingCalendar";
import { getTaskWorkingDates, isWorkingDay } from "@/lib/schedule/dates";
import taskLoadModel from "@/lib/schedule/taskLoadModel";
import type { Group, ProjectSnapshot, ReportingPeriod, Task, TaskAssignment, WorkNorm } from "@/lib/types";
import { formatWorkHours } from "@/lib/workHoursFormat";

const { resolveTaskLoadModel: resolveTaskLoadModelModel } = taskLoadModel;

export type PeriodReportKind = "day" | "week" | "cycle" | "quarter";

export type PeriodReportRange = {
  id: string;
  kind: PeriodReportKind;
  label: string;
  startDate: Date;
  endDate: Date;
};

export type PeriodPlanSummary = {
  plannedHours: number;
  plannedLaborCost: number;
  plannedServiceCost: number;
  plannedCost: number;
  plannedProgressStart: number | null;
  plannedProgressEnd: number | null;
  plannedProgressDelta: number | null;
  plannedCostPer1Percent: number | null;
};

export type PeriodPlanGroupRow = {
  groupId: string;
  groupLabel: string;
  isServiceRow: boolean;
  plannedHours: number;
  plannedCost: number;
  plannedProgressStart: number | null;
  plannedProgressEnd: number | null;
  plannedProgressDelta: number | null;
  plannedCostPer1Percent: number | null;
};

export type PeriodPlanResourceTaskRow = {
  resourceId: string;
  resourceLabel: string;
  telegramTag?: string;
  taskId: string;
  taskLabel: string;
  groupId: string;
  groupLabel: string;
  plannedHours: number;
  plannedCost: number;
};

export type PeriodPlanReport = {
  range: PeriodReportRange;
  summary: PeriodPlanSummary;
  groupRows: PeriodPlanGroupRow[];
  resourceTaskRows: PeriodPlanResourceTaskRow[];
};

export type PeriodPlanFactSummary = {
  plannedHours: number;
  actualHours: number;
  deltaHours: number;
  plannedLaborCost: number;
  actualLaborCost: number;
  deltaLaborCost: number;
  plannedServiceCost: number;
  actualServiceCost: number;
  deltaServiceCost: number;
  plannedCost: number;
  actualCost: number;
  deltaCost: number;
  plannedProgressStart: number | null;
  plannedProgressEnd: number | null;
  plannedProgressDelta: number | null;
  actualProgressStart: number | null;
  actualProgressEnd: number | null;
  actualProgressDelta: number | null;
  plannedCostPer1Percent: number | null;
  actualCostPer1Percent: number | null;
  deltaCostPer1Percent: number | null;
};

export type PeriodPlanFactGroupRow = {
  groupId: string;
  groupLabel: string;
  isServiceRow: boolean;
  plannedHours: number;
  actualHours: number;
  deltaHours: number;
  plannedCost: number;
  actualCost: number;
  deltaCost: number;
  plannedProgressStart: number | null;
  plannedProgressEnd: number | null;
  plannedProgressDelta: number | null;
  actualProgressStart: number | null;
  actualProgressEnd: number | null;
  actualProgressDelta: number | null;
  plannedCostPer1Percent: number | null;
  actualCostPer1Percent: number | null;
  deltaCostPer1Percent: number | null;
};

export type PeriodPlanFactReport = {
  range: PeriodReportRange;
  summary: PeriodPlanFactSummary;
  groupRows: PeriodPlanFactGroupRow[];
};

export type PeriodPlanFactSummaryIndexRow = {
  range: PeriodReportRange;
  summary: PeriodPlanFactSummary;
  hasActualData: boolean;
};

export type PeriodReportMarkdownPayload = {
  generatedAt: Date;
  mode: "plan" | "plan-fact";
  range: PeriodReportRange;
  planReport?: PeriodPlanReport | null;
  planFactReport?: PeriodPlanFactReport | null;
};

export const AUTO_PLAN_BASELINE_PREFIX = "AUTO_PLAN";

const SERVICE_ROW_ID = "__services__";
const SERVICE_ROW_LABEL = "Сервисы";
const ADMINISTRATIVE_ROW_ID = "__administrative_workload__";
const ADMINISTRATIVE_ROW_LABEL = "Админка";

type NumericSeries = Map<string, number>;

type ProgressMetrics = {
  start: number | null;
  end: number | null;
  delta: number | null;
};

export type AssignmentPoint = {
  task: Task;
  assignment: TaskAssignment;
  dateKey: string;
  date: Date;
  hours: number;
  cost: number;
};

const roundHours = (value: number) => Math.round(value * 10000) / 10000;
const roundMoney = (value: number) => Math.round(value * 100) / 100;
const roundPercent = (value: number) => Math.round(value * 100) / 100;

const formatDateKey = formatReportingDateKey;

const parseDateKey = (value: string) => normalizeReportingDate(value) ?? new Date(Number.NaN);

const normalizePeriodDate = (value: Date) => normalizeReportingDate(value) ?? new Date(Number.NaN);

export const parsePeriodReportDayValue = (value: string): Date | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = parseDateKey(value);
  return isDateValid(parsed) ? parsed : null;
};

const formatShortDate = (date: Date) => {
  const [year, month, day] = formatDateKey(date).split("-");
  return `${day}.${month}.${year.slice(-2)}`;
};

const formatFullDate = (date: Date) => {
  const [year, month, day] = formatDateKey(date).split("-");
  return `${day}.${month}.${year}`;
};

const isDateValid = (date: Date) => !Number.isNaN(date.getTime());

const normalizeRange = (range: PeriodReportRange): PeriodReportRange => {
  const start = normalizePeriodDate(range.startDate);
  const end = normalizePeriodDate(range.endDate);
  if (start.getTime() <= end.getTime()) {
    return {
      ...range,
      startDate: start,
      endDate: end,
    };
  }
  return {
    ...range,
    startDate: end,
    endDate: start,
  };
};

const isDateInRange = (date: Date, start: Date, end: Date) => {
  const t = normalizePeriodDate(date).getTime();
  const a = normalizePeriodDate(start).getTime();
  const b = normalizePeriodDate(end).getTime();
  return t >= a && t <= b;
};

const addSeriesValue = (series: NumericSeries, dateKey: string, value: number) => {
  if (!Number.isFinite(value) || value <= 0) return;
  series.set(dateKey, (series.get(dateKey) || 0) + value);
};

const sumSeries = (series: NumericSeries, predicate: (date: Date) => boolean) => {
  let total = 0;
  series.forEach((value, dateKey) => {
    if (!Number.isFinite(value) || value <= 0) return;
    const date = parseDateKey(dateKey);
    if (!isDateValid(date)) return;
    if (!predicate(date)) return;
    total += value;
  });
  return total;
};

const getSeriesTotal = (series: NumericSeries) => sumSeries(series, () => true);

const getRangeSeries = (series: NumericSeries, start: Date, end: Date) =>
  sumSeries(series, date => isDateInRange(date, start, end));

const getSeriesBeforeDate = (series: NumericSeries, boundaryDate: Date) => {
  const boundary = normalizePeriodDate(boundaryDate).getTime();
  return sumSeries(series, date => normalizePeriodDate(date).getTime() < boundary);
};

const getSeriesToDateInclusive = (series: NumericSeries, boundaryDate: Date) => {
  const boundary = normalizePeriodDate(boundaryDate).getTime();
  return sumSeries(series, date => normalizePeriodDate(date).getTime() <= boundary);
};

const getResourceDisplayName = (snapshot: ProjectSnapshot, resourceId: string) => {
  const resource = snapshot.resources.find(item => item.id === resourceId);
  if (!resource) return "Без имени";
  const firstName = (resource.firstName || "").trim();
  const lastName = (resource.lastName || "").trim();
  if (firstName && lastName) return `${firstName} ${lastName}`;
  if (firstName) return firstName;
  if (resource.nickname) return resource.nickname;
  return "Без имени";
};

const getResourceTelegramTag = (snapshot: ProjectSnapshot, resourceId: string) => {
  const resource = snapshot.resources.find(item => item.id === resourceId);
  return resource?.telegramTag?.trim() || "";
};

const getHourlyRateForDate = (snapshot: ProjectSnapshot, resourceId: string, date: Date) => {
  const entries = (snapshot.resourceRates || []).filter(entry => entry.resourceId === resourceId);
  const matched = findReportingEffectiveEntry(entries, date, entry => entry.effectiveDate);
  if (matched && typeof matched.hourlyRate === "number") return matched.hourlyRate;
  const resource = snapshot.resources.find(item => item.id === resourceId);
  return resource?.hourlyRate ?? 0;
};

const getPlannedTaskDailyHours = (
  task: Task,
  workNormByTaskTypeId: Map<string, WorkNorm>
): Record<string, number> => {
  const loadModel = resolveTaskLoadModelModel(task, {
    norm: task.taskTypeId ? workNormByTaskTypeId.get(task.taskTypeId) ?? null : null,
    getWorkingDateKeys: (taskWindow) =>
      getTaskWorkingDates(taskWindow as Task).map((date) => formatDateKey(date)),
    getSegmentWorkingDateKeys: (taskWindow, segment) =>
      collectSegmentWorkingDates(
        segment as NonNullable<Task["segments"]>[number],
        new Set(taskWindow.manualWorkingDates ?? []),
        !isWorkingDay(
          segment.startDate instanceof Date ? segment.startDate : new Date(segment.startDate ?? new Date())
        )
      ).map((date) => formatDateKey(date)),
  });

  const normalized: Record<string, number> = {};
  Object.entries(loadModel.dailyHoursByDate).forEach(([dateKey, hours]) => {
    normalized[dateKey] = roundHours(hours);
  });
  return normalized;
};

const getActualAssignmentDailyHours = (assignment: TaskAssignment): Record<string, number> => {
  const daily = assignment.actualDaily && Object.keys(assignment.actualDaily).length > 0 ? assignment.actualDaily : null;
  if (daily) {
    const normalized: Record<string, number> = {};
    Object.entries(daily).forEach(([dateKey, hours]) => {
      if (typeof hours !== "number" || !Number.isFinite(hours) || hours <= 0) return;
      normalized[dateKey] = hours;
    });
    return normalized;
  }

  return {};
};

export const collectPlannedAssignmentPoints = (snapshot: ProjectSnapshot): AssignmentPoint[] => {
  const points: AssignmentPoint[] = [];
  const assignmentsByTaskId = new Map<string, TaskAssignment[]>();
  const workNormByTaskTypeId = new Map(snapshot.workNorms.map((norm) => [norm.taskTypeId, norm]));

  snapshot.assignments.forEach(assignment => {
    if (!assignmentsByTaskId.has(assignment.taskId)) {
      assignmentsByTaskId.set(assignment.taskId, []);
    }
    assignmentsByTaskId.get(assignment.taskId)?.push(assignment);
  });

  snapshot.tasksData.forEach(task => {
    if (task.isParent) return;

    const daily = getPlannedTaskDailyHours(task, workNormByTaskTypeId);
    const dateKeys = Object.keys(daily);
    if (dateKeys.length === 0) return;

    const taskAssignments = (assignmentsByTaskId.get(task.id) || []).filter(assignment => Boolean(assignment.resourceId));
    if (taskAssignments.length === 0) return;

    const totalUnits = taskAssignments.reduce((sum, assignment) => {
      const units = Number.isFinite(assignment.units) ? Math.max(0, assignment.units) : 0;
      return sum + units;
    }, 0);
    const fallbackShare = 1 / taskAssignments.length;

    taskAssignments.forEach(assignment => {
      const units = Number.isFinite(assignment.units) ? Math.max(0, assignment.units) : 0;
      const share = totalUnits > 0 ? units / totalUnits : fallbackShare;
      if (!Number.isFinite(share) || share <= 0) return;

      dateKeys.forEach(dateKey => {
        const plannedTaskHours = daily[dateKey];
        const hours = roundHours(plannedTaskHours * share);
        if (!Number.isFinite(hours) || hours <= 0) return;

        const date = parseDateKey(dateKey);
        if (!isDateValid(date)) return;

        const rate = getHourlyRateForDate(snapshot, assignment.resourceId, date);
        points.push({
          task,
          assignment,
          dateKey,
          date,
          hours,
          cost: hours * rate,
        });
      });
    });
  });

  return points;
};

export const collectActualAssignmentPoints = (snapshot: ProjectSnapshot): AssignmentPoint[] => {
  const tasksById = new Map(snapshot.tasksData.map(task => [task.id, task]));
  const points: AssignmentPoint[] = [];

  snapshot.assignments.forEach(assignment => {
    const task = tasksById.get(assignment.taskId) || null;
    if (!task || task.isParent) return;

    const daily = getActualAssignmentDailyHours(assignment);
    Object.entries(daily).forEach(([dateKey, hours]) => {
      const date = parseDateKey(dateKey);
      if (!isDateValid(date)) return;
      const rate = getHourlyRateForDate(snapshot, assignment.resourceId, date);
      points.push({
        task,
        assignment,
        dateKey,
        date,
        hours,
        cost: hours * rate,
      });
    });
  });

  return points;
};

const getProgressMetrics = (baselineHoursSeries: NumericSeries, _actualHoursSeries: NumericSeries, range: PeriodReportRange) => {
  const baselineTotal = getSeriesTotal(baselineHoursSeries);
  if (!Number.isFinite(baselineTotal) || baselineTotal <= 0) {
    return {
      planned: { start: null, end: null, delta: null },
      actual: { start: null, end: null, delta: null },
    };
  }

  const plannedBefore = getSeriesBeforeDate(baselineHoursSeries, range.startDate);
  const plannedToEnd = getSeriesToDateInclusive(baselineHoursSeries, range.endDate);

  const plannedStart = roundPercent((plannedBefore / baselineTotal) * 100);
  const plannedEnd = roundPercent((plannedToEnd / baselineTotal) * 100);
  const plannedDelta = roundPercent(plannedEnd - plannedStart);

  return {
    planned: {
      start: plannedStart,
      end: plannedEnd,
      delta: plannedDelta,
    },
    actual: { start: null, end: null, delta: null },
  };
};

const getOrCreateSeries = (map: Map<string, NumericSeries>, key: string) => {
  const existing = map.get(key);
  if (existing) return existing;
  const created: NumericSeries = new Map();
  map.set(key, created);
  return created;
};

const compareByGroupOrder = (
  groupA: Group | null,
  groupB: Group | null,
  fallbackA: string,
  fallbackB: string
) => {
  if (groupA && groupB) {
    if (groupA.order !== groupB.order) return groupA.order - groupB.order;
    return groupA.name.localeCompare(groupB.name, "ru", { sensitivity: "base" });
  }
  if (groupA) return -1;
  if (groupB) return 1;
  return fallbackA.localeCompare(fallbackB, "ru", { sensitivity: "base" });
};

const formatHoursMarkdown = (value: number) => `${formatWorkHours(value)} ч`;
const formatMoneyMarkdown = (value: number) => `$${roundMoney(value).toFixed(1)}`;
const formatCostPer1Markdown = (value: number | null) => (value === null ? "—" : `$${roundMoney(value).toFixed(2)}`);

const escapeMd = (value: string) => value.replace(/\|/g, "\\|").replace(/\n/g, " ").trim();

const formatTelegramTag = (value?: string | null) => {
  const normalized = (value || "").trim();
  if (!normalized) return "—";
  return normalized.startsWith("@") ? normalized : `@${normalized}`;
};

const buildPlanReportTitle = (range: PeriodReportRange) => {
  if (range.kind === "day") return `Daily План ${formatShortDate(range.startDate)}`;
  if (range.kind === "week") {
    return `Weekly План ${formatShortDate(range.startDate)}-${formatShortDate(range.endDate)}`;
  }
  if (range.kind === "cycle") return `Cycle План ${range.label}`;
  return `Quarter План ${range.label}`;
};

export const buildPeriodReportTitle = (mode: "plan" | "plan-fact", range: PeriodReportRange) => {
  return mode === "plan" ? buildPlanReportTitle(range) : `План-факт ${range.label}`;
};

const buildHeader = (range: PeriodReportRange, mode: "plan" | "plan-fact") => {
  if (mode === "plan") return `# ${escapeMd(buildPlanReportTitle(range))}`;
  return `# План-факт периода: ${escapeMd(range.label)}\n\nПериод: ${formatFullDate(range.startDate)} — ${formatFullDate(
    range.endDate
  )}`;
};

const buildProgressText = (metrics: ProgressMetrics) => {
  if (metrics.start === null || metrics.end === null || metrics.delta === null) return "—";
  return `${metrics.start.toFixed(2)}% -> ${metrics.end.toFixed(2)}% (Δ ${metrics.delta.toFixed(2)}%)`;
};

const buildTable = (headers: string[], rows: string[][]) => {
  const head = `| ${headers.join(" | ")} |`;
  const separator = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map(row => `| ${row.join(" | ")} |`).join("\n");
  return `${head}\n${separator}${body ? `\n${body}` : ""}`;
};

export const calculateCostPer1Percent = (cost: number, progressDelta: number | null) => {
  if (progressDelta === null || !Number.isFinite(progressDelta) || progressDelta <= 0) return null;
  if (!Number.isFinite(cost)) return null;
  return roundMoney(cost / progressDelta);
};

export const buildAutoPlanBaselinePrefix = (range: PeriodReportRange) => {
  return `${AUTO_PLAN_BASELINE_PREFIX}::${range.kind}::${range.id}::`;
};

export const createAutoPlanBaselineName = (range: PeriodReportRange, now: Date = new Date()) => {
  const timestamp = now.toISOString();
  return `${buildAutoPlanBaselinePrefix(range)}${range.label}::${timestamp}`;
};

export const isAutoPlanBaselineForRange = (name: string, range: PeriodReportRange) => {
  return name.startsWith(buildAutoPlanBaselinePrefix(range));
};

export const resolveReportRange = (params: {
  kind: PeriodReportKind;
  reportingPeriods: ReportingPeriod[];
  periodId?: string;
  dayDate?: Date | null;
}): PeriodReportRange | null => {
  const { kind, reportingPeriods, periodId, dayDate } = params;

  const createRangeFromReportingPeriod = (
    periodKind: Exclude<PeriodReportKind, "day">,
    period: ReportingPeriod | null,
  ): PeriodReportRange | null => {
    if (!period) return null;
    return normalizeRange({
      id: period.id,
      kind: periodKind,
      label: period.label,
      startDate: new Date(period.startDate),
      endDate: new Date(period.endDate),
    });
  };

  if (kind === "day") {
    if (!dayDate || !isDateValid(dayDate)) return null;
    const normalizedDate = normalizePeriodDate(dayDate);
    return {
      id: `day-${formatDateKey(normalizedDate)}`,
      kind,
      label: `День ${formatShortDate(normalizedDate)}`,
      startDate: normalizedDate,
      endDate: normalizedDate,
    };
  }

  if (kind === "week") {
    const canonical = resolveReportingPeriodByIdOrDate({
      kind,
      periodId,
      dayDate: dayDate && isDateValid(dayDate) ? dayDate : undefined,
    });
    const canonicalRange = createRangeFromReportingPeriod(kind, canonical);
    if (canonicalRange) return canonicalRange;
  }

  const canonicalById = periodId ? resolveReportingPeriodByIdOrDate({ kind, periodId }) : null;
  const canonicalByIdRange = createRangeFromReportingPeriod(kind, canonicalById);
  if (canonicalByIdRange) return canonicalByIdRange;

  const periods = reportingPeriods
    .filter(period => period.kind === kind)
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (periods.length === 0) return null;

  const matched = periodId ? periods.find(period => period.id === periodId) : periods[0];
  if (!matched) return null;

  const canonical = resolveReportingPeriodByIdOrDate({ kind, periodId: matched.id });
  return createRangeFromReportingPeriod(kind, canonical || matched);
};

type PeriodPlanFactAggregation = {
  baselineHoursSeries: NumericSeries;
  baselineCostSeries: NumericSeries;
  currentHoursSeries: NumericSeries;
  currentCostSeries: NumericSeries;
  baselineHoursByGroup: Map<string, NumericSeries>;
  baselineCostByGroup: Map<string, NumericSeries>;
  currentHoursByGroup: Map<string, NumericSeries>;
  currentCostByGroup: Map<string, NumericSeries>;
};

const buildPeriodPlanFactAggregation = (
  baseline: ProjectSnapshot,
  current: ProjectSnapshot,
): PeriodPlanFactAggregation => {
  const aggregation: PeriodPlanFactAggregation = {
    baselineHoursSeries: new Map(),
    baselineCostSeries: new Map(),
    currentHoursSeries: new Map(),
    currentCostSeries: new Map(),
    baselineHoursByGroup: new Map(),
    baselineCostByGroup: new Map(),
    currentHoursByGroup: new Map(),
    currentCostByGroup: new Map(),
  };

  collectPlannedAssignmentPoints(baseline).forEach(point => {
    addSeriesValue(aggregation.baselineHoursSeries, point.dateKey, point.hours);
    addSeriesValue(aggregation.baselineCostSeries, point.dateKey, point.cost);
    const groupId = point.task.groupId || "—";
    addSeriesValue(getOrCreateSeries(aggregation.baselineHoursByGroup, groupId), point.dateKey, point.hours);
    addSeriesValue(getOrCreateSeries(aggregation.baselineCostByGroup, groupId), point.dateKey, point.cost);
  });

  collectActualAssignmentPoints(current).forEach(point => {
    addSeriesValue(aggregation.currentHoursSeries, point.dateKey, point.hours);
    addSeriesValue(aggregation.currentCostSeries, point.dateKey, point.cost);
    const groupId = point.task.groupId || "—";
    addSeriesValue(getOrCreateSeries(aggregation.currentHoursByGroup, groupId), point.dateKey, point.hours);
    addSeriesValue(getOrCreateSeries(aggregation.currentCostByGroup, groupId), point.dateKey, point.cost);
  });

  return aggregation;
};

const buildPeriodPlanFactSummaryFromAggregation = ({
  baseline,
  current,
  range,
  aggregation,
}: {
  baseline: ProjectSnapshot;
  current: ProjectSnapshot;
  range: PeriodReportRange;
  aggregation: PeriodPlanFactAggregation;
}): PeriodPlanFactSummaryIndexRow => {
  const plannedHours = roundHours(getRangeSeries(aggregation.baselineHoursSeries, range.startDate, range.endDate));
  const actualHours = roundHours(getRangeSeries(aggregation.currentHoursSeries, range.startDate, range.endDate));
  const administrativePlan = buildAdministrativeWorkloadAnalytics({
    snapshot: baseline,
    startDate: range.startDate,
    endDate: range.endDate,
  });
  const administrativeActual = buildAdministrativeWorkloadAnalytics({
    snapshot: current,
    startDate: range.startDate,
    endDate: range.endDate,
  });
  const totalPlannedHours = roundHours(plannedHours + administrativePlan.plannedHours);
  const totalActualHours = roundHours(actualHours + administrativeActual.actualHours);
  const plannedLaborCost = roundMoney(
    getRangeSeries(aggregation.baselineCostSeries, range.startDate, range.endDate)
      + administrativePlan.plannedCost
  );
  const actualLaborCost = roundMoney(
    getRangeSeries(aggregation.currentCostSeries, range.startDate, range.endDate)
      + administrativeActual.actualCost
  );
  const plannedServiceCost = roundMoney(
    (baseline.serviceExpenses || [])
      .filter(expense => expense.kind === "plan")
      .filter(expense => isDateInRange(expense.date, range.startDate, range.endDate))
      .reduce((sum, expense) => sum + (expense.amount || 0), 0)
  );
  const actualServiceCost = roundMoney(
    (current.serviceExpenses || [])
      .filter(expense => expense.kind === "actual")
      .filter(expense => isDateInRange(expense.date, range.startDate, range.endDate))
      .reduce((sum, expense) => sum + (expense.amount || 0), 0)
  );
  const plannedCost = roundMoney(plannedLaborCost + plannedServiceCost);
  const actualCost = roundMoney(actualLaborCost + actualServiceCost);
  const totalProgress = getProgressMetrics(
    aggregation.baselineHoursSeries,
    aggregation.currentHoursSeries,
    range
  );
  const plannedCostPer1Percent = calculateCostPer1Percent(plannedCost, totalProgress.planned.delta);
  const actualCostPer1Percent = null;

  return {
    range,
    hasActualData: totalActualHours > 0 || actualServiceCost > 0,
    summary: {
      plannedHours: totalPlannedHours,
      actualHours: totalActualHours,
      deltaHours: roundHours(totalActualHours - totalPlannedHours),
      plannedLaborCost,
      actualLaborCost,
      deltaLaborCost: roundMoney(actualLaborCost - plannedLaborCost),
      plannedServiceCost,
      actualServiceCost,
      deltaServiceCost: roundMoney(actualServiceCost - plannedServiceCost),
      plannedCost,
      actualCost,
      deltaCost: roundMoney(actualCost - plannedCost),
      plannedProgressStart: totalProgress.planned.start,
      plannedProgressEnd: totalProgress.planned.end,
      plannedProgressDelta: totalProgress.planned.delta,
      actualProgressStart: totalProgress.actual.start,
      actualProgressEnd: totalProgress.actual.end,
      actualProgressDelta: totalProgress.actual.delta,
      plannedCostPer1Percent,
      actualCostPer1Percent,
      deltaCostPer1Percent:
        plannedCostPer1Percent === null || actualCostPer1Percent === null
          ? null
          : roundMoney(actualCostPer1Percent - plannedCostPer1Percent),
    },
  };
};

export const buildPeriodPlanFactSummaryIndex = (params: {
  baseline: ProjectSnapshot;
  current: ProjectSnapshot;
  ranges: PeriodReportRange[];
}): PeriodPlanFactSummaryIndexRow[] => {
  const aggregation = buildPeriodPlanFactAggregation(params.baseline, params.current);
  return params.ranges.map(rawRange =>
    buildPeriodPlanFactSummaryFromAggregation({
      baseline: params.baseline,
      current: params.current,
      range: normalizeRange(rawRange),
      aggregation,
    })
  );
};

export const buildPeriodPlanReport = (params: {
  baseline: ProjectSnapshot;
  range: PeriodReportRange;
}): PeriodPlanReport => {
  const range = normalizeRange(params.range);
  const baselinePoints = collectPlannedAssignmentPoints(params.baseline);

  const baselineHoursSeries: NumericSeries = new Map();
  const baselineCostSeries: NumericSeries = new Map();
  const baselineHoursByGroup = new Map<string, NumericSeries>();
  const baselineCostByGroup = new Map<string, NumericSeries>();

  const resourceTaskRows = new Map<string, PeriodPlanResourceTaskRow>();
  const groupById = new Map(params.baseline.groups.map(group => [group.id, group]));

  baselinePoints.forEach(point => {
    addSeriesValue(baselineHoursSeries, point.dateKey, point.hours);
    addSeriesValue(baselineCostSeries, point.dateKey, point.cost);

    const groupId = point.task.groupId || "—";
    addSeriesValue(getOrCreateSeries(baselineHoursByGroup, groupId), point.dateKey, point.hours);
    addSeriesValue(getOrCreateSeries(baselineCostByGroup, groupId), point.dateKey, point.cost);

    if (!isDateInRange(point.date, range.startDate, range.endDate)) return;

    const rowKey = `${point.assignment.resourceId}::${point.task.id}`;
    const group = groupById.get(groupId) || null;
    const row = resourceTaskRows.get(rowKey) || {
      resourceId: point.assignment.resourceId,
      resourceLabel: getResourceDisplayName(params.baseline, point.assignment.resourceId),
      telegramTag: getResourceTelegramTag(params.baseline, point.assignment.resourceId),
      taskId: point.task.id,
      taskLabel: point.task.name,
      groupId,
      groupLabel: group?.name || "—",
      plannedHours: 0,
      plannedCost: 0,
    };
    row.plannedHours += point.hours;
    row.plannedCost += point.cost;
    resourceTaskRows.set(rowKey, row);
  });

  const administrative = buildAdministrativeWorkloadAnalytics({
    snapshot: params.baseline,
    startDate: range.startDate,
    endDate: range.endDate,
  });
  const plannedHours = roundHours(
    getRangeSeries(baselineHoursSeries, range.startDate, range.endDate) + administrative.plannedHours
  );
  const plannedLaborCost = roundMoney(
    getRangeSeries(baselineCostSeries, range.startDate, range.endDate) + administrative.plannedCost
  );
  const plannedServiceCost = roundMoney(
    (params.baseline.serviceExpenses || [])
      .filter(expense => expense.kind === "plan")
      .filter(expense => isDateInRange(expense.date, range.startDate, range.endDate))
      .reduce((sum, expense) => sum + (expense.amount || 0), 0)
  );
  const plannedCost = roundMoney(plannedLaborCost + plannedServiceCost);

  const totalProgress = getProgressMetrics(baselineHoursSeries, baselineHoursSeries, range).planned;
  const summary: PeriodPlanSummary = {
    plannedHours,
    plannedLaborCost,
    plannedServiceCost,
    plannedCost,
    plannedProgressStart: totalProgress.start,
    plannedProgressEnd: totalProgress.end,
    plannedProgressDelta: totalProgress.delta,
    plannedCostPer1Percent: calculateCostPer1Percent(plannedCost, totalProgress.delta),
  };

  const groupRows: PeriodPlanGroupRow[] = [];
  Array.from(baselineHoursByGroup.keys()).forEach(groupId => {
    const hoursSeries = baselineHoursByGroup.get(groupId) || new Map();
    const costSeries = baselineCostByGroup.get(groupId) || new Map();
    const plannedGroupHours = roundHours(getRangeSeries(hoursSeries, range.startDate, range.endDate));
    const plannedGroupCost = roundMoney(getRangeSeries(costSeries, range.startDate, range.endDate));
    if (plannedGroupHours <= 0 && plannedGroupCost <= 0) return;
    const progress = getProgressMetrics(hoursSeries, hoursSeries, range).planned;
    const group = groupById.get(groupId) || null;
    groupRows.push({
      groupId,
      groupLabel: group?.name || "—",
      isServiceRow: false,
      plannedHours: plannedGroupHours,
      plannedCost: plannedGroupCost,
      plannedProgressStart: progress.start,
      plannedProgressEnd: progress.end,
      plannedProgressDelta: progress.delta,
      plannedCostPer1Percent: calculateCostPer1Percent(plannedGroupCost, progress.delta),
    });
  });

  groupRows.sort((a, b) => {
    const groupA = groupById.get(a.groupId) || null;
    const groupB = groupById.get(b.groupId) || null;
    return compareByGroupOrder(groupA, groupB, a.groupLabel, b.groupLabel);
  });

  if (plannedServiceCost > 0) {
    groupRows.push({
      groupId: SERVICE_ROW_ID,
      groupLabel: SERVICE_ROW_LABEL,
      isServiceRow: true,
      plannedHours: 0,
      plannedCost: plannedServiceCost,
      plannedProgressStart: null,
      plannedProgressEnd: null,
      plannedProgressDelta: null,
      plannedCostPer1Percent: null,
    });
  }

  if (administrative.plannedHours > 0 || administrative.plannedCost > 0) {
    groupRows.push({
      groupId: ADMINISTRATIVE_ROW_ID,
      groupLabel: ADMINISTRATIVE_ROW_LABEL,
      isServiceRow: false,
      plannedHours: administrative.plannedHours,
      plannedCost: administrative.plannedCost,
      plannedProgressStart: null,
      plannedProgressEnd: null,
      plannedProgressDelta: null,
      plannedCostPer1Percent: null,
    });
    administrative.resources.forEach(resource => {
      if (resource.plannedHours <= 0 && resource.plannedCost <= 0) return;
      resourceTaskRows.set(`${resource.resourceId}::${ADMINISTRATIVE_ROW_ID}`, {
        resourceId: resource.resourceId,
        resourceLabel: resource.resourceName,
        telegramTag: getResourceTelegramTag(params.baseline, resource.resourceId),
        taskId: ADMINISTRATIVE_ROW_ID,
        taskLabel: ADMINISTRATIVE_ROW_LABEL,
        groupId: ADMINISTRATIVE_ROW_ID,
        groupLabel: ADMINISTRATIVE_ROW_LABEL,
        plannedHours: resource.plannedHours,
        plannedCost: resource.plannedCost,
      });
    });
  }

  const rowsSorted = Array.from(resourceTaskRows.values())
    .map(row => ({
      ...row,
      plannedHours: roundHours(row.plannedHours),
      plannedCost: roundMoney(row.plannedCost),
    }))
    .sort((a, b) => {
      const groupA = groupById.get(a.groupId) || null;
      const groupB = groupById.get(b.groupId) || null;
      const byGroup = compareByGroupOrder(groupA, groupB, a.groupLabel, b.groupLabel);
      if (byGroup !== 0) return byGroup;
      const byResource = a.resourceLabel.localeCompare(b.resourceLabel, "ru", { sensitivity: "base" });
      if (byResource !== 0) return byResource;
      return a.taskLabel.localeCompare(b.taskLabel, "ru", { sensitivity: "base" });
    });

  return {
    range,
    summary,
    groupRows,
    resourceTaskRows: rowsSorted,
  };
};

export const buildPeriodPlanFactReport = (params: {
  baseline: ProjectSnapshot;
  current: ProjectSnapshot;
  range: PeriodReportRange;
}): PeriodPlanFactReport => {
  const range = normalizeRange(params.range);
  const aggregation = buildPeriodPlanFactAggregation(params.baseline, params.current);
  const summary = buildPeriodPlanFactSummaryFromAggregation({
    baseline: params.baseline,
    current: params.current,
    range,
    aggregation,
  }).summary;

  const {
    baselineHoursByGroup,
    baselineCostByGroup,
    currentHoursByGroup,
    currentCostByGroup,
  } = aggregation;

  const groupById = new Map<string, Group>();
  params.current.groups.forEach(group => groupById.set(group.id, group));
  params.baseline.groups.forEach(group => {
    if (!groupById.has(group.id)) groupById.set(group.id, group);
  });

  const groupIds = new Set<string>([
    ...Array.from(baselineHoursByGroup.keys()),
    ...Array.from(currentHoursByGroup.keys()),
  ]);

  const groupRows: PeriodPlanFactGroupRow[] = [];
  Array.from(groupIds).forEach(groupId => {
    const plannedHoursSeries = baselineHoursByGroup.get(groupId) || new Map();
    const plannedCostSeries = baselineCostByGroup.get(groupId) || new Map();
    const actualHoursSeries = currentHoursByGroup.get(groupId) || new Map();
    const actualCostSeries = currentCostByGroup.get(groupId) || new Map();

    const groupPlannedHours = roundHours(getRangeSeries(plannedHoursSeries, range.startDate, range.endDate));
    const groupActualHours = roundHours(getRangeSeries(actualHoursSeries, range.startDate, range.endDate));
    const groupPlannedCost = roundMoney(getRangeSeries(plannedCostSeries, range.startDate, range.endDate));
    const groupActualCost = roundMoney(getRangeSeries(actualCostSeries, range.startDate, range.endDate));

    if (groupPlannedHours <= 0 && groupActualHours <= 0 && groupPlannedCost <= 0 && groupActualCost <= 0) {
      return;
    }

    const progress = getProgressMetrics(plannedHoursSeries, actualHoursSeries, range);
    const plannedCostPer1 = calculateCostPer1Percent(groupPlannedCost, progress.planned.delta);
    const actualCostPer1 = null;

    groupRows.push({
      groupId,
      groupLabel: groupById.get(groupId)?.name || "—",
      isServiceRow: false,
      plannedHours: groupPlannedHours,
      actualHours: groupActualHours,
      deltaHours: roundHours(groupActualHours - groupPlannedHours),
      plannedCost: groupPlannedCost,
      actualCost: groupActualCost,
      deltaCost: roundMoney(groupActualCost - groupPlannedCost),
      plannedProgressStart: progress.planned.start,
      plannedProgressEnd: progress.planned.end,
      plannedProgressDelta: progress.planned.delta,
      actualProgressStart: progress.actual.start,
      actualProgressEnd: progress.actual.end,
      actualProgressDelta: progress.actual.delta,
      plannedCostPer1Percent: plannedCostPer1,
      actualCostPer1Percent: actualCostPer1,
      deltaCostPer1Percent:
        plannedCostPer1 === null || actualCostPer1 === null ? null : roundMoney(actualCostPer1 - plannedCostPer1),
    });
  });

  groupRows.sort((a, b) => {
    const groupA = groupById.get(a.groupId) || null;
    const groupB = groupById.get(b.groupId) || null;
    return compareByGroupOrder(groupA, groupB, a.groupLabel, b.groupLabel);
  });

  if (summary.plannedServiceCost > 0 || summary.actualServiceCost > 0) {
    groupRows.push({
      groupId: SERVICE_ROW_ID,
      groupLabel: SERVICE_ROW_LABEL,
      isServiceRow: true,
      plannedHours: 0,
      actualHours: 0,
      deltaHours: 0,
      plannedCost: summary.plannedServiceCost,
      actualCost: summary.actualServiceCost,
      deltaCost: roundMoney(summary.actualServiceCost - summary.plannedServiceCost),
      plannedProgressStart: null,
      plannedProgressEnd: null,
      plannedProgressDelta: null,
      actualProgressStart: null,
      actualProgressEnd: null,
      actualProgressDelta: null,
      plannedCostPer1Percent: null,
      actualCostPer1Percent: null,
      deltaCostPer1Percent: null,
    });
  }

  const plannedAdministrative = buildAdministrativeWorkloadAnalytics({
    snapshot: params.baseline,
    startDate: range.startDate,
    endDate: range.endDate,
  });
  const actualAdministrative = buildAdministrativeWorkloadAnalytics({
    snapshot: params.current,
    startDate: range.startDate,
    endDate: range.endDate,
  });
  if (
    plannedAdministrative.plannedHours > 0 ||
    plannedAdministrative.plannedCost > 0 ||
    actualAdministrative.actualHours > 0 ||
    actualAdministrative.actualCost > 0
  ) {
    groupRows.push({
      groupId: ADMINISTRATIVE_ROW_ID,
      groupLabel: ADMINISTRATIVE_ROW_LABEL,
      isServiceRow: false,
      plannedHours: plannedAdministrative.plannedHours,
      actualHours: actualAdministrative.actualHours,
      deltaHours: roundHours(actualAdministrative.actualHours - plannedAdministrative.plannedHours),
      plannedCost: plannedAdministrative.plannedCost,
      actualCost: actualAdministrative.actualCost,
      deltaCost: roundMoney(actualAdministrative.actualCost - plannedAdministrative.plannedCost),
      plannedProgressStart: null,
      plannedProgressEnd: null,
      plannedProgressDelta: null,
      actualProgressStart: null,
      actualProgressEnd: null,
      actualProgressDelta: null,
      plannedCostPer1Percent: null,
      actualCostPer1Percent: null,
      deltaCostPer1Percent: null,
    });
  }

  return {
    range,
    summary,
    groupRows,
  };
};

export const buildPeriodReportMarkdown = (payload: PeriodReportMarkdownPayload) => {
  const baseHeader = buildHeader(payload.range, payload.mode);
  const generated = `Сформировано: ${payload.generatedAt.toLocaleString("ru-RU")}`;

  if (payload.mode === "plan") {
    const report = payload.planReport;
    if (!report) return `${baseHeader}\n\n${generated}\n\nНет данных для отчёта.`;

    const visibleGroupRows = report.groupRows.filter(row => !row.isServiceRow);
    const summaryLines = [
      `- Период: ${formatFullDate(report.range.startDate)} — ${formatFullDate(report.range.endDate)}`,
      `- Плановые часы: ${formatHoursMarkdown(report.summary.plannedHours)}`,
      `- Прогресс (старт -> финиш): ${buildProgressText({
        start: report.summary.plannedProgressStart,
        end: report.summary.plannedProgressEnd,
        delta: report.summary.plannedProgressDelta,
      })}`,
    ];

    const groupTable =
      visibleGroupRows.length > 0
        ? buildTable(
            ["Группа", "План, ч", "Прогресс (старт -> финиш)"],
            visibleGroupRows.map(row => [
              escapeMd(row.groupLabel),
              formatHoursMarkdown(row.plannedHours),
              buildProgressText({
                start: row.plannedProgressStart,
                end: row.plannedProgressEnd,
                delta: row.plannedProgressDelta,
              }),
            ])
          )
        : "Нет групп с задачами на выбранный период.";

    const resourceSections = Array.from(
      report.resourceTaskRows.reduce<
        Map<string, { resourceLabel: string; telegramTag?: string; rows: PeriodPlanResourceTaskRow[] }>
      >((map, row) => {
        const existing = map.get(row.resourceId) || {
          resourceLabel: row.resourceLabel,
          telegramTag: row.telegramTag,
          rows: [],
        };
        existing.rows.push(row);
        map.set(row.resourceId, existing);
        return map;
      }, new Map())
    )
      .sort((left, right) => left[1].resourceLabel.localeCompare(right[1].resourceLabel, "ru", { sensitivity: "base" }))
      .map(([, resource]) => {
        const table = buildTable(
          ["Задача", "Группа", "План, ч"],
          resource.rows.map(row => [
            escapeMd(row.taskLabel),
            escapeMd(row.groupLabel),
            formatHoursMarkdown(row.plannedHours),
          ])
        );
        return `### ${escapeMd(resource.resourceLabel)}\nTelegram: ${escapeMd(formatTelegramTag(resource.telegramTag))}\n\n${table}`;
      })
      .join("\n\n");

    return [
      baseHeader,
      generated,
      "",
      "## Итоги",
      ...summaryLines,
      "",
      "## По сотрудникам",
      resourceSections || "Нет назначенных задач на выбранный период.",
      "",
      "## По группам",
      groupTable,
    ].join("\n");
  }

  const report = payload.planFactReport;
  if (!report) return `${baseHeader}\n\n${generated}\n\nНет данных для отчёта.`;

  const summaryTable = buildTable(
    ["Метрика", "План", "Факт", "Δ"],
    [
      [
        "Часы",
        formatHoursMarkdown(report.summary.plannedHours),
        formatHoursMarkdown(report.summary.actualHours),
        formatHoursMarkdown(report.summary.deltaHours),
      ],
      [
        "Бюджет (люди)",
        formatMoneyMarkdown(report.summary.plannedLaborCost),
        formatMoneyMarkdown(report.summary.actualLaborCost),
        formatMoneyMarkdown(report.summary.deltaLaborCost),
      ],
      [
        "Бюджет (сервисы)",
        formatMoneyMarkdown(report.summary.plannedServiceCost),
        formatMoneyMarkdown(report.summary.actualServiceCost),
        formatMoneyMarkdown(report.summary.deltaServiceCost),
      ],
      [
        "Бюджет (total)",
        formatMoneyMarkdown(report.summary.plannedCost),
        formatMoneyMarkdown(report.summary.actualCost),
        formatMoneyMarkdown(report.summary.deltaCost),
      ],
      [
        "Прогресс",
        buildProgressText({
          start: report.summary.plannedProgressStart,
          end: report.summary.plannedProgressEnd,
          delta: report.summary.plannedProgressDelta,
        }),
        buildProgressText({
          start: report.summary.actualProgressStart,
          end: report.summary.actualProgressEnd,
          delta: report.summary.actualProgressDelta,
        }),
        report.summary.plannedProgressDelta === null || report.summary.actualProgressDelta === null
          ? "—"
          : `${roundPercent(report.summary.actualProgressDelta - report.summary.plannedProgressDelta).toFixed(2)}%`,
      ],
      [
        "Себестоимость 1%",
        formatCostPer1Markdown(report.summary.plannedCostPer1Percent),
        formatCostPer1Markdown(report.summary.actualCostPer1Percent),
        formatCostPer1Markdown(report.summary.deltaCostPer1Percent),
      ],
    ]
  );

  const groupsTable = buildTable(
    ["Группа", "План, ч", "Факт, ч", "Δ, ч", "План, $", "Факт, $", "Δ, $", "Себест. 1% план", "Себест. 1% факт"],
    report.groupRows.map(row => [
      escapeMd(row.groupLabel),
      formatHoursMarkdown(row.plannedHours),
      formatHoursMarkdown(row.actualHours),
      formatHoursMarkdown(row.deltaHours),
      formatMoneyMarkdown(row.plannedCost),
      formatMoneyMarkdown(row.actualCost),
      formatMoneyMarkdown(row.deltaCost),
      formatCostPer1Markdown(row.plannedCostPer1Percent),
      formatCostPer1Markdown(row.actualCostPer1Percent),
    ])
  );

  return [
    baseHeader,
    generated,
    "",
    "## Итоги план-факт",
    summaryTable,
    "",
    "## План-факт по группам",
    groupsTable,
  ].join("\n");
};
