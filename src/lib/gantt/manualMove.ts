import { collectProjectActiveBlocks, validateActiveBlockIntervals } from "@/lib/schedule/activeBlockPolicy";
import { buildTaskLoadModelForAllocation } from "@/lib/schedule/resourceAllocation";
import { getTaskWorkingDates } from "@/lib/schedule/dates";
import { getTaskWorkHours } from "@/lib/schedule/taskWorkHours";
import { getAssignmentActualHours } from "@/lib/budget/actualHours";
import {
  calculateProjectFromSnapshot,
  type ProjectCalculationInputSnapshot,
  type ProjectCalculationResult,
} from "@/lib/calculation/projectCalculation";
import { planMoveVariants, type MoveAction, type MoveEdge, type MoveBlock } from "./manualMoveGraph";
import { calculatePlannedResourceAllocationFromSnapshot } from "@/lib/schedule/plannedResourceLoadSnapshot";
import { getTaskConstraintViolation } from "./taskConstraintViolation";
import { getMovableWork, moveTaskSchedule } from "@/lib/schedule/taskScheduleMove";
import { formatDateKey, getTaskFinishDateByDuration, parseDateKey, isWorkingDay } from "@/lib/schedule/dates";

import { createResourceDailyCapacityResolver } from "@/lib/resources/resourceCalendar";
import { allocatePlannedAssignmentHours } from "@/lib/schedule/plannedAssignmentAllocation";
import { getTaskCompletionDay } from "@/lib/schedule/dependencyRules";
import type { Task, TaskAssignment } from "@/lib/types";
import work from "../../../backend/src/lib/taskWorkEstimate";

export type MoveIntent = { taskId: string; day: string; releaseLegacy?: boolean };
export type MoveRisk = {
  person: string;
  resourceId: string;
  day: string;
  before: number;
  after: number;
  capacity: number;
};
export type MoveOption = {
  action: MoveAction;
  legacyDate?: string;
  removed: MoveEdge[];
  removedReasons?: Record<string, string>;
  conditions: unknown[];
  chain: boolean;
  writes: Task[];
  dates: {
    id: string;
    name: string;
    location: string;
    before: string;
    beforeFinish: string;
    day: string;
    finish: string;
    beforeHours?: Record<string, number>;
    afterHours?: Record<string, number>;
    estimatedHours?: boolean;
    selected?: string;
  }[];
  blocks: { taskId: string; message: string }[];
  warnings: string[];
  loads: MoveRisk[];
  risks: MoveRisk[];
};

export function moveConsequences(option: MoveOption) {
  return JSON.stringify({
    action: option.action,
    removed: option.removed,
    removedReasons: option.removedReasons,
    conditions: option.conditions,
    dates: option.dates,
    allocations: option.writes.map((t) => [
      t.id,
      t.plannedDailyHours,
      t.segments,
      t.planningHistory?.assignedDays,
      t.dependencies,
    ]),
    loads: option.loads.map(({ resourceId, day, before, after, capacity }) => [
      resourceId,
      day,
      before,
      after,
      capacity,
    ]),
    blocks: option.blocks,
    warnings: option.warnings,
    risks: option.risks.map(({ resourceId, day, before, after, capacity }) => [
      resourceId,
      day,
      before,
      after,
      capacity,
    ]),
  });
}

function taskWork(input: ProjectCalculationInputSnapshot, task: Task, assignments: TaskAssignment[]) {
  return {
    actualHours: work.sumWorkHours(assignments.map(getAssignmentActualHours)),
    actualDays: [
      ...new Set(
        assignments.flatMap((a) =>
          Object.entries(a.actualDaily ?? {})
            .filter(([, h]) => h > 0)
            .map(([day]) => day),
        ),
      ),
    ],
    norm: input.workNorms.find((n) => n.taskTypeId === task.taskTypeId),
  };
}

function indexGraph(input: ProjectCalculationInputSnapshot) {
  const raw = new Map(input.tasksData.map((t) => [t.id, t]));
  const outgoing = new Map<string, MoveEdge[]>();
  const assignments = new Map<string, TaskAssignment[]>();
  for (const task of input.tasksData)
    for (const dep of task.dependencies) {
      const edges = outgoing.get(dep.predecessorId) ?? [];
      edges.push({ ...dep, successorId: task.id });
      outgoing.set(dep.predecessorId, edges);
    }
  for (const a of input.assignments) {
    const rows = assignments.get(a.taskId) ?? [];
    rows.push(a);
    assignments.set(a.taskId, rows);
  }
  return { raw, outgoing, assignments, sourceTasks: input.tasksData, sourceAssignments: input.assignments };
}
const indices = new WeakMap<ProjectCalculationInputSnapshot, ReturnType<typeof indexGraph>>();
function index(input: ProjectCalculationInputSnapshot) {
  let result = indices.get(input);
  if (!result || result.sourceTasks !== input.tasksData || result.sourceAssignments !== input.assignments) {
    result = indexGraph(input);
    indices.set(input, result);
  }
  return result;
}
function firstPlannedSegmentStart(task: Task): Date {
  const segments = task.segments;
  return segments?.length
    ? segments.reduce((start, segment) => segment.startDate < start ? segment.startDate : start, segments[0].startDate)
    : task.startDate;
}

