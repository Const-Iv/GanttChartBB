import type { Resource, Task, TaskAssignment } from "@/lib/types";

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

const formatDateKey = (date: Date) => {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const isValidDateKey = (value: string) => /^\d{4}-\d{2}-\d{2}$/u.test(value);

const getResourceDisplayName = (resource: Resource | undefined, fallback: string) => {
  if (!resource) return fallback || "Без имени";
  const fullName = `${resource.firstName} ${resource.lastName}`.trim();
  return fullName || resource.nickname || fallback || "Без имени";
};

const getTaskDisplayName = (task: Task | undefined, fallback: string) => task?.name || fallback || "Без задачи";

const getAssignmentActualFactEntries = (
  assignment: Pick<TaskAssignment, "actualHours" | "actualDaily">,
  fallbackDate?: Date
) => {
  const daily = assignment.actualDaily && Object.keys(assignment.actualDaily).length > 0 ? assignment.actualDaily : null;
  if (daily) {
    return Object.entries(daily)
      .filter(([dateKey, hours]) => isValidDateKey(dateKey) && Number.isFinite(hours) && hours > 0)
      .map(([dateKey, hours]) => ({ dateKey, hours }));
  }

  const actualHours = Number.isFinite(assignment.actualHours) ? assignment.actualHours || 0 : 0;
  if (actualHours <= 0) return [];
  if (!fallbackDate || Number.isNaN(fallbackDate.getTime())) {
    return [{ dateKey: "undated", hours: actualHours }];
  }
  return [{ dateKey: formatDateKey(fallbackDate), hours: actualHours }];
};

const isDateKeyOnOrBeforeCutoff = (dateKey: string, cutoffDate?: Date) => {
  if (!cutoffDate || !isValidDateKey(dateKey)) return true;
  return isOnOrBeforeDate(parseDateKey(dateKey), cutoffDate);
};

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
  const unbudgetedFacts: BudgetActualFactIssue[] = [];
  let countableHours = 0;
  let unbudgetedHours = 0;

  assignments.forEach(assignment => {
    const task = taskById.get(assignment.taskId);
    const resource = resourceById.get(assignment.resourceId);
    const entries = getAssignmentActualFactEntries(assignment, task?.startDate ? new Date(task.startDate) : undefined)
      .filter(entry => isDateKeyOnOrBeforeCutoff(entry.dateKey, cutoffDate));
    if (entries.length === 0) return;

    const reason: BudgetActualFactIssueReason | null = !task
      ? "missing-task"
      : task.isParent
        ? "parent-task"
        : !resource
          ? "missing-resource"
          : null;

    entries.forEach(entry => {
      if (!reason) {
        countableHours += entry.hours;
        return;
      }
      unbudgetedHours += entry.hours;
      unbudgetedFacts.push({
        taskId: assignment.taskId,
        taskName: getTaskDisplayName(task, assignment.taskId),
        resourceId: assignment.resourceId,
        resourceName: getResourceDisplayName(resource, assignment.resourceId),
        dateKey: entry.dateKey,
        hours: entry.hours,
        reason,
      });
    });
  });

  return {
    countableHours: roundHoursValue(countableHours, 8),
    unbudgetedHours: roundHoursValue(unbudgetedHours, 8),
    unbudgetedFacts,
  };
};
