import { describe, expect, it } from "vitest";
import type {
  Group,
  ProjectSnapshot,
  ReportingPeriod,
  Resource,
  ResourceCalendar,
  Task,
  TaskAssignment,
} from "@/lib/types";
import { buildPlanFactByPeriods, reconcilePlanVsFact, type PlanFactDimension } from "@/lib/reconciliation";

const groups: Group[] = [
  { id: "group-a", name: "Группа A", color: "#111111", isCollapsed: false, order: 1 },
  { id: "group-b", name: "Группа B", color: "#222222", isCollapsed: false, order: 2 },
];

const resources: Resource[] = [
  {
    id: "res-1",
    firstName: "Анна",
    lastName: "Иванова",
    nickname: "ann",
    roleId: null,
    color: "#111111",
    maxUnits: 40,
    hourlyRate: 100,
    isActive: true,
  },
  {
    id: "res-2",
    firstName: "Борис",
    lastName: "Петров",
    nickname: "bor",
    roleId: null,
    color: "#222222",
    maxUnits: 40,
    hourlyRate: 200,
    isActive: true,
  },
];

const reportingPeriods: ReportingPeriod[] = [
  {
    id: "week-2",
    kind: "week",
    label: "Неделя 2",
    startDate: new Date(2025, 3, 8),
    endDate: new Date(2025, 3, 14),
    order: 2,
    parentId: "cycle-1",
  },
  {
    id: "week-1",
    kind: "week",
    label: "Неделя 1",
    startDate: new Date(2025, 3, 1),
    endDate: new Date(2025, 3, 7),
    order: 1,
    parentId: "cycle-1",
  },
];

const tasks: Task[] = [
  {
    id: "epic-alpha",
    name: "Эпик Alpha",
    startDate: new Date(2025, 3, 1),
    duration: 10,
    dependencies: [],
    status: "todo",
    groupId: "group-a",
    parentId: null,
    isParent: true,
    isCollapsed: false,
    level: 0,
    order: 0,
    progress: 0,
    breakDates: [],
    manualWorkingDates: [],
  },
  {
    id: "task-a",
    name: "Задача A",
    startDate: new Date(2025, 3, 1),
    duration: 1,
    dependencies: [],
    status: "todo",
    groupId: "group-a",
    parentId: "epic-alpha",
    isParent: false,
    isCollapsed: false,
    level: 1,
    order: 1,
    progress: 0,
    work: 4,
    plannedDailyHours: { "2025-04-01": 4 },
    breakDates: [],
    manualWorkingDates: [],
  },
  {
    id: "task-b",
    name: "Задача B",
    startDate: new Date(2025, 3, 8),
    duration: 1,
    dependencies: [],
    status: "todo",
    groupId: "group-a",
    parentId: "epic-alpha",
    isParent: false,
    isCollapsed: false,
    level: 1,
    order: 2,
    progress: 0,
    work: 3,
    plannedDailyHours: { "2025-04-08": 3 },
    breakDates: [],
    manualWorkingDates: [],
  },
  {
    id: "task-c",
    name: "Задача C",
    startDate: new Date(2025, 3, 8),
    duration: 1,
    dependencies: [],
    status: "todo",
    groupId: "group-b",
    parentId: null,
    isParent: false,
    isCollapsed: false,
    level: 0,
    order: 3,
    progress: 0,
    work: 1,
    plannedDailyHours: { "2025-04-08": 1 },
    breakDates: [],
    manualWorkingDates: [],
  },
];

const baselineAssignments: TaskAssignment[] = [
  {
    taskId: "task-a",
    resourceId: "res-1",
    units: 100,
    actualHours: 4,
    actualDaily: {
      "2025-04-01": 4,
    },
  },
  {
    taskId: "task-b",
    resourceId: "res-2",
    units: 100,
    actualHours: 3,
    actualDaily: {
      "2025-04-08": 3,
    },
  },
  {
    taskId: "task-c",
    resourceId: "res-1",
    units: 100,
    actualHours: 1,
    actualDaily: {
      "2025-04-08": 1,
    },
  },
];

