import { describe, expect, it } from "vitest";

import { filterTasksForGantt } from "@/lib/gantt/filters";
import type { Task, TaskAssignment } from "@/lib/types";

const date = (value: string) => new Date(`${value}T00:00:00`);

const createTask = (params: {
  id: string;
  groupId: string;
  order: number;
  parentId?: string | null;
  isParent?: boolean;
  status?: Task["status"];
}): Task => ({
  id: params.id,
  name: params.id,
  startDate: date("2026-02-23"),
  duration: 1,
  dependencies: [],
  status: params.status ?? "todo",
  groupId: params.groupId,
  parentId: params.parentId ?? null,
  isParent: params.isParent ?? false,
  isCollapsed: false,
  level: params.parentId ? 1 : 0,
  order: params.order,
  progress: 0,
});

const buildAssignmentsByTaskMap = (items: TaskAssignment[]) => {
  const map = new Map<string, TaskAssignment[]>();
  items.forEach(item => {
    if (!map.has(item.taskId)) {
      map.set(item.taskId, []);
    }
    map.get(item.taskId)!.push(item);
  });
  return map;
};

describe("gantt/filters", () => {
  const tasks: Task[] = [
    createTask({ id: "g1-parent", groupId: "group-1", order: 0, isParent: true }),
    createTask({ id: "g1-child-r1", groupId: "group-1", order: 1, parentId: "g1-parent" }),
    createTask({ id: "g1-child-r2", groupId: "group-1", order: 2, parentId: "g1-parent", status: "done" }),
    createTask({ id: "g2-task-r1", groupId: "group-2", order: 3, status: "done" }),
    createTask({ id: "g2-task-unassigned", groupId: "group-2", order: 4, status: "done" }),
  ];

  const assignmentsByTaskId = buildAssignmentsByTaskMap([
    { taskId: "g1-child-r1", resourceId: "r1", units: 100, actualHours: 0 },
    { taskId: "g1-child-r2", resourceId: "r2", units: 100, actualHours: 0 },
    { taskId: "g2-task-r1", resourceId: "r1", units: 100, actualHours: 0 },
  ]);

  it("returns all tasks when no filters are selected", () => {
    const result = filterTasksForGantt(tasks, assignmentsByTaskId, {
      selectedGroupIds: [],
      selectedResourceIds: [],
      includeUnassigned: false,
      showCompleted: true,
    });

    expect(result.map(task => task.id)).toEqual([
      "g1-parent",
      "g1-child-r1",
      "g1-child-r2",
      "g2-task-r1",
      "g2-task-unassigned",
    ]);
  });

  it("returns only tasks from selected groups when only group filter is active", () => {
    const result = filterTasksForGantt(tasks, assignmentsByTaskId, {
      selectedGroupIds: ["group-1"],
      selectedResourceIds: [],
      includeUnassigned: false,
      showCompleted: true,
    });

    expect(result.map(task => task.id)).toEqual(["g1-parent", "g1-child-r1", "g1-child-r2"]);
  });

  it("applies group + resource intersection and keeps parent tasks", () => {
    const result = filterTasksForGantt(tasks, assignmentsByTaskId, {
      selectedGroupIds: ["group-1"],
      selectedResourceIds: ["r1"],
      includeUnassigned: false,
      showCompleted: true,
    });

    expect(result.map(task => task.id)).toEqual(["g1-parent", "g1-child-r1"]);
  });

  it("supports group + unassigned filter combination", () => {
    const result = filterTasksForGantt(tasks, assignmentsByTaskId, {
      selectedGroupIds: ["group-2"],
      selectedResourceIds: [],
      includeUnassigned: true,
      showCompleted: true,
    });

    expect(result.map(task => task.id)).toEqual(["g2-task-unassigned"]);
  });

  it("hides completed leaf tasks and removes empty parent/group branches", () => {
    const result = filterTasksForGantt(tasks, assignmentsByTaskId, {
      selectedGroupIds: [],
      selectedResourceIds: [],
      includeUnassigned: false,
      showCompleted: false,
    });

    expect(result.map(task => task.id)).toEqual(["g1-parent", "g1-child-r1"]);
    expect(new Set(result.map(task => task.groupId))).toEqual(new Set(["group-1"]));
  });

  it("keeps parent only when it still has at least one visible child after completed filtering", () => {
    const doneOnlyTasks: Task[] = [
      createTask({ id: "parent", groupId: "group-1", order: 0, isParent: true }),
      createTask({ id: "child", groupId: "group-1", order: 1, parentId: "parent", status: "done" }),
    ];

    const result = filterTasksForGantt(doneOnlyTasks, assignmentsByTaskId, {
      selectedGroupIds: ["group-1"],
      selectedResourceIds: [],
      includeUnassigned: false,
      showCompleted: false,
    });

    expect(result).toEqual([]);
  });

  it("applies completed and resource filters together", () => {
    const result = filterTasksForGantt(tasks, assignmentsByTaskId, {
      selectedGroupIds: ["group-1"],
      selectedResourceIds: ["r2"],
      includeUnassigned: false,
      showCompleted: false,
    });

    expect(result).toEqual([]);
  });
});
