import { describe, expect, it } from "vitest";

import { duplicateLeafTaskForResources } from "@/lib/gantt/taskBulkDuplicate";
import type { Task, TaskAssignment } from "@/lib/types";

const createTask = (overrides: Partial<Task> = {}): Task => ({
  id: "task-1",
  name: "Daily",
  startDate: new Date("2026-04-01T00:00:00"),
  duration: 2,
  dependencies: [],
  status: "done",
  groupId: "group-a",
  parentId: null,
  isParent: false,
  isMilestone: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  taskTypeId: "type-a",
  workUnits: 3,
  work: 6,
  assignedResources: ["res-source"],
  constraintType: "MSO",
  constraintDate: new Date("2026-04-01T00:00:00"),
  progress: 55,
  actualStart: new Date("2026-04-01T00:00:00"),
  actualFinish: new Date("2026-04-02T00:00:00"),
  breakDates: ["2026-04-03"],
  manualWorkingDates: ["2026-04-05"],
  segments: [
    {
      id: "segment-1",
      startDate: new Date("2026-04-01T00:00:00"),
      duration: 2,
      status: "done",
      loadHours: 6,
      unitCount: 3,
    },
  ],
  plannedDailyHours: {
    "2026-04-01": 3,
    "2026-04-02": 3,
  },
  ...overrides,
});

const createAssignment = (overrides: Partial<TaskAssignment> = {}): TaskAssignment => ({
  taskId: "task-1",
  resourceId: "res-source",
  units: 70,
  actualHours: 4,
  actualDaily: {
    "2026-04-01": 2,
    "2026-04-02": 2,
  },
  ...overrides,
});

describe("duplicateLeafTaskForResources", () => {
  it.each([false, true])("copies the plan source and resets segment completion (manual=%s)", (manual) => {
    const norm = { id: "norm", taskTypeId: "type-a", unitCount: 1, unitName: "item", minutesPerUnit: 2 };
    const sourceTask = createTask({ work: 0.7, workUnits: 1, remainingHours: 0.2,
      workPlan: manual ? { source: "manual" } : undefined,
      segments: [{ id: "segment", startDate: new Date("2026-04-01T00:00:00"), duration: 1,
        status: "done", loadHours: 0.7, remainingHours: 0.2 }],
      plannedDailyHours: { "2026-04-01": 0.7 } });
    const original = structuredClone(sourceTask);
    const result = duplicateLeafTaskForResources({ sourceTask, tasks: [sourceTask], assignments: [],
      resourceIds: ["res-copy"], workNorms: [norm], createTaskId: () => "copy" });
    const copied = result.clonedTasks[0];
    expect(copied.work).toBe(manual ? 0.7 : 2 / 60);
    expect(copied.workPlan).toEqual(manual ? { source: "manual" }
      : { source: "norm", norm: { id: norm.id, minutesPerUnit: 2, unitCount: 1 } });
    expect(copied.remainingHours).toBeUndefined();
    expect(copied.segments?.[0]).toMatchObject({ status: "todo", loadHours: manual ? 0.7 : 2 / 60 });
    expect(copied.segments?.[0].remainingHours).toBeUndefined();
    expect(copied.plannedDailyHours?.["2026-04-01"]).toBe(manual ? 0.7 : 2 / 60);
    expect(sourceTask).toEqual(original);
  });

  it("keeps source root leaf intact and inserts copies right after it with inherited units", () => {
    const sourceTask = createTask({ id: "root-leaf", order: 5 });
    const nextSibling = createTask({ id: "next-leaf", name: "Next", order: 9 });
    const tasks = [sourceTask, nextSibling];
    const assignments = [createAssignment({ taskId: "root-leaf", units: 80 })];

    const result = duplicateLeafTaskForResources({
      sourceTask,
      tasks,
      assignments,
      resourceIds: ["res-b", "res-c"],
      createTaskId: (resourceId, index) => `copy-${index}-${resourceId}`,
    });

    expect(result.tasksNext.map((task) => task.id)).toEqual(["root-leaf", "copy-0-res-b", "copy-1-res-c", "next-leaf"]);
    expect(result.clonedTasks.map((task) => task.order)).toEqual([6.333333333333333, 7.666666666666666]);
    expect(result.clonedAssignments.map((assignment) => assignment.units)).toEqual([80, 80]);
    expect(result.tasksNext[0]).toEqual(sourceTask);
    expect(result.assignmentsNext).toHaveLength(3);
  });

  it("keeps copies inside the same epic context", () => {
    const sourceTask = createTask({
      id: "child-1",
      groupId: "group-epic",
      parentId: "epic-1",
      level: 1,
      order: 0,
    });

    const result = duplicateLeafTaskForResources({
      sourceTask,
      tasks: [createTask({ id: "epic-1", isParent: true }), sourceTask],
      assignments: [createAssignment({ taskId: "child-1" })],
      resourceIds: ["res-b"],
      createTaskId: () => "copy-child",
    });

    expect(result.clonedTasks[0]).toMatchObject({
      groupId: "group-epic",
      parentId: "epic-1",
      level: 1,
      assignedResources: ["res-b"],
    });
  });

  it("defaults duplicate units to 100 when source has no assignment", () => {
    const sourceTask = createTask({ id: "unassigned", assignedResources: [] });

    const result = duplicateLeafTaskForResources({
      sourceTask,
      tasks: [sourceTask],
      assignments: [],
      resourceIds: ["res-b", "res-c"],
      createTaskId: (resourceId) => `copy-${resourceId}`,
    });

    expect(result.clonedAssignments.map((assignment) => assignment.units)).toEqual([100, 100]);
    expect(result.clonedTasks.map((task) => task.assignedResources)).toEqual([["res-b"], ["res-c"]]);
  });

  it("resets fact and progress fields while preserving plan fields and dependencies", () => {
    const sourceTask = createTask({
      id: "with-deps",
      dependencies: [{ predecessorId: "pred-1", type: "FS", lag: 2 }],
      progress: 75,
      status: "in-progress",
    });
    const unaffectedTask = createTask({ id: "successor", name: "Successor", order: 10 });
    const assignments = [createAssignment({ taskId: "with-deps" })];

    const result = duplicateLeafTaskForResources({
      sourceTask,
      tasks: [sourceTask, unaffectedTask],
      assignments,
      resourceIds: ["res-b"],
      createTaskId: () => "copy-res-b",
    });

    expect(result.clonedTasks[0]).toMatchObject({
      id: "copy-res-b",
      name: "Daily",
      status: "todo",
      progress: 0,
      actualStart: null,
      actualFinish: null,
      dependencies: [{ predecessorId: "pred-1", type: "FS", lag: 2 }],
      breakDates: ["2026-04-03"],
      manualWorkingDates: ["2026-04-05"],
      plannedDailyHours: {
        "2026-04-01": 3,
        "2026-04-02": 3,
      },
    });
    expect(result.clonedAssignments[0]).toEqual({
      taskId: "copy-res-b",
      resourceId: "res-b",
      units: 70,
      actualHours: 0,
      actualDaily: undefined,
    });
    expect(result.tasksNext.find((task) => task.id === "successor")).toEqual(unaffectedTask);
  });

  it("rejects duplication for parent tasks", () => {
    const sourceTask = createTask({ id: "epic-1", isParent: true });

    expect(() =>
      duplicateLeafTaskForResources({
        sourceTask,
        tasks: [sourceTask],
        assignments: [],
        resourceIds: ["res-b"],
      })
    ).toThrow("Only leaf tasks can be duplicated.");
  });
});
