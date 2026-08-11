import { describe, expect, it } from "vitest";

import {
  createCustomPeriodPlanningRange,
  createPeriodPlanningBudgetRows,
  createPeriodPlanningRangeFromReportingPeriod,
  resolvePeriodPlanningReportingPeriods,
  updatePeriodPlanningBudgetRow,
} from "@/lib/period-planning/budgetBreakdown";
import { getReportingPeriodsForYear } from "@/lib/reportingCalendar";
import type { ProjectSnapshot, ReportingPeriod, Task } from "@/lib/types";

const period = (
  id: string,
  kind: ReportingPeriod["kind"],
  label: string,
  start: string,
  end: string,
  order: number,
  parentId: string | null = null,
): ReportingPeriod => ({
  id,
  kind,
  label,
  startDate: new Date(`${start}T00:00:00.000Z`),
  endDate: new Date(`${end}T00:00:00.000Z`),
  order,
  parentId,
});

const reportingPeriods: ReportingPeriod[] = [
  period("quarter-1", "quarter", "Q1", "2026-01-01", "2026-03-31", 1),
  period("cycle-1", "cycle", "Cycle 1", "2026-01-01", "2026-01-28", 1, "quarter-1"),
  period("cycle-2", "cycle", "Cycle 2", "2026-01-29", "2026-02-25", 2, "quarter-1"),
  period("week-1", "week", "Week 1", "2026-01-01", "2026-01-07", 1, "cycle-1"),
  period("week-2", "week", "Week 2", "2026-01-08", "2026-01-14", 2, "cycle-1"),
];

const task = (id: string, dateKey: string, plannedHours: number): Task => ({
  id,
  name: id,
  startDate: new Date(`${dateKey}T00:00:00.000Z`),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 1,
  taskTypeId: null,
  work: plannedHours,
  assignedResources: ["res-1"],
  progress: 0,
  plannedDailyHours: {
    [dateKey]: plannedHours,
  },
});

const plannedBudgetSnapshot = (): ProjectSnapshot => ({
  tasksData: [
    task("task-week-1", "2026-01-01", 2),
    task("task-week-2", "2026-01-08", 3),
    task("task-cycle-2", "2026-01-29", 7),
  ],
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
  serviceExpenses: [
    {
      id: "service-week-2",
      name: "Service",
      date: new Date("2026-01-08T00:00:00.000Z"),
      amount: 50,
      kind: "plan",
    },
  ],
  assignments: [
    { taskId: "task-week-1", resourceId: "res-1", units: 100, actualHours: 0 },
    { taskId: "task-week-2", resourceId: "res-1", units: 100, actualHours: 0 },
    { taskId: "task-cycle-2", resourceId: "res-1", units: 100, actualHours: 0 },
  ],
  resourceCalendars: [],
  reportingPeriods,
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: new Date("2026-01-01T00:00:00.000Z"),
  projectName: "Project",
});

