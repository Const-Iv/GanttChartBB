import { describe, expect, it } from "vitest";

import { buildTimelineTaskRows } from "@/lib/gantt/timelineView";
import type { Task, TaskAssignment } from "@/lib/types";

const date = (value: string) => new Date(`${value}T00:00:00`);

const createTask = (params: {
  id: string;
  startDate: string;
  order: number;
  isParent?: boolean;
}): Task => ({
  id: params.id,
  name: params.id,
  startDate: date(params.startDate),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: params.isParent ?? false,
  isCollapsed: false,
  level: 0,
  order: params.order,
  progress: 0,
});

const buildAssignmentsByTaskMap = (items: TaskAssignment[]) => {
  const map = new Map<string, TaskAssignment[]>();
  items.forEach((item) => {
    if (!map.has(item.taskId)) {
      map.set(item.taskId, []);
    }
    map.get(item.taskId)?.push(item);
  });
  return map;
};

describe("gantt/timelineView", () => {
  it("sorts tasks by effective start date in ascending and descending order", () => {
    const tasks: Task[] = [
      createTask({ id: "task-c", startDate: "2026-03-04", order: 2 }),
      createTask({ id: "task-a", startDate: "2026-03-01", order: 1 }), // Sunday -> Monday (03-02)
      createTask({ id: "task-b", startDate: "2026-03-02", order: 0 }),
    ];

    const assignmentsByTaskId = buildAssignmentsByTaskMap([]);

    const asc = buildTimelineTaskRows({
      tasks,
      assignmentsByTaskId,
      selectedResourceIds: [],
      includeUnassigned: false,
      sortMode: "date_asc",
    });
    expect(asc.map((row) => row.task.id)).toEqual(["task-b", "task-a", "task-c"]);

    const desc = buildTimelineTaskRows({
      tasks,
      assignmentsByTaskId,
      selectedResourceIds: [],
      includeUnassigned: false,
      sortMode: "date_desc",
    });
    expect(desc.map((row) => row.task.id)).toEqual(["task-c", "task-b", "task-a"]);
  });

  it("applies deterministic tie-break by order and id for equal dates", () => {
    const tasks: Task[] = [
      createTask({ id: "task-b", startDate: "2026-03-02", order: 5 }),
      createTask({ id: "task-a", startDate: "2026-03-02", order: 5 }),
      createTask({ id: "task-c", startDate: "2026-03-02", order: 1 }),
    ];

    const rows = buildTimelineTaskRows({
      tasks,
      assignmentsByTaskId: buildAssignmentsByTaskMap([]),
      selectedResourceIds: [],
      includeUnassigned: false,
      sortMode: "date_asc",
    });

    expect(rows.map((row) => row.task.id)).toEqual(["task-c", "task-a", "task-b"]);
  });

  it("sorts by primary assignee and keeps unassigned rows at the end", () => {
    const tasks: Task[] = [
      createTask({ id: "task-1", startDate: "2026-03-03", order: 0 }),
      createTask({ id: "task-2", startDate: "2026-03-03", order: 1 }),
      createTask({ id: "task-3", startDate: "2026-03-03", order: 2 }),
    ];
    const assignmentsByTaskId = buildAssignmentsByTaskMap([
      { taskId: "task-1", resourceId: "r2", units: 100, actualHours: 0 },
      { taskId: "task-1", resourceId: "r1", units: 50, actualHours: 0 }, // should not affect primary
      { taskId: "task-2", resourceId: "r1", units: 100, actualHours: 0 },
    ]);
    const resourceSortKeyById = new Map([
      ["r1", "alpha"],
      ["r2", "zeta"],
    ]);

    const asc = buildTimelineTaskRows({
      tasks,
      assignmentsByTaskId,
      selectedResourceIds: [],
      includeUnassigned: false,
      sortMode: "assignee_asc",
      resourceSortKeyById,
    });
    expect(asc.map((row) => row.task.id)).toEqual(["task-2", "task-1", "task-3"]);

    const desc = buildTimelineTaskRows({
      tasks,
      assignmentsByTaskId,
      selectedResourceIds: [],
      includeUnassigned: false,
      sortMode: "assignee_desc",
      resourceSortKeyById,
    });
    expect(desc.map((row) => row.task.id)).toEqual(["task-1", "task-2", "task-3"]);
  });

  it("filters by selected resources and unassigned flag", () => {
    const tasks: Task[] = [
      createTask({ id: "task-parent", startDate: "2026-03-03", order: 0, isParent: true }),
      createTask({ id: "task-r1", startDate: "2026-03-03", order: 1 }),
      createTask({ id: "task-r2", startDate: "2026-03-03", order: 2 }),
      createTask({ id: "task-empty", startDate: "2026-03-03", order: 3 }),
    ];
    const assignmentsByTaskId = buildAssignmentsByTaskMap([
      { taskId: "task-r1", resourceId: "r1", units: 100, actualHours: 0 },
      { taskId: "task-r2", resourceId: "r2", units: 100, actualHours: 0 },
    ]);

    const onlyR1 = buildTimelineTaskRows({
      tasks,
      assignmentsByTaskId,
      selectedResourceIds: ["r1"],
      includeUnassigned: false,
      sortMode: "date_asc",
    });
    expect(onlyR1.map((row) => row.task.id)).toEqual(["task-r1"]);

    const onlyUnassigned = buildTimelineTaskRows({
      tasks,
      assignmentsByTaskId,
      selectedResourceIds: [],
      includeUnassigned: true,
      sortMode: "date_asc",
    });
    expect(onlyUnassigned.map((row) => row.task.id)).toEqual(["task-empty"]);

    const mixed = buildTimelineTaskRows({
      tasks,
      assignmentsByTaskId,
      selectedResourceIds: ["r2"],
      includeUnassigned: true,
      sortMode: "date_asc",
    });
    expect(mixed.map((row) => row.task.id)).toEqual(["task-r2", "task-empty"]);
  });
});
