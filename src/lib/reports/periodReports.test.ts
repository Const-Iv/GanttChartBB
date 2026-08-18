import { describe, expect, it } from "vitest";
import type { Group, ProjectSnapshot, ReportingPeriod, Resource, Task, TaskAssignment, TaskSegment } from "@/lib/types";
import {
  buildPeriodPlanFactReport,
  buildPeriodPlanFactSummaryIndex,
  buildPeriodPlanReport,
  buildPeriodReportMarkdown,
  calculateCostPer1Percent,
  parsePeriodReportDayValue,
  resolveReportRange,
} from "@/lib/reports/periodReports";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";

const groups: Group[] = [
  { id: "group-a", name: "Группа A", color: "#111111", isCollapsed: false, order: 0 },
  { id: "group-b", name: "Группа B", color: "#222222", isCollapsed: false, order: 1 },
];

const resources: Resource[] = [
  {
    id: "resource-1",
    firstName: "Анна",
    lastName: "Иванова",
    nickname: "ann",
    telegramTag: "ann_ivanova",
    roleId: null,
    color: "#111111",
    maxUnits: 40,
    hourlyRate: 100,
    isActive: true,
  },
  {
    id: "resource-2",
    firstName: "Борис",
    lastName: "Петров",
    nickname: "bor",
    telegramTag: "@boris_petrov",
    roleId: null,
    color: "#222222",
    maxUnits: 40,
    hourlyRate: 200,
    isActive: true,
  },
];

const createTask = (params: {
  id: string;
  name: string;
  groupId: string;
  startDate: Date;
  duration?: number;
  assignedResources?: string[];
  plannedDailyHours?: Record<string, number>;
  segments?: TaskSegment[];
  work?: number;
}): Task => ({
  id: params.id,
  name: params.name,
  startDate: params.startDate,
  duration: params.duration ?? 1,
  dependencies: [],
  status: "todo",
  groupId: params.groupId,
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  taskTypeId: null,
  workUnits: undefined,
  work: params.work,
  assignedResources: params.assignedResources ?? [],
  progress: 0,
  actualStart: null,
  actualFinish: null,
  breakDates: [],
  manualWorkingDates: [],
  plannedDailyHours: params.plannedDailyHours,
  segments: params.segments,
});

const reportingPeriods: ReportingPeriod[] = [
  {
    id: "week-1",
    kind: "week",
    label: "Неделя 1",
    startDate: parseProjectDateKey("2025-04-02"),
    endDate: parseProjectDateKey("2025-04-08"),
    order: 1,
    parentId: "cycle-1",
  },
  {
    id: "cycle-1",
    kind: "cycle",
    label: "Цикл 1",
    startDate: parseProjectDateKey("2025-04-02"),
    endDate: parseProjectDateKey("2025-04-29"),
    order: 1,
    parentId: "quarter-1",
  },
  {
    id: "quarter-1",
    kind: "quarter",
    label: "Квартал 1",
    startDate: parseProjectDateKey("2025-04-02"),
    endDate: parseProjectDateKey("2025-06-24"),
    order: 1,
    parentId: "year-1",
  },
];

const tasks: Task[] = [
  createTask({
    id: "task-1",
    name: "Задача A",
    groupId: "group-a",
    startDate: parseProjectDateKey("2025-04-02"),
    duration: 2,
    assignedResources: ["resource-1"],
    plannedDailyHours: {
      "2025-04-02": 4,
      "2025-04-03": 2,
    },
    work: 6,
  }),
  createTask({
    id: "task-2",
    name: "Задача B",
    groupId: "group-b",
    startDate: parseProjectDateKey("2025-04-05"),
    assignedResources: ["resource-2"],
    plannedDailyHours: {
      "2025-04-05": 3,
    },
    work: 3,
  }),
];

const baselineAssignments: TaskAssignment[] = [
  {
    taskId: "task-1",
    resourceId: "resource-1",
    units: 100,
    actualHours: 6,
    actualDaily: {
      "2025-04-02": 4,
      "2025-04-03": 2,
    },
  },
  {
    taskId: "task-2",
    resourceId: "resource-2",
    units: 100,
    actualHours: 3,
    actualDaily: {
      "2025-04-05": 3,
    },
  },
];

