import { describe, expect, it } from "vitest";
import { calculateResourceBasedSchedule } from "@/lib/scenarios/calculateResourceBasedSchedule";
import {
  applyScenarioPlanningConstraints,
  getScenarioCycleBudgetTotals,
} from "@/lib/scenarios/planningConstraints";
import type {
  ReportingPeriod,
  Resource,
  Role,
  ScenarioCatalog,
  ScenarioLine,
  ServiceExpense,
  TaskType,
} from "@/lib/types";

const role: Role = { id: "role-dev", name: "Разработчик", color: "#3355AA" };
const taskType: TaskType = {
  id: "task-dev",
  name: "Разработка",
  preferredRoleIds: [role.id],
  defaultUnits: 1,
};

const createResource = (overrides: Partial<Resource> = {}): Resource => ({
  id: "res-dev",
  firstName: "Dev",
  lastName: "One",
  roleId: role.id,
  color: "#3355AA",
  maxUnits: 40,
  hourlyRate: 100,
  isActive: true,
  ...overrides,
});

const createCatalog = (resource: Resource = createResource()): ScenarioCatalog => ({
  roles: [role],
  taskTypes: [taskType],
  workNorms: [],
  resources: [resource],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  resourceCalendars: [
    {
      resourceId: resource.id,
      workingDays: [1, 2, 3, 4, 5],
      workingHoursPerDay: 8,
      exceptions: [],
    },
  ],
});

const createBaseSchedule = (
  lines: ScenarioLine[],
  startDate: Date,
  catalog: ScenarioCatalog
) =>
  calculateResourceBasedSchedule(lines, {
    projectStartDate: startDate,
    taskTypes: catalog.taskTypes,
    workNorms: catalog.workNorms,
    resources: catalog.resources,
    resourceLoads: catalog.resourceLoads,
    resourceCalendars: catalog.resourceCalendars,
  });

const cycles: ReportingPeriod[] = [
  {
    id: "cycle-1",
    kind: "cycle",
    label: "Цикл 1",
    startDate: new Date(2026, 0, 5),
    endDate: new Date(2026, 0, 11),
    order: 1,
  },
  {
    id: "cycle-2",
    kind: "cycle",
    label: "Цикл 2",
    startDate: new Date(2026, 0, 12),
    endDate: new Date(2026, 0, 18),
    order: 2,
  },
];