describe("period planning budget breakdown", () => {
  it("creates one budget row for week", () => {
    const rows = createPeriodPlanningBudgetRows({
      kind: "week",
      selectedPeriod: reportingPeriods[3],
      reportingPeriods,
      totalBudget: 1200,
    });

    expect(rows).toEqual([
      {
        id: "week-1",
        label: "Week 1",
        startDate: "2026-01-01",
        endDate: "2026-01-07",
        budget: 1200,
      },
    ]);
  });

  it("creates week rows for cycle without synthetic periods", () => {
    const rows = createPeriodPlanningBudgetRows({
      kind: "cycle",
      selectedPeriod: reportingPeriods[1],
      reportingPeriods,
      totalBudget: 1000,
    });

    expect(rows.map((row) => row.id)).toEqual(["week-1", "week-2"]);
    expect(rows.map((row) => row.budget)).toEqual([500, 500]);
  });

  it("expands a canonical cycle into all four weeks even when the project range is shorter", () => {
    const canonicalPeriods = getReportingPeriodsForYear("2026-04-01");
    const cycle = canonicalPeriods.find(item => item.id === "reporting-cycle-2026-08-19")!;
    const rows = createPeriodPlanningBudgetRows({
      kind: "cycle",
      selectedPeriod: cycle,
      reportingPeriods: [cycle],
      totalBudget: 1000,
    });

    expect(rows.map(row => [row.startDate, row.endDate])).toEqual([
      ["2026-08-19", "2026-08-25"],
      ["2026-08-26", "2026-09-01"],
      ["2026-09-02", "2026-09-08"],
      ["2026-09-09", "2026-09-15"],
    ]);
    expect(rows.map(row => row.budget)).toEqual([250, 250, 250, 250]);
  });

  it("expands canonical quarters according to the 4/3/3/3 cycle structure", () => {
    const canonicalPeriods = getReportingPeriodsForYear("2026-04-01");
    const q1 = canonicalPeriods.find(item => item.id === "reporting-quarter-2026-04-01")!;
    const q2 = canonicalPeriods.find(item => item.id === "reporting-quarter-2026-07-22")!;

    const q1Rows = createPeriodPlanningBudgetRows({
      kind: "quarter",
      selectedPeriod: q1,
      reportingPeriods: [q1],
      totalBudget: 400,
    });
    const q2Rows = createPeriodPlanningBudgetRows({
      kind: "quarter",
      selectedPeriod: q2,
      reportingPeriods: [q2],
      totalBudget: 300,
    });

    expect(q1Rows).toHaveLength(4);
    expect(q2Rows).toHaveLength(3);
  });

  it("seeds cycle budget rows from current planned weekly budget", () => {
    const rows = createPeriodPlanningBudgetRows({
      kind: "cycle",
      selectedPeriod: reportingPeriods[1],
      reportingPeriods,
      totalBudget: 0,
      budgetSource: "planned",
      snapshot: plannedBudgetSnapshot(),
    });

    expect(rows.map((row) => row.id)).toEqual(["week-1", "week-2"]);
    expect(rows.map((row) => row.budget)).toEqual([200, 350]);
  });

  it("creates cycle rows for quarter", () => {
    const rows = createPeriodPlanningBudgetRows({
      kind: "quarter",
      selectedPeriod: reportingPeriods[0],
      reportingPeriods,
      totalBudget: 1000.01,
    });

    expect(rows.map((row) => row.id)).toEqual(["cycle-1", "cycle-2"]);
    expect(rows.map((row) => row.budget)).toEqual([500.01, 500]);
  });

  it("seeds quarter budget rows from current planned cycle budget", () => {
    const rows = createPeriodPlanningBudgetRows({
      kind: "quarter",
      selectedPeriod: reportingPeriods[0],
      reportingPeriods,
      totalBudget: 0,
      budgetSource: "planned",
      snapshot: plannedBudgetSnapshot(),
    });

    expect(rows.map((row) => row.id)).toEqual(["cycle-1", "cycle-2"]);
    expect(rows.map((row) => row.budget)).toEqual([550, 700]);
  });

  it("returns empty state when reporting periods are absent for selected kind", () => {
    const state = resolvePeriodPlanningReportingPeriods({
      kind: "quarter",
      reportingPeriods: reportingPeriods.filter((item) => item.kind !== "quarter"),
      selectedPeriodId: "missing",
    });

    expect(state.availablePeriods).toEqual([]);
    expect(state.selectedPeriodId).toBe("");
    expect(state.emptyStateReason).toContain("Настройте отчетные периоды");
  });

  it("keeps custom range available and defaults start date to injected today", () => {
    const range = createCustomPeriodPlanningRange({
      clock: () => new Date("2026-05-17T21:00:00.000Z"),
    });
    const rows = createPeriodPlanningBudgetRows({
      kind: "custom",
      reportingPeriods: [],
      totalBudget: 350,
      customRange: range,
    });

    expect(range.startDate).toBe("2026-05-18");
    expect(rows).toEqual([
      {
        id: "custom",
        label: "Произвольный диапазон",
        startDate: "2026-05-18",
        endDate: "2026-05-18",
        budget: 350,
      },
    ]);
  });

  it("manual sub-period budget edits recalculate parent total", () => {
    const rows = createPeriodPlanningBudgetRows({
      kind: "cycle",
      selectedPeriod: reportingPeriods[1],
      reportingPeriods,
      totalBudget: 1000,
    });

    const updated = updatePeriodPlanningBudgetRow(rows, "week-2", 777.77);

    expect(updated.rows.map((row) => row.budget)).toEqual([500, 777.77]);
    expect(updated.totalBudget).toBe(1277.77);
  });

  it("builds ranges only from reporting periods", () => {
    const range = createPeriodPlanningRangeFromReportingPeriod("cycle", reportingPeriods[1]);

    expect(range).toEqual({
      kind: "cycle",
      id: "cycle-1",
      label: "Cycle 1",
      startDate: "2026-01-01",
      endDate: "2026-01-28",
    });
  });
});
