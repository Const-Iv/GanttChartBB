import { buildPeriodPlanReport, type PeriodReportRange } from "@/lib/reports/periodReports";
import type { PeriodPlanRange, PeriodPlanVersion, ProjectSnapshot, Task } from "@/lib/types";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface PlanVersionTaskDelta {
  taskId: string;
  taskName: string;
  baselineStartDate: string | null;
  baselineEndDate: string | null;
  currentStartDate: string | null;
  currentEndDate: string | null;
  startDeltaDays: number | null;
  endDeltaDays: number | null;
}

export interface PlanVersionComparison {
  baselineVersionId: string;
  baselineLabel: string;
  baselineDeadline: string | null;
  currentDeadline: string | null;
  deadlineDeltaDays: number | null;
  changedTaskCount: number;
  movedEarlierCount: number;
  movedLaterCount: number;
  unchangedCount: number;
  baselinePlannedCost: number;
  currentPlannedCost: number;
  plannedCostDelta: number;
  taskDeltas: PlanVersionTaskDelta[];
}

const toDate = (value: unknown): Date | null => {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
  }
  return null;
};

const formatDateKey = (value: unknown): string | null => {
  const date = toDate(value);
  if (!date) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const parseDateKey = (value: string): Date => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const getDateDeltaDays = (fromDateKey: string | null, toDateKey: string | null): number | null => {
  if (!fromDateKey || !toDateKey) return null;
  return Math.round((parseDateKey(toDateKey).getTime() - parseDateKey(fromDateKey).getTime()) / DAY_MS);
};

const getTaskEndDateKey = (task: Task): string | null => {
  const startDate = toDate(task.startDate);
  if (!startDate) return null;
  const duration = Math.max(1, Math.round(Number(task.duration) || 1));
  const endDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + duration - 1);
  return formatDateKey(endDate);
};

const getProjectDeadline = (snapshot: ProjectSnapshot): string | null => {
  const dates = snapshot.tasksData
    .filter((task) => !task.isParent)
    .map(getTaskEndDateKey)
    .filter((dateKey): dateKey is string => Boolean(dateKey))
    .map(parseDateKey)
    .sort((left, right) => right.getTime() - left.getTime());
  return dates[0] ? formatDateKey(dates[0]) : null;
};

const normalizePeriodRange = (range: PeriodPlanRange): PeriodReportRange => ({
  ...range,
  kind: range.kind === "custom" ? "day" : range.kind,
  startDate: toDate(range.startDate) ?? new Date(),
  endDate: toDate(range.endDate) ?? toDate(range.startDate) ?? new Date(),
});

const normalizeTask = (task: Task): Task => ({
  ...task,
  startDate: toDate(task.startDate) ?? new Date(),
  constraintDate: task.constraintDate ? toDate(task.constraintDate) : task.constraintDate,
  actualStart: task.actualStart ? toDate(task.actualStart) : task.actualStart,
  actualFinish: task.actualFinish ? toDate(task.actualFinish) : task.actualFinish,
  earlyStart: task.earlyStart ? toDate(task.earlyStart) ?? undefined : undefined,
  earlyFinish: task.earlyFinish ? toDate(task.earlyFinish) ?? undefined : undefined,
  lateStart: task.lateStart ? toDate(task.lateStart) ?? undefined : undefined,
  lateFinish: task.lateFinish ? toDate(task.lateFinish) ?? undefined : undefined,
  segments: task.segments?.map((segment) => ({
    ...segment,
    startDate: toDate(segment.startDate) ?? new Date(),
  })),
});

