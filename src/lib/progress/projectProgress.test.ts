import { describe, expect, it, vi } from "vitest";

import {
  buildEpicProgressRollup,
  buildGroupProgressRollup,
  buildProgressRollup,
  buildProjectProgressDelta,
  buildProjectProgressRollup,
  calculateCalendarElapsedPercent,
  createProjectProgressResolver,
} from "@/lib/progress/projectProgress";
import * as taskWorkHours from "@/lib/schedule/taskWorkHours";
import type { ProjectSnapshot, Task } from "@/lib/types";

const date = (value: string) => new Date(`${value}T00:00:00`);

const createTask = (params: {
  id: string;
  progress?: number;
  work?: number;
  groupId?: string;
  parentId?: string | null;
  isParent?: boolean;
  duration?: number;
}): Task => ({
  id: params.id,
  name: params.id,
  startDate: date("2026-03-01"),
  duration: params.duration ?? 1,
  dependencies: [],
  status: "todo",
  groupId: params.groupId ?? "group-a",
  parentId: params.parentId ?? null,
  isParent: params.isParent ?? false,
  isCollapsed: false,
  level: params.parentId ? 1 : 0,
  order: 0,
  work: params.work,
  progress: params.progress ?? 0,
});

const createSnapshot = (tasksData: Task[]): ProjectSnapshot => ({
  tasksData,
  groups: [
    { id: "group-a", name: "Курс A", color: "#111111", isCollapsed: false, order: 0 },
    { id: "group-b", name: "Курс B", color: "#222222", isCollapsed: false, order: 1 },
  ],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: date("2026-03-01"),
  projectName: "Test project",
});

