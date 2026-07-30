import { getOrderedReportingPeriodsByKind } from "@/lib/planFactControls";
import { getTaskPlannedHours } from "@/lib/progress/projectProgress";
import { buildPeriodPlanFactSummaryIndex, type PeriodReportRange } from "@/lib/reports/periodReports";
import type { ProjectSnapshot, ReportingPeriod } from "@/lib/types";

export type KeyMetricsPeriodKind = "week" | "cycle" | "quarter";

export type KeyMetricsPeriodRow = {
  periodId: string;
  periodLabel: string;
  startDate: Date;
  endDate: Date;
  plannedProgressDelta: number | null;
  plannedProgressStart: number | null;
  plannedProgressEnd: number | null;
  actualProgressDelta: number | null;
  actualProgressStart: number | null;
  actualProgressEnd: number | null;
  plannedHours: number;
  actualHours: number | null;
  plannedLaborCost: number;
  actualLaborCost: number | null;
  plannedCost: number;
  actualCost: number | null;
  plannedCostPer1Percent: number | null;
  actualCostPer1Percent: number | null;
  plannedAverageRate: number | null;
  actualAverageRate: number | null;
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
  baseline?: ProjectSnapshot;
  periods: ReportingPeriod[];
  kind: KeyMetricsPeriodKind;
}): KeyMetricsPeriodRow[] => {
  const periods = getOrderedReportingPeriodsByKind(params.periods, params.kind);
  const reports = buildPeriodPlanFactSummaryIndex({
    baseline: params.baseline ?? params.snapshot,
    current: params.snapshot,
    ranges: periods.map(toPeriodReportRange),
  });

  return periods.map((period, index) => {
    const report = reports[index];
    const summary = report.summary;
    const plannedAverageRate =
      summary.plannedHours > 0 ? summary.plannedLaborCost / summary.plannedHours : null;
    const actualAverageRate =
      report.hasActualData && summary.actualHours > 0
        ? summary.actualLaborCost / summary.actualHours
        : null;
    return {
      periodId: period.id,
      periodLabel: period.label,
      startDate: new Date(period.startDate),
      endDate: new Date(period.endDate),
      plannedProgressDelta: summary.plannedProgressDelta,
      plannedProgressStart: summary.plannedProgressStart,
      plannedProgressEnd: summary.plannedProgressEnd,
      actualProgressDelta: report.hasActualData ? summary.actualProgressDelta : null,
      actualProgressStart: report.hasActualData ? summary.actualProgressStart : null,
      actualProgressEnd: report.hasActualData ? summary.actualProgressEnd : null,
      plannedHours: summary.plannedHours,
      actualHours: report.hasActualData ? summary.actualHours : null,
      plannedLaborCost: summary.plannedLaborCost,
      actualLaborCost: report.hasActualData ? summary.actualLaborCost : null,
      plannedCost: summary.plannedCost,
      actualCost: report.hasActualData ? summary.actualCost : null,
      plannedCostPer1Percent: summary.plannedCostPer1Percent,
      actualCostPer1Percent: report.hasActualData ? summary.actualCostPer1Percent : null,
      plannedAverageRate,
      actualAverageRate,
    };
  });
};
