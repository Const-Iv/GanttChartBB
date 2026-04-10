import { describe, expect, it } from "vitest";

import { moveLeafTaskToParent } from "@/lib/gantt/taskHierarchy";
import type { Task } from "@/lib/types";

const createTask = (overrides: Partial<Task> = {}): Task => ({
  id: "task-1",
  name: "Task",
  startDate: new Date("2026-04-01T00:00:00"),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group-a",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  progress: 0,
  ...overrides,
});

describe("moveLeafTaskToParent", () => {
  it("moves a root leaf into the selected root epic and keeps sibling order append-only", () => {
    const tasks = [
      createTask({ id: "epic-a", isParent: true, name: "Epic A" }),
      createTask({ id: "child-a1", parentId: "epic-a", level: 1, order: 0, groupId: "group-a" }),
      createTask({ id: "child-a2", parentId: "epic-a", level: 1, order: 1, groupId: "group-a" }),
      createTask({ id: "leaf-root", order: 4 }),
    ];

    const moved = moveLeafTaskToParent({
      tasks,
      taskId: "leaf-root",
      targetGroupId: "group-a",
      targetParentId: "epic-a",
    });

    expect(moved.find((task) => task.id === "leaf-root")).toMatchObject({
      groupId: "group-a",
      parentId: "epic-a",
      level: 1,
      order: 2,
    });
  });

  it("moves the last child out of an epic and clears parent flag on the emptied parent", () => {
    const tasks = [
      createTask({ id: "epic-a", isParent: true, name: "Epic A" }),
      createTask({ id: "leaf-child", parentId: "epic-a", level: 1, order: 0 }),
      createTask({ id: "root-b", groupId: "group-b", order: 3 }),
    ];

    const moved = moveLeafTaskToParent({
      tasks,
      taskId: "leaf-child",
      targetGroupId: "group-b",
      targetParentId: null,
    });

    expect(moved.find((task) => task.id === "leaf-child")).toMatchObject({
      groupId: "group-b",
      parentId: null,
      level: 0,
      order: 4,
    });
    expect(moved.find((task) => task.id === "epic-a")).toMatchObject({
      isParent: false,
    });
  });

  it("rejects nested target parents and keeps the original task list untouched", () => {
    const tasks = [
      createTask({ id: "epic-a", isParent: true, name: "Epic A" }),
      createTask({ id: "nested-leaf", parentId: "epic-a", level: 1, order: 0 }),
      createTask({ id: "moving-leaf", groupId: "group-b", order: 0 }),
    ];

    const moved = moveLeafTaskToParent({
      tasks,
      taskId: "moving-leaf",
      targetGroupId: "group-a",
      targetParentId: "nested-leaf",
    });

    expect(moved).toBe(tasks);
  });
});
