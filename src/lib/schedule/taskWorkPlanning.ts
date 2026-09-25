import model from "../../../backend/src/lib/taskWorkEstimate";
import type { Task, TaskAssignment, TaskSegment, WorkNorm } from "@/lib/types";
import { collectSegmentWorkingDates } from "@/lib/gantt/segments";
import { formatDateKey, isWorkingDay } from "./dates";

export const resolveTaskWork = (task: Task, norm: WorkNorm | null, actualHours: number | null) => {
  const estimate = model.resolveWorkEstimate(task, norm);
  return { estimate, remaining: model.resolveRemainingWork(task, estimate, actualHours) };
};

export const snapshotTaskNorm = (norm: WorkNorm) => ({
  source: "norm" as const,
  norm: { id: norm.id, minutesPerUnit: norm.minutesPerUnit, unitCount: norm.unitCount },
});

export const taskPlanEditIssue = (task: Task, hours: number): string | null => {
  if (task.status === "done") return "План завершённой задачи сохранён в истории.";
  const completed = task.segments?.filter(segment => segment.status === "done") ?? [];
  if (completed.some(segment => !model.isHours(segment.loadHours))) return "У завершённого сегмента не указан план. Сначала уточните исторический объём.";
  const fixed = model.sumWorkHours(completed.map(segment => segment.loadHours!));
  if (hours < fixed && !model.sameHours(hours, fixed)) return "План задачи должен включать весь план завершённых сегментов.";
  if (completed.length && completed.length === task.segments?.length && !model.sameHours(hours, fixed)) return "Все сегменты завершены. Их план сохранён в истории.";
  return null;
};

// Completed segments are historical records. Only pending allocation follows edits.
export const allocateTaskPlan = (task: Task, hours: number): Task => {
  // A wholly unstarted plan may be reallocated after an explicit estimate edit.
  if (task.status === "todo" && !task.segments?.some(segment => segment.status === "done") && task.plannedDailyHours) {
    const dates = Object.keys(task.plannedDailyHours).sort();
    const shares = model.distributeWorkHours(hours, dates.map(date => task.plannedDailyHours![date]));
    task = { ...task, plannedDailyHours: Object.fromEntries(dates.map((date, index) => [date, shares[index]])) };
  }
  const segments = task.segments;
  if (!segments?.length) return { ...task, work: hours };
  const fixed = model.sumWorkHours(segments.filter(segment => segment.status === "done").map(segment => segment.loadHours ?? 0));
  const pending = segments.filter(segment => segment.status !== "done");
  const shares = model.distributeWorkHours(Math.max(0, hours - fixed), pending.map(segment => segment.loadHours ?? segment.duration));
  let index = 0;
  const nextSegments = segments.map(segment => segment.status === "done"
    ? segment : { ...segment, loadHours: shares[index++] });
  let plannedDailyHours = task.plannedDailyHours;
  if (plannedDailyHours && segments.some(segment => segment.status === "done")) {
    const fixedDates = new Set(segments.filter(segment => segment.status === "done").flatMap(segment =>
      collectSegmentWorkingDates(segment, new Set(task.manualWorkingDates), !isWorkingDay(segment.startDate)).map(formatDateKey)));
    const dates = Object.keys(plannedDailyHours).filter(date => !fixedDates.has(date)).sort();
    const amounts = model.distributeWorkHours(Math.max(0, hours - fixed), dates.map(date => plannedDailyHours![date]));
    plannedDailyHours = { ...plannedDailyHours, ...Object.fromEntries(dates.map((date, position) => [date, amounts[position]])) };
  }
  return { ...task, work: hours, segments: nextSegments, plannedDailyHours };
};

export const setManualTaskPlan = (task: Task, hours: number): Task => {
  if (!model.isHours(hours) || taskPlanEditIssue(task, hours)) return task;
  return allocateTaskPlan({ ...task, workPlan: { source: "manual" } }, hours);
};

