import { describe, expect, it } from "vitest";

import type { Task } from "@/lib/types";
import { getFsRequiredStart, getTaskCompletionDay } from "@/lib/schedule/dependencyRules";

const createTask = (overrides: Partial<Task> = {}): Task => ({
  id: overrides.id ?? "task-1",
  name: overrides.name ?? "Task",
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

describe("dependencyRules", () => {
  it("returns inclusive completion day for a one-day task", () => {
    const task = createTask({
      startDate: new Date(2026, 0, 5), // Mon
      duration: 1,
    });

    expect(toDateKey(getTaskCompletionDay(task))).toBe("2026-01-05");
  });

  it("respects break/manual dates when calculating completion day", () => {
    const task = createTask({
      startDate: new Date(2026, 0, 5), // Mon
      duration: 2,
      breakDates: ["2026-01-06"], // Tue off
    });

    // Working days: 2026-01-05 and 2026-01-07
    expect(toDateKey(getTaskCompletionDay(task))).toBe("2026-01-07");
  });

  it("calculates FS required start from completion day", () => {
    const predecessor = createTask({
      startDate: new Date(2026, 0, 5), // Mon
      duration: 1,
    });

    expect(toDateKey(getFsRequiredStart(predecessor, 0))).toBe("2026-01-05");
    expect(toDateKey(getFsRequiredStart(predecessor, 1))).toBe("2026-01-06");
  });
});
