import { describe, expect, it } from "vitest";

import { classifyTaskForPeriodPlanning } from "@/lib/period-planning/freezePolicy";
import type { Task, TaskAssignment } from "@/lib/types";

const task = (overrides: Partial<Task>): Task => ({
  id: "task-1",
  name: "Task",
  startDate: new Date("2026-05-01T00:00:00.000Z"),
  duration: 3,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 1,
  work: 24,
  progress: 0,
  ...overrides,
});

describe("period planning freeze policy", () => {
  it("fixes done tasks strictly before boundary", () => {
    const result = classifyTaskForPeriodPlanning({
      task: task({
        startDate: new Date("2026-05-01T00:00:00.000Z"),
        duration: 3,
        status: "done",
        progress: 100,
      }),
      freezeMode: "boundary",
      freezeBoundary: new Date("2026-05-04T00:00:00.000Z"),
    });

    expect(result.scope).toBe("fixed");
    expect(result.fixedReason).toBe("before_boundary");
  });

  it("keeps fully planned todo tasks before boundary fixed", () => {
    const result = classifyTaskForPeriodPlanning({
      task: task({
        startDate: new Date("2026-05-01T00:00:00.000Z"),
        duration: 3,
        status: "todo",
        work: 24,
      }),
      freezeMode: "boundary",
      freezeBoundary: new Date("2026-05-04T00:00:00.000Z"),
    });

    expect(result.scope).toBe("fixed");
    expect(result.remainingHours).toBe(0);
    expect(result.fixedReason).toBe("before_boundary");
  });

  it("replans only the part of a planned task after boundary", () => {
    const result = classifyTaskForPeriodPlanning({
      task: task({
        startDate: new Date("2026-05-01T00:00:00.000Z"),
        duration: 4,
        status: "todo",
        work: 32,
      }),
      freezeMode: "boundary",
      freezeBoundary: new Date("2026-05-03T00:00:00.000Z"),
    });

    expect(result.scope).toBe("remainder");
    expect(result.remainingHours).toBe(16);
    expect(result.fixedReason).toBe(null);
  });

  it("keeps actual and planned time before boundary while replanning in-progress remainder", () => {
    const result = classifyTaskForPeriodPlanning({
      task: task({
        startDate: new Date("2026-05-01T00:00:00.000Z"),
        duration: 4,
        status: "in-progress",
        work: 32,
        progress: 10,
      }),
      freezeMode: "boundary",
      freezeBoundary: new Date("2026-05-03T00:00:00.000Z"),
      assignments: [{ taskId: "task-1", resourceId: "res-1", units: 100, actualHours: 4 }],
    });

    expect(result.scope).toBe("remainder");
    expect(result.remainingHours).toBe(16);
    expect(result.fixedReason).toBe(null);
  });

  it("includes boundary date in recalculation", () => {
    const result = classifyTaskForPeriodPlanning({
      task: task({
        plannedDailyHours: {
          "2026-05-01": 8,
          "2026-05-02": 8,
          "2026-05-03": 8,
        },
      }),
      freezeMode: "boundary",
      freezeBoundary: new Date("2026-05-02T00:00:00.000Z"),
    });

    expect(result.scope).toBe("remainder");
    expect(result.remainingHours).toBe(16);
  });

  it("keeps done task fixed in status mode", () => {
    const result = classifyTaskForPeriodPlanning({
      task: task({ status: "done", progress: 100 }),
      freezeMode: "status",
      freezeBoundary: new Date("2026-05-02T00:00:00.000Z"),
    });

    expect(result.scope).toBe("fixed");
    expect(result.remainingHours).toBe(0);
    expect(result.fixedReason).toBe("done_status");
  });

  it("replans full todo task in status mode", () => {
    const result = classifyTaskForPeriodPlanning({
      task: task({ status: "todo", work: 32 }),
      freezeMode: "status",
      freezeBoundary: new Date("2026-05-02T00:00:00.000Z"),
    });

    expect(result.scope).toBe("full");
    expect(result.remainingHours).toBe(32);
  });

  it("uses actual assignment facts for in-progress remainder", () => {
    const assignments: TaskAssignment[] = [
      {
        taskId: "task-1",
        resourceId: "res-1",
        units: 100,
        actualHours: 6,
        actualDaily: { "2026-05-01": 10 },
      },
    ];

    const result = classifyTaskForPeriodPlanning({
      task: task({ status: "in-progress", work: 24, progress: 5 }),
      freezeMode: "status",
      freezeBoundary: new Date("2026-05-02T00:00:00.000Z"),
      assignments,
    });

    expect(result.scope).toBe("remainder");
    expect(result.remainingHours).toBe(14);
  });

  it("falls back to progress without producing negative remainder", () => {
    const result = classifyTaskForPeriodPlanning({
      task: task({ status: "in-progress", work: 10, progress: 120 }),
      freezeMode: "status",
      freezeBoundary: new Date("2026-05-02T00:00:00.000Z"),
    });

    expect(result.scope).toBe("remainder");
    expect(result.remainingHours).toBe(0);
  });
});
