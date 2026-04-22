import type { ReportingPeriod, ServiceExpenseKind } from "@/lib/types";

export type PlanFactPeriodKind = ReportingPeriod["kind"];
export type PlanFactMetric = "progress" | "load" | "budget";

const PLAN_FACT_PERIOD_KINDS = ["week", "cycle", "quarter", "year"] as const;
const PLAN_FACT_METRICS = ["progress", "load", "budget"] as const;

export const isPlanFactPeriodKind = (value: string): value is PlanFactPeriodKind =>
  PLAN_FACT_PERIOD_KINDS.includes(value as (typeof PLAN_FACT_PERIOD_KINDS)[number]);

export const parsePlanFactPeriodKind = (
  value: string,
  fallback: PlanFactPeriodKind,
): PlanFactPeriodKind => (isPlanFactPeriodKind(value) ? value : fallback);

export const isPlanFactMetric = (value: string): value is PlanFactMetric =>
  PLAN_FACT_METRICS.includes(value as (typeof PLAN_FACT_METRICS)[number]);

export const parsePlanFactMetric = (
  value: string,
  fallback: PlanFactMetric,
): PlanFactMetric => (isPlanFactMetric(value) ? value : fallback);

export const getOrderedReportingPeriodsByKind = (
  periods: ReportingPeriod[],
  kind: PlanFactPeriodKind,
): ReportingPeriod[] =>
  periods
    .filter((period) => period.kind === kind)
    .slice()
    .sort((left, right) => {
      const startDiff = new Date(left.startDate).getTime() - new Date(right.startDate).getTime();
      if (Number.isFinite(startDiff) && startDiff !== 0) return startDiff;
      return (left.order ?? 0) - (right.order ?? 0);
    });

export const isServiceExpenseKind = (value: unknown): value is ServiceExpenseKind =>
  value === "plan" || value === "actual";

export const isActualServiceExpense = (
  expense: { kind?: unknown } | null | undefined,
): boolean => isServiceExpenseKind(expense?.kind) && expense.kind === "actual";
