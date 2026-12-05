import type { Dependency, Task } from "@/lib/types";
import { addCalendarDays, formatDateKey, parseDateKey, isWorkingDay } from "@/lib/schedule/dates";
import { getDependencyStart, getTaskCompletionDay } from "@/lib/schedule/dependencyRules";
import { getProjectCalendarDayDiff } from "@/lib/schedule/projectTimeZone";

export type MoveAction = "direct" | "detach" | "chain" | "nearest" | "prepare" | "release";
export type MoveEdge = Dependency & { successorId: string };
export type MoveBlock = { taskId: string; message: string };
export type Placement = { task: Task; blocks: MoveBlock[] };
type Options = {
  root: Task;
  day: string;
  rows: Map<string, Task>;
  outgoing: Map<string, MoveEdge[]>;
  projectStart: Date;
  place: (task: Task, day: string) => Placement;
  remainingStart: (task: Task) => Date;
  knownStart: (task: Task) => Date | null;
};
export function planMoveVariants({
  root,
  day,
  rows,
  outgoing,
  projectStart,
  place,
  remainingStart,
  knownStart,
}: Options) {
  function build(action: MoveAction, target: string) {
    const moved = new Map<string, Task>();
    const blocks: MoveBlock[] = [];
    const historyWarnings = new Set<string>();
    const read = (id: string) => moved.get(id) ?? rows.get(id);
    const set = (task: Task, date: string) => {
      const proposed = place(task, date);
      blocks.push(...proposed.blocks);
      moved.set(task.id, proposed.task);
    };
    set(root, target);
    const delta = getProjectCalendarDayDiff(remainingStart(root), parseDateKey(target));
    if (action === "chain") {
      const visited = new Set([root.id]);
      const queue = [root.id];
      for (let i = 0; i < queue.length; i++) {
        for (const edge of outgoing.get(queue[i]) ?? []) {
          const task = rows.get(edge.successorId);
          if (!task || visited.has(task.id)) continue;
          visited.add(task.id);
          queue.push(task.id);
          if (task.status !== "done" && !task.isParent)
            set(task, formatDateKey(addCalendarDays(remainingStart(task), delta)));
        }
      }
    }
    const required = (edge: MoveEdge, pred: Task, succ: Task) => {
      if ((edge.type === "SS" || edge.type === "SF") && pred.status !== "todo") {
        const start = knownStart(pred);
        if (!start) {
          blocks.push({ taskId: pred.id, message: pred.name + " — уточните фактический день начала." });
          return null;
        }
        pred = { ...pred, startDate: start };
      }
      return getDependencyStart(succ, edge, pred);
    };
    const conflicts = (edge: MoveEdge, pred: Task, succ: Task) => {
      const limit = required(edge, pred, succ);
      if (!limit) return false;
      if (succ.status === "in-progress" && (edge.type === "FS" || edge.type === "SS")) {
        const actual = knownStart(succ);
        if (actual && formatDateKey(actual) < formatDateKey(limit)) {
          historyWarnings.add(
            succ.name +
              " началась " +
              formatDateKey(actual) +
              " до готовности «" +
              pred.name +
              "» " +
              formatDateKey(limit) +
              ". Учитывается дата остатка.",
          );
        }
      }
      if ((edge.type === "FF" || edge.type === "SF") && succ.status !== "todo") {
        const boundary = getTaskCompletionDay(succ);
        const probe = { ...succ, startDate: limit };
        return formatDateKey(boundary) < formatDateKey(getTaskCompletionDay(probe));
      }
      return (
        formatDateKey(succ.status === "in-progress" ? remainingStart(succ) : succ.startDate) <
        formatDateKey(limit)
      );
    };
    if (action === "prepare") {
      const queue = [root.id];
      const revisions = new Map<string, number>();
      for (let i = 0; i < queue.length && !blocks.length; i++) {
        const succ = read(queue[i])!;
        for (const dependency of succ.dependencies) {
          const pred = read(dependency.predecessorId);
          const edge = { ...dependency, successorId: succ.id };
          if (!pred || !conflicts(edge, pred, succ)) continue;
          if (pred.status === "done" || pred.isParent) {
            blocks.push({ taskId: pred.id, message: pred.name + " — подготовку нельзя сдвинуть." });
            continue;
          }
          // Find the latest working placement satisfying the real calendar and lag.
          const original = rows.get(pred.id)!;
          let date = remainingStart(pred);
          let found = false;
          let firstBlock: MoveBlock | undefined;
          const neighbors = outgoing.get(original.id) ?? [];
          while (date > projectStart) {
            date = addCalendarDays(date, -1);
            const key = formatDateKey(date);
            if (!isWorkingDay(date) && !original.manualWorkingDates?.includes(key)) continue;
            const candidate = place(original, key);
            if (conflicts(edge, candidate.task, succ)) continue;
            if (candidate.blocks.length) {
              firstBlock ??= candidate.blocks[0];
              continue;
            }
            const otherConflict = neighbors.find((other) => {
              const next = read(other.successorId);
              return next && conflicts(other, candidate.task, next);
            });
            if (otherConflict) {
              const next = read(otherConflict.successorId)!;
              firstBlock ??= {
                taskId: next.id,
                message:
                  next.name +
                  " запланирована на " +
                  formatDateKey(next.startDate) +
                  " и ждёт «" +
                  original.name +
                  "».",
              };
              continue;
            }
            moved.set(original.id, candidate.task);
            found = true;
            const times = (revisions.get(original.id) ?? 0) + 1;
            revisions.set(original.id, times);
            if (times > rows.size) blocks.push({ taskId: original.id, message: "Замкнутая цепочка связей." });
            else queue.push(original.id);
            break;
          }
          if (!found)
            blocks.push(
              firstBlock ?? {
                taskId: original.id,
                message: original.name + " — до начала проекта подготовку закончить нельзя.",
              },
            );
        }
      }
    }
    const edges = new Map<string, MoveEdge>();
    for (const task of moved.values()) {
      for (const edge of [
        ...task.dependencies.map((d) => ({ ...d, successorId: task.id })),
        ...(outgoing.get(task.id) ?? []),
      ]) {
        edges.set(JSON.stringify([edge.predecessorId, edge.successorId, edge.type, edge.lag]), edge);
      }
    }
    const violations: MoveEdge[] = [];
    const reasons: Record<string, string> = {};
    let minimum = target;
    for (const edge of edges.values()) {
      const pred = read(edge.predecessorId),
        succ = read(edge.successorId);
      if (!pred || !succ || !conflicts(edge, pred, succ)) continue;
      violations.push(edge);
      const limit = formatDateKey(required(edge, pred, succ)!);
      reasons[JSON.stringify(edge)] =
        "Связь требует начала «" +
        succ.name +
        "» не раньше " +
        limit +
        ". По рабочему плану — " +
        formatDateKey(succ.status === "in-progress" ? remainingStart(succ) : succ.startDate) +
        ".";
      if (succ.id === root.id && limit > minimum) minimum = limit;
      if (action !== "detach" && action !== "direct")
        blocks.push({ taskId: succ.id, message: succ.name + " ждёт «" + pred.name + "» до " + limit + "." });
    }
    return {
      action,
      moved,
      blocks,
      historyWarnings: [...historyWarnings],
      reasons,
      violations,
      minimum,
      removed: action === "detach" ? violations : [],
    };
  }
  const first = build("direct", day);
  if (!first.violations.length) return [first];
  const options = [build("detach", day)];
  if (first.violations.some((edge) => edge.successorId === root.id)) {
    const nearest = build("nearest", first.minimum);
    const upper = nearest.violations.find((edge) => edge.predecessorId === root.id);
    if (upper) {
      const lower = first.violations
        .filter((edge) => edge.successorId === root.id)
        .map((edge) => rows.get(edge.predecessorId)!.name);
      const successor = rows.get(upper.successorId)!;
      nearest.blocks.push({
        taskId: successor.id,
        message:
          "Нет допустимого дня. Готовность «" +
          lower.join("», «") +
          "» — не ранее " +
          first.minimum +
          ". Работа «" +
          successor.name +
          "» запланирована на " +
          formatDateKey(successor.startDate) +
          ".",
      });
    }
    options.unshift(nearest);
    options.push(build("prepare", day));
  }
  if (first.violations.some((edge) => edge.predecessorId === root.id)) options.push(build("chain", day));
  return options;
}
