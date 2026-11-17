import { describe, expect, it } from "vitest";

import { classifyTaskForPeriodPlanning, getPeriodPlanningTaskEndDateKey } from "@/lib/period-planning/freezePolicy";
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
  it.each([false, true])("keeps Monday work after a weekend boundary (segments: %s)", (withSegments) => {
    const plannedTask = task({
      startDate: new Date("2026-09-04T00:00:00.000Z"),
      duration: 2,
      work: 16,
      segments: withSegments ? [{ id: "friday-monday", startDate: new Date("2026-09-04T00:00:00.000Z"), duration: 2, loadHours: 16, status: "todo" }] : undefined,
    });
    const result = classifyTaskForPeriodPlanning({
      task: plannedTask,
      freezeMode: "boundary",
      freezeBoundary: new Date("2026-09-06T00:00:00.000Z"),
    });

    expect(result).toMatchObject({ scope: "remainder", remainingHours: 16 });
    expect(getPeriodPlanningTaskEndDateKey(plannedTask)).toBe("2026-09-07");
  });

  it("fixes done tasks strictly before boundary", () => {
    const result = classifyTaskForPeriodPlanning({
      task: task({
        startDate: new Date("2026-05-01T00:00:00.000Z"),
        duration: 3,
        status: "done",
        progress: 100,
        manualWorkingDates: ["2026-05-02", "2026-05-03"],
      }),
      freezeMode: "boundary",
      freezeBoundary: new Date("2026-05-04T00:00:00.000Z"),
    });

    expect(result.scope).toBe("fixed");
    expect(result.fixedReason).toBe("done_status");
  });

  it("fixes the unfinished current plan without pretending it is completed", () => {
    const result = classifyTaskForPeriodPlanning({
      task: task({
        startDate: new Date("2026-05-01T00:00:00.000Z"),
        duration: 3,
        status: "todo",
        work: 24,
        manualWorkingDates: ["2026-05-02", "2026-05-03"],
      }),
      freezeMode: "boundary",
      freezeBoundary: new Date("2026-05-04T00:00:00.000Z"),
    });

    expect(result.scope).toBe("fixed");
    expect(result.remainingHours).toBe(24);
    expect(result.fixedReason).toBe("boundary_plan");
  });

  it("preserves all uncompleted work independently of a date boundary", () => {
    const result = classifyTaskForPeriodPlanning({
      task: task({
        startDate: new Date("2026-05-01T00:00:00.000Z"),
        duration: 4,
        status: "todo",
        work: 32,
        manualWorkingDates: ["2026-05-02", "2026-05-03"],
      }),
      freezeMode: "boundary",
      freezeBoundary: new Date("2026-05-03T00:00:00.000Z"),
    });

    expect(result.scope).toBe("remainder");
    expect(result.remainingHours).toBe(32);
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
        manualWorkingDates: ["2026-05-02", "2026-05-03"],
      }),
      freezeMode: "boundary",
      freezeBoundary: new Date("2026-05-03T00:00:00.000Z"),
      assignments: [{ taskId: "task-1", resourceId: "res-1", units: 100, actualHours: 4 }],
    });

    expect(result.scope).toBe("remainder");
    expect(result.remainingHours).toBe(28.8);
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
    expect(result.remainingHours).toBe(24);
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

  it("uses confirmed progress independently of assignment facts", () => {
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
    expect(result.remainingHours).toBeCloseTo(22.8, 12);
  });

  it("requires clarification for invalid progress", () => {
    const result = classifyTaskForPeriodPlanning({
      task: task({ status: "in-progress", work: 10, progress: 120 }),
      freezeMode: "status",
      freezeBoundary: new Date("2026-05-02T00:00:00.000Z"),
    });

    expect(result.scope).toBe("remainder");
    expect(result).toMatchObject({ resolvedRemainingHours: null, remainingIssue: "missing_remaining_estimate" });
  });
});
