import { describe, expect, it } from "vitest";

import { getTaskViolationVisibility } from "@/lib/gantt/taskViolationVisibility";
import type { TaskViolation } from "@/lib/types";

const dependencyViolation: TaskViolation = {
  kind: "dependency",
  predecessorId: "task-0",
  dependencyType: "FS",
  lag: 0,
  requiredStart: new Date("2026-03-31T00:00:00.000Z"),
  actualStart: new Date("2026-03-30T00:00:00.000Z"),
};

const overloadViolation: Extract<TaskViolation, { kind: "resource_overload" }> = {
  kind: "resource_overload",
  date: new Date("2026-03-31T00:00:00.000Z"),
  isBlocking: false,
  details: [
    {
      resourceId: "res-1",
      name: "Иван",
      requiredHours: 8,
      availableHours: 4,
    },
  ],
};

describe("getTaskViolationVisibility", () => {
  it("keeps blocking violations visible for todo tasks", () => {
    const result = getTaskViolationVisibility({
      status: "todo",
      baseViolations: [dependencyViolation],
      overloadViolation: null,
    });

    expect(result.taskViolations).toEqual([dependencyViolation]);
    expect(result.hasViolations).toBe(true);
    expect(result.hasBlockingViolations).toBe(true);
    expect(result.hasOverloadViolation).toBe(false);
    expect(result.hasCriticalViolations).toBe(true);
    expect(result.violationsTitle).toBe("Критические нарушения");
  });

  it("keeps overload visible for todo tasks", () => {
    const result = getTaskViolationVisibility({
      status: "todo",
      baseViolations: [],
      overloadViolation,
    });

    expect(result.taskViolations).toEqual([overloadViolation]);
    expect(result.hasViolations).toBe(true);
    expect(result.hasBlockingViolations).toBe(false);
    expect(result.hasOverloadViolation).toBe(true);
    expect(result.hasCriticalViolations).toBe(true);
    expect(result.violationsTitle).toBe("Перегрузка ресурсов");
  });

  it("hides all violations for done tasks", () => {
    const result = getTaskViolationVisibility({
      status: "done",
      baseViolations: [dependencyViolation],
      overloadViolation,
    });

    expect(result.taskViolations).toEqual([]);
    expect(result.hasViolations).toBe(false);
    expect(result.hasBlockingViolations).toBe(false);
    expect(result.hasOverloadViolation).toBe(false);
    expect(result.hasCriticalViolations).toBe(false);
  });

  it("hides all violations for parent epics", () => {
    const result = getTaskViolationVisibility({
      isParent: true,
      status: "todo",
      baseViolations: [dependencyViolation],
      overloadViolation,
    });

    expect(result.taskViolations).toEqual([]);
    expect(result.hasViolations).toBe(false);
    expect(result.hasBlockingViolations).toBe(false);
    expect(result.hasOverloadViolation).toBe(false);
    expect(result.hasCriticalViolations).toBe(false);
  });

  it("does not change in-progress visibility policy beyond current merged violations", () => {
    const result = getTaskViolationVisibility({
      status: "in-progress",
      baseViolations: [dependencyViolation],
      overloadViolation: null,
    });

    expect(result.taskViolations).toEqual([dependencyViolation]);
    expect(result.hasViolations).toBe(true);
    expect(result.hasBlockingViolations).toBe(true);
    expect(result.hasOverloadViolation).toBe(false);
    expect(result.hasCriticalViolations).toBe(true);
    expect(result.violationsTitle).toBe("Критические нарушения");
  });
});
