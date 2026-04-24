import { describe, expect, it } from "vitest";

import {
  buildEpicProgressRollup,
  buildGroupProgressRollup,
  buildProgressRollup,
  buildProjectProgressDelta,
  calculateCalendarElapsedPercent,
} from "@/lib/progress/projectProgress";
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
