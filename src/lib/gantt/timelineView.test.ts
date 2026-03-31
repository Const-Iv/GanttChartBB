import { describe, expect, it } from "vitest";

import { appendTaskSegment, buildTaskScheduleFromSegments } from "@/lib/gantt/segments";
import { buildTimelineTaskRows } from "@/lib/gantt/timelineView";
import type { Group, Task, TaskAssignment, TaskSegment } from "@/lib/types";

const date = (value: string) => new Date(`${value}T00:00:00`);
const dateKey = (value: Date) => {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const createTask = (params: {
  id: string;
  startDate: string;
  order: number;
  duration?: number;
  name?: string;
  isParent?: boolean;
  groupId?: string;
  parentId?: string | null;
  status?: Task["status"];
}): Task => ({
  id: params.id,
  name: params.name ?? params.id,
  startDate: date(params.startDate),
  duration: params.duration ?? 1,
  dependencies: [],
  status: params.status ?? "todo",
  groupId: params.groupId ?? "group-1",
  parentId: params.parentId ?? null,
  isParent: params.isParent ?? false,
  isCollapsed: false,
  level: 0,
  order: params.order,
  progress: 0,
});

const createGroup = (id: string, order: number): Group => ({
  id,
  name: id,
  color: "#FFD200",
  isCollapsed: false,
  order,
});

const createSegment = (
  id: string,
  startDate: string,
  duration: number,
  status: TaskSegment["status"] = "todo"
): TaskSegment => ({
  id,
  startDate: date(startDate),
  duration,
  status,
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
  it("sorts tasks by earlier start date before gantt order", () => {
    const groups: Group[] = [createGroup("group-2", 0), createGroup("group-1", 1)];
    const tasks: Task[] = [
      createTask({ id: "epic-a", name: "Epic A", startDate: "2026-03-03", order: 0, groupId: "group-1", isParent: true }),
      createTask({ id: "task-b", name: "Task B", startDate: "2026-03-04", order: 0, groupId: "group-2" }),
      createTask({ id: "task-a-child", name: "Task A child", startDate: "2026-03-03", order: 1, groupId: "group-1", parentId: "epic-a" }),
      createTask({ id: "task-a-root", name: "Task A root", startDate: "2026-03-06", order: 3, groupId: "group-1" }),
    ];

    const rows = buildTimelineTaskRows({
      tasks,
      groups,
      assignmentsByTaskId: buildAssignmentsByTaskMap([]),
      selectedGroupIds: [],
      selectedResourceIds: [],
      includeUnassigned: false,
      showCompleted: true,
      sortMode: "gantt",
    });
    expect(rows.map((row) => row.task.id)).toEqual(["task-a-child", "task-b", "task-a-root"]);
  });

  it("sorts tasks with the same start date by earlier finish date", () => {
    const groups: Group[] = [createGroup("group-2", 0), createGroup("group-1", 1)];
    const tasks: Task[] = [
      createTask({ id: "task-long", startDate: "2026-03-02", duration: 3, order: 0, groupId: "group-2" }),
      createTask({ id: "task-short", startDate: "2026-03-02", duration: 1, order: 1, groupId: "group-1" }),
    ];

    const rows = buildTimelineTaskRows({
      tasks,
      groups,
      assignmentsByTaskId: buildAssignmentsByTaskMap([]),
      selectedGroupIds: [],
      selectedResourceIds: [],
      includeUnassigned: false,
      showCompleted: true,
      sortMode: "gantt",
    });

    expect(rows.map((row) => row.task.id)).toEqual(["task-short", "task-long"]);
  });

  it("uses gantt order when start and finish dates match exactly", () => {
    const groups: Group[] = [createGroup("group-2", 0), createGroup("group-1", 1)];
    const tasks: Task[] = [
      createTask({ id: "task-b", startDate: "2026-03-02", order: 0, groupId: "group-2" }),
      createTask({ id: "task-a", startDate: "2026-03-02", order: 1, groupId: "group-1" }),
    ];

    const rows = buildTimelineTaskRows({
      tasks,
      groups,
      assignmentsByTaskId: buildAssignmentsByTaskMap([]),
      selectedGroupIds: [],
      selectedResourceIds: [],
      includeUnassigned: false,
      showCompleted: true,
      sortMode: "gantt",
    });

    expect(rows.map((row) => row.task.id)).toEqual(["task-b", "task-a"]);
  });

  it("falls back to dependency chain and then title for equal gantt slots", () => {
    const tasks: Task[] = [
      {
        ...createTask({ id: "task-b", name: "Бета", startDate: "2026-03-02", order: 5 }),
        dependencies: [{ predecessorId: "task-c", type: "FS", lag: 0 }],
      },
      createTask({ id: "task-a", name: "Альфа", startDate: "2026-03-02", order: 5 }),
      createTask({ id: "task-c", name: "Гамма", startDate: "2026-03-02", order: 5 }),
    ];

    const rows = buildTimelineTaskRows({
      tasks,
      groups: [createGroup("group-1", 0)],
      assignmentsByTaskId: buildAssignmentsByTaskMap([]),
      selectedGroupIds: [],
      selectedResourceIds: [],
      includeUnassigned: false,
      showCompleted: true,
      sortMode: "gantt",
    });

    expect(rows.map((row) => row.task.id)).toEqual(["task-a", "task-c", "task-b"]);
  });

  it("sorts by primary assignee and keeps unassigned rows at the end", () => {
    const tasks: Task[] = [
      createTask({ id: "task-1", startDate: "2026-03-03", order: 0 }),
      createTask({ id: "task-2", startDate: "2026-03-05", order: 1 }),
      createTask({ id: "task-3", startDate: "2026-03-03", order: 2 }),
      createTask({ id: "task-4", startDate: "2026-03-03", order: 3 }),
    ];
    const assignmentsByTaskId = buildAssignmentsByTaskMap([
      { taskId: "task-1", resourceId: "r2", units: 100, actualHours: 0 },
      { taskId: "task-1", resourceId: "r1", units: 50, actualHours: 0 },
      { taskId: "task-2", resourceId: "r1", units: 100, actualHours: 0 },
      { taskId: "task-4", resourceId: "r1", units: 100, actualHours: 0 },
    ]);
    const resourceSortKeyById = new Map([
      ["r1", "alpha"],
      ["r2", "zeta"],
    ]);

    const asc = buildTimelineTaskRows({
      tasks,
      groups: [createGroup("group-1", 0)],
      assignmentsByTaskId,
      selectedGroupIds: [],
      selectedResourceIds: [],
      includeUnassigned: false,
      showCompleted: true,
      sortMode: "assignee_asc",
      resourceSortKeyById,
    });
    expect(asc.map((row) => row.task.id)).toEqual(["task-4", "task-2", "task-1", "task-3"]);

    const desc = buildTimelineTaskRows({
      tasks,
      groups: [createGroup("group-1", 0)],
      assignmentsByTaskId,
      selectedGroupIds: [],
      selectedResourceIds: [],
      includeUnassigned: false,
      showCompleted: true,
      sortMode: "assignee_desc",
      resourceSortKeyById,
    });
    expect(desc.map((row) => row.task.id)).toEqual(["task-1", "task-4", "task-2", "task-3"]);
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
      groups: [createGroup("group-1", 0)],
      assignmentsByTaskId,
      selectedGroupIds: [],
      selectedResourceIds: ["r1"],
      includeUnassigned: false,
      showCompleted: true,
      sortMode: "gantt",
    });
    expect(onlyR1.map((row) => row.task.id)).toEqual(["task-r1"]);

    const onlyUnassigned = buildTimelineTaskRows({
      tasks,
      groups: [createGroup("group-1", 0)],
      assignmentsByTaskId,
      selectedGroupIds: [],
      selectedResourceIds: [],
      includeUnassigned: true,
      showCompleted: true,
      sortMode: "gantt",
    });
    expect(onlyUnassigned.map((row) => row.task.id)).toEqual(["task-empty"]);

    const mixed = buildTimelineTaskRows({
      tasks,
      groups: [createGroup("group-1", 0)],
      assignmentsByTaskId,
      selectedGroupIds: [],
      selectedResourceIds: ["r2"],
      includeUnassigned: true,
      showCompleted: true,
      sortMode: "gantt",
    });
    expect(mixed.map((row) => row.task.id)).toEqual(["task-r2", "task-empty"]);
  });

  it("filters by selected groups before sorting", () => {
    const tasks: Task[] = [
      createTask({ id: "task-g1", startDate: "2026-03-03", order: 0, groupId: "group-1" }),
      createTask({ id: "task-g2", startDate: "2026-03-02", order: 1, groupId: "group-2" }),
    ];

    const rows = buildTimelineTaskRows({
      tasks,
      groups: [createGroup("group-1", 0), createGroup("group-2", 1)],
      assignmentsByTaskId: buildAssignmentsByTaskMap([]),
      selectedGroupIds: ["group-2"],
      selectedResourceIds: [],
      includeUnassigned: false,
      showCompleted: true,
      sortMode: "gantt",
    });

    expect(rows.map((row) => row.task.id)).toEqual(["task-g2"]);
  });

  it("hides completed tasks when showCompleted is disabled", () => {
    const tasks: Task[] = [
      createTask({ id: "task-open", startDate: "2026-03-03", order: 0 }),
      createTask({ id: "task-done", startDate: "2026-03-02", order: 1, status: "done" }),
    ];

    const rows = buildTimelineTaskRows({
      tasks,
      groups: [createGroup("group-1", 0)],
      assignmentsByTaskId: buildAssignmentsByTaskMap([]),
      selectedGroupIds: [],
      selectedResourceIds: [],
      includeUnassigned: false,
      showCompleted: false,
      sortMode: "gantt",
    });

    expect(rows.map((row) => row.task.id)).toEqual(["task-open"]);
  });

  it("applies group, completed and resource filters together", () => {
    const tasks: Task[] = [
      createTask({ id: "task-g1-r1-done", startDate: "2026-03-03", order: 0, groupId: "group-1", status: "done" }),
      createTask({ id: "task-g1-r1", startDate: "2026-03-02", order: 1, groupId: "group-1" }),
      createTask({ id: "task-g2-r1", startDate: "2026-03-01", order: 2, groupId: "group-2" }),
    ];
    const assignmentsByTaskId = buildAssignmentsByTaskMap([
      { taskId: "task-g1-r1-done", resourceId: "r1", units: 100, actualHours: 0 },
      { taskId: "task-g1-r1", resourceId: "r1", units: 100, actualHours: 0 },
      { taskId: "task-g2-r1", resourceId: "r1", units: 100, actualHours: 0 },
    ]);

    const rows = buildTimelineTaskRows({
      tasks,
      groups: [createGroup("group-1", 0), createGroup("group-2", 1)],
      assignmentsByTaskId,
      selectedGroupIds: ["group-1"],
      selectedResourceIds: ["r1"],
      includeUnassigned: false,
      showCompleted: false,
      sortMode: "gantt",
    });

    expect(rows.map((row) => row.task.id)).toEqual(["task-g1-r1"]);
  });

  it("uses the shared schedule rebuilt from appended segments in timeline rows", () => {
    const appendedSegments = appendTaskSegment({
      taskId: "task-shared",
      segments: [createSegment("seg-1", "2026-03-06", 1)],
      manualWorkingDates: [],
      createSegmentUid: () => "seg-2",
    });
    const schedule = buildTaskScheduleFromSegments(appendedSegments, []);
    const tasks: Task[] = [
      {
        ...createTask({ id: "task-shared", startDate: "2026-03-06", order: 0 }),
        startDate: schedule.startDate,
        duration: schedule.duration,
        breakDates: schedule.breakDates,
        manualWorkingDates: schedule.manualWorkingDates,
        segments: schedule.segments,
      },
    ];

    const rows = buildTimelineTaskRows({
      tasks,
      groups: [createGroup("group-1", 0)],
      assignmentsByTaskId: buildAssignmentsByTaskMap([]),
      selectedGroupIds: [],
      selectedResourceIds: [],
      includeUnassigned: false,
      showCompleted: true,
      sortMode: "gantt",
    });

    expect(rows).toHaveLength(1);
    expect(dateKey(rows[0].effectiveStartDate)).toBe("2026-03-06");
    expect(dateKey(rows[0].effectiveFinishDate)).toBe("2026-03-09");
  });
});
