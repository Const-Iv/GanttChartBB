import type { Task } from "@/lib/types";
import { calculateSchedule, type ResourceLatePass } from "./calculateSchedule";
import type { PlannedResourceAllocation } from "./resourceAllocation";
import { formatDateKey, getTaskBreakDateSet, getTaskManualWorkingDateSet, getTaskWorkingDates, parseDateKey, shiftTaskWorkingDaysWithBreaks } from "./dates";

type Profile = Map<string, Record<string, number>>;
type Params = {
  tasks: Task[];
  projectStartDate: Date;
  allocation: PlannedResourceAllocation;
  getCapacity: (resourceId: string, date: Date) => number;
  isAvailable: (resourceId: string, date: Date) => boolean;
  maxAllocationDays: number;
};
const EPSILON = 0.0001;

/** Backward placement for the existing queue, without editing the working plan.
 * Uses the same daily allocation as workload reporting; this is not a search for
 * a different resource order. Overloaded resources remain a separate violation.
 */
export const calculateResourceCriticalPath = ({ tasks, projectStartDate, allocation, getCapacity, isAvailable, maxAllocationDays }: Params): Task[] => {
  if (!allocation.taskResourceLoadMap.size) return tasks;
  const capacityCache = new Map<string, number>();
  const capacity = (resourceId: string, key: string, manual = false) => {
    const cacheKey = `${resourceId}/${key}/${manual}`;
    if (!capacityCache.has(cacheKey)) {
      const date = parseDateKey(key);
      capacityCache.set(cacheKey, manual || isAvailable(resourceId, date) ? Math.max(0, getCapacity(resourceId, date)) : 0);
    }
    return capacityCache.get(cacheKey)!;
  };
  const manualByResource = new Map<string, Set<string>>();
  const tasksById = new Map(tasks.map(task => [task.id, task]));
  allocation.taskResourceLoadMap.forEach((profile, taskId) => {
    profile.forEach((_, resourceId) => {
      const dates = manualByResource.get(resourceId) ?? new Set<string>();
      tasksById.get(taskId)?.manualWorkingDates?.forEach(key => dates.add(key));
      manualByResource.set(resourceId, dates);
    });
  });
  // A pre-existing overload cannot prove a feasible latest schedule. Do not
  // manufacture zero float by treating an already infeasible plan as a queue.
  const overloaded = new Set<string>();
  allocation.resourceLoadMap.forEach((days, resourceId) => {
    if (Object.entries(days).some(([key, hours]) => hours > capacity(resourceId, key, manualByResource.get(resourceId)?.has(key)) + EPSILON)) overloaded.add(resourceId);
  });
  const profiles = new Map<string, Profile>();
  const reserved = new Map<string, Record<string, number>>();
  allocation.resourceLoadMap.forEach((days, id) => { if (!overloaded.has(id)) reserved.set(id, { ...days }); });
  allocation.taskResourceLoadMap.forEach((profile, id) => {
    profiles.set(id, new Map([...profile].filter(([resourceId]) => !overloaded.has(resourceId))));
  });
  const boundaries = (profile: Record<string, number>) => Object.keys(profile).filter(key => profile[key] > EPSILON).sort();
  const queueSuccessors = new Map<string, { taskId: string; resourceId: string }[]>();
  const resourceTasks = new Map<string, { taskId: string; first: string; last: string }[]>();
  profiles.forEach((profile, taskId) => {
    if (tasksById.get(taskId)?.status === "done") return;
    profile.forEach((days, resourceId) => {
      const keys = boundaries(days);
      if (!keys.length) return;
      const rows = resourceTasks.get(resourceId) ?? [];
      rows.push({ taskId, first: keys[0], last: keys[keys.length - 1] });
      resourceTasks.set(resourceId, rows);
    });
  });
  const successors: ResourceLatePass["successors"] = new Map();
  resourceTasks.forEach((rows, resourceId) => {
    rows.sort((a, b) => a.first.localeCompare(b.first) || a.last.localeCompare(b.last) || a.taskId.localeCompare(b.taskId));
    // Binary search the first later, non-overlapping allocation. Concurrent
    // windows have no artificial finish-to-start link; capacity handles them.
    rows.forEach((row, index) => {
      let lo = index + 1;
      let hi = rows.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (rows[mid].first < row.last || rows[mid].first === row.first) lo = mid + 1;
        else hi = mid;
      }
      const next = rows[lo];
      if (!next) return;
      const edges = queueSuccessors.get(row.taskId) ?? [];
      edges.push({ taskId: next.taskId, resourceId });
      queueSuccessors.set(row.taskId, edges);
      successors.set(row.taskId, [...(successors.get(row.taskId) ?? []), next.taskId]);
    });
  });
  const reserve = (profile: Profile, sign: number) => profile.forEach((days, resourceId) => {
    const total = reserved.get(resourceId)!;
    Object.entries(days).forEach(([key, hours]) => { total[key] = (total[key] ?? 0) + sign * hours; });
  });
  const constrainFinish = (task: Task, latestFinish: Date): Date => {
    const original = profiles.get(task.id);
    if (task.isParent || task.status === "done" || !original?.size || !task.earlyStart || !task.earlyFinish) return latestFinish;
    const breaks = getTaskBreakDateSet(task);
    const manual = getTaskManualWorkingDateSet(task);
    const workingDates = getTaskWorkingDates(task).map(formatDateKey);
    const positions = new Map(workingDates.map((key, index) => [key, index]));
    // Never project a partial/truncated allocation as a complete task.
    if (allocation.spilloverByTaskId.has(task.id) || [...original.values()].some(days => boundaries(days).some(key => !positions.has(key)))) return latestFinish;
    // Start at the queue boundary, not at the project finish for every task.
    // Shared boundary days are still allowed and tested against hourly capacity.
    for (const edge of queueSuccessors.get(task.id) ?? []) {
      const nextDays = profiles.get(edge.taskId)?.get(edge.resourceId);
      if (!nextDays) continue;
      const first = boundaries(nextDays)[0];
      if (!first) continue;
      const boundary = shiftTaskWorkingDaysWithBreaks(parseDateKey(first), 1, breaks, manual);
      if (boundary.getTime() < latestFinish.getTime()) latestFinish = boundary;
    }
    reserve(original, -1);
    let selected = original;
    let selectedFinish = task.earlyFinish;
    let start = shiftTaskWorkingDaysWithBreaks(latestFinish, -task.duration, breaks, manual);
    let attempts = 0;
    for (; start.getTime() >= task.earlyStart.getTime() && attempts <= maxAllocationDays; attempts++) {
      const projectedDates: string[] = [];
      let cursor = start;
      for (let index = 0; index < workingDates.length; index++) {
        projectedDates.push(formatDateKey(cursor));
        cursor = shiftTaskWorkingDaysWithBreaks(cursor, 1, breaks, manual);
      }
      const candidate: Profile = new Map();
      let fits = true;
      original.forEach((days, resourceId) => {
        const projected: Record<string, number> = {};
        Object.entries(days).forEach(([key, hours]) => {
          const target = projectedDates[positions.get(key)!];
          projected[target] = (projected[target] ?? 0) + hours;
          if ((reserved.get(resourceId)![target] ?? 0) + projected[target] > capacity(resourceId, target, manual.has(target)) + EPSILON) fits = false;
        });
        candidate.set(resourceId, projected);
      });
      for (const edge of queueSuccessors.get(task.id) ?? []) {
        const nextDays = profiles.get(edge.taskId)?.get(edge.resourceId);
        const ownDays = candidate.get(edge.resourceId);
        if (!nextDays || !ownDays) continue;
        const ownKeys = boundaries(ownDays);
        if (ownKeys[ownKeys.length - 1] > boundaries(nextDays)[0]) fits = false;
      }
      if (fits) {
        selected = candidate;
        selectedFinish = cursor;
        break;
      }
      start = shiftTaskWorkingDaysWithBreaks(start, -1, breaks, manual);
    }
    reserve(selected, 1);
    profiles.set(task.id, selected);
    // A truncated analysis must not falsely report zero reserve.
    return attempts > maxAllocationDays ? latestFinish : new Date(Math.min(latestFinish.getTime(), selectedFinish.getTime()));
  };
  return calculateSchedule(tasks, projectStartDate, { successors, constrainFinish });
};
