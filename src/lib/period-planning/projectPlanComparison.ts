import { buildPeriodPlanReport } from "@/lib/reports/periodReports";
import { getTaskWorkingDates } from "@/lib/schedule/dates";
import {
  formatProjectDateKey,
  getProjectCalendarDayDiff,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";
import type { ProjectSnapshot } from "@/lib/types";
import { applyPlanningDeadlineBuffer } from "@/lib/projectPlanningPolicy";

export type ProjectPlanCostComparison = {
  previousTotalCost: number;
  nextTotalCost: number;
  deltaTotalCost: number;
};

export const roundProjectPlanMoney = (value: number): number => {
  if (!Number.isFinite(value)) return value;
  const scaledMagnitude = Math.abs(value) * 100;
  const roundedMagnitude = Math.round(
    scaledMagnitude + Number.EPSILON * Math.max(1, scaledMagnitude) * 4
  ) / 100;
  return value < 0 ? -roundedMagnitude : roundedMagnitude;
};

export const getProjectPlanDeadline = (snapshot: ProjectSnapshot): string | null => {
  let latest: Date | null = null;
  let earliest: Date | null = null;
  for (const task of snapshot.tasksData) {
    if (task.isParent) continue;
    if (!earliest || task.startDate < earliest) earliest = task.startDate;
    const date = getTaskWorkingDates(task).at(-1);
    if (!date) continue;
    if (!latest || date.getTime() > latest.getTime()) latest = date;
  }
  return latest ? formatProjectDateKey(applyPlanningDeadlineBuffer(latest,
    earliest ? getProjectCalendarDayDiff(earliest, latest) + 1 : 0, snapshot.planningPolicy)) : null;
};

export const getProjectPlanDurationDays = ({
  startDate,
  deadline,
}: {
  startDate: string;
  deadline: string | null;
}): number | null => {
  if (!deadline) return null;
  const start = parseProjectDateKey(startDate);
  const finish = parseProjectDateKey(deadline);
  if (Number.isNaN(start.getTime()) || Number.isNaN(finish.getTime())) return null;
  return Math.max(1, getProjectCalendarDayDiff(start, finish) + 1);
};

export const getProjectPlannedCost = ({
  snapshot,
  deadline,
}: {
  snapshot: ProjectSnapshot;
  deadline: string | null;
}): number | null => {
  if (!deadline) return null;
  const projectStartDate = new Date(snapshot.projectStartDate);
  const projectDeadline = parseProjectDateKey(deadline);
  if (
    Number.isNaN(projectStartDate.getTime()) ||
    Number.isNaN(projectDeadline.getTime())
  ) {
    return null;
  }
  const plannedCost = buildPeriodPlanReport({
    baseline: snapshot,
    range: {
      id: "period-planning-project-total",
      kind: "quarter",
      label: "Весь проект",
      startDate: projectStartDate,
      endDate: projectDeadline,
    },
  }).summary.plannedCost;
  return Number.isFinite(plannedCost) ? plannedCost : null;
};

export const buildProjectPlanCostComparison = ({
  previousSnapshot,
  nextSnapshot,
  oldDeadline,
  newDeadline,
}: {
  previousSnapshot: ProjectSnapshot;
  nextSnapshot: ProjectSnapshot | null;
  oldDeadline: string | null;
  newDeadline: string | null;
}): ProjectPlanCostComparison | null => {
  if (!nextSnapshot) return null;
  const previousTotalCost = getProjectPlannedCost({
    snapshot: previousSnapshot,
    deadline: oldDeadline,
  });
  const nextTotalCost = getProjectPlannedCost({
    snapshot: nextSnapshot,
    deadline: newDeadline,
  });
  if (previousTotalCost === null || nextTotalCost === null) return null;
  return {
    previousTotalCost,
    nextTotalCost,
    deltaTotalCost: roundProjectPlanMoney(nextTotalCost - previousTotalCost),
  };
};

export const getComparableRatio = (
  value: number | null | undefined,
  baseline: number | null | undefined,
): number | null => {
  if (
    value === null ||
    value === undefined ||
    baseline === null ||
    baseline === undefined ||
    !Number.isFinite(value) ||
    !Number.isFinite(baseline) ||
    value < 0 ||
    baseline < 0
  ) {
    return null;
  }
  if (baseline === 0) return value === 0 ? 1 : null;
  const ratio = value / baseline;
  return Number.isFinite(ratio) ? ratio : null;
};