const currentAssignments: TaskAssignment[] = [
  {
    taskId: "task-1",
    resourceId: "resource-1",
    units: 100,
    actualHours: 6,
    actualDaily: {
      "2025-04-02": 5,
      "2025-04-03": 1,
    },
  },
  {
    taskId: "task-2",
    resourceId: "resource-2",
    units: 100,
    actualHours: 1,
    actualDaily: {
      "2025-04-05": 1,
    },
  },
];

const createSnapshot = (params: {
  assignments: TaskAssignment[];
  serviceExpenses: ProjectSnapshot["serviceExpenses"];
  tasksData?: Task[];
}): ProjectSnapshot => ({
  tasksData: params.tasksData ?? tasks,
  groups,
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources,
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: params.serviceExpenses,
  assignments: params.assignments,
  resourceCalendars: [],
  reportingPeriods,
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: parseProjectDateKey("2025-04-02"),
  projectName: "Test",
});

describe("resolveReportRange", () => {
  it("resolves day/week/cycle/quarter ranges", () => {
    const dayRange = resolveReportRange({
      kind: "day",
      reportingPeriods,
      dayDate: parseProjectDateKey("2025-04-02"),
    });
    const weekRange = resolveReportRange({
      kind: "week",
      reportingPeriods,
      periodId: "week-1",
    });
    const cycleRange = resolveReportRange({
      kind: "cycle",
      reportingPeriods,
      periodId: "cycle-1",
    });
    const quarterRange = resolveReportRange({
      kind: "quarter",
      reportingPeriods,
      periodId: "quarter-1",
    });

    expect(dayRange?.id).toBe("day-2025-04-02");
    expect(weekRange?.id).toBe("week-1");
    expect(cycleRange?.id).toBe("cycle-1");
    expect(quarterRange?.id).toBe("quarter-1");
  });

  it("builds weekly range from any date inside the reporting week", () => {
    const weekRange = resolveReportRange({
      kind: "week",
      reportingPeriods,
      dayDate: parseProjectDateKey("2025-04-03"),
    });

    expect(weekRange?.id).toBe("reporting-week-2025-04-02");
    expect(weekRange?.label).toBe("ОГ 25/26 · 1.1.1");
    expect(weekRange?.startDate.toISOString()).toBe("2025-04-02T12:00:00.000Z");
    expect(weekRange?.endDate.toISOString()).toBe("2025-04-08T12:00:00.000Z");
  });

  it("builds quarter range from canonical period id without saved reporting periods", () => {
    const quarterRange = resolveReportRange({
      kind: "quarter",
      reportingPeriods: [],
      periodId: "reporting-quarter-2026-04-01",
    });

    expect(quarterRange?.id).toBe("reporting-quarter-2026-04-01");
    expect(quarterRange?.label).toBe("ОГ 26/27 · Q1");
    expect(quarterRange?.startDate.toISOString()).toBe("2026-04-01T12:00:00.000Z");
    expect(quarterRange?.endDate.toISOString()).toBe("2026-07-21T12:00:00.000Z");
  });
});

describe("parsePeriodReportDayValue", () => {
  it("parses valid YYYY-MM-DD input for day auto reports", () => {
    const parsed = parsePeriodReportDayValue("2025-04-02");

    expect(parsed).not.toBeNull();
    expect(parsed?.toISOString()).toBe("2025-04-02T12:00:00.000Z");
  });
});

describe("calculateCostPer1Percent", () => {
  it("supports positive, zero and negative delta", () => {
    expect(calculateCostPer1Percent(1000, 20)).toBe(50);
    expect(calculateCostPer1Percent(1000, 0)).toBeNull();
    expect(calculateCostPer1Percent(1000, -5)).toBeNull();
  });
});

