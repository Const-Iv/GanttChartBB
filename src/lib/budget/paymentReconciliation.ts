import type {
  Resource,
  ResourcePayment,
  ResourceRateEntry,
  Task,
  TaskAssignment,
} from "@/lib/types";
import { findEffectiveEntry, normalizeToLocalMidnight } from "@/lib/dateUtils";

export type PaymentReconciliationDateRange = {
  startDate: Date;
  endDate: Date;
};

export type PaymentReconciliationRow = {
  resourceId: string;
  resourceName: string;
  actualHours: number;
  accruedAmount: number;
  paidAmount: number;
  deltaAmount: number;
  paymentCount: number;
};

export type PaymentReconciliationSummary = {
  totalHours: number;
  totalAccruedAmount: number;
  totalPaidAmount: number;
  totalDeltaAmount: number;
  rows: PaymentReconciliationRow[];
};

export const createYesterdayPaymentReconciliationDateRange = (
  referenceDate: Date = new Date()
): PaymentReconciliationDateRange => {
  const yesterday = normalizeToLocalMidnight(referenceDate);
  yesterday.setDate(yesterday.getDate() - 1);
  return {
    startDate: new Date(yesterday),
    endDate: new Date(yesterday),
  };
};

const round2 = (value: number) => Math.round(value * 100) / 100;

const formatDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseDateKey = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
};

const normalizeDateRange = (range?: PaymentReconciliationDateRange | null) => {
  if (!range) return null;
  const startDate = normalizeToLocalMidnight(range.startDate);
  const endDate = normalizeToLocalMidnight(range.endDate);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return null;
  return startDate.getTime() <= endDate.getTime()
    ? { startDate, endDate }
    : { startDate: endDate, endDate: startDate };
};

const isDateInRange = (date: Date, range: ReturnType<typeof normalizeDateRange>) => {
  if (!range) return true;
  const normalized = normalizeToLocalMidnight(date);
  const time = normalized.getTime();
  return time >= range.startDate.getTime() && time <= range.endDate.getTime();
};

const getResourceDisplayName = (resource: Resource) => {
  const fullName = `${resource.firstName} ${resource.lastName}`.trim();
  return fullName || resource.nickname || "Без имени";
};

const getHourlyRateForDate = (
  resources: Resource[],
  resourceRates: ResourceRateEntry[],
  resourceId: string,
  date: Date,
) => {
  const entries = resourceRates.filter((entry) => entry.resourceId === resourceId);
  const matched = findEffectiveEntry(entries, date, (entry) => entry.effectiveDate);
  if (matched && typeof matched.hourlyRate === "number") return matched.hourlyRate;
  return resources.find((resource) => resource.id === resourceId)?.hourlyRate ?? 0;
};

const buildActualDailyMap = (assignment: TaskAssignment, taskById: Map<string, Task>) => {
  const result = new Map<string, number>();
  const daily = assignment.actualDaily && Object.keys(assignment.actualDaily).length > 0 ? assignment.actualDaily : null;
  if (daily) {
    Object.entries(daily).forEach(([dateKey, hours]) => {
      if (!Number.isFinite(hours) || hours <= 0) return;
      result.set(dateKey, (result.get(dateKey) || 0) + hours);
    });
    return result;
  }

  if (!assignment.actualHours || assignment.actualHours <= 0) {
    return result;
  }

  const task = taskById.get(assignment.taskId);
  const fallbackDate = task?.startDate ? normalizeToLocalMidnight(task.startDate) : normalizeToLocalMidnight(new Date());
  const fallbackKey = formatDateKey(fallbackDate);
  result.set(fallbackKey, assignment.actualHours);
  return result;
};

export const buildPaymentReconciliation = (params: {
  resources: Resource[];
  resourceRates: ResourceRateEntry[];
  resourcePayments: ResourcePayment[];
  tasks: Task[];
  assignments: TaskAssignment[];
  dateRange?: PaymentReconciliationDateRange | null;
}): PaymentReconciliationSummary => {
  const dateRange = normalizeDateRange(params.dateRange);
  const taskById = new Map(params.tasks.map((task) => [task.id, task]));
  const resourceMap = new Map(params.resources.map((resource) => [resource.id, resource]));
  const rowMap = new Map<string, PaymentReconciliationRow>();

  const ensureRow = (resourceId: string) => {
    const existing = rowMap.get(resourceId);
    if (existing) return existing;
    const resource = resourceMap.get(resourceId);
    const created: PaymentReconciliationRow = {
      resourceId,
      resourceName: resource ? getResourceDisplayName(resource) : "Без имени",
      actualHours: 0,
      accruedAmount: 0,
      paidAmount: 0,
      deltaAmount: 0,
      paymentCount: 0,
    };
    rowMap.set(resourceId, created);
    return created;
  };

  params.assignments.forEach((assignment) => {
    const task = taskById.get(assignment.taskId);
    if (task?.isParent) return;
    const dailyMap = buildActualDailyMap(assignment, taskById);
    if (dailyMap.size === 0) return;
    const row = ensureRow(assignment.resourceId);
    dailyMap.forEach((hours, dateKey) => {
      const date = parseDateKey(dateKey);
      if (!isDateInRange(date, dateRange)) return;
      const rate = getHourlyRateForDate(params.resources, params.resourceRates, assignment.resourceId, date);
      row.actualHours = round2(row.actualHours + hours);
      row.accruedAmount = round2(row.accruedAmount + hours * rate);
    });
  });

  params.resourcePayments.forEach((payment) => {
    if (!isDateInRange(payment.date, dateRange)) return;
    const row = ensureRow(payment.resourceId);
    row.paidAmount = round2(row.paidAmount + (payment.amount || 0));
    row.paymentCount += 1;
  });

  const rows = Array.from(rowMap.values())
    .map((row) => ({
      ...row,
      deltaAmount: round2(row.accruedAmount - row.paidAmount),
    }))
    .filter((row) => row.actualHours > 0 || row.paidAmount > 0)
    .sort((left, right) => Math.abs(right.deltaAmount) - Math.abs(left.deltaAmount));

  return {
    totalHours: round2(rows.reduce((sum, row) => sum + row.actualHours, 0)),
    totalAccruedAmount: round2(rows.reduce((sum, row) => sum + row.accruedAmount, 0)),
    totalPaidAmount: round2(rows.reduce((sum, row) => sum + row.paidAmount, 0)),
    totalDeltaAmount: round2(rows.reduce((sum, row) => sum + row.deltaAmount, 0)),
    rows,
  };
};
