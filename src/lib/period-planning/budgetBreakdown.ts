import {
  formatReportingDateKey,
  getReportingCalendarDayDiff,
  getReportingPeriodsForRange,
  normalizeReportingDate,
  parseCanonicalReportingPeriodId,
} from "@/lib/reportingCalendar";
import { buildPeriodPlanReport, type PeriodReportRange } from "@/lib/reports/periodReports";
import type { ProjectSnapshot, ReportingPeriod } from "@/lib/types";
import type {
  PeriodPlanningBudgetRow,
  PeriodPlanningKind,
  PeriodPlanningRange,
  PeriodPlanningReportingPeriodState,
} from "@/lib/period-planning/types";

type Clock = () => Date;
export type PeriodPlanningBudgetSource = "manual" | "planned";

const formatDateKey = formatReportingDateKey;

const parseDateKey = (value: string): Date => normalizeReportingDate(value) ?? new Date(Number.NaN);

const normalizePeriodDate = (value: Date): Date =>
  normalizeReportingDate(value) ?? new Date(Number.NaN);

const periodStartTime = (period: ReportingPeriod): number =>
  normalizePeriodDate(period.startDate).getTime();

const byPeriodStart = (a: ReportingPeriod, b: ReportingPeriod): number =>
  periodStartTime(a) - periodStartTime(b) || a.order - b.order || a.label.localeCompare(b.label);

const isWithin = (child: ReportingPeriod, parent: ReportingPeriod): boolean => {
  const childStart = normalizePeriodDate(child.startDate).getTime();
  const childEnd = normalizePeriodDate(child.endDate).getTime();
  const parentStart = normalizePeriodDate(parent.startDate).getTime();
  const parentEnd = normalizePeriodDate(parent.endDate).getTime();
  return childStart >= parentStart && childEnd <= parentEnd;
};

const getPeriodKind = (kind: PeriodPlanningKind): ReportingPeriod["kind"] | null => {
  if (kind === "custom") return null;
  return kind;
};

export const resolvePeriodPlanningReportingPeriods = ({
  kind,
  reportingPeriods,
  selectedPeriodId,
}: {
  kind: PeriodPlanningKind;
  reportingPeriods: ReportingPeriod[];
  selectedPeriodId?: string | null;
}): PeriodPlanningReportingPeriodState => {
  const reportingKind = getPeriodKind(kind);
  if (!reportingKind) {
    return {
      kind,
      availablePeriods: [],
      selectedPeriodId: "",
      emptyStateReason: null,
    };
  }

  const availablePeriods = reportingPeriods
    .filter((period) => period.kind === reportingKind)
    .slice()
    .sort(byPeriodStart);
  const selectedExists = availablePeriods.some((period) => period.id === selectedPeriodId);
  const selected = selectedExists ? String(selectedPeriodId) : availablePeriods[0]?.id ?? "";

  return {
    kind,
    availablePeriods,
    selectedPeriodId: selected,
    emptyStateReason: availablePeriods.length === 0
      ? "Настройте отчетные периоды проекта, чтобы выбрать неделю, цикл или квартал."
      : null,
  };
};

export const createCustomPeriodPlanningRange = ({
  startDate,
  endDate,
  clock = () => new Date(),
}: {
  startDate?: string | null;
  endDate?: string | null;
  clock?: Clock;
} = {}): PeriodPlanningRange => {
  const today = formatDateKey(clock());
  const start = startDate || today;
  const end = endDate || start;
  return {
    kind: "custom",
    id: "custom",
    label: "Произвольный диапазон",
    startDate: start,
    endDate: end,
  };
};

export const createPeriodPlanningRangeFromReportingPeriod = (
  kind: Exclude<PeriodPlanningKind, "custom">,
  period: ReportingPeriod,
): PeriodPlanningRange => ({
  kind,
  id: period.id,
  label: period.label,
  startDate: formatDateKey(period.startDate),
  endDate: formatDateKey(period.endDate),
});

const findChildPeriods = (
  reportingPeriods: ReportingPeriod[],
  parent: ReportingPeriod,
  childKind: ReportingPeriod["kind"],
): ReportingPeriod[] => {
  if (parseCanonicalReportingPeriodId(parent.kind, parent.id)) {
    return getReportingPeriodsForRange({
      startDate: parent.startDate,
      endDate: parent.endDate,
      kinds: [childKind],
    })
      .filter((period) => isWithin(period, parent))
      .sort(byPeriodStart);
  }

  return reportingPeriods
    .filter((period) => period.kind === childKind)
    .filter((period) => period.parentId === parent.id || isWithin(period, parent))
    .slice()
    .sort(byPeriodStart);
};

