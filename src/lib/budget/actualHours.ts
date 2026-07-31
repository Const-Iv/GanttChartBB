import type { Resource, Task, TaskAssignment } from "@/lib/types";
import { buildActualWorkLedger } from "@/lib/metrics/actualWorkLedger";

const roundHoursValue = (value: number, precision = 4) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

export const getAssignmentActualHours = (assignment: Pick<TaskAssignment, "actualHours" | "actualDaily">) => {
  const actualDaily = assignment.actualDaily;
  if (actualDaily && Object.keys(actualDaily).length > 0) {
    return roundHoursValue(
      Object.values(actualDaily).reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0),
      4
    );
  }

  return Number.isFinite(assignment.actualHours) ? assignment.actualHours || 0 : 0;
};

const parseDateKey = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
};

const normalizeDate = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const isOnOrBeforeDate = (date: Date, cutoffDate: Date) =>
  normalizeDate(date).getTime() <= normalizeDate(cutoffDate).getTime();

export const getAssignmentActualHoursUntil = (
  assignment: Pick<TaskAssignment, "actualHours" | "actualDaily">,
  cutoffDate: Date,
  fallbackDate?: Date
) => {
  const actualDaily = assignment.actualDaily;
  if (actualDaily && Object.keys(actualDaily).length > 0) {
    return roundHoursValue(
      Object.entries(actualDaily).reduce((sum, [dateKey, value]) => {
        if (!Number.isFinite(value) || value <= 0) return sum;
        return isOnOrBeforeDate(parseDateKey(dateKey), cutoffDate) ? sum + value : sum;
      }, 0),
      4
    );
  }

  if (fallbackDate && !isOnOrBeforeDate(fallbackDate, cutoffDate)) return 0;
  return Number.isFinite(assignment.actualHours) ? assignment.actualHours || 0 : 0;
};

export const getAssignmentActualCost = (
  assignment: Pick<TaskAssignment, "actualHours" | "actualDaily">,
  {
    fallbackDate,
    getHourlyRateForDate,
  }: {
    fallbackDate: Date;
    getHourlyRateForDate: (date: Date) => number;
  }
) => {
  const actualDaily = assignment.actualDaily;
  if (actualDaily && Object.keys(actualDaily).length > 0) {
    return Object.entries(actualDaily).reduce((sum, [dateKey, hours]) => {
      if (!Number.isFinite(hours) || hours <= 0) return sum;
      return sum + hours * getHourlyRateForDate(parseDateKey(dateKey));
    }, 0);
  }

  return getAssignmentActualHours(assignment) * getHourlyRateForDate(fallbackDate);
};

export const getAssignmentActualCostUntil = (
  assignment: Pick<TaskAssignment, "actualHours" | "actualDaily">,
  {
    cutoffDate,
    fallbackDate,
    getHourlyRateForDate,
  }: {
    cutoffDate: Date;
    fallbackDate: Date;
    getHourlyRateForDate: (date: Date) => number;
  }
) => {
  const actualDaily = assignment.actualDaily;
  if (actualDaily && Object.keys(actualDaily).length > 0) {
    return Object.entries(actualDaily).reduce((sum, [dateKey, hours]) => {
      if (!Number.isFinite(hours) || hours <= 0) return sum;
      const date = parseDateKey(dateKey);
      if (!isOnOrBeforeDate(date, cutoffDate)) return sum;
      return sum + hours * getHourlyRateForDate(date);
    }, 0);
  }

  if (!isOnOrBeforeDate(fallbackDate, cutoffDate)) return 0;
  return getAssignmentActualHours(assignment) * getHourlyRateForDate(fallbackDate);
};

export type BudgetActualFactIssueReason = "parent-task" | "missing-task" | "missing-resource";

export type BudgetActualFactIssue = {
  taskId: string;
  taskName: string;
  resourceId: string;
  resourceName: string;
  dateKey: string;
  hours: number;
  reason: BudgetActualFactIssueReason;
};

export type BudgetActualFactDiagnostics = {
  countableHours: number;
  unbudgetedHours: number;
  unbudgetedFacts: BudgetActualFactIssue[];
};