describe("projectProgress", () => {
  it("matches independent rollups for nested, interleaved and missing groups/epics", () => {
    const snapshot = createSnapshot([
      createTask({ id: "epic", isParent: true }),
      createTask({ id: "nested", isParent: true, parentId: "epic" }),
      createTask({ id: "nested-leaf", parentId: "nested", work: 13.337, progress: 33.333 }),
      createTask({ id: "direct", parentId: "epic", groupId: "group-b", work: 7.777, progress: 99.96 }),
      createTask({ id: "unparented", work: 9.999, progress: 120 }),
      createTask({ id: "no-hours", parentId: "nested", work: 0, duration: 0 }),
    ]);
    const before = JSON.stringify(snapshot);
    const resolver = createProjectProgressResolver(snapshot);
    expect(resolver.project()).toEqual(buildProjectProgressRollup(snapshot));
    for (const id of ["group-a", "group-b", "missing"]) {
      expect(resolver.group(id)).toEqual(buildGroupProgressRollup(snapshot, id));
    }
    for (const id of ["epic", "nested", "missing"]) {
      expect(resolver.epic(id)).toEqual(buildEpicProgressRollup(snapshot, id));
    }
    expect(JSON.stringify(snapshot)).toBe(before);
  });

  it("indexes the hierarchy once and evaluates each leaf weight once across all rollups", () => {
    let parentReads = 0;
    const tasks = Array.from({ length: 100 }, (_, index) => [
      createTask({ id: `epic-${index}`, isParent: true }),
      createTask({ id: `leaf-${index}`, parentId: `epic-${index}`, work: index + 1 }),
    ]).flat().map(task => {
      const parentId = task.parentId;
      return Object.defineProperty(task, "parentId", { get: () => { parentReads += 1; return parentId; } });
    });
    const spy = vi.spyOn(taskWorkHours, "getTaskWorkHours");
    try {
      const resolver = createProjectProgressResolver(createSnapshot(tasks));
      expect(resolver.project().totalTaskCount).toBe(100);
      expect(resolver.group("group-a").totalTaskCount).toBe(100);
      for (let index = 0; index < 100; index += 1) {
        expect(resolver.epic(`epic-${index}`).plannedHours).toBe(index + 1);
      }
      expect(parentReads).toBeLessThanOrEqual(tasks.length * 2);
      expect(spy).toHaveBeenCalledTimes(100);
    } finally {
      spy.mockRestore();
    }
  });

  it("rebuilds snapshot-scoped weights for changed work, progress and hierarchy", () => {
    const task = createTask({ id: "leaf", work: 10, progress: 25, parentId: "a" });
    const first = createProjectProgressResolver(createSnapshot([task]));
    expect(first.epic("a").progressPercent).toBe(25);
    const next = createProjectProgressResolver(createSnapshot([
      { ...task, work: 20, progress: 50, parentId: "b", groupId: "group-b" },
    ]));
    expect(next.epic("a").totalTaskCount).toBe(0);
    expect(next.epic("b")).toMatchObject({ plannedHours: 20, progressPercent: 50 });
    expect(next.group("group-a").totalTaskCount).toBe(0);
    expect(next.group("group-b")).toEqual(next.project());
    expect(first.epic("a")).toMatchObject({ plannedHours: 10, progressPercent: 25 });
  });

  it("weights progress by planned hours and ignores tasks without planned hours", () => {
    const rollup = buildProgressRollup(
      [
        createTask({ id: "done-small", progress: 100, work: 10 }),
        createTask({ id: "half-big", progress: 50, work: 30 }),
        createTask({ id: "no-hours", progress: 100, work: 0 }),
      ],
      []
    );

    expect(rollup.progressPercent).toBe(62.5);
    expect(rollup.plannedHours).toBe(40);
    expect(rollup.completedTaskCount).toBe(1);
    expect(rollup.totalTaskCount).toBe(2);
    expect(rollup.hasPlannedHours).toBe(true);
  });

  it("builds group and epic rollups from leaf tasks only", () => {
    const epic = createTask({ id: "epic-a", isParent: true, work: 100, progress: 100 });
    const snapshot = createSnapshot([
      epic,
      createTask({ id: "child-a", parentId: epic.id, progress: 25, work: 20 }),
      createTask({ id: "child-b", parentId: epic.id, progress: 75, work: 20 }),
      createTask({ id: "other-group", groupId: "group-b", progress: 100, work: 100 }),
    ]);

    expect(buildEpicProgressRollup(snapshot, epic.id).progressPercent).toBe(50);
    expect(buildGroupProgressRollup(snapshot, "group-a").progressPercent).toBe(50);
    expect(buildGroupProgressRollup(snapshot, "group-b").progressPercent).toBe(100);
  });

  it("returns zero progress when all leaf tasks have no planned hours", () => {
    const rollup = buildProgressRollup([createTask({ id: "no-hours", progress: 100, work: 0 })], []);

    expect(rollup).toMatchObject({
      progressPercent: 0,
      plannedHours: 0,
      completedTaskCount: 0,
      totalTaskCount: 0,
      hasPlannedHours: false,
    });
  });

  it("clamps elapsed calendar percent by today/start/deadline", () => {
    const startDate = date("2026-03-01");
    const deadlineDate = date("2026-03-11");

    expect(calculateCalendarElapsedPercent({ startDate, deadlineDate, today: date("2026-02-20") })).toBe(0);
    expect(calculateCalendarElapsedPercent({ startDate, deadlineDate, today: date("2026-03-06") })).toBe(50);
    expect(calculateCalendarElapsedPercent({ startDate, deadlineDate, today: date("2026-03-20") })).toBe(100);
    expect(calculateCalendarElapsedPercent({ startDate, deadlineDate: null, today: date("2026-03-06") })).toBeNull();
  });

  it("compares work progress with elapsed project time", () => {
    expect(buildProjectProgressDelta(30, 35)).toEqual({
      workProgressPercent: 30,
      elapsedPercent: 35,
      deltaPercent: -5,
      status: "behind",
    });
    expect(buildProjectProgressDelta(40, 35).status).toBe("ahead");
    expect(buildProjectProgressDelta(40, null).status).toBe("unknown");
  });
});
