import { findEffectiveEntry, normalizeToLocalMidnight } from "@/lib/dateUtils";
import type { Group, ProjectSnapshot, ReportingPeriod, Task, TaskAssignment } from "@/lib/types";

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

type NumericSeries = Map<string, number>;

type ProgressMetrics = {
  start: number | null;
  end: number | null;
  delta: number | null;
};

type AssignmentPoint = {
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

const formatDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseDateKey = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
};

const formatShortDate = (date: Date) => {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = String(date.getFullYear()).slice(-2);
  return `${day}.${month}.${year}`;
};

const formatFullDate = (date: Date) => {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = String(date.getFullYear());
  return `${day}.${month}.${year}`;
};

const isDateValid = (date: Date) => !Number.isNaN(date.getTime());

const normalizeRange = (range: PeriodReportRange): PeriodReportRange => {
  const start = normalizeToLocalMidnight(range.startDate);
  const end = normalizeToLocalMidnight(range.endDate);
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
  const t = normalizeToLocalMidnight(date).getTime();
  const a = normalizeToLocalMidnight(start).getTime();
  const b = normalizeToLocalMidnight(end).getTime();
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
  const boundary = normalizeToLocalMidnight(boundaryDate).getTime();
  return sumSeries(series, date => normalizeToLocalMidnight(date).getTime() < boundary);
};

