import { describe, expect, it } from "vitest";

import type { DependencyType, Task } from "@/lib/types";
import { calculateSchedule } from "@/lib/schedule/calculateSchedule";

const createTask = (id: string, overrides: Partial<Task> = {}): Task => ({
  id,
  name: id,
  startDate: overrides.startDate ?? new Date(2026, 0, 5), // Mon
  duration: overrides.duration ?? 1,
  dependencies: overrides.dependencies ?? [],
  status: overrides.status ?? "todo",
  groupId: overrides.groupId ?? "group-1",
  parentId: overrides.parentId ?? null,
  isParent: overrides.isParent ?? false,
  isCollapsed: overrides.isCollapsed ?? false,
  level: overrides.level ?? 0,
  order: overrides.order ?? 1,
  taskTypeId: overrides.taskTypeId ?? null,
  workUnits: overrides.workUnits ?? 1,
  work: overrides.work ?? 8,
  assignedResources: overrides.assignedResources ?? [],
  constraintType: overrides.constraintType ?? "ASAP",
  constraintDate: overrides.constraintDate ?? null,
  progress: overrides.progress ?? 0,
  actualStart: overrides.actualStart ?? null,
  actualFinish: overrides.actualFinish ?? null,
  breakDates: overrides.breakDates ?? [],
  manualWorkingDates: overrides.manualWorkingDates ?? [],
  segments: overrides.segments,
});

const toDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const runWithDependency = (type: DependencyType, lag = 0) => {
  const predecessor = createTask("pred");
  const successor = createTask("succ", {
    dependencies: [{ predecessorId: predecessor.id, type, lag }],
  });
  const result = calculateSchedule([predecessor, successor], new Date(2026, 0, 5));
  const byId = new Map(result.map(task => [task.id, task]));
  return {
    predecessor: byId.get("pred")!,
    successor: byId.get("succ")!,
  };
};

describe("calculateSchedule dependency semantics", () => {
  it("uses only terminal work for nested noncritical summaries, ignoring empty parents", () => {
    const result = calculateSchedule([
      createTask("root", { isParent: true }),
      createTask("middle", { isParent: true, parentId: "root" }),
      createTask("empty", { isParent: true, parentId: "root", constraintDate: new Date(2026, 0, 8) }),
      createTask("early", { parentId: "root", constraintDate: new Date(2026, 0, 5) }),
      createTask("later", { parentId: "middle", constraintDate: new Date(2026, 0, 6) }),
      createTask("finish", { constraintDate: new Date(2026, 0, 8) }),
    ], new Date(2026, 0, 5));
    for (const id of ["root", "middle"]) {
      expect(result.find(task => task.id === id)).toMatchObject({ float: 2, isCritical: false });
    }
    expect(result.find(task => task.id === "empty")).toMatchObject({ float: 0, isCritical: true });
  });

  it.each([
    { name: "one critical leaf", days: [8], float: 0, critical: true },
    { name: "mixed leaves", days: [5, 8], float: 0, critical: true },
    { name: "noncritical leaves", days: [5, 6], float: 2, critical: false },
  ])("summarizes $name without changing leaf calculations", ({ days, float, critical }) => {
    const parent = createTask("parent", { isParent: true });
    const leaves = days.map((day, index) => createTask(`child-${index}`, {
      parentId: parent.id,
      constraintDate: new Date(2026, 0, day),
    }));
    const finish = createTask("finish", { constraintDate: new Date(2026, 0, 8) });
    const input = [parent, ...leaves, finish];
    const before = structuredClone(input);
    const result = calculateSchedule(input, new Date(2026, 0, 5));

    expect(result.find(task => task.id === parent.id)).toMatchObject({ float, isCritical: critical });
    expect(result.filter(task => !task.isParent)).toEqual(
      calculateSchedule([...leaves, finish], new Date(2026, 0, 5))
    );
    expect(input).toEqual(before);
  });

  it.each([["root", "middle", "early", "critical", "finish"], ["critical", "early", "middle", "finish", "root"], ["middle", "finish", "root", "critical", "early"]])(
    "summarizes nested leaves independently of input order %j",
    (...order) => {
      const tasks = [
        createTask("root", { isParent: true }),
        createTask("middle", { isParent: true, parentId: "root" }),
        createTask("early", { parentId: "root", constraintDate: new Date(2026, 0, 5) }),
        createTask("critical", { parentId: "middle", constraintDate: new Date(2026, 0, 8) }),
        createTask("finish", { constraintDate: new Date(2026, 0, 8) }),
      ];
      const byId = new Map(tasks.map(task => [task.id, task]));
      const result = calculateSchedule(order.map(id => byId.get(id)!), new Date(2026, 0, 5));
      for (const id of ["root", "middle", "critical"]) {
        expect(result.find(task => task.id === id)).toMatchObject({ float: 0, isCritical: true });
      }
      expect(result.find(task => task.id === "early")).toMatchObject({ float: 3, isCritical: false });
    }
  );

  it("allows FS lag=0 start on the same completion day", () => {
    const { successor } = runWithDependency("FS", 0);
    expect(toDateKey(successor.startDate)).toBe("2026-01-05");
  });

  it("applies FS lag from predecessor completion day", () => {
    const { successor } = runWithDependency("FS", 1);
    expect(toDateKey(successor.startDate)).toBe("2026-01-06");
  });

  it("keeps SS behavior unchanged", () => {
    const { successor } = runWithDependency("SS", 0);
    expect(toDateKey(successor.startDate)).toBe("2026-01-05");
  });

  it("keeps FF behavior unchanged", () => {
    const predecessor = createTask("pred", { duration: 2 });
    const successor = createTask("succ", {
      duration: 1,
      dependencies: [{ predecessorId: predecessor.id, type: "FF", lag: 0 }],
    });
    const result = calculateSchedule([predecessor, successor], new Date(2026, 0, 5));
    const byId = new Map(result.map(task => [task.id, task]));
    expect(toDateKey(byId.get("succ")!.startDate)).toBe("2026-01-06");
  });

  it("keeps SF behavior unchanged", () => {
    const { successor } = runWithDependency("SF", 0);
    expect(toDateKey(successor.startDate)).toBe("2026-01-05");
  });

  it("marks fixed-start zero-float tasks as critical in CPM mode", () => {
    const pinned = createTask("pinned", {
      constraintType: "MSO",
      constraintDate: new Date(2026, 0, 5),
    });
    const pinnedSuccessor = createTask("pinned-successor", {
      dependencies: [{ predecessorId: pinned.id, type: "FS", lag: 0 }],
    });
    const projectFinish = createTask("project-finish", {
      startDate: new Date(2026, 0, 20),
      constraintType: "MSO",
      constraintDate: new Date(2026, 0, 20),
    });

    const result = calculateSchedule([pinned, pinnedSuccessor, projectFinish], new Date(2026, 0, 5));
    const byId = new Map(result.map(task => [task.id, task]));

    expect(byId.get("pinned")?.float).toBe(0);
    expect(byId.get("pinned")?.isCritical).toBe(true);
    expect(byId.get("pinned-successor")?.isCritical).toBe(false);
    expect(byId.get("project-finish")?.isCritical).toBe(true);
  });
});