export function getManualMoveDragStart(input: ProjectCalculationInputSnapshot, task: Task) {
  const ctx = taskWork(input, task, index(input).assignments.get(task.id) ?? []);
  return task.status === "in-progress" ||
    task.actualStart ||
    ctx.actualHours > 0 ||
    task.segments?.some((s) => s.status === "done")
    ? getMovableWork(task, ctx).firstDay
    : firstPlannedSegmentStart(task);
}

export function canPreviewIndependentMove(input: ProjectCalculationInputSnapshot, taskId: string) {
  const { raw, outgoing } = index(input);
  const task = raw.get(taskId);
  return Boolean(
    task && !task.dependencies.length && !outgoing.has(taskId) && task.constraintType !== "ALAP",
  );
}

export function previewManualMove(
  input: ProjectCalculationInputSnapshot,
  intent: MoveIntent,
  baseline: ProjectCalculationResult = calculateProjectFromSnapshot(input, { includeActiveBlocks: true }),
): MoveOption[] {
  const { raw, outgoing, assignments } = index(input);
  const rows = new Map(baseline.schedule.scheduledTasks.map((t) => [t.id, t]));
  const root = rows.get(intent.taskId);
  if (!root || root.isParent) throw new Error("Работа больше недоступна для переноса.");
  if (intent.releaseLegacy) {
    const saved = raw.get(root.id)!;
    const eligible = saved.constraintType === "ASAP" && !saved.constraintMetadata && saved.constraintDate;
    const from = eligible ? formatDateKey(saved.constraintDate!) : null;
    return [
      {
        action: "release",
        chain: false,
        removed: [],
        warnings: [],
        loads: [],
        risks: [],
        writes: eligible ? [{ ...saved, constraintDate: null }] : [],
        dates: [],
        conditions: [[saved.id, saved.constraintType, from, saved.constraintMetadata ?? null]],
        blocks: eligible ? [] : [{ taskId: saved.id, message: "Условие уже изменилось." }],
        legacyDate: from ?? undefined,
      },
    ];
  }
  const capacity = createResourceDailyCapacityResolver(input);
  const resources = new Map(input.resources.map((r) => [r.id, r]));
  const context = (task: Task) => taskWork(input, task, assignments.get(task.id) ?? []);
  const remainingStart = (task: Task) => getMovableWork(task, context(task)).firstDay;
  const knownStart = (task: Task) => {
    const day = [
      ...context(task).actualDays,
      ...(task.segments ?? []).filter((s) => s.status === "done").map((s) => formatDateKey(s.startDate)),
    ].sort()[0];
    return task.actualStart ?? (day ? parseDateKey(day) : null);
  };
  function place(task: Task, day: string) {
    const blocks: MoveBlock[] = [];
    const block = (message: string) => blocks.push({ taskId: task.id, message: task.name + " — " + message });
    const ctx = context(task);
    const movable = getMovableWork(task, ctx);
    const started = task.status !== "todo" || ctx.actualHours > 0 || movable.fixedDays.size > 0;
    if (task.status === "done" || (started && movable.remaining.hours === 0)) block("вся работа выполнена.");
    if (started && movable.remaining.hours == null) block("уточните оставшиеся часы в карточке.");
    if (day < formatDateKey(input.projectStartDate))
      block("раньше начала проекта " + formatDateKey(input.projectStartDate));
    if ([...movable.fixedDays].some((fact) => day <= fact)) block("выберите день после выполненной работы.");
    if (
      task.constraintType === "ASAP" &&
      !task.constraintMetadata &&
      task.constraintDate &&
      day < formatDateKey(task.constraintDate)
    )
      block(
        "сохранена старая дата " + formatDateKey(task.constraintDate) + ". Снимите её отдельно в карточке.",
      );
    const date = parseDateKey(day);
    // Shift intact segments and their precise hours for unstarted tasks; only rebuild the unfinished remainder once work has begun.
    const sourceStart = started ? task.startDate : firstPlannedSegmentStart(task);
    const source = sourceStart.getTime() === task.startDate.getTime() ? task : { ...task, startDate: sourceStart };
    let moved = moveTaskSchedule(source, date, started && movable.remaining.hours ? ctx : undefined);
    moved = { ...moved, manualStartDay: day };
    if (!isWorkingDay(date) && !moved.manualWorkingDates?.includes(day)) {
      moved.manualWorkingDates = [...(moved.manualWorkingDates ?? []), day];
    }
    if (task.constraintMetadata?.kind === "planning") {
      moved.constraintType = "ASAP";
      moved.constraintDate = null;
      moved.constraintMetadata = null;
    }
    const start = started ? knownStart(task) : moved.startDate;
    if (
      started &&
      !start &&
      moved.constraintDate &&
      ["MSO", "SNET", "SNLT"].includes(moved.constraintType ?? "")
    )
      block("уточните фактический день начала для проверки условия.");
    const violation = getTaskConstraintViolation({
      ...moved,
      actualStart: start ?? moved.startDate,
      actualFinish: getTaskFinishDateByDuration(moved),
    });
    if (violation)
      block(
        "действует условие " + violation.constraintType + " от " + formatDateKey(violation.constraintDate),
      );
    const assigned = (assignments.get(task.id) ?? []).filter(
      (a) => a.units > 0 && resources.get(a.resourceId)?.isActive,
    );
    if (assigned.length && moved.plannedDailyHours) {
      const original = baseline.plannedResourceLoad.taskResourceLoadMap.get(task.id);
      const hours: Record<string, Record<string, number>> = {};
      Object.entries(moved.plannedDailyHours)
        .sort(([a], [b]) => a.localeCompare(b))
        .forEach(([target, total], i) => {
          const source = movable.days[i] ?? movable.days[0];
          const weights = assigned.map((a) => original?.get(a.resourceId)?.[source] ?? 0);
          const shares = weights.some((v) => v > 0)
            ? work.distributeWorkHours(total, weights)
            : allocatePlannedAssignmentHours(total, assigned, source, (id) =>
                capacity(id, parseDateKey(source)),
              );
          hours[target] = Object.fromEntries(assigned.map((a, j) => [a.resourceId, shares[j]]));
        });
      moved.planningHistory = {
        ...moved.planningHistory,
        version: 1,
        assignedDays: { hours, units: Object.fromEntries(assigned.map((a) => [a.resourceId, a.units])) },
      };
    }
    return { task: moved, blocks };
  }
  const variants = planMoveVariants({
    root,
    day: intent.day,
    rows,
    outgoing,
    projectStart: input.projectStartDate,
    place,
    remainingStart,
    knownStart,
  });
  const visible = new Set([root.id]);
  for (const v of variants) {
    for (const id of v.moved.keys()) {
      visible.add(id);
      if (v.action === "prepare") for (const edge of outgoing.get(id) ?? []) visible.add(edge.successorId);
    }
    for (const edge of v.violations) {
      visible.add(edge.predecessorId);
      visible.add(edge.successorId);
    }
  }
  for (const d of root.dependencies) visible.add(d.predecessorId);
  for (const edge of outgoing.get(root.id) ?? []) visible.add(edge.successorId);
  const hourProfiles = new WeakMap<Task, Record<string, number>>();
  const dailyHours = (task: Task) => {
    if (task.plannedDailyHours && Object.keys(task.plannedDailyHours).length) return task.plannedDailyHours;
    let hours = hourProfiles.get(task);
    if (!hours) {
      hours = buildTaskLoadModelForAllocation(
        task,
        input.maxAllocationDays,
        context(task).norm,
      ).dailyHoursByDate;
      hourProfiles.set(task, hours);
    }
    return hours;
  };
  const options = variants.map((v) => {
    const writes = new Map<string, Task>();
    for (const [id, moved] of v.moved) {
      const original = raw.get(id)!;
      writes.set(id, {
        ...original,
        startDate: moved.startDate,
        duration: moved.duration,
        segments: moved.segments,
        breakDates: moved.breakDates,
        manualWorkingDates: moved.manualWorkingDates,
        plannedDailyHours: moved.plannedDailyHours,
        planningHistory: moved.planningHistory,
        manualStartDay: moved.manualStartDay,
        constraintDate: moved.constraintDate,
        constraintType: moved.constraintType,
        constraintMetadata: moved.constraintMetadata,
      });
    }
    for (const edge of v.removed) {
      const task = writes.get(edge.successorId) ?? raw.get(edge.successorId)!;
      writes.set(task.id, {
        ...task,
        dependencies: task.dependencies.filter(
          (d) => !(d.predecessorId === edge.predecessorId && d.type === edge.type && d.lag === edge.lag),
        ),
      });
    }
    const dates = [...visible].flatMap((id) => {
      const before = rows.get(id);
      if (!before) return [];
      const after = v.moved.get(id) ?? before;
      const parent = before.parentId ? rows.get(before.parentId) : undefined;
      const group = input.groups.find((g) => g.id === before.groupId);
      const location = [group?.name, parent && parent.name + " · позиция " + (parent.order + 1), id]
        .filter(Boolean)
        .join(" / ");
      return [
        {
          id,
          name: before.name,
          location,
          before: formatDateKey(before.startDate),
          beforeFinish: formatDateKey(getTaskCompletionDay(before)),
          day: formatDateKey(after.startDate),
          finish: formatDateKey(getTaskCompletionDay(after)),
          beforeHours: dailyHours(before),
          afterHours: dailyHours(after),
          estimatedHours: !Object.keys(before.plannedDailyHours ?? {}).length,
          selected: v.moved.get(id)?.manualStartDay ?? undefined,
        },
      ];
    });
    const movedTasks = [...v.moved.values()];
    const allocation = calculatePlannedResourceAllocationFromSnapshot({
      ...input,
      tasks: movedTasks,
      assignments: movedTasks.flatMap((t) => assignments.get(t.id) ?? []),
    });
    const loads = new Map<string, MoveRisk>();
    for (const task of movedTasks) {
      const old = baseline.plannedResourceLoad.taskResourceLoadMap.get(task.id);
      const next = allocation.taskResourceLoadMap.get(task.id);
      for (const id of new Set([...(old?.keys() ?? []), ...(next?.keys() ?? [])])) {
        const a = old?.get(id) ?? {},
          b = next?.get(id) ?? {};
        for (const day of new Set([...Object.keys(a), ...Object.keys(b)])) {
          const key = JSON.stringify([id, day]);
          const before = baseline.plannedResourceLoad.resourceLoadMap.get(id)?.[day] ?? 0;
          const resource = resources.get(id)!;
          const line = loads.get(key) ?? {
            resourceId: id,
            person: (resource.firstName + " " + resource.lastName).trim(),
            day,
            before,
            after: before,
            capacity: capacity(id, parseDateKey(day)),
          };
          line.after += (b[day] ?? 0) - (a[day] ?? 0);
          loads.set(key, line);
        }
      }
    }
    const parents = new Set(movedTasks.map((t) => t.parentId).filter(Boolean));
    const warnings: string[] = [...v.historyWarnings];
    if (parents.size) {
      const family = [...rows.values()]
        .filter((t) => parents.has(t.id) || parents.has(t.parentId))
        .map((t) => v.moved.get(t.id) ?? t);
      const daily = (t: Task) =>
        t.plannedDailyHours ??
        Object.fromEntries(
          getTaskWorkingDates(t).map((d) => [formatDateKey(d), getTaskWorkHours(t, input.workNorms)]),
        );
      const original =
        baseline.schedule.activeBlocks ??
        collectProjectActiveBlocks({
          tasks: [...rows.values()],
          assignments: input.assignments,
          getDailyHours: daily,
        });
      const updated = collectProjectActiveBlocks({
        tasks: family,
        assignments: family.flatMap((t) => assignments.get(t.id) ?? []),
        getDailyHours: daily,
      });
      const issues = validateActiveBlockIntervals(
        [...original.filter((b) => !parents.has(b.blockId)), ...updated],
        input.planningPolicy.activeBlockLimitPerResource,
      );
      for (const issue of issues) {
        if (
          baseline.schedule.planningErrors?.some(
            (old) =>
              old.resourceId === issue.resourceId &&
              old.date === issue.date &&
              (old.actual ?? 0) >= (issue.actual ?? 0),
          )
        )
          continue;
        warnings.push(
          [
            resources.get(issue.resourceId ?? "")?.firstName,
            issue.date,
            "открытых блоков",
            issue.actual,
            "при лимите",
            issue.expected,
          ].join(" "),
        );
      }
    }
    const conditions = [...visible].flatMap((id) => {
      const t = raw.get(id);
      return t
        ? [
            [
              id,
              t.constraintType,
              t.constraintDate,
              t.constraintMetadata,
              t.status,
              t.actualStart,
              t.actualFinish,
              t.dependencies,
              context(t).actualDays,
              context(t).actualHours,
            ],
          ]
        : [];
    });
    return {
      action: v.action,
      chain: v.action === "chain",
      writes: [...writes.values()],
      dates,
      removed: v.removed,
      removedReasons: v.reasons,
      conditions,
      blocks: v.blocks,
      warnings,
      loads: [...loads.values()],
      risks: [...loads.values()].filter((l) => l.after > Math.max(l.before, l.capacity) + 1e-8),
    };
  });
  const comparable = new Map(
    options.flatMap((o) => o.loads.map((l) => [JSON.stringify([l.resourceId, l.day]), l] as const)),
  );
  for (const option of options) {
    const own = new Map(option.loads.map((l) => [JSON.stringify([l.resourceId, l.day]), l]));
    option.loads = [...comparable]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, l]) => own.get(k) ?? { ...l, after: l.before });
  }
  return options;
}