describe("period report aggregation", () => {
  const baseline = createSnapshot({
    assignments: baselineAssignments,
    serviceExpenses: [{ id: "svc-plan", name: "Service", date: parseProjectDateKey("2025-04-03"), amount: 50, kind: "plan" }],
  });

  const current = createSnapshot({
    assignments: currentAssignments,
    serviceExpenses: [{ id: "svc-fact", name: "Service", date: parseProjectDateKey("2025-04-03"), amount: 70, kind: "actual" }],
  });

  it("builds period plan summary and rows", () => {
    const range = resolveReportRange({ kind: "cycle", reportingPeriods, periodId: "cycle-1" });
    expect(range).not.toBeNull();
    const report = buildPeriodPlanReport({ baseline, range: range! });

    expect(report.summary.plannedHours).toBe(9);
    expect(report.summary.plannedLaborCost).toBe(1200);
    expect(report.summary.plannedServiceCost).toBe(50);
    expect(report.summary.plannedCost).toBe(1250);
    expect(report.summary.plannedProgressStart).toBe(0);
    expect(report.summary.plannedProgressEnd).toBe(100);
    expect(report.summary.plannedProgressDelta).toBe(100);
    expect(report.summary.plannedCostPer1Percent).toBe(12.5);

    expect(report.groupRows.length).toBe(3);
    expect(report.resourceTaskRows.length).toBe(2);
    expect(report.resourceTaskRows[0].plannedHours + report.resourceTaskRows[1].plannedHours).toBe(9);
  });

  it("applies a rate effective on the first UTC+3 reporting day", () => {
    const dayRange = resolveReportRange({
      kind: "day",
      reportingPeriods,
      dayDate: new Date("2025-04-01T21:00:00.000Z"),
    });
    const baselineWithRate: ProjectSnapshot = {
      ...baseline,
      resourceRates: [{
        id: "rate-apr-2",
        resourceId: "resource-1",
        effectiveDate: new Date("2025-04-02T00:00:00.000Z"),
        hourlyRate: 300,
      }],
    };

    const report = buildPeriodPlanReport({ baseline: baselineWithRate, range: dayRange! });

    expect(report.summary.plannedHours).toBeGreaterThan(0);
    expect(report.summary.plannedLaborCost).toBe(report.summary.plannedHours * 300);
  });

  it("builds plan-fact and keeps cost per 1% null when delta is zero", () => {
    const cycleRange = resolveReportRange({ kind: "cycle", reportingPeriods, periodId: "cycle-1" });
    expect(cycleRange).not.toBeNull();

    const cycleReport = buildPeriodPlanFactReport({
      baseline,
      current,
      range: cycleRange!,
    });

    expect(cycleReport.summary.plannedHours).toBe(9);
    expect(cycleReport.summary.actualHours).toBe(7);
    expect(cycleReport.summary.deltaHours).toBe(-2);
    expect(cycleReport.summary.plannedCost).toBe(1250);
    expect(cycleReport.summary.actualCost).toBe(870);
    expect(cycleReport.summary.deltaCost).toBe(-380);
    expect(cycleReport.summary.plannedCostPer1Percent).toBe(12.5);
    expect(cycleReport.summary.actualProgressStart).toBeNull();
    expect(cycleReport.summary.actualProgressEnd).toBeNull();
    expect(cycleReport.summary.actualProgressDelta).toBeNull();
    expect(cycleReport.summary.actualCostPer1Percent).toBeNull();

    const emptyDayRange = resolveReportRange({ kind: "day", reportingPeriods, dayDate: parseProjectDateKey("2025-04-04") });
    expect(emptyDayRange).not.toBeNull();

    const emptyDayReport = buildPeriodPlanFactReport({
      baseline,
      current,
      range: emptyDayRange!,
    });

    expect(emptyDayReport.summary.plannedProgressDelta).toBe(0);
    expect(emptyDayReport.summary.actualProgressDelta).toBeNull();
    expect(emptyDayReport.summary.plannedCostPer1Percent).toBeNull();
    expect(emptyDayReport.summary.actualCostPer1Percent).toBeNull();
  });

  it("учитывает админку в часах и бюджете, но не смешивает её с прогрессом задач", () => {
    const dayRange = resolveReportRange({
      kind: "day",
      reportingPeriods,
      dayDate: parseProjectDateKey("2025-04-02"),
    });
    const administrativeNorm = {
      id: "admin-norm-resource-1",
      resourceId: "resource-1",
      effectiveDate: parseProjectDateKey("2025-04-02"),
      mode: "hours" as const,
      capacityPercent: 0,
      fixedWeeklyHours: 5,
      dailyHoursPerWorkingDay: 0,
      weeklyCategoryHours: 0,
      otherWeeklyHours: 0,
    };
    const baselineWithAdministrative = {
      ...baseline,
      administrativeWorkloadNorms: [administrativeNorm],
    };
    const currentWithAdministrative = {
      ...current,
      administrativeWorkloadNorms: [administrativeNorm],
      administrativeWorkloadFacts: [{
        id: "admin-fact-resource-1",
        resourceId: "resource-1",
        date: parseProjectDateKey("2025-04-02"),
        category: "daily" as const,
        hours: 0.5,
      }],
    };

    const plan = buildPeriodPlanReport({ baseline: baselineWithAdministrative, range: dayRange! });
    const planFact = buildPeriodPlanFactReport({
      baseline: baselineWithAdministrative,
      current: currentWithAdministrative,
      range: dayRange!,
    });

    expect(plan.summary.plannedHours).toBe(5);
    expect(plan.summary.plannedLaborCost).toBe(500);
    expect(plan.summary.plannedProgressDelta).toBe(44.44);
    expect(plan.groupRows.find(row => row.groupLabel === "Админка")?.plannedHours).toBe(1);
    expect(plan.resourceTaskRows.find(row => row.taskLabel === "Админка")?.plannedHours).toBe(1);

    expect(planFact.summary.plannedHours).toBe(5);
    expect(planFact.summary.actualHours).toBe(5.5);
    expect(planFact.summary.plannedLaborCost).toBe(500);
    expect(planFact.summary.actualLaborCost).toBe(550);
    expect(planFact.summary.plannedProgressDelta).toBe(44.44);
    expect(planFact.groupRows.find(row => row.groupLabel === "Админка")).toMatchObject({
      plannedHours: 1,
      actualHours: 0.5,
    });
  });

  it("keeps indexed summaries in parity with the canonical single-range report", () => {
    const ranges = reportingPeriods.map((period) => ({
      id: period.id,
      kind: period.kind as "week" | "cycle" | "quarter",
      label: period.label,
      startDate: new Date(period.startDate),
      endDate: new Date(period.endDate),
    }));
    const indexed = buildPeriodPlanFactSummaryIndex({ baseline, current, ranges });

    indexed.forEach((row) => {
      const canonical = buildPeriodPlanFactReport({ baseline, current, range: row.range });
      expect(row.summary).toEqual(canonical.summary);
      expect(row.hasActualData).toBe(true);
    });
  });

  it("uses planned task schedule for future plan even when actual assignment hours are zero", () => {
    const futureTask = createTask({
      id: "task-future",
      name: "Будущая задача",
      groupId: "group-a",
      startDate: parseProjectDateKey("2025-04-02"),
      duration: 2,
      assignedResources: ["resource-1"],
      plannedDailyHours: {
        "2025-04-02": 4,
        "2025-04-03": 2,
      },
      work: 6,
    });
    const plannedOnlyAssignments: TaskAssignment[] = [
      {
        taskId: "task-future",
        resourceId: "resource-1",
        units: 100,
        actualHours: 0,
      },
    ];
    const plannedBaseline = createSnapshot({
      tasksData: [futureTask],
      assignments: plannedOnlyAssignments,
      serviceExpenses: [],
    });
    const currentWithoutFact = createSnapshot({
      tasksData: [futureTask],
      assignments: plannedOnlyAssignments,
      serviceExpenses: [],
    });
    const dayRange = resolveReportRange({
      kind: "day",
      reportingPeriods,
      dayDate: parseProjectDateKey("2025-04-02"),
    });

    expect(dayRange).not.toBeNull();

    const planReport = buildPeriodPlanReport({
      baseline: plannedBaseline,
      range: dayRange!,
    });
    const planFactReport = buildPeriodPlanFactReport({
      baseline: plannedBaseline,
      current: currentWithoutFact,
      range: dayRange!,
    });

    expect(planReport.summary.plannedHours).toBe(4);
    expect(planReport.summary.plannedLaborCost).toBe(400);
    expect(planReport.resourceTaskRows).toHaveLength(1);
    expect(planReport.resourceTaskRows[0].plannedHours).toBe(4);

    expect(planFactReport.summary.plannedHours).toBe(4);
    expect(planFactReport.summary.actualHours).toBe(0);
  });

  it("remaps stale plannedDailyHours to the current task window", () => {
    const shiftedTask = createTask({
      id: "task-shifted-profile",
      name: "Сдвинутая задача",
      groupId: "group-a",
      startDate: parseProjectDateKey("2025-04-10"),
      assignedResources: ["resource-1"],
      plannedDailyHours: {
        "2025-04-02": 5,
      },
      work: 5,
    });
    const shiftedAssignments: TaskAssignment[] = [
      {
        taskId: shiftedTask.id,
        resourceId: "resource-1",
        units: 100,
        actualHours: 0,
      },
    ];
    const shiftedBaseline = createSnapshot({
      tasksData: [shiftedTask],
      assignments: shiftedAssignments,
      serviceExpenses: [],
    });
    const shiftedCurrent = createSnapshot({
      tasksData: [shiftedTask],
      assignments: shiftedAssignments,
      serviceExpenses: [],
    });
    const currentDayRange = resolveReportRange({
      kind: "day",
      reportingPeriods,
      dayDate: parseProjectDateKey("2025-04-10"),
    });
    const staleDayRange = resolveReportRange({
      kind: "day",
      reportingPeriods,
      dayDate: parseProjectDateKey("2025-04-02"),
    });

    expect(currentDayRange).not.toBeNull();
    expect(staleDayRange).not.toBeNull();

    const currentPlanReport = buildPeriodPlanReport({
      baseline: shiftedBaseline,
      range: currentDayRange!,
    });
    const currentPlanFactReport = buildPeriodPlanFactReport({
      baseline: shiftedBaseline,
      current: shiftedCurrent,
      range: currentDayRange!,
    });
    const stalePlanReport = buildPeriodPlanReport({
      baseline: shiftedBaseline,
      range: staleDayRange!,
    });

    expect(currentPlanReport.summary.plannedHours).toBe(5);
    expect(currentPlanReport.resourceTaskRows).toHaveLength(1);
    expect(currentPlanReport.resourceTaskRows[0].taskLabel).toBe("Сдвинутая задача");
    expect(currentPlanFactReport.summary.plannedHours).toBe(5);
    expect(currentPlanFactReport.summary.actualHours).toBe(0);
    expect(stalePlanReport.summary.plannedHours).toBe(0);
    expect(stalePlanReport.resourceTaskRows).toHaveLength(0);
  });

  it("builds shareable plan markdown without financial metrics and with employee blocks", () => {
    const dayRange = resolveReportRange({
      kind: "day",
      reportingPeriods,
      dayDate: parseProjectDateKey("2025-04-02"),
    });
    expect(dayRange).not.toBeNull();

    const planReport = buildPeriodPlanReport({
      baseline,
      range: dayRange!,
    });

    const markdown = buildPeriodReportMarkdown({
      generatedAt: new Date("2026-03-13T15:30:13.000Z"),
      mode: "plan",
      range: dayRange!,
      planReport,
    });

    expect(markdown).toContain("# Daily План 02.04.25");
    expect(markdown).toContain("Сформировано: 13.03.2026");
    expect(markdown).toContain("## По сотрудникам");
    expect(markdown).toContain("### Анна Иванова");
    expect(markdown).toContain("Telegram: @ann_ivanova");
    expect(markdown).toContain("| Задача | Группа | План, ч |");
    expect(markdown).not.toContain("Плановый бюджет");
    expect(markdown).not.toContain("План, $");
    expect(markdown).not.toContain("Себестоимость 1%");
  });
});