const getSeriesToDateInclusive = (series: NumericSeries, boundaryDate: Date) => {
  const boundary = normalizeToLocalMidnight(boundaryDate).getTime();
  return sumSeries(series, date => normalizeToLocalMidnight(date).getTime() <= boundary);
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

const getHourlyRateForDate = (snapshot: ProjectSnapshot, resourceId: string, date: Date) => {
  const entries = (snapshot.resourceRates || []).filter(entry => entry.resourceId === resourceId);
  const matched = findEffectiveEntry(entries, date, entry => entry.effectiveDate);
  if (matched && typeof matched.hourlyRate === "number") return matched.hourlyRate;
  const resource = snapshot.resources.find(item => item.id === resourceId);
  return resource?.hourlyRate ?? 0;
};

const getAssignmentDailyHours = (assignment: TaskAssignment, task: Task | null): Record<string, number> => {
  const daily = assignment.actualDaily && Object.keys(assignment.actualDaily).length > 0 ? assignment.actualDaily : null;
  if (daily) {
    const normalized: Record<string, number> = {};
    Object.entries(daily).forEach(([dateKey, hours]) => {
      if (typeof hours !== "number" || !Number.isFinite(hours) || hours <= 0) return;
      normalized[dateKey] = hours;
    });
    return normalized;
  }

  const totalHours = assignment.actualHours || 0;
  if (!Number.isFinite(totalHours) || totalHours <= 0) return {};

  const fallbackDate = task?.startDate ? new Date(task.startDate) : new Date();
  return { [formatDateKey(fallbackDate)]: totalHours };
};

const collectAssignmentPoints = (snapshot: ProjectSnapshot): AssignmentPoint[] => {
  const tasksById = new Map(snapshot.tasksData.map(task => [task.id, task]));
  const points: AssignmentPoint[] = [];

  snapshot.assignments.forEach(assignment => {
    const task = tasksById.get(assignment.taskId) || null;
    if (!task || task.isParent) return;

    const daily = getAssignmentDailyHours(assignment, task);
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

const getProgressMetrics = (baselineHoursSeries: NumericSeries, actualHoursSeries: NumericSeries, range: PeriodReportRange) => {
  const baselineTotal = getSeriesTotal(baselineHoursSeries);
  if (!Number.isFinite(baselineTotal) || baselineTotal <= 0) {
    return {
      planned: { start: null, end: null, delta: null },
      actual: { start: null, end: null, delta: null },
    };
  }

  const plannedBefore = getSeriesBeforeDate(baselineHoursSeries, range.startDate);
  const plannedToEnd = getSeriesToDateInclusive(baselineHoursSeries, range.endDate);
  const actualBefore = getSeriesBeforeDate(actualHoursSeries, range.startDate);
  const actualToEnd = getSeriesToDateInclusive(actualHoursSeries, range.endDate);

  const plannedStart = roundPercent((plannedBefore / baselineTotal) * 100);
  const plannedEnd = roundPercent((plannedToEnd / baselineTotal) * 100);
  const plannedDelta = roundPercent(plannedEnd - plannedStart);
  const actualStart = roundPercent((actualBefore / baselineTotal) * 100);
  const actualEnd = roundPercent((actualToEnd / baselineTotal) * 100);
  const actualDelta = roundPercent(actualEnd - actualStart);

  return {
    planned: {
      start: plannedStart,
      end: plannedEnd,
      delta: plannedDelta,
    },
    actual: {
      start: actualStart,
      end: actualEnd,
      delta: actualDelta,
    },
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

const formatHoursMarkdown = (value: number) => `${roundHours(value).toFixed(1)} ч`;
const formatMoneyMarkdown = (value: number) => `$${roundMoney(value).toFixed(1)}`;
const formatCostPer1Markdown = (value: number | null) => (value === null ? "—" : `$${roundMoney(value).toFixed(2)}`);

const escapeMd = (value: string) => value.replace(/\|/g, "\\|").replace(/\n/g, " ").trim();

const buildHeader = (range: PeriodReportRange, mode: "plan" | "plan-fact") => {
  const modeLabel = mode === "plan" ? "План периода" : "План-факт периода";
  return `# ${modeLabel}: ${escapeMd(range.label)}\n\nПериод: ${formatFullDate(range.startDate)} — ${formatFullDate(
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

  if (kind === "day") {
    if (!dayDate || !isDateValid(dayDate)) return null;
    const normalizedDate = normalizeToLocalMidnight(dayDate);
    return {
      id: `day-${formatDateKey(normalizedDate)}`,
      kind,
      label: `День ${formatShortDate(normalizedDate)}`,
      startDate: normalizedDate,
      endDate: normalizedDate,
    };
  }

  const periods = reportingPeriods
    .filter(period => period.kind === kind)
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (periods.length === 0) return null;

  const matched = periodId ? periods.find(period => period.id === periodId) : periods[0];
  if (!matched) return null;

  const range: PeriodReportRange = {
    id: matched.id,
    kind,
    label: matched.label,
    startDate: new Date(matched.startDate),
    endDate: new Date(matched.endDate),
  };

  return normalizeRange(range);
};

export const buildPeriodPlanReport = (params: {
  baseline: ProjectSnapshot;
  range: PeriodReportRange;
}): PeriodPlanReport => {
  const range = normalizeRange(params.range);
  const baselinePoints = collectAssignmentPoints(params.baseline);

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

  const plannedHours = roundHours(getRangeSeries(baselineHoursSeries, range.startDate, range.endDate));
  const plannedLaborCost = roundMoney(getRangeSeries(baselineCostSeries, range.startDate, range.endDate));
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
  const baselinePoints = collectAssignmentPoints(params.baseline);
  const currentPoints = collectAssignmentPoints(params.current);

  const baselineHoursSeries: NumericSeries = new Map();
  const baselineCostSeries: NumericSeries = new Map();
  const currentHoursSeries: NumericSeries = new Map();
  const currentCostSeries: NumericSeries = new Map();

  const baselineHoursByGroup = new Map<string, NumericSeries>();
  const baselineCostByGroup = new Map<string, NumericSeries>();
  const currentHoursByGroup = new Map<string, NumericSeries>();
  const currentCostByGroup = new Map<string, NumericSeries>();

  baselinePoints.forEach(point => {
    addSeriesValue(baselineHoursSeries, point.dateKey, point.hours);
    addSeriesValue(baselineCostSeries, point.dateKey, point.cost);
    const groupId = point.task.groupId || "—";
    addSeriesValue(getOrCreateSeries(baselineHoursByGroup, groupId), point.dateKey, point.hours);
    addSeriesValue(getOrCreateSeries(baselineCostByGroup, groupId), point.dateKey, point.cost);
  });

  currentPoints.forEach(point => {
    addSeriesValue(currentHoursSeries, point.dateKey, point.hours);
    addSeriesValue(currentCostSeries, point.dateKey, point.cost);
    const groupId = point.task.groupId || "—";
    addSeriesValue(getOrCreateSeries(currentHoursByGroup, groupId), point.dateKey, point.hours);
    addSeriesValue(getOrCreateSeries(currentCostByGroup, groupId), point.dateKey, point.cost);
  });

  const plannedHours = roundHours(getRangeSeries(baselineHoursSeries, range.startDate, range.endDate));
  const actualHours = roundHours(getRangeSeries(currentHoursSeries, range.startDate, range.endDate));
  const plannedLaborCost = roundMoney(getRangeSeries(baselineCostSeries, range.startDate, range.endDate));
  const actualLaborCost = roundMoney(getRangeSeries(currentCostSeries, range.startDate, range.endDate));

  const plannedServiceCost = roundMoney(
    (params.baseline.serviceExpenses || [])
      .filter(expense => expense.kind === "plan")
      .filter(expense => isDateInRange(expense.date, range.startDate, range.endDate))
      .reduce((sum, expense) => sum + (expense.amount || 0), 0)
  );
  const actualServiceCost = roundMoney(
    (params.current.serviceExpenses || [])
      .filter(expense => expense.kind === "actual")
      .filter(expense => isDateInRange(expense.date, range.startDate, range.endDate))
      .reduce((sum, expense) => sum + (expense.amount || 0), 0)
  );

  const plannedCost = roundMoney(plannedLaborCost + plannedServiceCost);
  const actualCost = roundMoney(actualLaborCost + actualServiceCost);

  const totalProgress = getProgressMetrics(baselineHoursSeries, currentHoursSeries, range);

  const summary: PeriodPlanFactSummary = {
    plannedHours,
    actualHours,
    deltaHours: roundHours(actualHours - plannedHours),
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
    plannedCostPer1Percent: calculateCostPer1Percent(plannedCost, totalProgress.planned.delta),
    actualCostPer1Percent: calculateCostPer1Percent(actualCost, totalProgress.actual.delta),
    deltaCostPer1Percent: (() => {
      const planned = calculateCostPer1Percent(plannedCost, totalProgress.planned.delta);
      const actual = calculateCostPer1Percent(actualCost, totalProgress.actual.delta);
      if (planned === null || actual === null) return null;
      return roundMoney(actual - planned);
    })(),
  };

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
    const actualCostPer1 = calculateCostPer1Percent(groupActualCost, progress.actual.delta);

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

  if (plannedServiceCost > 0 || actualServiceCost > 0) {
    groupRows.push({
      groupId: SERVICE_ROW_ID,
      groupLabel: SERVICE_ROW_LABEL,
      isServiceRow: true,
      plannedHours: 0,
      actualHours: 0,
      deltaHours: 0,
      plannedCost: plannedServiceCost,
      actualCost: actualServiceCost,
      deltaCost: roundMoney(actualServiceCost - plannedServiceCost),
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

    const summaryLines = [
      `- Плановые часы: ${formatHoursMarkdown(report.summary.plannedHours)}`,
      `- Плановый бюджет (люди): ${formatMoneyMarkdown(report.summary.plannedLaborCost)}`,
      `- Плановый бюджет (сервисы): ${formatMoneyMarkdown(report.summary.plannedServiceCost)}`,
      `- Плановый бюджет (total): ${formatMoneyMarkdown(report.summary.plannedCost)}`,
      `- Прогресс (старт -> финиш): ${buildProgressText({
        start: report.summary.plannedProgressStart,
        end: report.summary.plannedProgressEnd,
        delta: report.summary.plannedProgressDelta,
      })}`,
      `- Себестоимость 1%: ${formatCostPer1Markdown(report.summary.plannedCostPer1Percent)}`,
    ];

    const groupTable = buildTable(
      [
        "Группа",
        "План, ч",
        "План, $",
        "Прогресс (старт -> финиш)",
        "Себестоимость 1%",
      ],
      report.groupRows.map(row => [
        escapeMd(row.groupLabel),
        formatHoursMarkdown(row.plannedHours),
        formatMoneyMarkdown(row.plannedCost),
        buildProgressText({
          start: row.plannedProgressStart,
          end: row.plannedProgressEnd,
          delta: row.plannedProgressDelta,
        }),
        formatCostPer1Markdown(row.plannedCostPer1Percent),
      ])
    );

    const resourceTable = buildTable(
      ["Сотрудник", "Задача", "Группа", "План, ч", "План, $"],
      report.resourceTaskRows.map(row => [
        escapeMd(row.resourceLabel),
        escapeMd(row.taskLabel),
        escapeMd(row.groupLabel),
        formatHoursMarkdown(row.plannedHours),
        formatMoneyMarkdown(row.plannedCost),
      ])
    );

    return [
      baseHeader,
      generated,
      "",
      "## Итоги",
      ...summaryLines,
      "",
      "## По группам",
      groupTable,
      "",
      "## Кто что делает (сотрудник -> задачи)",
      resourceTable,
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
