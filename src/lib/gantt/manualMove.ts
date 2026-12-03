import { collectProjectActiveBlocks, validateActiveBlockIntervals } from "@/lib/schedule/activeBlockPolicy";
import { getTaskWorkingDates } from "@/lib/schedule/dates";
import { getTaskWorkHours } from "@/lib/schedule/taskWorkHours";
import { getAssignmentActualHours } from "@/lib/budget/actualHours";
import { calculateProjectFromSnapshot, type ProjectCalculationInputSnapshot, type ProjectCalculationResult } from "@/lib/calculation/projectCalculation";
import { collectDownstreamSuccessorIds } from "./epicChainMove";
import { getTaskConstraintViolation } from "./taskConstraintViolation";
import { getMovableWork, moveTaskSchedule } from "@/lib/schedule/taskScheduleMove";
import { addCalendarDays, formatDateKey, getTaskFinishDateByDuration, parseDateKey, isWorkingDay } from "@/lib/schedule/dates";
import { getProjectCalendarDayDiff } from "@/lib/schedule/projectTimeZone";
import { createResourceDailyCapacityResolver } from "@/lib/resources/resourceCalendar";
import { allocatePlannedAssignmentHours } from "@/lib/schedule/plannedAssignmentAllocation";
import { getDependencyStart, getTaskCompletionDay } from "@/lib/schedule/dependencyRules";
import type { Task, TaskAssignment } from "@/lib/types";
import work from "../../../backend/src/lib/taskWorkEstimate";

export type MoveIntent = { taskId: string; day: string };
export type MoveRisk = { person: string; resourceId: string; day: string; before: number; after: number; capacity: number };
export type MoveOption = {
  chain: boolean;
  writes: Task[];
  dates: { id: string; name: string; day: string; finish: string; selected?: string }[];
  blocks: { taskId: string; message: string }[];
  warnings: string[];
  loads: MoveRisk[];
  risks: MoveRisk[];
};

export function moveConsequences(option: MoveOption) {
  return JSON.stringify({
    dates: option.dates.map(({ id, day, finish, selected }) => [id, day, finish, selected]),
    allocations: option.writes.map(t => [t.id, t.plannedDailyHours, t.planningHistory?.assignedDays]),
    loads: option.loads.map(({ resourceId, day, before, after, capacity }) => [resourceId, day, before, after, capacity]),
    blocks: option.blocks, warnings: option.warnings,
    risks: option.risks.map(({ resourceId, day, before, after, capacity }) => [resourceId, day, before, after, capacity]),
  });
}

function taskWork(input: ProjectCalculationInputSnapshot, task: Task, assignments: TaskAssignment[]) {
  return {
    actualHours: work.sumWorkHours(assignments.map(getAssignmentActualHours)),
    actualDays: [...new Set(assignments.flatMap(a => Object.entries(a.actualDaily ?? {}).filter(([, h]) => h > 0).map(([day]) => day)))],
    norm: input.workNorms.find(n => n.taskTypeId === task.taskTypeId),
  };
}

// With no dependencies or late-scheduled tasks, changing one leaf cannot move another leaf.
const independentSnapshots = new WeakMap<ProjectCalculationInputSnapshot, boolean>();
export function canPreviewIndependentMove(input: ProjectCalculationInputSnapshot) {
  let independent = independentSnapshots.get(input);
  if (independent === undefined) {
    independent = input.shouldUseLightweightResourceCalcs && input.tasksData.every(t => !t.dependencies.length && t.constraintType !== "ALAP");
    independentSnapshots.set(input, independent);
  }
  return independent;
}

