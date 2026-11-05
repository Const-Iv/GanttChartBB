import { buildPeriodPlanReport, type PeriodReportRange } from "@/lib/reports/periodReports";
import type { ProjectSnapshot, ReportingPeriod, Task } from "@/lib/types";

export type TimelineBudgetPeriodKind = Extract<ReportingPeriod["kind"], "week" | "cycle" | "quarter">;

export type TimelineBudgetPeriodTotal = {
  periodId: string;
  periodLabel: string;
  periodKind: TimelineBudgetPeriodKind;
  startDate: Date;
  endDate: Date;
  plannedHours: number;
  plannedLaborCost: number;
  plannedServiceCost: number;
  plannedCost: number;
  plannedProgressDelta: number | null;
};

export type TimelineBudgetModel = {
  periodTotalsById: Map<string, TimelineBudgetPeriodTotal>;
  groupCostsByPeriodId: Map<string, Map<string, number>>;
  epicCostsByPeriodId: Map<string, Map<string, number>>;
  serviceCostsByPeriodId: Map<string, number>;
  hasServiceBudget: boolean;
};

export const createEmptyTimelineBudgetModel = (): TimelineBudgetModel => ({
  periodTotalsById: new Map(),
  groupCostsByPeriodId: new Map(),
  epicCostsByPeriodId: new Map(),
  serviceCostsByPeriodId: new Map(),
  hasServiceBudget: false,
});

type BuildTimelineBudgetModelParams = {
  snapshot: ProjectSnapshot;
  periods: ReportingPeriod[];
  projectDeadline: Date;
};

const SUPPORTED_PERIOD_KINDS = new Set<ReportingPeriod["kind"]>(["week", "cycle", "quarter"]);

const roundMoney = (value: number) => Math.round(value * 100) / 100;

const isTimelineBudgetPeriod = (period: ReportingPeriod): period is ReportingPeriod & { kind: TimelineBudgetPeriodKind } =>
  SUPPORTED_PERIOD_KINDS.has(period.kind);

const toPeriodReportRange = (period: ReportingPeriod & { kind: TimelineBudgetPeriodKind }): PeriodReportRange => ({
  id: period.id,
  kind: period.kind,
  label: period.label,
  startDate: new Date(period.startDate),
  endDate: new Date(period.endDate),
});

const addCost = (costsByPeriodId: Map<string, Map<string, number>>, periodId: string, rowId: string, amount: number) => {
  if (!Number.isFinite(amount) || amount <= 0) return;
  const periodCosts = costsByPeriodId.get(periodId) ?? new Map<string, number>();
  periodCosts.set(rowId, roundMoney((periodCosts.get(rowId) ?? 0) + amount));
  costsByPeriodId.set(periodId, periodCosts);
};

export const buildTimelineBudgetModel = ({
  snapshot,
  periods,
  projectDeadline,
}: BuildTimelineBudgetModelParams): TimelineBudgetModel => {
  const periodTotalsById = new Map<string, TimelineBudgetPeriodTotal>();
  const groupCostsByPeriodId = new Map<string, Map<string, number>>();
  const epicCostsByPeriodId = new Map<string, Map<string, number>>();
  const serviceCostsByPeriodId = new Map<string, number>();
  const tasksById = new Map<string, Task>(snapshot.tasksData.map((task) => [task.id, task]));
  let hasServiceBudget = false;

  periods.filter(isTimelineBudgetPeriod).forEach((period) => {
    const range = toPeriodReportRange(period);
    const report = buildPeriodPlanReport({
      baseline: snapshot,
      range,
      administrativeProjectRange: { startDate: snapshot.projectStartDate, endDate: projectDeadline },
    });

    periodTotalsById.set(period.id, {
      periodId: period.id,
      periodLabel: period.label,
      periodKind: period.kind,
      startDate: new Date(range.startDate),
      endDate: new Date(range.endDate),
      plannedHours: report.summary.plannedHours,
      plannedLaborCost: report.summary.plannedLaborCost,
      plannedServiceCost: report.summary.plannedServiceCost,
      plannedCost: report.summary.plannedCost,
      plannedProgressDelta: report.summary.plannedProgressDelta,
    });

    if (report.summary.plannedServiceCost > 0) {
      hasServiceBudget = true;
      serviceCostsByPeriodId.set(period.id, report.summary.plannedServiceCost);
    }

    report.groupRows.forEach((row) => {
      if (row.isServiceRow || row.plannedCost <= 0) return;
      addCost(groupCostsByPeriodId, period.id, row.groupId, row.plannedCost);
    });

    report.resourceTaskRows.forEach((row) => {
      if (row.plannedCost <= 0) return;
      const task = tasksById.get(row.taskId);
      if (!task?.parentId) return;
      const parentTask = tasksById.get(task.parentId);
      if (!parentTask || parentTask.isParent !== true) return;
      addCost(epicCostsByPeriodId, period.id, parentTask.id, row.plannedCost);
    });
  });

  return {
    periodTotalsById,
    groupCostsByPeriodId,
    epicCostsByPeriodId,
    serviceCostsByPeriodId,
    hasServiceBudget,
  };
};