export type CanonicalBudgetActualGroup = {
  groupId: string;
  hours: number;
  cost: number;
};

export type CanonicalBudgetActualSummary = {
  formulaVersion: "budget-actual/v2-actual-ledger";
  completeness: "complete" | "partial" | "missing";
  totalHours: number;
  totalCost: number;
  undatedHours: number;
  unbudgetedHours: number;
  groups: CanonicalBudgetActualGroup[];
};

const getResourceDisplayName = (resource: Resource | undefined, fallback: string) => {
  if (!resource) return fallback || "Без имени";
  const fullName = `${resource.firstName} ${resource.lastName}`.trim();
  return fullName || resource.nickname || fallback || "Без имени";
};

const getTaskDisplayName = (task: Task | undefined, fallback: string) => task?.name || fallback || "Без задачи";

export const collectBudgetActualFactDiagnostics = ({
  tasks,
  assignments,
  resources = [],
  cutoffDate,
}: {
  tasks: Task[];
  assignments: TaskAssignment[];
  resources?: Resource[];
  cutoffDate?: Date;
}): BudgetActualFactDiagnostics => {
  const taskById = new Map(tasks.map(task => [task.id, task]));
  const resourceById = new Map(resources.map(resource => [resource.id, resource]));
  const ledger = buildActualWorkLedger({ tasks, assignments, resources, cutoffDate });
  const unbudgetedFacts: BudgetActualFactIssue[] = ledger.entries
    .filter((entry) => entry.bucket === "unbudgeted")
    .map((entry) => ({
      taskId: entry.taskId,
      taskName: getTaskDisplayName(taskById.get(entry.taskId), entry.taskId),
      resourceId: entry.resourceId,
      resourceName: getResourceDisplayName(resourceById.get(entry.resourceId), entry.resourceId),
      dateKey: entry.dateKey ?? "undated",
      hours: entry.seconds / 3600,
      reason: entry.reason as BudgetActualFactIssueReason,
    }));

  return {
    countableHours: roundHoursValue(ledger.totals.budgetedSeconds / 3600, 8),
    unbudgetedHours: roundHoursValue(ledger.totals.unbudgetedSeconds / 3600, 8),
    unbudgetedFacts,
  };
};

export const buildCanonicalBudgetActualSummary = ({
  tasks,
  assignments,
  resources,
  cutoffDate,
  getHourlyRateForDate,
}: {
  tasks: Task[];
  assignments: TaskAssignment[];
  resources: Resource[];
  cutoffDate?: Date;
  getHourlyRateForDate: (resourceId: string, date: Date) => number;
}): CanonicalBudgetActualSummary => {
  const taskById = new Map(tasks.map(task => [task.id, task]));
  const ledger = buildActualWorkLedger({ tasks, assignments, resources, cutoffDate });
  const rawGroups = new Map<string, { seconds: number; cost: number }>();
  let totalSeconds = 0;
  let totalCost = 0;

  ledger.entries.forEach(entry => {
    if (entry.bucket !== "budgeted" || !entry.dateKey) return;
    const task = taskById.get(entry.taskId);
    if (!task) return;
    const date = parseDateKey(entry.dateKey);
    const cost = (entry.seconds / 3600) * getHourlyRateForDate(entry.resourceId, date);
    const group = rawGroups.get(task.groupId) ?? { seconds: 0, cost: 0 };
    group.seconds += entry.seconds;
    group.cost += cost;
    rawGroups.set(task.groupId, group);
    totalSeconds += entry.seconds;
    totalCost += cost;
  });

  return {
    formulaVersion: "budget-actual/v2-actual-ledger",
    completeness: ledger.completeness,
    totalHours: totalSeconds / 3600,
    totalCost,
    undatedHours: ledger.totals.undatedSeconds / 3600,
    unbudgetedHours: ledger.totals.unbudgetedSeconds / 3600,
    groups: Array.from(rawGroups.entries()).map(([groupId, raw]) => ({
      groupId,
      hours: raw.seconds / 3600,
      cost: raw.cost,
    })),
  };
};
