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
