import { describe, expect, it } from "vitest";

import {
  buildTaskCanonicalScheduleDiagnostics,
  isTaskCanonicalScheduleConsistent,
  syncTaskToCanonicalSchedule,
} from "@/lib/schedule/taskCanonical";
import type { Task, TaskSegment } from "@/lib/types";

const createSegment = (
  id: string,
  startDate: string,
  duration: number,
  status: TaskSegment["status"] = "todo"
): TaskSegment => ({
  id,
  startDate: new Date(`${startDate}T00:00:00`),
  duration,
  status,
});

const createTask = (overrides: Partial<Task> = {}): Task => ({
  id: overrides.id ?? "task-1",
  name: overrides.name ?? "Task",
  startDate: overrides.startDate ?? new Date("2026-02-25T00:00:00"),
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
  work: overrides.work ?? 1,
  assignedResources: overrides.assignedResources ?? ["res-1"],
  constraintType: overrides.constraintType ?? "ASAP",
  constraintDate: overrides.constraintDate ?? null,
  progress: overrides.progress ?? 0,
  actualStart: overrides.actualStart ?? null,
  actualFinish: overrides.actualFinish ?? null,
  breakDates: overrides.breakDates ?? [],
  manualWorkingDates: overrides.manualWorkingDates ?? [],
  segments: overrides.segments,
});

const dateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

describe("taskCanonical", () => {
  it("resynchronizes stale segments after duration change", () => {
    const task = createTask({
      duration: 2,
      work: 2,
      segments: [createSegment("seg-1", "2026-02-25", 1)],
    });

    expect(isTaskCanonicalScheduleConsistent(task)).toBe(false);

    const result = syncTaskToCanonicalSchedule(task);
    expect(result.wasAdjusted).toBe(true);
    expect(result.reason).toBe("window_mismatch");
    expect(result.task.segments).toBeDefined();
    expect(result.task.segments).toHaveLength(1);
    expect(result.task.segments?.[0].duration).toBe(2);
    expect(dateKey(result.task.segments?.[0].startDate ?? new Date())).toBe("2026-02-25");
    expect(isTaskCanonicalScheduleConsistent(result.task)).toBe(true);
  });

  it("keeps consistent segments unchanged", () => {
    const task = createTask({
      duration: 2,
      work: 2,
      segments: [createSegment("seg-1", "2026-02-25", 2)],
    });

    expect(isTaskCanonicalScheduleConsistent(task)).toBe(true);

    const result = syncTaskToCanonicalSchedule(task);
    expect(result.wasAdjusted).toBe(false);
    expect(result.reason).toBeNull();
    expect(result.task.segments?.[0].duration).toBe(2);
  });

  it("rebuilds legacy conflict when break dates differ from segments", () => {
    const task = createTask({
      duration: 2,
      work: 2,
      breakDates: ["2026-02-26"],
      segments: [createSegment("seg-1", "2026-02-25", 1)],
    });

    const result = syncTaskToCanonicalSchedule(task);
    expect(result.wasAdjusted).toBe(true);
    expect(result.task.segments).toHaveLength(2);
    expect(dateKey(result.task.segments?.[0].startDate ?? new Date())).toBe("2026-02-25");
    expect(dateKey(result.task.segments?.[1].startDate ?? new Date())).toBe("2026-02-27");
    expect(isTaskCanonicalScheduleConsistent(result.task)).toBe(true);
  });

  it("summarizes only leaf mismatches with stable reasons and samples", () => {
    const diagnostics = buildTaskCanonicalScheduleDiagnostics([
      createTask({ id: "parent", isParent: true }),
      createTask({ id: "consistent", segments: [createSegment("seg-consistent", "2026-02-25", 1)] }),
      createTask({ id: "missing-segments" }),
      createTask({
        id: "window-mismatch",
        duration: 2,
        segments: [createSegment("seg-window", "2026-02-25", 1)],
      }),
    ]);

    expect(diagnostics).toEqual({
      mismatchCount: 2,
      reasonCounts: {
        missing_segments: 1,
        window_mismatch: 1,
        working_dates_mismatch: 0,
      },
      sampleTaskIds: ["missing-segments", "window-mismatch"],
    });
  });
});
