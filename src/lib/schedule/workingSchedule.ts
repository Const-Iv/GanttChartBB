import type { Task } from "@/lib/types";
import { buildParentWindowFromChildren, calculateSchedule } from "./calculateSchedule";
import { getTaskFinishDateByDuration } from "./dates";
import { syncTaskToCanonicalSchedule } from "./taskCanonical";

export const hasWorkingPlacement = (task: Task) =>
  Boolean(task.manualStartDay || task.planningHistory?.activeFrom) ||
  task.planningHistory?.placement !== "automatic";

export function withWorkingSegments(task: Task): Task {
  return task.isParent || task.segments?.length ? task : syncTaskToCanonicalSchedule(task).task;
}

export function buildWorkingSchedule(saved: Task[], forecast: Task[], projectStart: Date): Task[] {
  const fixed = new Set(saved.filter(hasWorkingPlacement).map((task) => task.id));
  const automatic =
    fixed.size < saved.length
      ? new Map(calculateSchedule(saved, projectStart, undefined, fixed).map((task) => [task.id, task]))
      : null;
  const forecastById = new Map(forecast.map((task) => [task.id, task]));
  const rows = saved.map((raw) => {
    const source = automatic && !fixed.has(raw.id) ? automatic.get(raw.id)! : raw;
    const task = withWorkingSegments(source);
    const metrics = forecastById.get(task.id);
    return {
      ...task,
      earlyStart: task.startDate,
      earlyFinish: getTaskFinishDateByDuration(task),
      lateStart: metrics?.lateStart,
      lateFinish: metrics?.lateFinish,
      float: metrics?.float,
      isCritical: metrics?.isCritical,
    };
  });
  const children = new Map<string, Task[]>();
  for (const row of rows) {
    if (!row.parentId) continue;
    const siblings = children.get(row.parentId);
    if (siblings) siblings.push(row);
    else children.set(row.parentId, [row]);
  }
  const done = new Set<string>();
  function rollup(parent: Task) {
    if (done.has(parent.id)) return;
    done.add(parent.id);
    const members = children.get(parent.id);
    if (!members?.length) return;
    for (const child of members) if (child.isParent) rollup(child);
    const window = buildParentWindowFromChildren(members);
    if (window)
      Object.assign(parent, window, {
        segments: undefined,
        earlyStart: window.startDate,
        earlyFinish: getTaskFinishDateByDuration({ ...parent, ...window }),
      });
  }
  for (const row of rows) if (row.isParent) rollup(row);
  return rows;
}
