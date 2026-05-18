import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import type { ReportingPeriod } from "@/lib/types";
import type {
  PeriodPlanningBudgetRow,
  PeriodPlanningKind,
  PeriodPlanningRange,
  PeriodPlanningReportingPeriodState,
} from "@/lib/period-planning/types";

type Clock = () => Date;

const formatDateKey = (date: Date): string => {
  const normalized = normalizeToLocalMidnight(date);
  return `${normalized.getFullYear()}-${String(normalized.getMonth() + 1).padStart(2, "0")}-${String(normalized.getDate()).padStart(2, "0")}`;
};

const parseDateKey = (value: string): Date => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const periodStartTime = (period: ReportingPeriod): number =>
  normalizeToLocalMidnight(period.startDate).getTime();

const byPeriodStart = (a: ReportingPeriod, b: ReportingPeriod): number =>
  periodStartTime(a) - periodStartTime(b) || a.order - b.order || a.label.localeCompare(b.label);

const isWithin = (child: ReportingPeriod, parent: ReportingPeriod): boolean => {
  const childStart = normalizeToLocalMidnight(child.startDate).getTime();
  const childEnd = normalizeToLocalMidnight(child.endDate).getTime();
  const parentStart = normalizeToLocalMidnight(parent.startDate).getTime();
  const parentEnd = normalizeToLocalMidnight(parent.endDate).getTime();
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
): ReportingPeriod[] =>
  reportingPeriods
    .filter((period) => period.kind === childKind)
    .filter((period) => period.parentId === parent.id || isWithin(period, parent))
    .slice()
    .sort(byPeriodStart);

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

export const createPeriodPlanningBudgetRows = ({
  kind,
  selectedPeriod,
  reportingPeriods,
  totalBudget,
  customRange,
}: {
  kind: PeriodPlanningKind;
  selectedPeriod?: ReportingPeriod | null;
  reportingPeriods: ReportingPeriod[];
  totalBudget: number;
  customRange?: PeriodPlanningRange | null;
}): PeriodPlanningBudgetRow[] => {
  if (kind === "custom") {
    const range = customRange ?? createCustomPeriodPlanningRange();
    return [{
      id: range.id,
      label: range.label,
      startDate: range.startDate,
      endDate: range.endDate,
      budget: Math.max(0, Number.isFinite(totalBudget) ? totalBudget : 0),
    }];
  }

  if (!selectedPeriod) return [];

  if (kind === "week") {
    return [rowFromPeriod(selectedPeriod, Math.max(0, Number.isFinite(totalBudget) ? totalBudget : 0))];
  }

  const childKind = kind === "cycle" ? "week" : "cycle";
  const children = findChildPeriods(reportingPeriods, selectedPeriod, childKind);
  const budgets = splitBudgetEvenly(totalBudget, children.length);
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
  const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.max(1, Math.floor((endUtc - startUtc) / (24 * 60 * 60 * 1000)) + 1);
};