function calculateIndependentMove(input: ProjectCalculationInputSnapshot, baseline: ProjectCalculationResult, moved: Task, assignments: TaskAssignment[]) {
  const local = calculateProjectFromSnapshot({ ...input, tasksData:[moved], assignments });
  const task = local.schedule.scheduledTasks[0];
  const oldTaskLoad = baseline.plannedResourceLoad.taskResourceLoadMap.get(task.id);
  const newTaskLoad = local.plannedResourceLoad.taskResourceLoadMap.get(task.id);
  const resourceLoadMap = new Map(baseline.plannedResourceLoad.resourceLoadMap);
  for (const id of new Set([...(oldTaskLoad?.keys() ?? []), ...(newTaskLoad?.keys() ?? [])])) {
    const total = { ...resourceLoadMap.get(id) };
    for (const [day,hours] of Object.entries(oldTaskLoad?.get(id) ?? {})) total[day] = (total[day] ?? 0) - hours;
    for (const [day,hours] of Object.entries(newTaskLoad?.get(id) ?? {})) total[day] = (total[day] ?? 0) + hours;
    resourceLoadMap.set(id,total);
  }
  let planningErrors = baseline.schedule.planningErrors;
  if (task.parentId) {
    const blockTasks = baseline.schedule.scheduledTasks.filter(t => t.parentId === task.parentId || t.id === task.parentId)
      .map(t => t.id === task.id ? task : t);
    const ids = new Set(blockTasks.map(t => t.id));
    const updated = collectProjectActiveBlocks({ tasks:blockTasks, assignments:input.assignments.filter(a => ids.has(a.taskId)),
      getDailyHours: t => t.plannedDailyHours ?? Object.fromEntries(getTaskWorkingDates(t).map(d => [formatDateKey(d),getTaskWorkHours(t,input.workNorms)])) });
    const blocks = [...baseline.schedule.activeBlocks!.filter(b => b.blockId !== task.parentId), ...updated];
    planningErrors = validateActiveBlockIntervals(blocks, input.planningPolicy.activeBlockLimitPerResource);
  }
  return {schedule:{scheduledTasks:[task],planningErrors},plannedResourceLoad:{resourceLoadMap}};
}