const normalizeSnapshot = (snapshot: ProjectSnapshot): ProjectSnapshot => ({
  ...snapshot,
  tasksData: (snapshot.tasksData ?? []).map(normalizeTask),
  projectStartDate: toDate(snapshot.projectStartDate) ?? new Date(),
  resourceRates: (snapshot.resourceRates ?? []).map((entry) => ({
    ...entry,
    effectiveDate: toDate(entry.effectiveDate) ?? new Date(),
  })),
  resourceLoads: (snapshot.resourceLoads ?? []).map((entry) => ({
    ...entry,
    effectiveDate: toDate(entry.effectiveDate) ?? new Date(),
  })),
  resourcePayments: (snapshot.resourcePayments ?? []).map((entry) => ({
    ...entry,
    date: toDate(entry.date) ?? new Date(),
  })),
  serviceExpenses: (snapshot.serviceExpenses ?? []).map((entry) => ({
    ...entry,
    date: toDate(entry.date) ?? new Date(),
  })),
  resourceCalendars: (snapshot.resourceCalendars ?? []).map((calendar) => ({
    ...calendar,
    exceptions: (calendar.exceptions ?? []).map((exception) => ({
      ...exception,
      startDate: toDate(exception.startDate) ?? new Date(),
      endDate: toDate(exception.endDate) ?? new Date(),
    })),
  })),
  reportingPeriods: (snapshot.reportingPeriods ?? []).map((period) => ({
    ...period,
    startDate: toDate(period.startDate) ?? new Date(),
    endDate: toDate(period.endDate) ?? new Date(),
  })),
});

const getPlannedCostForRange = (snapshot: ProjectSnapshot, range: PeriodPlanRange): number =>
  buildPeriodPlanReport({
    baseline: normalizeSnapshot(snapshot),
    range: normalizePeriodRange(range),
  }).summary.plannedCost;

export const compareCurrentPlanToVersion = ({
  baselineVersion,
  currentSnapshot,
}: {
  baselineVersion: PeriodPlanVersion;
  currentSnapshot: ProjectSnapshot;
}): PlanVersionComparison | null => {
  const baselineSnapshot = baselineVersion.payload.snapshot;
  if (!baselineSnapshot) return null;

  const normalizedBaseline = normalizeSnapshot(baselineSnapshot);
  const normalizedCurrent = normalizeSnapshot(currentSnapshot);
  const currentTasksById = new Map(normalizedCurrent.tasksData.map((task) => [task.id, task]));
  const taskDeltas = normalizedBaseline.tasksData
    .filter((task) => !task.isParent)
    .map((baselineTask) => {
      const currentTask = currentTasksById.get(baselineTask.id);
      const baselineStartDate = formatDateKey(baselineTask.startDate);
      const baselineEndDate = getTaskEndDateKey(baselineTask);
      const currentStartDate = currentTask ? formatDateKey(currentTask.startDate) : null;
      const currentEndDate = currentTask ? getTaskEndDateKey(currentTask) : null;
      return {
        taskId: baselineTask.id,
        taskName: baselineTask.name,
        baselineStartDate,
        baselineEndDate,
        currentStartDate,
        currentEndDate,
        startDeltaDays: getDateDeltaDays(baselineStartDate, currentStartDate),
        endDeltaDays: getDateDeltaDays(baselineEndDate, currentEndDate),
      };
    });
  const changedTaskDeltas = taskDeltas.filter(
    (delta) => delta.startDeltaDays !== 0 || delta.endDeltaDays !== 0
  );
  const baselineDeadline = getProjectDeadline(normalizedBaseline);
  const currentDeadline = getProjectDeadline(normalizedCurrent);
  const baselinePlannedCost = Number.isFinite(baselineVersion.payload.summary.plannedCost)
    ? baselineVersion.payload.summary.plannedCost
    : getPlannedCostForRange(normalizedBaseline, baselineVersion.payload.range);
  const currentPlannedCost = getPlannedCostForRange(normalizedCurrent, baselineVersion.payload.range);

  return {
    baselineVersionId: baselineVersion.id,
    baselineLabel: baselineVersion.label,
    baselineDeadline,
    currentDeadline,
    deadlineDeltaDays: getDateDeltaDays(baselineDeadline, currentDeadline),
    changedTaskCount: changedTaskDeltas.length,
    movedEarlierCount: changedTaskDeltas.filter((delta) => (delta.endDeltaDays ?? 0) < 0).length,
    movedLaterCount: changedTaskDeltas.filter((delta) => (delta.endDeltaDays ?? 0) > 0).length,
    unchangedCount: Math.max(0, taskDeltas.length - changedTaskDeltas.length),
    baselinePlannedCost,
    currentPlannedCost,
    plannedCostDelta: Number((currentPlannedCost - baselinePlannedCost).toFixed(2)),
    taskDeltas: changedTaskDeltas,
  };
};