export const setNormTaskPlan = (task: Task, norm: WorkNorm): Task => {
  const units = task.workUnits ?? norm.unitCount;
  const hours = model.normativeWorkHours(units, norm);
  if (hours === null || taskPlanEditIssue(task, hours)) return task;
  return allocateTaskPlan({ ...task, workUnits: units, workPlan: snapshotTaskNorm(norm) }, hours);
};

export const setTaskRemaining = (task: Task, value: number | null, unit: "hours" | "units"): Task => {
  if (task.status === "done" || value !== null && !model.isHours(value)) return task;
  return { ...task, remainingHours: unit === "hours" ? value : null, remainingUnits: unit === "units" ? value : null };
};

export const segmentRemainingHours = (segment: TaskSegment): number | null => segment.status === "done" ? 0
  : segment.remainingHours ?? (segment.status === "todo" ? segment.loadHours ?? null : null);

export const attributeSegmentActuals = (segments: TaskSegment[], assignments: TaskAssignment[], manualWorkingDates?: string[]) => {
  const segmentsByDate = new Map<string, string[]>();
  for (const segment of segments) for (const day of collectSegmentWorkingDates(segment, new Set(manualWorkingDates), !isWorkingDay(segment.startDate))) {
    const date = formatDateKey(day);
    segmentsByDate.set(date, [...(segmentsByDate.get(date) ?? []), segment.id]);
  }
  const values = new Map(segments.map(segment => [segment.id, [] as number[]]));
  const totals: number[] = [];
  for (const assignment of assignments) {
    const daily = Object.entries(assignment.actualDaily ?? {}).filter(([, hours]) => model.isHours(hours));
    totals.push(Math.max(assignment.actualHours ?? 0, model.sumWorkHours(daily.map(([, hours]) => hours))));
    for (const [date, hours] of daily) {
      const ids = segmentsByDate.get(date);
      if (ids?.length === 1) values.get(ids[0])!.push(hours);
    }
  }
  const hoursBySegment = new Map([...values].map(([id, hours]) => [id, model.sumWorkHours(hours)]));
  return { hoursBySegment, unallocatedHours: Math.max(0, model.sumWorkHours(totals) - model.sumWorkHours([...hoursBySegment.values()])) };
};

export const setTaskSegmentPlan = (task: Task, segments: TaskSegment[], index: number, hours: number): Task => {
  if (task.status === "done" || !model.isHours(hours) || segments[index]?.status === "done" || !segments[index]) return task;
  const next = segments.map((segment, position) => position === index ? { ...segment, loadHours: hours } : segment);
  if (!next.every(segment => model.isHours(segment.loadHours))) return task;
  const profile: Record<string, number> = {};
  const changedDates = new Set(collectSegmentWorkingDates(next[index], new Set(task.manualWorkingDates), !isWorkingDay(next[index].startDate)).map(formatDateKey));
  const otherDates = new Set(next.filter((_, position) => position !== index).flatMap(segment =>
    collectSegmentWorkingDates(segment, new Set(task.manualWorkingDates), !isWorkingDay(segment.startDate)).map(formatDateKey)));
  // A dated task total cannot identify each segment's share on overlapping dates.
  if ([...changedDates].some(date => otherDates.has(date))) return task;
  for (const segment of next) {
    if (task.plannedDailyHours && segment.id !== next[index].id) continue;
    const dates = collectSegmentWorkingDates(segment, new Set(task.manualWorkingDates), !isWorkingDay(segment.startDate)).map(formatDateKey);
    const shares = model.distributeWorkHours(segment.loadHours!, dates.map(() => 1));
    dates.forEach((date, position) => { profile[date] = model.sumWorkHours([profile[date] ?? 0, shares[position]]); });
  }
  if (task.plannedDailyHours) for (const [date, amount] of Object.entries(task.plannedDailyHours)) {
    if (!changedDates.has(date)) profile[date] = amount;
  }
  return { ...task, work: model.sumWorkHours(next.map(segment => segment.loadHours!)), workPlan: { source: "manual" }, segments: next,
    plannedDailyHours: profile };
};