describe("applyScenarioPlanningConstraints cycle budget", () => {
  it("moves work to the next reporting cycle when the current cycle budget is exhausted", () => {
    const startDate = new Date(2026, 0, 5);
    const catalog = createCatalog();
    const lines: ScenarioLine[] = [
      {
        id: "line-1",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 16,
        assignments: [{ resourceId: "res-dev" }],
        dependencies: [],
      },
    ];

    const schedule = applyScenarioPlanningConstraints({
      lines,
      startDate,
      catalog,
      baseSchedule: createBaseSchedule(lines, startDate, catalog),
      planningConstraint: {
        mode: "cycle_budget",
        cycleBudget: 800,
        cycleSource: "project_reporting_periods",
        includeServices: false,
      },
      reportingPeriods: cycles,
      serviceExpenses: [],
    });

    expect(schedule.forecastFinish).toBe("2026-01-12");
    expect(schedule.totalDurationDays).toBe(6);
    expect(schedule.totalCalendarDays).toBe(8);
    expect(schedule.slots[0].hoursPerDay).toEqual({
      "2026-01-05": 8,
      "2026-01-12": 8,
    });
    expect(schedule.cycleBudgetDiagnostics?.map(cycle => cycle.laborCost)).toEqual([800, 800]);
  });

  it("prorates planned services by cycle and warns when services exceed the cycle budget", () => {
    const startDate = new Date(2026, 0, 5);
    const catalog = createCatalog(createResource({ hourlyRate: 0 }));
    const serviceExpenses: ServiceExpense[] = [
      {
        id: "svc-1",
        name: "Хостинг",
        date: startDate,
        amount: 3043.75,
        kind: "plan",
      },
    ];
    const fullCycle: ReportingPeriod[] = [
      {
        id: "cycle-28",
        kind: "cycle",
        label: "Цикл 1",
        startDate,
        endDate: new Date(2026, 1, 1),
        order: 1,
      },
    ];
    const lines: ScenarioLine[] = [
      {
        id: "line-1",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 1,
        assignments: [{ resourceId: "res-dev" }],
        dependencies: [],
      },
    ];

    const schedule = applyScenarioPlanningConstraints({
      lines,
      startDate,
      catalog,
      baseSchedule: createBaseSchedule(lines, startDate, catalog),
      planningConstraint: {
        mode: "cycle_budget",
        cycleBudget: 1000,
        cycleSource: "project_reporting_periods",
        includeServices: true,
      },
      reportingPeriods: fullCycle,
      serviceExpenses,
    });

    expect(schedule.cycleBudgetDiagnostics?.[0].serviceCost).toBeCloseTo(2800, 6);
    expect(schedule.planningWarnings?.join(" ")).toContain("сервисные расходы выше бюджета");
  });

  it("continues with 28-day synthetic cycles beyond the last reporting cycle", () => {
    const startDate = new Date(2026, 0, 5);
    const catalog = createCatalog();
    const lines: ScenarioLine[] = [
      {
        id: "line-1",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 16,
        assignments: [{ resourceId: "res-dev" }],
        dependencies: [],
      },
    ];

    const schedule = applyScenarioPlanningConstraints({
      lines,
      startDate,
      catalog,
      baseSchedule: createBaseSchedule(lines, startDate, catalog),
      planningConstraint: {
        mode: "cycle_budget",
        cycleBudget: 800,
        cycleSource: "project_reporting_periods",
        includeServices: false,
      },
      reportingPeriods: [cycles[0]],
      serviceExpenses: [],
    });

    const syntheticCycle = schedule.cycleBudgetDiagnostics?.[1];
    expect(syntheticCycle?.isSynthetic).toBe(true);
    expect(syntheticCycle?.startDate).toBe("2026-01-12");
    expect(syntheticCycle?.endDate).toBe("2026-02-08");
    expect(schedule.forecastFinish).toBe("2026-01-12");
  });

  it("aggregates actual planned budget from cycle diagnostics for summary surfaces", () => {
    const totals = getScenarioCycleBudgetTotals({
      planningMode: "cycle_budget",
      cycleBudgetDiagnostics: [
        {
          cycleId: "cycle-1",
          cycleLabel: "Цикл 1",
          startDate: "2026-01-05",
          endDate: "2026-01-11",
          budgetLimit: 3000,
          laborCost: 1200,
          serviceCost: 400,
          totalCost: 1600,
          remainingBudget: 1400,
          isSynthetic: false,
        },
        {
          cycleId: "cycle-2",
          cycleLabel: "Цикл 2",
          startDate: "2026-01-12",
          endDate: "2026-01-18",
          budgetLimit: 3000,
          laborCost: 800,
          serviceCost: 500,
          totalCost: 1300,
          remainingBudget: 1700,
          isSynthetic: false,
        },
      ],
    });

    expect(totals).toEqual({
      laborCost: 2000,
      serviceCost: 900,
      totalCost: 2900,
    });
  });
});

describe("applyScenarioPlanningConstraints deadline", () => {
  it("builds virtual role recommendations without mutating the project catalog", () => {
    const startDate = new Date(2026, 0, 5);
    const catalog = createCatalog(createResource({ maxUnits: 5, hourlyRate: 120 }));
    const lines: ScenarioLine[] = [
      {
        id: "line-1",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 80,
        assignments: [{ resourceId: "res-dev" }],
        dependencies: [],
      },
    ];

    const schedule = applyScenarioPlanningConstraints({
      lines,
      startDate,
      catalog,
      baseSchedule: createBaseSchedule(lines, startDate, catalog),
      planningConstraint: {
        mode: "deadline",
        targetDeadline: "2026-01-09",
        cycleSource: "project_reporting_periods",
        includeServices: true,
      },
      reportingPeriods: [],
      serviceExpenses: [],
    });

    expect(catalog.resources).toHaveLength(1);
    expect(schedule.deadlineDiagnostics?.recommendations[0].message).toContain(
      "Добавить роль Разработчик"
    );
    expect(schedule.deadlineDiagnostics?.applyPatch?.resources).toHaveLength(1);
    expect(schedule.deadlineDiagnostics?.applyPatch?.resourceLoads[0].maxUnits).toBeGreaterThan(0);
    expect(schedule.deadlineDiagnostics?.forecastFinish).toBe("2026-01-08");
  });
});