const splitBudgetEvenly = (budget: number, count: number): number[] => {
  if (count <= 0) return [];
  const totalCents = Math.max(0, Math.round((Number.isFinite(budget) ? budget : 0) * 100));
  const baseCents = Math.floor(totalCents / count);
  const remainder = totalCents - baseCents * count;
  return Array.from({ length: count }, (_, index) => (baseCents + (index < remainder ? 1 : 0)) / 100);
};

const rowFromPeriod = (period: ReportingPeriod, budget: number): PeriodPlanningBudgetRow => ({
  id: period.id,
  label: period.label,
  startDate: formatDateKey(period.startDate),
  endDate: formatDateKey(period.endDate),
  budget,
});

const roundMoney = (value: number): number => Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;

const toPeriodReportRange = (
  period: ReportingPeriod & { kind: Exclude<ReportingPeriod["kind"], "year"> },
): PeriodReportRange => ({
  id: period.id,
  kind: period.kind,
  label: period.label,
  startDate: new Date(period.startDate),
  endDate: new Date(period.endDate),
});

const toCustomPeriodReportRange = (range: PeriodPlanningRange): PeriodReportRange => ({
  id: range.id,
  kind: "day",
  label: range.label,
  startDate: parseDateKey(range.startDate),
  endDate: parseDateKey(range.endDate),
});

const getPlannedBudgetForPeriod = (snapshot: ProjectSnapshot, period: ReportingPeriod): number => {
  if (period.kind === "year") return 0;
  const report = buildPeriodPlanReport({
    baseline: snapshot,
    range: toPeriodReportRange({
      ...period,
      kind: period.kind as Exclude<ReportingPeriod["kind"], "year">,
    }),
  });
  return roundMoney(report.summary.plannedCost);
};

const getPlannedBudgetForCustomRange = (snapshot: ProjectSnapshot, range: PeriodPlanningRange): number => {
  const report = buildPeriodPlanReport({ baseline: snapshot, range: toCustomPeriodReportRange(range) });
  return roundMoney(report.summary.plannedCost);
};

export const createPeriodPlanningBudgetRows = ({
  kind,
  selectedPeriod,
  reportingPeriods,
  totalBudget,
  customRange,
  budgetSource = "manual",
  snapshot,
}: {
  kind: PeriodPlanningKind;
  selectedPeriod?: ReportingPeriod | null;
  reportingPeriods: ReportingPeriod[];
  totalBudget: number;
  customRange?: PeriodPlanningRange | null;
  budgetSource?: PeriodPlanningBudgetSource;
  snapshot?: ProjectSnapshot | null;
}): PeriodPlanningBudgetRow[] => {
  const usePlannedBudget = budgetSource === "planned" && snapshot;
  if (kind === "custom") {
    const range = customRange ?? createCustomPeriodPlanningRange();
    return [{
      id: range.id,
      label: range.label,
      startDate: range.startDate,
      endDate: range.endDate,
      budget: usePlannedBudget
        ? getPlannedBudgetForCustomRange(snapshot, range)
        : Math.max(0, Number.isFinite(totalBudget) ? totalBudget : 0),
    }];
  }

  if (!selectedPeriod) return [];

  if (kind === "week") {
    return [
      rowFromPeriod(
        selectedPeriod,
        usePlannedBudget
          ? getPlannedBudgetForPeriod(snapshot, selectedPeriod)
          : Math.max(0, Number.isFinite(totalBudget) ? totalBudget : 0),
      ),
    ];
  }

  const childKind = kind === "cycle" ? "week" : "cycle";
  const children = findChildPeriods(reportingPeriods, selectedPeriod, childKind);
  const budgets = usePlannedBudget
    ? children.map((period) => getPlannedBudgetForPeriod(snapshot, period))
    : splitBudgetEvenly(totalBudget, children.length);
  return children.map((period, index) => rowFromPeriod(period, budgets[index] ?? 0));
};

export const updatePeriodPlanningBudgetRow = (
  rows: PeriodPlanningBudgetRow[],
  rowId: string,
  budget: number,
): { rows: PeriodPlanningBudgetRow[]; totalBudget: number } => {
  const nextRows = rows.map((row) =>
    row.id === rowId
      ? { ...row, budget: Math.max(0, Number.isFinite(budget) ? budget : 0) }
      : row
  );
  return {
    rows: nextRows,
    totalBudget: Number(nextRows.reduce((sum, row) => sum + row.budget, 0).toFixed(2)),
  };
};

export const getPeriodPlanningRangeDurationDays = (range: PeriodPlanningRange): number => {
  const start = parseDateKey(range.startDate);
  const end = parseDateKey(range.endDate);
  return Math.max(1, getReportingCalendarDayDiff(start, end) + 1);
};
