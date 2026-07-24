import { getOrderedReportingPeriodsByKind } from "@/lib/planFactControls";
import { getTaskPlannedHours } from "@/lib/progress/projectProgress";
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

export type KeyMetricsCoverage = {
  completeness: "complete" | "partial" | "missing";
  totalLeafTasks: number;
  includedLeafTasks: number;
  uncoveredTaskIds: string[];
  reasonCounts: {
    missingAssignment: number;
    missingPlannedHours: number;
    missingDate: number;
  };
};

export const resolveKeyMetricsReportingRange = ({
  projectStartDate,
  projectDeadline,
}: {
  projectStartDate: Date;
  projectDeadline: Date | null;
}) => {
  const startDate = new Date(projectStartDate);
  const candidateEnd = projectDeadline instanceof Date ? new Date(projectDeadline) : new Date(projectStartDate);
  const endDate = Number.isFinite(candidateEnd.getTime()) ? candidateEnd : new Date(projectStartDate);
  return startDate.getTime() <= endDate.getTime()
    ? { startDate, endDate }
    : { startDate: endDate, endDate: startDate };
};

export const buildKeyMetricsCoverage = (snapshot: ProjectSnapshot): KeyMetricsCoverage => {
  const leafTasks = snapshot.tasksData.filter((task) => !task.isParent);
  const assignedTaskIds = new Set(snapshot.assignments.map((assignment) => assignment.taskId));
  const reasonCounts = {
    missingAssignment: 0,
    missingPlannedHours: 0,
    missingDate: 0,
  };
  const uncoveredTaskIds: string[] = [];

  leafTasks.forEach((task) => {
    let uncovered = false;
    if (!assignedTaskIds.has(task.id)) {
      reasonCounts.missingAssignment += 1;
      uncovered = true;
    }
    if (getTaskPlannedHours(task, snapshot.workNorms) <= 0) {
      reasonCounts.missingPlannedHours += 1;
      uncovered = true;
    }
    if (!(task.startDate instanceof Date) || !Number.isFinite(task.startDate.getTime())) {
      reasonCounts.missingDate += 1;
      uncovered = true;
    }
    if (uncovered) uncoveredTaskIds.push(task.id);
  });

  const includedLeafTasks = leafTasks.length - uncoveredTaskIds.length;
  return {
    completeness:
      leafTasks.length === 0 ? "missing" : uncoveredTaskIds.length === 0 ? "complete" : "partial",
    totalLeafTasks: leafTasks.length,
    includedLeafTasks,
    uncoveredTaskIds,
    reasonCounts,
  };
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