export function previewManualMove(input: ProjectCalculationInputSnapshot, intent: MoveIntent,
  baseline: ProjectCalculationResult = calculateProjectFromSnapshot(input, {includeActiveBlocks:true})): MoveOption[] {
  const prior = new Map(baseline.schedule.scheduledTasks.map(t => [t.id, t]));
  const root = prior.get(intent.taskId);
  if (!root || root.isParent) throw new Error("Работа больше недоступна для переноса.");
  const successors = collectDownstreamSuccessorIds(input.tasksData, new Set([root.id]));
  const assignments = new Map<string, TaskAssignment[]>();
  for (const a of input.assignments) {
    const rows = assignments.get(a.taskId) ?? [];
    rows.push(a);
    assignments.set(a.taskId, rows);
  }
  const capacity = createResourceDailyCapacityResolver(input);
  const resources = new Map(input.resources.map(r => [r.id, r]));
  const first = getMovableWork(root, taskWork(input, root, assignments.get(root.id) ?? [])).firstDay;
  const delta = getProjectCalendarDayDiff(first, parseDateKey(intent.day));
  const affected = [root.id, ...successors];

  function build(chain: boolean): MoveOption {
    const option: MoveOption = { chain, writes: [], dates: [], risks: [], loads: [], warnings: [], blocks: [] };
    const selected = new Map<string, Task>();
    for (const id of chain ? affected : [intent.taskId]) {
      const task = prior.get(id);
      if (!task || task.isParent) continue;
      const rows = assignments.get(id) ?? [];
      const context = taskWork(input, task, rows);
      const movable = getMovableWork(task, context);
      const day = id === intent.taskId ? intent.day : formatDateKey(addCalendarDays(movable.firstDay, delta));
      const date = parseDateKey(day);
      const started = task.status !== "todo" || context.actualHours > 0 || movable.fixedDays.size > 0;
      const blocked = (message: string) => option.blocks.push({ taskId: id, message: task.name + " — " + message });
      if (task.status === "done" || (started && movable.remaining.hours === 0)) {
        if (id === intent.taskId) blocked("вся работа выполнена.");
        continue;
      }
      if (started && movable.remaining.hours == null) { blocked("уточните оставшиеся часы в карточке."); continue; }
      if (day < formatDateKey(input.projectStartDate)) { blocked("раньше начала проекта " + formatDateKey(input.projectStartDate)); continue; }
      if ([...movable.fixedDays].some(fact => day <= fact)) { blocked("выберите день после выполненной работы."); continue; }
      let moved = moveTaskSchedule(task, date, movable.remaining.hours ? context : undefined);
      if (!isWorkingDay(date) && !moved.manualWorkingDates?.includes(day)) {
        moved = { ...moved, manualWorkingDates: [...(moved.manualWorkingDates ?? []), day] };
      }
      moved = { ...moved, manualStartDay: day };
      if (task.constraintMetadata?.kind === "planning" || (!task.constraintMetadata && task.constraintType === "ASAP")) {
        moved.constraintType = "ASAP";
        moved.constraintDate = null;
        moved.constraintMetadata = null;
      }
      const violation = getTaskConstraintViolation({ ...moved, actualStart: moved.startDate, actualFinish: getTaskFinishDateByDuration(moved) });
      if (violation) {
        blocked("действует условие " + violation.constraintType + " от " + formatDateKey(violation.constraintDate));
        if (affected.length === 1) {
          option.dates.push({id, name:task.name, day:formatDateKey(task.startDate), finish:formatDateKey(getTaskCompletionDay(task)), selected:day});
          return option;
        }
      }
      const assigned = rows.filter(a => a.units > 0 && resources.get(a.resourceId)?.isActive !== false && resources.has(a.resourceId));
      if (assigned.length && moved.plannedDailyHours && moved.planningHistory) {
        const original = baseline.plannedResourceLoad.taskResourceLoadMap.get(id);
        const hours: Record<string, Record<string, number>> = {};
        Object.entries(moved.plannedDailyHours).sort(([a],[b]) => a.localeCompare(b)).forEach(([target, total], i) => {
          const source = movable.days[i] ?? movable.days[0];
          const weights = assigned.map(a => original?.get(a.resourceId)?.[source] ?? 0);
          const shares = weights.some(weight => weight > 0) ? work.distributeWorkHours(total, weights)
            : allocatePlannedAssignmentHours(total, assigned, source, resourceId => capacity(resourceId, parseDateKey(source)));
          hours[target] = Object.fromEntries(assigned.map((a, j) => [a.resourceId, shares[j]]));
        });
        moved.planningHistory = { ...moved.planningHistory, assignedDays: { hours,
          units: Object.fromEntries(assigned.map(a => [a.resourceId, a.units])) } };
      }
      selected.set(task.id, moved);
    }
    option.writes = [...selected.values()];
    const single = option.writes[0];
    const after = single && canPreviewIndependentMove(input) && baseline.schedule.activeBlocks
      ? calculateIndependentMove(input, baseline, single, assignments.get(single.id) ?? [])
      : calculateProjectFromSnapshot({ ...input, tasksData: input.tasksData.map(t => selected.get(t.id) ?? t) });
    const planned = new Map(after.schedule.scheduledTasks.map(t => [t.id, t]));
    for (const id of affected) {
      const task = planned.get(id);
      if (!task) continue;
      const moved = selected.get(id);
      option.dates.push({ id, name: task.name, selected: moved?.manualStartDay ?? undefined,
        day: formatDateKey(task.startDate), finish: formatDateKey(getTaskCompletionDay(task)) });
      for (const dep of task.dependencies) {
        const pred = planned.get(dep.predecessorId);
        if (!pred) continue;
        const minimum = formatDateKey(getDependencyStart(task, dep, pred));
        const start = formatDateKey(id === intent.taskId && moved ? moved.startDate : task.startDate);
        if (start < minimum) option.blocks.push({ taskId: pred.id, message: task.name + " ждёт «" + pred.name + "» до " + minimum });
      }
      const external = task.constraintMetadata?.kind !== "planning" && getTaskConstraintViolation({
        ...task, actualStart: task.startDate, actualFinish: getTaskFinishDateByDuration(task) });
      if (external) option.blocks.push({ taskId: id, message: task.name + " — условие " + external.constraintType + " от " + formatDateKey(external.constraintDate) });
    }
    for (const r of input.resources) {
      const old = baseline.plannedResourceLoad.resourceLoadMap.get(r.id) ?? {};
      const next = after.plannedResourceLoad.resourceLoadMap.get(r.id) ?? {};
      for (const day of new Set([...Object.keys(old), ...Object.keys(next)])) {
        const before = old[day] ?? 0, afterHours = next[day] ?? 0;
        if (Math.abs(before - afterHours) < 1e-8) continue;
        const hours = capacity(r.id, parseDateKey(day));
        const load = { person: (r.firstName + " " + r.lastName).trim(), resourceId: r.id, day, before, after: afterHours, capacity: hours };
        option.loads.push(load);
        if (afterHours > Math.max(before, hours) + 1e-8) option.risks.push(load);
      }
    }
    for (const issue of after.schedule.planningErrors ?? []) {
      if (baseline.schedule.planningErrors?.some(old => old.resourceId === issue.resourceId && old.date === issue.date && (old.actual ?? 0) >= (issue.actual ?? 0))) continue;
      option.warnings.push([resources.get(issue.resourceId ?? "")?.firstName, issue.date, "открытых блоков", issue.actual, "при лимите", issue.expected].join(" "));
    }
    return option;
  }
  return successors.size ? [build(false), build(true)] : [build(false)];
}
