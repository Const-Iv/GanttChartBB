import { describe, expect, it } from "vitest";
import {
  applyEpicAssigneeReplacement,
  buildEpicAssigneeReplacementPreview,
  collectEpicAssigneeSourceResourceIds,
  undoEpicAssigneeReplacement,
} from "@/lib/gantt/epicAssigneeReplacement";
import type { Task, TaskAssignment } from "@/lib/types";

const task = (id: string, overrides: Partial<Task> = {}): Task => ({
  id,
  name: id,
  startDate: new Date("2026-08-04T00:00:00.000Z"),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group",
  parentId: "epic",
  isParent: false,
  isCollapsed: false,
  level: 1,
  order: 0,
  progress: 0,
  ...overrides,
});

const assignment = (taskId: string, resourceId: string, overrides: Partial<TaskAssignment> = {}): TaskAssignment => ({
  taskId,
  resourceId,
  units: 100,
  actualHours: 0,
  ...overrides,
});

const epic = task("epic", { parentId: null, isParent: true, level: 0 });

describe("epic assignee replacement", () => {
  it("collects unique source resources from nested leaf tasks", () => {
    const nested = task("nested", { parentId: "epic", isParent: true });
    const tasks = [epic, nested, task("leaf", { parentId: "nested" })];
    expect(collectEpicAssigneeSourceResourceIds(tasks, [assignment("leaf", "r1"), assignment("leaf", "r2"), assignment("leaf", "r1")], "epic"))
      .toEqual(["r2", "r1"]);
  });

  it("classifies safe, done, actual and target-conflict assignments without changing data", () => {
    const tasks = [
      epic,
      task("safe"),
      task("done", { status: "done" }),
      task("hours"),
      task("daily"),
      task("provenance"),
      task("conflict"),
    ];
    const assignments = [
      assignment("safe", "source", { units: 70 }),
      assignment("done", "source"),
      assignment("hours", "source", { actualHours: 1 }),
      assignment("daily", "source", { actualDaily: { "2026-08-04": 0 } }),
      assignment("provenance", "source", { actualProvenance: { "2026-08-04": [] } }),
      assignment("conflict", "source"),
      assignment("conflict", "target", { units: 40 }),
    ];
    const before = structuredClone(assignments);
    const preview = buildEpicAssigneeReplacementPreview({ tasks, assignments, epicId: "epic", sourceResourceId: "source", targetResourceId: "target" });

    expect(preview.counts).toEqual({ total: 6, replace: 1, skipped: 4, conflict: 1 });
    expect(Object.fromEntries(preview.items.map((item) => [item.taskId, item.category]))).toEqual({
      safe: "replace",
      done: "done",
      hours: "actual",
      daily: "actual",
      provenance: "actual",
      conflict: "conflict",
    });
    expect(assignments).toEqual(before);
  });

  it("applies only eligible replacements and preserves units, other assignees and assignedResources parity", () => {
    const tasks = [epic, task("safe", { assignedResources: ["source", "other"] }), task("done", { status: "done", assignedResources: ["source"] })];
    const assignments = [
      assignment("safe", "source", { units: 65 }),
      assignment("safe", "other", { units: 35 }),
      assignment("done", "source", { units: 80 }),
    ];
    const preview = buildEpicAssigneeReplacementPreview({ tasks, assignments, epicId: "epic", sourceResourceId: "source", targetResourceId: "target" });
    const result = applyEpicAssigneeReplacement({ preview, tasks, assignments });
    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;

    expect(result.assignmentsNext).toEqual([
      assignment("safe", "target", { units: 65, actualDaily: undefined, actualProvenance: undefined }),
      assignment("safe", "other", { units: 35 }),
      assignment("done", "source", { units: 80 }),
    ]);
    expect(result.tasksNext.find((item) => item.id === "safe")?.assignedResources).toEqual(["target", "other"]);
    expect(result.tasksNext.find((item) => item.id === "done")).toBe(tasks[2]);
  });

  it("rejects stale preview instead of partially applying a changed slice", () => {
    const tasks = [epic, task("safe")];
    const assignments = [assignment("safe", "source")];
    const preview = buildEpicAssigneeReplacementPreview({ tasks, assignments, epicId: "epic", sourceResourceId: "source", targetResourceId: "target" });
    const changedAssignments = [assignment("safe", "source", { actualHours: 2 })];
    const result = applyEpicAssigneeReplacement({ preview, tasks, assignments: changedAssignments });
    expect(result.status).toBe("stale");
    if (result.status === "stale") expect(result.preview.items[0]?.category).toBe("actual");
  });

  it("skips duplicate source assignments and preserves unrelated legacy duplicates", () => {
    const tasks = [epic, task("duplicate"), task("safe"), task("outside", { parentId: null })];
    const assignments = [
      assignment("duplicate", "source", { units: 40, actualHours: 2 }),
      assignment("duplicate", "source", { units: 60 }),
      assignment("safe", "source", { units: 80 }),
      assignment("outside", "legacy", { units: 30 }),
      assignment("outside", "legacy", { units: 70 }),
    ];
    const preview = buildEpicAssigneeReplacementPreview({ tasks, assignments, epicId: "epic", sourceResourceId: "source", targetResourceId: "target" });

    expect(preview.items.find((item) => item.taskId === "duplicate")).toMatchObject({
      category: "conflict",
      reason: "Обнаружены дублирующиеся назначения; нужна ручная проверка",
    });
    const result = applyEpicAssigneeReplacement({ preview, tasks, assignments });
    expect(result.status).toBe("applied");
    if (result.status !== "applied") return;
    expect(result.assignmentsNext.filter((item) => item.taskId === "duplicate")).toEqual(assignments.slice(0, 2));
    expect(result.assignmentsNext.filter((item) => item.taskId === "outside")).toEqual(assignments.slice(3));
    expect(result.assignmentsNext.find((item) => item.taskId === "safe")).toMatchObject({ resourceId: "target", units: 80 });
  });

  it("undoes the exact affected slice, preserves unrelated changes and refuses incompatible drift", () => {
    const tasks = [epic, task("safe", { assignedResources: ["source", "other"] }), task("unrelated", { assignedResources: ["other"] })];
    const assignments = [assignment("safe", "source", { units: 60 }), assignment("safe", "other", { units: 40 }), assignment("unrelated", "other")];
    const preview = buildEpicAssigneeReplacementPreview({ tasks, assignments, epicId: "epic", sourceResourceId: "source", targetResourceId: "target" });
    const applied = applyEpicAssigneeReplacement({ preview, tasks, assignments });
    expect(applied.status).toBe("applied");
    if (applied.status !== "applied") return;

    const unrelatedChanged = applied.tasksNext.map((item) => item.id === "unrelated" ? { ...item, name: "changed elsewhere" } : item);
    const undone = undoEpicAssigneeReplacement({ undoToken: applied.undoToken, tasks: unrelatedChanged, assignments: applied.assignmentsNext });
    expect(undone.status).toBe("undone");
    if (undone.status !== "undone") return;
    expect(undone.assignmentsNext).toEqual(assignments);
    expect(undone.tasksNext.find((item) => item.id === "safe")?.assignedResources).toEqual(["source", "other"]);
    expect(undone.tasksNext.find((item) => item.id === "unrelated")?.name).toBe("changed elsewhere");

    const driftedAssignments = [...applied.assignmentsNext, assignment("safe", "third")];
    expect(undoEpicAssigneeReplacement({ undoToken: applied.undoToken, tasks: applied.tasksNext, assignments: driftedAssignments }).status).toBe("stale");
  });
});
