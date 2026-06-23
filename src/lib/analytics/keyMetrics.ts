import { getOrderedReportingPeriodsByKind } from "@/lib/planFactControls";
import { buildPeriodPlanReport, type PeriodReportRange } from "@/lib/reports/periodReports";
import type { ProjectSnapshot, ReportingPeriod } from "@/lib/types";

export type KeyMetricsPeriodKind = "week" | "cycle" | "quarter";

export type KeyMetricsPeriodRow = {
  periodId: string;
  periodLabel: string;
  startDate: Date;
  endDate: Date;
  progressDelta: number | null;
  progressStart: number | null;
  progressEnd: number | null;
  plannedHours: number;
  plannedLaborCost: number;
  plannedCost: number;
  plannedCostPer1Percent: number | null;
  averageRate: number | null;
};

const toPeriodReportRange = (period: ReportingPeriod): PeriodReportRange => ({
  id: period.id,
  kind: period.kind as KeyMetricsPeriodKind,
  label: period.label,
  startDate: new Date(period.startDate),
  endDate: new Date(period.endDate),
});

export const isKeyMetricsPeriodKind = (value: string): value is KeyMetricsPeriodKind =>
  value === "week" || value === "cycle" || value === "quarter";

export const parseKeyMetricsPeriodKind = (
  value: string,
  fallback: KeyMetricsPeriodKind,
): KeyMetricsPeriodKind => (isKeyMetricsPeriodKind(value) ? value : fallback);

export const buildKeyMetricsPeriodRows = (params: {
  snapshot: ProjectSnapshot;
  periods: ReportingPeriod[];
  kind: KeyMetricsPeriodKind;
}): KeyMetricsPeriodRow[] =>
  getOrderedReportingPeriodsByKind(params.periods, params.kind).map((period) => {
    // ponytail: reuse period report formulas; extract shared aggregation only if this panel becomes slow on large projects.
    const report = buildPeriodPlanReport({
      baseline: params.snapshot,
      range: toPeriodReportRange(period),
    });
    const averageRate =
      report.summary.plannedHours > 0 ? report.summary.plannedLaborCost / report.summary.plannedHours : null;

    return {
      periodId: period.id,
      periodLabel: period.label,
      startDate: new Date(period.startDate),
      endDate: new Date(period.endDate),
      progressDelta: report.summary.plannedProgressDelta,
      progressStart: report.summary.plannedProgressStart,
      progressEnd: report.summary.plannedProgressEnd,
      plannedHours: report.summary.plannedHours,
      plannedLaborCost: report.summary.plannedLaborCost,
      plannedCost: report.summary.plannedCost,
      plannedCostPer1Percent: report.summary.plannedCostPer1Percent,
      averageRate,
    };
  });
