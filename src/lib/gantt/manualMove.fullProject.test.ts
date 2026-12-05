import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { deserializeSnapshot } from "@/lib/api";
import { calculateProjectFromSnapshot } from "@/lib/calculation/projectCalculation";
import { formatDateKey, parseDateKey } from "@/lib/schedule/dates";
import { moveCalculationInput } from "./useManualMove";
import { previewManualMove } from "./manualMove";

const fixture = process.env.QA_MANUAL_MOVE_FIXTURE;
const prefix = "task-scenario-1793721430591-";
function load() {
  const bytes = readFileSync(fixture!);
  expect(createHash("sha256").update(bytes).digest("hex")).toBe(
    "3d036efe0fa6a20f6a1804f14cf65a4a9722abde9b7333200d1aceff0a8cd183",
  );
  return moveCalculationInput(deserializeSnapshot(JSON.parse(bytes.toString()).state));
}
describe.skipIf(!fixture)("December working plan", () => {
  it("measures unmodified candidates with their original parents and assignee before the browser series", () => {
    const input = load(),
      baseline = calculateProjectFromSnapshot(input, { includeActiveBlocks: true });
    for (const [id, days] of [
      ["joint-k2-20261129-132", ["2027-01-07", "2027-01-08"]],
      ["joint-k2-20261129-133", ["2026-12-29", "2026-12-30"]],
    ] as const) {
      for (const day of days) {
        const started = performance.now();
        const [option] = previewManualMove(input, { taskId: id, day }, baseline);
        expect(option.action).toBe("direct");
        expect(option.writes.map((t) => t.id)).toEqual([id]);
        console.info(
          "Original single-task candidate",
          id,
          day,
          JSON.stringify({
            ms: performance.now() - started,
            blocks: option.blocks.length,
            warnings: option.warnings.length,
            load: option.loads.filter((l) => l.day === day).map((l) => [l.before, l.after, l.capacity]),
          }),
        );
      }
    }
  }, 120_000);
  it("uses every stored leaf window and profile, while calculating a separate forecast", () => {
    const input = load(),
      result = calculateProjectFromSnapshot(input);
    const byId = new Map(result.schedule.scheduledTasks.map((t) => [t.id, t]));
    expect(byId.size).toBe(5516);
    for (const t of input.tasksData.filter((t) => !t.isParent)) {
      const row = byId.get(t.id)!;
      expect(formatDateKey(row.startDate), t.id).toBe(formatDateKey(t.startDate));
      expect(row.plannedDailyHours, t.id).toEqual(t.plannedDailyHours);
      if (t.segments?.length) expect(row.segments, t.id).toEqual(t.segments);
    }
    const id = prefix + "84-1";
    expect(result.schedule.forecastStartDays?.[id]).toBe("2026-11-03");
    expect([...result.plannedResourceLoad.taskResourceLoadMap.get(id)!.values()]).toEqual([
      { "2026-12-08": 2.5 },
    ]);
  }, 60_000);
  it("keeps all unknown actual starts unknown when planning unfinished work", () => {
    const input = load(),
      dated = new Set(
        input.assignments
          .filter((a) => Object.values(a.actualDaily ?? {}).some((h) => h > 0))
          .map((a) => a.taskId),
      );
    const unknown = input.tasksData.filter(
      (t) =>
        !t.isParent &&
        t.status === "in-progress" &&
        (t.remainingHours ?? 0) > 0 &&
        !t.actualStart &&
        !dated.has(t.id) &&
        !t.segments?.some((s) => s.status === "done"),
    );
    expect(unknown).toHaveLength(36);
    expect(unknown.filter((t) => t.dependencies.length)).toHaveLength(33);
    const id = prefix + "395-1";
    for (const o of previewManualMove(input, { taskId: id, day: "2026-12-25" })) {
      expect(o.writes.find((t) => t.id === id)?.actualStart ?? null).toBeNull();
    }
  }, 120_000);
  it("detaches only the two late slide reviews and keeps exact segment hours and identities", () => {
    const input = load(),
      id = prefix + "582-1",
      orig = input.tasksData.find((t) => t.id === id)!;
    const options = previewManualMove(input, { taskId: id, day: "2026-12-16" });
    const option = options.find((o) => o.action === "detach")!;
    expect(option.blocks).toEqual([]);
    expect(option.removed.map((e) => e.predecessorId).sort()).toEqual([prefix + "101-1", prefix + "113-1"]);
    expect(option.writes.map((t) => t.id)).toEqual([id]);
    const task = option.writes[0];
    expect(task.segments?.map((s) => [s.id, s.loadHours])).toEqual(
      orig.segments?.map((s) => [s.id, s.loadHours]),
    );
    expect(task.segments?.map((s) => formatDateKey(s.startDate))).toEqual(["2026-12-16", "2026-12-17"]);
    const applied = input.tasksData.map((t) => (t.id === id ? task : t));
    expect(applied.reduce((sum, t) => sum + t.dependencies.length, 0)).toBe(9538);
    expect(input.tasksData.reduce((sum, t) => sum + t.dependencies.length, 0)).toBe(9540);
    const after = calculateProjectFromSnapshot({ ...input, tasksData: applied });
    expect(after.schedule.scheduledTasks.find((t) => t.id === id)?.plannedDailyHours).toEqual(
      task.plannedDailyHours,
    );
  }, 120_000);
  it.each([
    ["joint-k2-20261129-095", "bb6-deliver-k2-usa", "2027-02-12", "2027-02-15"],
    ["k2-current-20261129-C21-078", prefix + "278-1", "2026-12-11", "2026-12-14"],
  ])(
    "traverses the branch from %s and enforces the successor's fixed day",
    (id, succ, fixed, day) => {
      const input = load();
      const children = new Map<string, string[]>();
      for (const t of input.tasksData)
        for (const dep of t.dependencies) {
          const current = children.get(dep.predecessorId) ?? [];
          current.push(t.id);
          children.set(dep.predecessorId, current);
        }
      const group = new Set([id]);
      for (const from of group) for (const child of children.get(from) ?? []) group.add(child);
      const included = input.tasksData.filter((t) => group.has(t.id));
      const edges = included.flatMap((t) => t.dependencies);
      const internal = edges.filter((e) => group.has(e.predecessorId)).length;
      expect([included.length - 1, internal, edges.length - internal]).toEqual(
        id.startsWith("joint-") ? [2, 2, 325] : [193, 383, 928],
      );
      if (!id.startsWith("joint-")) expect(included.filter((t) => t.status === "done")).toHaveLength(24);
      input.tasksData = input.tasksData.map((t) =>
        t.id === succ
          ? {
              ...t,
              constraintType: "MSO",
              constraintDate: parseDateKey(fixed),
              constraintMetadata: {
                version: 1,
                kind: "external",
                origin: "qa",
                reason: "Закреплённое начало",
              },
            }
          : t.id === id
            ? {
                ...t,
                status: "todo",
                progress: 0,
                actualStart: null,
                actualFinish: null,
                segments: t.segments?.map((s) => ({ ...s, status: "todo" })),
              }
            : t,
      );
      input.assignments = input.assignments.map((a) =>
        a.taskId === id ? { ...a, actualHours: 0, actualDaily: {} } : a,
      );
      const options = previewManualMove(input, { taskId: id, day });
      expect(options.find((o) => o.action === "detach")?.removed).toEqual([
        { predecessorId: id, successorId: succ, type: "FS", lag: 0 },
      ]);
      const chain = options.find((o) => o.action === "chain")!;
      expect(chain.blocks.some((b) => b.taskId === succ && b.message.includes("MSO"))).toBe(true);
      expect(chain.writes.some((t) => t.status === "done")).toBe(false);
    },
    120_000,
  );
});