const currentAssignments: TaskAssignment[] = [
  {
    taskId: "task-a",
    resourceId: "res-1",
    units: 100,
    actualHours: 5,
    actualDaily: {
      "2025-04-01": 5,
    },
  },
  {
    taskId: "task-b",
    resourceId: "res-2",
    units: 100,
    actualHours: 2,
    actualDaily: {
      "2025-04-08": 2,
    },
  },
  {
    taskId: "task-c",
    resourceId: "res-1",
    units: 100,
    actualHours: 1,
    actualDaily: {
      "2025-04-08": 1,
    },
  },
];

const createSnapshot = (assignments: TaskAssignment[]): ProjectSnapshot => ({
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
  serviceExpenses: [],
  assignments,
  resourceCalendars: [] as ResourceCalendar[],
  reportingPeriods,
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: new Date(2025, 3, 1),
  projectName: "Plan Fact Test",
});

describe("buildPlanFactByPeriods", () => {
  const baseline = createSnapshot(baselineAssignments);
  const current = createSnapshot(currentAssignments);

  it("sorts periods by order and inserts total rows before detail rows", () => {
    const rows = buildPlanFactByPeriods({
      baseline,
      current,
      periods: reportingPeriods,
      dimension: "epic",
    });

    expect(rows.map(row => `${row.periodId}:${row.entityLabel}`)).toEqual([
      "week-1:Итого по периоду",
      "week-1:Эпик Alpha",
      "week-2:Итого по периоду",
      "week-2:Задача C",
      "week-2:Эпик Alpha",
    ]);

    const week1Total = rows[0];
    expect(week1Total.isPeriodTotal).toBe(true);
    expect(week1Total.periodOrder).toBe(1);
    expect(week1Total.plannedHours).toBe(4);
    expect(week1Total.actualHours).toBe(5);
    expect(week1Total.plannedProgressPercent).toBe(50);
    expect(week1Total.actualProgressPercent).toBe(62.5);

    const week2Total = rows[2];
    expect(week2Total.plannedCost).toBe(700);
    expect(week2Total.actualCost).toBe(500);
    expect(week2Total.deltaCost).toBe(-200);
    expect(week2Total.plannedProgressPercent).toBe(100);
    expect(week2Total.actualProgressPercent).toBe(100);

    const epicWeek1 = rows[1];
    expect(epicWeek1.entityId).toBe("epic-alpha");
    expect(epicWeek1.plannedProgressPercent).toBeCloseTo(57.14, 2);
    expect(epicWeek1.actualProgressPercent).toBeCloseTo(71.43, 2);
  });

  it("builds stable labels for all supported dimensions", () => {
    const expectedLabels: Record<PlanFactDimension, string[]> = {
      resource: ["Анна Иванова", "Борис Петров"],
      group: ["Группа A", "Группа B"],
      epic: ["Задача C", "Эпик Alpha"],
      task: ["Задача A", "Задача B", "Задача C"],
    };

    (["resource", "group", "epic", "task"] as PlanFactDimension[]).forEach(dimension => {
      const rows = buildPlanFactByPeriods({
        baseline,
        current,
        periods: reportingPeriods,
        dimension,
      });

      const detailLabels = Array.from(new Set(rows.filter(row => !row.isPeriodTotal).map(row => row.entityLabel))).sort(
        (left, right) => left.localeCompare(right, "ru", { sensitivity: "base" })
      );

      expect(detailLabels).toEqual(expectedLabels[dimension]);
      expect(rows.some(row => row.isPeriodTotal)).toBe(true);
    });
  });

  it("keeps plan totals independent from baseline actual facts", () => {
    const changedBaseline = createSnapshot(
      baselineAssignments.map(assignment => ({
        ...assignment,
        actualHours: 999,
        actualDaily: { "2025-04-14": 999 },
      }))
    );

    const originalRows = buildPlanFactByPeriods({
      baseline,
      current,
      periods: reportingPeriods,
      dimension: "resource",
    });
    const changedRows = buildPlanFactByPeriods({
      baseline: changedBaseline,
      current,
      periods: reportingPeriods,
      dimension: "resource",
    });

    expect(changedRows.map(row => row.plannedHours)).toEqual(originalRows.map(row => row.plannedHours));
    expect(changedRows.map(row => row.plannedCost)).toEqual(originalRows.map(row => row.plannedCost));
  });

  it("does not assign undated aggregate actual hours to a reporting period", () => {
    const currentWithUndatedActuals = createSnapshot(
      currentAssignments.map(assignment => ({
        ...assignment,
        actualHours: 999,
        actualDaily: undefined,
      }))
    );

    const rows = buildPlanFactByPeriods({
      baseline,
      current: currentWithUndatedActuals,
      periods: reportingPeriods,
      dimension: "resource",
    });

    expect(rows.filter(row => row.isPeriodTotal).map(row => row.actualHours)).toEqual([0, 0]);
  });

  it("includes the final reporting day for canonical UTC+3 period boundaries", () => {
    const period: ReportingPeriod = {
      id: "reporting-week-2025-04-01",
      kind: "week",
      label: "ОГ 25/26 · 1.1.1",
      startDate: new Date("2025-03-31T21:00:00.000Z"),
      endDate: new Date("2025-04-06T21:00:00.000Z"),
      order: 1,
      parentId: "reporting-cycle-2025-04-01",
    };
    const boundaryTask = {
      ...tasks.find(task => task.id === "task-a")!,
      startDate: new Date("2025-04-06T21:00:00.000Z"),
      manualWorkingDates: ["2025-04-06"],
      plannedDailyHours: { "2025-04-07": 4 },
    };
    const boundaryAssignment: TaskAssignment = {
      ...baselineAssignments[0],
      actualHours: 5,
      actualDaily: { "2025-04-07": 5 },
    };
    const baselineAtBoundary = {
      ...createSnapshot([boundaryAssignment]),
      tasksData: [boundaryTask],
    };
    const currentAtBoundary = {
      ...baselineAtBoundary,
      assignments: [boundaryAssignment],
    };

    const rows = buildPlanFactByPeriods({
      baseline: baselineAtBoundary,
      current: currentAtBoundary,
      periods: [period],
      dimension: "resource",
    });

    expect(rows.find(row => row.isPeriodTotal)?.plannedHours).toBe(4);
    expect(rows.find(row => row.isPeriodTotal)?.actualHours).toBe(5);
  });
});

describe("reconcilePlanVsFact", () => {
  it("applies the selected interval to plan and actual service expenses", () => {
    const baseline = {
      ...createSnapshot(baselineAssignments),
      serviceExpenses: [
        { id: "plan-in", name: "Plan in", date: new Date(2025, 3, 2), amount: 100, kind: "plan" as const },
        { id: "plan-out", name: "Plan out", date: new Date(2025, 3, 9), amount: 500, kind: "plan" as const },
      ],
    };
    const current = {
      ...createSnapshot(currentAssignments),
      serviceExpenses: [
        { id: "actual-in", name: "Actual in", date: new Date(2025, 3, 3), amount: 60, kind: "actual" as const },
        { id: "actual-out", name: "Actual out", date: new Date(2025, 3, 10), amount: 700, kind: "actual" as const },
      ],
    };

    const result = reconcilePlanVsFact({
      baseline,
      current,
      intervalStart: new Date(2025, 3, 1),
      intervalEnd: new Date(2025, 3, 7),
    });

    expect(result.totals.plannedServiceCost).toBe(100);
    expect(result.totals.actualServiceCost).toBe(60);
    expect(result.totals.varianceServiceCost).toBe(-40);
  });
});
