import { describe, expect, it } from "vitest";

import { compareCurrentPlanToVersion } from "@/lib/period-planning/planVersionComparison";
import type { PeriodPlanVersion, ProjectSnapshot, Task } from "@/lib/types";

const task = (overrides: Partial<Task>): Task => ({
  id: "task-1",
  name: "Task 1",
  startDate: new Date("2026-05-18T00:00:00.000Z"),
  duration: 2,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 1,
  taskTypeId: null,
  work: 16,
  assignedResources: ["res-1"],
  progress: 0,
  plannedDailyHours: {
    "2026-05-18": 8,
    "2026-05-19": 8,
  },
  ...overrides,
});

const snapshot = (tasksData: Task[]): ProjectSnapshot => ({
  tasksData,
  groups: [{ id: "group-1", name: "Group", color: "#000", isCollapsed: false, order: 1 }],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [
    {
      id: "res-1",
      firstName: "Ivan",
      lastName: "Ivanov",
      roleId: null,
      color: "#000",
      maxUnits: 40,
      hourlyRate: 100,
      isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [{ taskId: "task-1", resourceId: "res-1", units: 100, actualHours: 0 }],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: new Date("2026-05-18T00:00:00.000Z"),
  projectName: "Project",
});

const version = (baseline: ProjectSnapshot): PeriodPlanVersion => ({
  id: "period-version-1",
  kind: "custom",
  rangeId: "custom",
  label: "Исходный план",
  status: "published",
  baselineId: "period-version-1",
  source: "manual_snapshot",
  startDate: new Date("2026-05-18T00:00:00.000Z"),
  endDate: new Date("2026-05-24T00:00:00.000Z"),
  createdAt: new Date("2026-05-18T10:00:00.000Z"),
  updatedAt: new Date("2026-05-18T10:00:00.000Z"),
  publishedAt: new Date("2026-05-18T10:00:00.000Z"),
  payload: {
    range: {
      id: "custom",
      kind: "custom",
      label: "Исходный план",
      startDate: new Date("2026-05-18T00:00:00.000Z"),
      endDate: new Date("2026-05-24T00:00:00.000Z"),
    },
    summary: {
      plannedHours: 16,
      plannedLaborCost: 1600,
      plannedServiceCost: 0,
      plannedCost: 1600,
      plannedProgressStart: null,
      plannedProgressEnd: null,
      plannedProgressDelta: null,
      plannedCostPer1Percent: null,
    },
    employeeRows: [],
    dateRows: [],
    groupRows: [],
    markdown: "",
    snapshot: baseline,
    versionKind: "manual",
  },
  markdown: "",
});

describe("compareCurrentPlanToVersion", () => {
  it("compares current task dates and budget against a selected period plan version", () => {
    const baseline = snapshot([task({})]);
    const current = snapshot([
      task({
        startDate: new Date("2026-05-20T00:00:00.000Z"),
        plannedDailyHours: {
          "2026-05-20": 8,
          "2026-05-21": 8,
        },
      }),
    ]);

    const comparison = compareCurrentPlanToVersion({
      baselineVersion: version(baseline),
      currentSnapshot: current,
    });

    expect(comparison).not.toBeNull();
    if (!comparison) return;
    expect(comparison).toMatchObject({
      baselineVersionId: "period-version-1",
      baselineLabel: "Исходный план",
      baselineDeadline: "2026-05-19",
      currentDeadline: "2026-05-21",
      deadlineDeltaDays: 2,
      changedTaskCount: 1,
      movedLaterCount: 1,
      movedEarlierCount: 0,
      unchangedCount: 0,
      baselinePlannedCost: 1600,
      currentPlannedCost: 1600,
      plannedCostDelta: 0,
    });
    expect(comparison.taskDeltas[0]).toMatchObject({
      taskId: "task-1",
      taskName: "Task 1",
      baselineStartDate: "2026-05-18",
      currentStartDate: "2026-05-20",
      startDeltaDays: 2,
      endDeltaDays: 2,
    });
  });
});
