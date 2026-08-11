import { describe, expect, it } from "vitest";

import {
  buildKeyMetricsCoverage,
  buildKeyMetricsPeriodRows,
  resolveKeyMetricsReportingRange,
} from "@/lib/analytics/keyMetrics";
import type { Group, ProjectSnapshot, ReportingPeriod, Resource, Task, TaskAssignment } from "@/lib/types";

const groups: Group[] = [
  { id: "group-a", name: "Группа A", color: "#111111", isCollapsed: false, order: 0 },
];

const resources: Resource[] = [
  {
    id: "resource-1",
    firstName: "Анна",
    lastName: "Иванова",
    nickname: "ann",
    roleId: null,
    color: "#111111",
    maxUnits: 40,
    hourlyRate: 11.5,
    isActive: true,
  },
];

const reportingPeriods: ReportingPeriod[] = [
  {
    id: "cycle-2",
    kind: "cycle",
    label: "Цикл 2",
    startDate: new Date(2026, 3, 29),
    endDate: new Date(2026, 4, 26),
    order: 2,
    parentId: "quarter-1",
  },
  {
    id: "cycle-1",
    kind: "cycle",
    label: "Цикл 1",
    startDate: new Date(2026, 3, 1),
    endDate: new Date(2026, 3, 28),
    order: 1,
    parentId: "quarter-1",
  },
  {
    id: "quarter-1",
    kind: "quarter",
    label: "Квартал 1",
    startDate: new Date(2026, 3, 1),
    endDate: new Date(2026, 5, 23),
    order: 1,
  },
];

const task = (id: string, startDate: Date, plannedDailyHours: Record<string, number>): Task => ({
  id,
  name: id,
  startDate,
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group-a",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  taskTypeId: null,
  work: Object.values(plannedDailyHours).reduce((sum, hours) => sum + hours, 0),
  assignedResources: ["resource-1"],
  progress: 0,
  actualStart: null,
  actualFinish: null,
  breakDates: [],
  manualWorkingDates: [],
  plannedDailyHours,
});

const tasks: Task[] = [
  task("task-1", new Date(2026, 3, 1), { "2026-04-01": 400 }),
  task("task-2", new Date(2026, 3, 29), { "2026-04-29": 600 }),
];

const assignments: TaskAssignment[] = [
  { taskId: "task-1", resourceId: "resource-1", units: 100, actualHours: 0 },
  { taskId: "task-2", resourceId: "resource-1", units: 100, actualHours: 0 },
];

const snapshot: ProjectSnapshot = {
  tasksData: tasks,
  groups,
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources,
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [
    { id: "svc-1", name: "Сервис", date: new Date(2026, 3, 10), amount: 9252, kind: "plan" },
    { id: "svc-actual-1", name: "Сервис факт", date: new Date(2026, 3, 10), amount: 500, kind: "actual" },
  ],
  assignments: [
    { ...assignments[0], actualDaily: { "2026-04-01": 200 }, actualHours: 200 },
    assignments[1],
  ],
  resourceCalendars: [],
  reportingPeriods,
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: new Date(2026, 3, 1),
  projectName: "Test",
};

describe("buildKeyMetricsPeriodRows", () => {
  it("returns ordered rows with progress dynamics and key financial metrics", () => {
    const rows = buildKeyMetricsPeriodRows({
      snapshot,
      baseline: snapshot,
      periods: reportingPeriods,
      kind: "cycle",
    });

    expect(rows.map((row) => row.periodId)).toEqual(["cycle-1", "cycle-2"]);
    expect(rows[0]).toMatchObject({
      periodLabel: "Цикл 1",
      plannedProgressDelta: 40,
      plannedProgressStart: 0,
      plannedProgressEnd: 40,
      actualProgressDelta: null,
      actualProgressStart: null,
      actualProgressEnd: null,
      plannedHours: 400,
      actualHours: 200,
      plannedLaborCost: 4600,
      actualLaborCost: 2300,
      plannedCost: 13852,
      actualCost: 2800,
      plannedCostPer1Percent: 346.3,
      actualCostPer1Percent: null,
      plannedAverageRate: 11.5,
      actualAverageRate: 11.5,
    });
    expect(rows[1]).toMatchObject({
      plannedProgressDelta: 60,
      plannedProgressStart: 40,
      plannedProgressEnd: 100,
      actualProgressDelta: null,
      plannedHours: 600,
      actualHours: null,
      plannedCost: 6900,
      actualCost: null,
      plannedAverageRate: 11.5,
      actualAverageRate: null,
    });
  });

  it("does not substitute the current snapshot when an approved baseline is absent", () => {
    expect(buildKeyMetricsPeriodRows({
      snapshot,
      periods: reportingPeriods,
      kind: "cycle",
    })).toEqual([]);
  });

  it("reports uncovered leaf tasks instead of silently excluding them", () => {
    const incompleteSnapshot: ProjectSnapshot = {
      ...snapshot,
      tasksData: [
        ...snapshot.tasksData,
        task("unassigned", new Date(2026, 3, 2), {}),
      ],
    };

    expect(buildKeyMetricsCoverage(incompleteSnapshot)).toMatchObject({
      completeness: "partial",
      totalLeafTasks: 3,
      includedLeafTasks: 2,
      uncoveredTaskIds: ["unassigned"],
      reasonCounts: {
        missingAssignment: 1,
        missingPlannedHours: 1,
        missingDate: 0,
      },
    });
  });

  it("derives its range only from project boundaries", () => {
    const range = resolveKeyMetricsReportingRange({
      projectStartDate: new Date("2026-04-01T00:00:00.000Z"),
      projectDeadline: new Date("2026-09-15T00:00:00.000Z"),
    });

    expect(range.startDate.toISOString()).toBe("2026-04-01T00:00:00.000Z");
    expect(range.endDate.toISOString()).toBe("2026-09-15T00:00:00.000Z");
  });
});
