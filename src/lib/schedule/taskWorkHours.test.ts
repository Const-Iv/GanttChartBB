import { describe, expect, it } from "vitest";

import {
  calculateTaskWorkHoursFromNorm,
  getTaskSegmentLoadHours,
  getTaskWorkHours,
} from "@/lib/schedule/taskWorkHours";
import type { Task, WorkNorm } from "@/lib/types";

const makeTask = (
  overrides: Partial<Task> = {}
): Task => ({
  id: "task-1",
  name: "Task",
  startDate: new Date("2026-03-02T00:00:00.000Z"),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  taskTypeId: "type-1",
  progress: 0,
  assignedResources: [],
  ...overrides,
});

describe("taskWorkHours", () => {
  it("keeps task total as the active source even when legacy segment metrics exist", () => {
    const task = makeTask({
      work: 99,
      segments: [
        { id: "seg-1", startDate: new Date("2026-03-02T00:00:00.000Z"), duration: 1, status: "todo", loadHours: 1.25 },
        { id: "seg-2", startDate: new Date("2026-03-03T00:00:00.000Z"), duration: 1, status: "todo", loadHours: 2.35 },
      ],
    });

    expect(getTaskSegmentLoadHours(task)).toBe(3.6);
    expect(getTaskWorkHours(task, [])).toBe(99);
  });

  it("falls back to norm-based hours when explicit work is absent", () => {
    const task = makeTask({
      taskTypeId: "type-video",
      work: undefined,
      workUnits: 5,
      segments: undefined,
    });
    const workNorms: WorkNorm[] = [
      {
        id: "norm-video",
        taskTypeId: "type-video",
        unitCount: 1,
        minutesPerUnit: 6,
      },
    ];

    expect(calculateTaskWorkHoursFromNorm(task, workNorms[0])).toBe(0.5);
    expect(getTaskWorkHours(task, workNorms)).toBe(0.5);
  });

  it("uses the task quantity with minutes per unit, independently of the catalog default quantity", () => {
    const task = makeTask({
      taskTypeId: "type-design",
      work: undefined,
      workUnits: 5,
      segments: undefined,
    });
    const workNorms: WorkNorm[] = [
      {
        id: "norm-design",
        taskTypeId: "type-design",
        unitCount: 10,
        minutesPerUnit: 2,
      },
    ];

    expect(calculateTaskWorkHoursFromNorm(task, workNorms[0])).toBe(10 / 60);
    expect(getTaskWorkHours(task, workNorms)).toBe(10 / 60);
  });
});
