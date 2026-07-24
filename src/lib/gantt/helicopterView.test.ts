import { describe, expect, it } from "vitest";

import { buildTimelineHelicopterRows } from "@/lib/gantt/helicopterView";
import type { Group, Task } from "@/lib/types";

const date = (value: string) => new Date(`${value}T00:00:00`);

const createGroup = (id: string, order: number, color = "#FFD200"): Group => ({
  id,
  name: `Group ${id}`,
  color,
  isCollapsed: false,
  order,
});

const createTask = (params: {
  id: string;
  groupId: string;
  order: number;
  startDate: string;
  duration: number;
  parentId?: string | null;
  isParent?: boolean;
  progress?: number;
  work?: number;
  isMilestone?: boolean;
  name?: string;
}): Task => ({
  id: params.id,
  name: params.name ?? params.id,
  startDate: date(params.startDate),
  duration: params.duration,
  dependencies: [],
  status: "todo",
  groupId: params.groupId,
  parentId: params.parentId ?? null,
  isParent: params.isParent ?? false,
  isMilestone: params.isMilestone,
  isCollapsed: false,
  level: params.parentId ? 1 : 0,
  order: params.order,
  progress: params.progress ?? 0,
  work: params.work,
});

describe("gantt/helicopterView", () => {
  it("builds group and epic summary rows in structural order", () => {
    const groups = [createGroup("g-2", 1), createGroup("g-1", 0)];
    const tasks: Task[] = [
      createTask({ id: "epic-1", name: "Epic 1", groupId: "g-1", order: 0, startDate: "2026-03-01", duration: 3, isParent: true }),
      createTask({ id: "task-1", groupId: "g-1", order: 1, startDate: "2026-03-01", duration: 2, parentId: "epic-1", progress: 50, work: 10 }),
      createTask({ id: "task-2", groupId: "g-1", order: 2, startDate: "2026-03-05", duration: 1, parentId: "epic-1", progress: 100, work: 30 }),
      createTask({ id: "root-1", groupId: "g-2", order: 0, startDate: "2026-03-10", duration: 2, progress: 25, work: 10 }),
    ];

    const rows = buildTimelineHelicopterRows({ tasks, groups, workNorms: [] });

    expect(rows.map((row) => `${row.kind}:${row.label}`)).toEqual([
      "group:Group g-1",
      "epic:Epic 1",
      "group:Group g-2",
    ]);
    expect(rows[0]).toMatchObject({
      kind: "group",
      isCollapsed: false,
      leafTaskCount: 2,
      epicCount: 1,
      progress: 88,
    });
    expect(rows[1]).toMatchObject({
      kind: "epic",
      leafTaskCount: 2,
      progress: 88,
    });
  });

  it("counts milestones and builds row-level milestone title", () => {
    const groups = [createGroup("g-1", 0)];
    const tasks: Task[] = [
      createTask({ id: "epic-1", name: "Epic 1", groupId: "g-1", order: 0, startDate: "2026-03-01", duration: 3, isParent: true }),
      createTask({ id: "m-1", name: "Milestone A", groupId: "g-1", order: 1, startDate: "2026-03-02", duration: 1, parentId: "epic-1", progress: 100, isMilestone: true }),
      createTask({ id: "m-2", name: "Milestone B", groupId: "g-1", order: 2, startDate: "2026-03-03", duration: 1, progress: 0, isMilestone: true }),
    ];

    const rows = buildTimelineHelicopterRows({ tasks, groups, workNorms: [] });
    const groupRow = rows.find((row) => row.kind === "group");
    const epicRow = rows.find((row) => row.kind === "epic");

    expect(groupRow?.milestoneCount).toBe(2);
    expect(groupRow?.milestoneTitle).toContain("Milestone A");
    expect(groupRow?.milestoneTitle).toContain("Milestone B");
    expect(epicRow?.milestoneCount).toBe(1);
    expect(epicRow?.milestoneTitle).toContain("Milestone A");
    expect(epicRow?.milestoneTitle).not.toContain("Milestone B");
  });

  it("keeps full-scope readiness when filters hide sibling leaf tasks", () => {
    const groups = [createGroup("g-1", 0)];
    const allTasks: Task[] = [
      createTask({ id: "epic-1", groupId: "g-1", order: 0, startDate: "2026-03-01", duration: 3, isParent: true }),
      createTask({ id: "visible", groupId: "g-1", order: 1, startDate: "2026-03-01", duration: 1, parentId: "epic-1", progress: 10, work: 10 }),
      createTask({ id: "hidden", groupId: "g-1", order: 2, startDate: "2026-03-02", duration: 1, parentId: "epic-1", progress: 90, work: 30 }),
    ];

    const rows = buildTimelineHelicopterRows({
      tasks: allTasks.filter((task) => task.id !== "hidden"),
      readinessTasks: allTasks,
      groups,
      workNorms: [],
    });

    expect(rows.find((row) => row.kind === "group")?.progress).toBe(70);
    expect(rows.find((row) => row.kind === "epic")?.progress).toBe(70);
    expect(rows.find((row) => row.kind === "group")?.leafTaskCount).toBe(1);
  });

  it("skips groups without visible leaf tasks but keeps groups with root-only leaf tasks", () => {
    const groups = [createGroup("empty", 0), createGroup("root", 1)];
    const tasks: Task[] = [
      createTask({ id: "empty-epic", groupId: "empty", order: 0, startDate: "2026-03-01", duration: 1, isParent: true }),
      createTask({ id: "root-task", groupId: "root", order: 0, startDate: "2026-03-05", duration: 2, progress: 30, work: 10 }),
    ];

    const rows = buildTimelineHelicopterRows({ tasks, groups, workNorms: [] });

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: "group",
      groupId: "root",
      isCollapsed: false,
      leafTaskCount: 1,
      epicCount: 0,
      progress: 30,
    });
  });

  it("keeps the group summary row but hides epic children when the group is collapsed", () => {
    const groups = [
      createGroup("g-1", 0),
      { ...createGroup("g-2", 1), isCollapsed: true },
    ];
    const tasks: Task[] = [
      createTask({
        id: "epic-1",
        name: "Epic 1",
        groupId: "g-1",
        order: 0,
        startDate: "2026-03-01",
        duration: 3,
        isParent: true,
      }),
      createTask({
        id: "task-1",
        groupId: "g-1",
        order: 1,
        startDate: "2026-03-01",
        duration: 2,
        parentId: "epic-1",
      }),
      createTask({
        id: "epic-2",
        name: "Epic 2",
        groupId: "g-2",
        order: 0,
        startDate: "2026-03-05",
        duration: 3,
        isParent: true,
      }),
      createTask({
        id: "task-2",
        groupId: "g-2",
        order: 1,
        startDate: "2026-03-05",
        duration: 2,
        parentId: "epic-2",
      }),
    ];

    const rows = buildTimelineHelicopterRows({ tasks, groups, workNorms: [] });

    expect(rows.map((row) => `${row.kind}:${row.label}`)).toEqual([
      "group:Group g-1",
      "epic:Epic 1",
      "group:Group g-2",
    ]);
    expect(rows[2]).toMatchObject({
      kind: "group",
      groupId: "g-2",
      isCollapsed: true,
      epicCount: 1,
      leafTaskCount: 1,
    });
  });
});
