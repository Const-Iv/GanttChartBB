import type { ProjectSnapshot } from "@/lib/types";
import type { PeriodCandidateExplanation, PeriodExplanationCache } from "./candidateExplanations";
import { readPeriodExplanationTaskChanges } from "./candidateExplanations";
import { createPeriodSchedulingPrimitives } from "./schedulingPrimitives";
import { addProjectCalendarDays, formatProjectDateKey, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { calculatePeriodForecast } from "./periodForecast";
import sharedMaterialization from "../../../backend/src/lib/periodExplanationMaterialization";
import type { PeriodExplanationMaterialization } from "./explanationEvidence";
import { shiftWorkingDays } from "@/lib/schedule/dates";

const restore = (sharedMaterialization as unknown as {
  restorePeriodExplanationSnapshot: (input: { source: ProjectSnapshot; materialization: PeriodExplanationMaterialization;
    taskPatchSets: PeriodExplanationCache["taskPatchSets"] }) => ProjectSnapshot;
}).restorePeriodExplanationSnapshot;
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const nextDay = (day: string) => formatProjectDateKey(addProjectCalendarDays(parseProjectDateKey(day), 1)!);

/** A workload lower bound is conditional on the control's predecessor windows.
 * It is a proof for that ordering only when a valid schedule attains it.
 * Unshared assignments give a mandatory minimum workload; manual dates enlarge capacity.
 * Ignoring fixed reservations makes this bound optimistic, never a false delay claim. */
export function explainPeriodRebuildCapacity(source: ProjectSnapshot, cache: PeriodExplanationCache, explanation: PeriodCandidateExplanation) {
  const step = explanation.chain.find(item => item.kind === "rebuild");
  if (!step || !step.delta?.calendarDays || step.delta.calendarDays < 0) return null;
  const before = cache.states[step.beforeKey], after = cache.states[step.afterKey];
  const start = after.materialization.request.range.startDate;
  const finish = after.outcome.deadline, oldFinish = before.outcome.deadline;
  if (!after.valid || !after.complete || !finish || !oldFinish || finish <= oldFinish) return null;
  const rows = readPeriodExplanationTaskChanges(cache, explanation);
  const byTask = new Map(source.tasksData.map(task => [task.id, task]));
  const assigned = new Map<string, string[]>();
  source.assignments.filter(item => item.units > 0).forEach(item => assigned.set(item.taskId, [...(assigned.get(item.taskId) ?? []), item.resourceId]));
  const { capacity } = createPeriodSchedulingPrimitives(source);
  const profiles = after.profiles ?? cache.profileSets[after.profileSetKey ?? ""] ?? {};
  for (const resource of source.resources) {
    const work = rows.filter(row => row.remainingHours > 0 && assigned.get(row.taskId)?.length === 1 && assigned.get(row.taskId)?.[0] === resource.id
      && Object.entries(profiles[row.taskId] ?? {}).reduce((sum, [day, value]) => sum + (day >= start ? value : 0), 0) + 1e-8 >= row.remainingHours);
    const hours = work.reduce((sum, row) => sum + row.remainingHours, 0);
    if (!hours) continue;
    const earliestByTask = new Map(work.map(row => {
      const task = byTask.get(row.taskId);
      let earliest = start;
      for (const dep of task?.dependencies ?? []) {
        if (dep.type !== "FS" && dep.type !== "SS") continue;
        const predecessor = byTask.get(dep.predecessorId);
        const dates = Object.keys(profiles[dep.predecessorId] ?? {}).filter(day => profiles[dep.predecessorId][day] > 0).sort();
        const reference = dep.type === "FS" ? predecessor?.status === "done" && predecessor.actualFinish
          ? formatProjectDateKey(predecessor.actualFinish) : dates.at(-1)
          : predecessor?.actualStart ? formatProjectDateKey(predecessor.actualStart) : dates[0];
        if (reference) {
          const required = formatProjectDateKey(shiftWorkingDays(parseProjectDateKey(reference), dep.lag ?? 0));
          if (required > earliest) earliest = required;
        }
      }
      return [row.taskId, earliest];
    }));
    let available = 0, availableBefore = 0, regularBefore = 0, workingDaysAfter = 0;
    let earliestFinish: string | null = null;
    const daily: Array<{ date: string; hours: number }> = [];
    for (let day = start, guard = 0; day <= finish && guard <= 10000; day = nextDay(day), guard += 1) {
      const normal = capacity(resource.id, day);
      const manuallyEligibleHours = work.filter(row => byTask.get(row.taskId)?.manualWorkingDates?.includes(day)
        && day >= (earliestByTask.get(row.taskId) ?? start)).reduce((sum, row) => sum + row.remainingHours, 0);
      const value = normal + Math.min(manuallyEligibleHours, Math.max(0, capacity(resource.id, day, true) - normal));
      daily.push({ date: day, hours: value });
      available += value;
      if (day <= oldFinish) { availableBefore += value; regularBefore += normal; }
      else if (value > 0) workingDaysAfter += 1;
      if (!earliestFinish && available + 1e-8 >= hours) earliestFinish = day;
    }
    if (earliestFinish === finish) return { resourceId: resource.id, resourceName: `${resource.firstName} ${resource.lastName}`.trim(),
      hours: round(hours), availableBefore: round(availableBefore), regularBefore: round(regularBefore), manualBefore: round(availableBefore - regularBefore), shortage: round(Math.max(0, hours - availableBefore)),
      workingDaysAfter, start, oldFinish, finish, days: step.delta.calendarDays, daily,
      tasks: work.map(row => ({ id: row.taskId, name: row.name, hours: row.remainingHours, before: row.before,
        after: cache.profileSets[after.profileSetKey ?? ""]?.[row.taskId] ?? after.profiles?.[row.taskId] ?? {} })) };
  }
  return null;
}

export function explainPeriodCostChanges(source: ProjectSnapshot, cache: PeriodExplanationCache, explanation: PeriodCandidateExplanation) {
  const beforeState = cache.states[explanation.publishedKey], afterState = cache.states[explanation.candidateKey];
  const before = restore({ source, materialization: beforeState.materialization, taskPatchSets: cache.taskPatchSets });
  const after = restore({ source, materialization: afterState.materialization, taskPatchSets: cache.taskPatchSets });
  const tasks = new Map(source.tasksData.map(task => [task.id, task]));
  const beforeTasks = new Map(before.tasksData.map(task => [task.id, task]));
  const afterTasks = new Map(after.tasksData.map(task => [task.id, task]));
  const assignments = new Map<string, ProjectSnapshot["assignments"]>();
  source.assignments.forEach(item => assignments.set(item.taskId, [...(assignments.get(item.taskId) ?? []), item]));
  const changes = readPeriodExplanationTaskChanges(cache, explanation);
  const rows = [];
  for (const row of changes) {
    if (row.remainingHours <= 0 || row.change === "unchanged") continue;
    const task = tasks.get(row.taskId), left = beforeTasks.get(row.taskId), right = afterTasks.get(row.taskId);
    if (!task || !left || !right) continue;
    const assigned = assignments.get(row.taskId) ?? [];
    const slice = { ...source, tasksData: [task], assignments: assigned, administrativeWorkloadNorms: [], administrativeWorkloadFacts: [], serviceExpenses: [] };
    const dates = [...Object.keys(row.before), ...Object.keys(row.after)].sort();
    if (!dates.length) continue;
    const startDate = dates[0], endDate = dates.at(-1)!;
    const amount = (snapshot: ProjectSnapshot, item: typeof task, state: typeof beforeState) => calculatePeriodForecast({
      source: slice, snapshot: { ...slice, ...snapshot, tasksData: [item], assignments: assigned,
        administrativeWorkloadNorms: [], administrativeWorkloadFacts: [], serviceExpenses: [] },
      request: state.materialization.request, startDate, endDate,
    }).remainingForecast?.totalCost ?? null;
    const oldCost = amount(before, left, beforeState), newCost = amount(after, right, afterState);
    if (oldCost === null || newCost === null || round(newCost - oldCost) === 0) continue;
    const beforeDates = Object.keys(row.before).filter(day => row.before[day] > 0).sort();
    const afterDates = Object.keys(row.after).filter(day => row.after[day] > 0).sort();
    const singleResource = assigned.filter(item => item.units > 0);
    const resource = singleResource.length === 1 ? source.resources.find(item => item.id === singleResource[0].resourceId) : null;
    const { rate } = createPeriodSchedulingPrimitives(source);
    const oldRates = resource ? [...new Set(beforeDates.map(day => rate(resource.id, day)))] : [];
    const newRates = resource ? [...new Set(afterDates.map(day => rate(resource.id, day)))] : [];
    rows.push({ taskId: row.taskId, name: row.name, remainingHours: row.remainingHours,
      resourceName: resource ? `${resource.firstName} ${resource.lastName}`.trim() : null,
      beforeDates, afterDates, oldCost, newCost, delta: round(newCost - oldCost),
      oldRate: oldRates.length === 1 ? oldRates[0] : null, newRate: newRates.length === 1 ? newRates[0] : null,
      historicalRate: beforeDates.length > 0 && beforeDates.every(day => day < afterState.materialization.request.freezeBoundary) });
  }
  return { rows, reconciled: round(rows.reduce((sum, row) => sum + row.delta, 0)) === explanation.reconciliation.total.fullCost };
}

export interface PeriodConcreteEvidence {
  version: "period-concrete-v1";
  capacity: ReturnType<typeof explainPeriodRebuildCapacity>;
  costs: ReturnType<typeof explainPeriodCostChanges>;
}

/** Capture explanations once, in the calculation worker, with the immutable controls.
 * No extra schedules are searched and old checkpoints are never silently upgraded. */
export function capturePeriodConcreteEvidence(source: ProjectSnapshot, cache: PeriodExplanationCache,
  explanation: PeriodCandidateExplanation): PeriodConcreteEvidence {
  return { version: "period-concrete-v1", capacity: explainPeriodRebuildCapacity(source, cache, explanation),
    costs: explainPeriodCostChanges(source, cache, explanation) };
}
