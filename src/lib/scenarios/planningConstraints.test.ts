import { describe, expect, it } from "vitest";
import { calculateResourceBasedSchedule } from "@/lib/scenarios/calculateResourceBasedSchedule";
import {
  applyScenarioPlanningConstraints,
  getScenarioCycleBudgetTotals,
  normalizeScenarioPlanningConstraint,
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

const createCatalog = (resourceInput: Resource | Resource[] = createResource()): ScenarioCatalog => {
  const resources = Array.isArray(resourceInput) ? resourceInput : [resourceInput];
  return {
    roles: [role],
    taskTypes: [taskType],
    workNorms: [],
    resources,
    resourceRates: [],
    resourceLoads: [],
    resourcePayments: [],
    resourceCalendars: resources.map((resource) => ({
      resourceId: resource.id,
      workingDays: [1, 2, 3, 4, 5],
      workingHoursPerDay: 8,
      exceptions: [],
    })),
  };
};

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

describe("normalizeScenarioPlanningConstraint scheduling policy", () => {
  it("keeps WIP limit and role interchangeability settings stable", () => {
    expect(
      normalizeScenarioPlanningConstraint({
        mode: "none",
        activeBlockLimitPerResource: 8.4,
        interchangeableRoleIds: ["role-design", "role-design", "", "role-montage"],
      })
    ).toMatchObject({
      activeBlockLimitPerResource: 8,
      interchangeableRoleIds: ["role-design", "role-montage"],
    });
  });

  it("normalizes period budget limits while keeping zero-budget limits", () => {
    const constraint = normalizeScenarioPlanningConstraint({
      mode: "cycle_budget",
      budgetLimits: [
        {
          id: "week-1",
          label: "Week 1",
          startDate: "2026-01-05",
          endDate: "2026-01-11",
          budget: 0,
        },
        {
          id: "",
          label: "",
          startDate: "invalid",
          endDate: "2026-01-11",
          budget: 100,
        },
        {
          id: "negative",
          label: "Negative",
          startDate: "2026-01-12",
          endDate: "2026-01-18",
          budget: -1,
        },
      ],
    });

    expect(constraint.budgetLimits).toEqual([
      {
        id: "week-1",
        label: "Week 1",
        startDate: "2026-01-05",
        endDate: "2026-01-11",
        budget: 0,
      },
    ]);
  });
});

describe("applyScenarioPlanningConstraints cycle budget", () => {
  it("keeps the final Tuesday inside a canonical UTC+3 reporting cycle", () => {
    const startDate = new Date(2026, 3, 28);
    const catalog = createCatalog();
    const lines: ScenarioLine[] = [{
      id: "line-boundary",
      taskTypeId: taskType.id,
      units: 1,
      customHoursPerUnit: 8,
      assignments: [{ resourceId: "res-dev" }],
      dependencies: [],
    }];
    const canonicalCycle: ReportingPeriod = {
      id: "reporting-cycle-2026-04-01",
      kind: "cycle",
      label: "ОГ 26/27 · 1.1",
      startDate: new Date("2026-03-31T21:00:00.000Z"),
      endDate: new Date("2026-04-27T21:00:00.000Z"),
      order: 1,
    };

    const schedule = applyScenarioPlanningConstraints({
      lines,
      startDate,
      catalog,
      baseSchedule: createBaseSchedule(lines, startDate, catalog),
      planningConstraint: {
        mode: "cycle_budget",
        cycleBudget: 1000,
        cycleSource: "project_reporting_periods",
        includeServices: false,
      },
      reportingPeriods: [canonicalCycle],
      serviceExpenses: [],
    });

    expect(schedule.cycleBudgetDiagnostics?.[0].cycleId).toBe(canonicalCycle.id);
  });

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

  it("uses explicit period budget limits for diagnostics and scheduling", () => {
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
        cycleBudget: null,
        budgetLimits: [
          {
            id: "limit-1",
            label: "Week 1",
            startDate: "2026-01-05",
            endDate: "2026-01-05",
            budget: 400,
          },
          {
            id: "limit-2",
            label: "Week 2",
            startDate: "2026-01-06",
            endDate: "2026-01-12",
            budget: 1200,
          },
        ],
        cycleSource: "project_reporting_periods",
        includeServices: false,
      },
      reportingPeriods: cycles,
      serviceExpenses: [],
    });

    expect(schedule.forecastFinish).toBe("2026-01-07");
    expect(schedule.cycleBudgetDiagnostics?.map(cycle => cycle.cycleLabel)).toEqual(["Week 1", "Week 2"]);
    expect(schedule.cycleBudgetDiagnostics?.map(cycle => cycle.budgetLimit)).toEqual([400, 1200]);
    expect(schedule.cycleBudgetDiagnostics?.map(cycle => cycle.laborCost)).toEqual([400, 1200]);
  });

  it("does not repeat an explicit dated budget after its end date", () => {
    const startDate = new Date(2026, 0, 5);
    const catalog = createCatalog();
    const lines: ScenarioLine[] = [
      {
        id: "line-1",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 24,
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
        cycleBudget: null,
        budgetLimits: [{
          id: "week-1",
          label: "Week 1",
          startDate: "2026-01-05",
          endDate: "2026-01-05",
          budget: 800,
        }],
        cycleSource: "project_reporting_periods",
        includeServices: false,
      },
      reportingPeriods: cycles,
      serviceExpenses: [],
    });

    expect(schedule.forecastFinish).toBe("2026-01-07");
    expect(schedule.cycleBudgetDiagnostics).toEqual([
      expect.objectContaining({
        cycleId: "week-1",
        startDate: "2026-01-05",
        endDate: "2026-01-05",
        budgetLimit: 800,
        laborCost: 800,
        isSynthetic: false,
      }),
    ]);
  });

  it("charges dated planned services once and warns when they exceed the cycle budget", () => {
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

    expect(schedule.cycleBudgetDiagnostics?.[0].serviceCost).toBeCloseTo(3043.75, 6);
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

  it("uses the next best ready task instead of idling behind an expensive locked line", () => {
    const startDate = new Date(2026, 0, 5);
    const cheap = createResource({ id: "res-cheap", hourlyRate: 100 });
    const expensive = createResource({ id: "res-expensive", hourlyRate: 200 });
    const catalog = createCatalog([expensive, cheap]);
    const lines: ScenarioLine[] = [
      {
        id: "line-expensive",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 8,
        assignments: [{ resourceId: expensive.id }],
        dependencies: [],
      },
      {
        id: "line-cheap-ready",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 8,
        assignments: [],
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

    const readySlot = schedule.slots.find((slot) => slot.lineId === "line-cheap-ready");
    expect(readySlot?.resourceId).toBe("res-cheap");
    expect(readySlot?.endDate).toBe("2026-01-05");
    expect(schedule.cycleBudgetDiagnostics?.every((cycle) => cycle.totalCost <= cycle.budgetLimit)).toBe(true);
    expect(schedule.optimizationDiagnostics?.bottlenecks.some((item) => item.kind === "budget_limit")).toBe(true);
  });

  it("allows optimized planning to start the next epic unit when the current unit waits on another resource", () => {
    const startDate = new Date(2026, 0, 5);
    const methodist = createResource({ id: "res-methodist", maxUnits: 40 });
    const reviewer = createResource({ id: "res-reviewer", maxUnits: 5 });
    const catalog = createCatalog([methodist, reviewer]);
    const lines: ScenarioLine[] = [
      {
        id: "line-brief",
        taskTypeId: taskType.id,
        units: 2,
        customHoursPerUnit: 1,
        assignments: [{ resourceId: methodist.id }],
        dependencies: [],
        epicId: "epic-video",
        epicName: "Видео урок",
        epicGroupId: "group-1",
        epicGroupName: "Курс № 1.1",
        epicGroupOrder: 0,
        epicTypeOrder: 0,
      },
      {
        id: "line-review",
        taskTypeId: taskType.id,
        units: 2,
        customHoursPerUnit: 2,
        assignments: [{ resourceId: reviewer.id }],
        dependencies: [{ predecessorLineId: "line-brief", type: "FS", lag: 0 }],
        epicId: "epic-video",
        epicName: "Видео урок",
        epicGroupId: "group-1",
        epicGroupName: "Курс № 1.1",
        epicGroupOrder: 0,
        epicTypeOrder: 0,
      },
    ];

    const schedule = applyScenarioPlanningConstraints({
      lines,
      startDate,
      catalog,
      baseSchedule: createBaseSchedule(lines, startDate, catalog),
      planningConstraint: {
        mode: "cycle_budget",
        cycleBudget: 10000,
        cycleSource: "project_reporting_periods",
        includeServices: false,
      },
      reportingPeriods: cycles,
      serviceExpenses: [],
    });

    const firstReview = schedule.slots.find((slot) => slot.lineId === "line-review" && slot.unitIndex === 0);
    const secondBrief = schedule.slots.find((slot) => slot.lineId === "line-brief" && slot.unitIndex === 1);

    expect(firstReview?.endDate).toBe("2026-01-06");
    expect(secondBrief?.startDate).toBe("2026-01-05");
  });

  it("keeps closure-first WIP priority before opening a new epic in cycle-budget mode", () => {
    const startDate = new Date(2026, 0, 5);
    const methodist = createResource({ id: "res-methodist", maxUnits: 5 });
    const catalog = createCatalog(methodist);
    const lines: ScenarioLine[] = [
      {
        id: "line-active",
        taskTypeId: taskType.id,
        units: 2,
        customHoursPerUnit: 1,
        assignments: [{ resourceId: methodist.id }],
        dependencies: [],
        epicId: "epic-active",
        epicName: "Видео урок № 1.1",
        epicGroupId: "group-1",
        epicGroupName: "Курс № 1.1",
        epicGroupOrder: 0,
        epicTypeOrder: 0,
      },
      {
        id: "line-new",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 1,
        assignments: [{ resourceId: methodist.id }],
        dependencies: [],
        epicId: "epic-new",
        epicName: "Видео урок № 1.2",
        epicGroupId: "group-1",
        epicGroupName: "Курс № 1.1",
        epicGroupOrder: 0,
        epicTypeOrder: 1,
      },
    ];

    const schedule = applyScenarioPlanningConstraints({
      lines,
      startDate,
      catalog,
      baseSchedule: createBaseSchedule(lines, startDate, catalog),
      planningConstraint: {
        mode: "cycle_budget",
        cycleBudget: 10000,
        cycleSource: "project_reporting_periods",
        includeServices: false,
      },
      reportingPeriods: cycles,
      serviceExpenses: [],
    });

    const activeSecondUnit = schedule.slots.find((slot) => slot.lineId === "line-active" && slot.unitIndex === 1);
    const newLesson = schedule.slots.find((slot) => slot.lineId === "line-new" && slot.unitIndex === 0);

    expect(activeSecondUnit?.startDate).toBe("2026-01-06");
    expect(newLesson?.startDate).toBe("2026-01-07");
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
  it("uses a role-only line constraint without locking a concrete resource", () => {
    const startDate = new Date(2026, 0, 5);
    const methodistRole: Role = { id: "role-methodist", name: "Методист", color: "#8844AA" };
    const developer = createResource({ id: "res-dev-default", roleId: role.id, hourlyRate: 80 });
    const methodist = createResource({ id: "res-methodist", roleId: methodistRole.id, hourlyRate: 90 });
    const catalog = {
      ...createCatalog([developer, methodist]),
      roles: [role, methodistRole],
    };
    const lines: ScenarioLine[] = [
      {
        id: "line-role-only",
        taskTypeId: taskType.id,
        roleId: methodistRole.id,
        units: 1,
        customHoursPerUnit: 8,
        assignments: [],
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

    expect(schedule.slots[0].resourceId).toBe("res-methodist");
    expect(
      schedule.optimizationDiagnostics?.bottlenecks.some(
        (item) => item.kind === "auto_assignment" && item.lineId === "line-role-only"
      )
    ).toBe(true);
  });

  it("keeps an explicit resource locked even when a role-only constraint is also present", () => {
    const startDate = new Date(2026, 0, 5);
    const methodistRole: Role = { id: "role-methodist", name: "Методист", color: "#8844AA" };
    const locked = createResource({ id: "res-locked", roleId: role.id, hourlyRate: 100 });
    const methodist = createResource({ id: "res-methodist", roleId: methodistRole.id, hourlyRate: 50 });
    const catalog = {
      ...createCatalog([locked, methodist]),
      roles: [role, methodistRole],
    };
    const lines: ScenarioLine[] = [
      {
        id: "line-locked",
        taskTypeId: taskType.id,
        roleId: methodistRole.id,
        units: 1,
        customHoursPerUnit: 8,
        assignments: [{ resourceId: locked.id }],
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

    expect(schedule.slots[0].resourceId).toBe("res-locked");
    expect(
      schedule.optimizationDiagnostics?.bottlenecks.some(
        (item) => item.kind === "auto_assignment" && item.lineId === "line-locked"
      )
    ).toBe(false);
  });

  it("assigns unfilled work across available role resources instead of defaulting every line to the first resource", () => {
    const startDate = new Date(2026, 0, 5);
    const first = createResource({ id: "res-first", hourlyRate: 100 });
    const free = createResource({ id: "res-free", hourlyRate: 100 });
    const catalog = createCatalog([first, free]);
    const lines: ScenarioLine[] = [
      {
        id: "line-1",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 8,
        assignments: [],
        dependencies: [],
      },
      {
        id: "line-2",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 8,
        assignments: [],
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

    expect(schedule.slots.map((slot) => slot.resourceId).sort()).toEqual(["res-first", "res-free"]);
    expect(
      schedule.optimizationDiagnostics?.bottlenecks.filter((item) => item.kind === "auto_assignment")
    ).toHaveLength(2);
  });

  it("chooses the cheaper resource when the deadline is still feasible", () => {
    const startDate = new Date(2026, 0, 5);
    const expensive = createResource({ id: "res-expensive", hourlyRate: 220 });
    const cheap = createResource({ id: "res-cheap", hourlyRate: 90 });
    const catalog = createCatalog([expensive, cheap]);
    const lines: ScenarioLine[] = [
      {
        id: "line-1",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 8,
        assignments: [],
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

    expect(schedule.slots[0].resourceId).toBe("res-cheap");
    expect(schedule.optimizationDiagnostics?.deadlineFeasible).toBe(true);
  });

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

  it("keeps explicit assignments locked and reports them as blockers", () => {
    const startDate = new Date(2026, 0, 5);
    const locked = createResource({ id: "res-locked", maxUnits: 8, hourlyRate: 100 });
    const faster = createResource({ id: "res-faster", maxUnits: 40, hourlyRate: 80 });
    const catalog = createCatalog([locked, faster]);
    const lines: ScenarioLine[] = [
      {
        id: "line-locked",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 16,
        assignments: [{ resourceId: locked.id }],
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

    expect(schedule.slots[0].resourceId).toBe("res-locked");
    expect(schedule.optimizationDiagnostics?.lockedAssignmentBlockers[0].lineId).toBe("line-locked");
    expect(
      schedule.optimizationDiagnostics?.recommendations.some((recommendation) => recommendation.type === "unlock_assignment")
    ).toBe(true);
  });

  it("can reassign explicit lines only for roles marked as interchangeable", () => {
    const startDate = new Date(2026, 0, 5);
    const locked = createResource({ id: "res-locked", maxUnits: 8, hourlyRate: 100 });
    const faster = createResource({ id: "res-faster", maxUnits: 40, hourlyRate: 80 });
    const catalog = createCatalog([locked, faster]);
    const lines: ScenarioLine[] = [
      {
        id: "line-flex",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 16,
        assignments: [{ resourceId: locked.id }],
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
        interchangeableRoleIds: [role.id],
      },
      reportingPeriods: [],
      serviceExpenses: [],
    });

    expect(schedule.slots[0].resourceId).toBe("res-faster");
    expect(schedule.optimizationDiagnostics?.lockedAssignmentBlockers).toHaveLength(0);
  });

  it("keeps one interchangeable employee per role inside an epic while allowing different epics to use different employees", () => {
    const startDate = new Date(2026, 0, 5);
    const designerA = createResource({ id: "res-designer-a", firstName: "Design", lastName: "A" });
    const designerB = createResource({ id: "res-designer-b", firstName: "Design", lastName: "B" });
    const catalog = createCatalog([designerA, designerB]);
    const lines: ScenarioLine[] = [
      {
        id: "line-epic-a-brief",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 8,
        assignments: [{ resourceId: designerA.id }],
        dependencies: [],
        epicId: "epic-a",
        epicName: "Урок A",
        epicGroupId: "group-a",
        epicGroupName: "Курс A",
        epicGroupOrder: 0,
        epicTypeOrder: 0,
      },
      {
        id: "line-epic-a-layout",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 8,
        assignments: [{ resourceId: designerB.id }],
        dependencies: [],
        epicId: "epic-a",
        epicName: "Урок A",
        epicGroupId: "group-a",
        epicGroupName: "Курс A",
        epicGroupOrder: 0,
        epicTypeOrder: 0,
      },
      {
        id: "line-epic-b-layout",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 8,
        assignments: [{ resourceId: designerA.id }],
        dependencies: [],
        epicId: "epic-b",
        epicName: "Урок B",
        epicGroupId: "group-b",
        epicGroupName: "Курс B",
        epicGroupOrder: 1,
        epicTypeOrder: 0,
      },
    ];

    const schedule = applyScenarioPlanningConstraints({
      lines,
      startDate,
      catalog,
      baseSchedule: createBaseSchedule(lines, startDate, catalog),
      planningConstraint: {
        mode: "none",
        cycleSource: "project_reporting_periods",
        includeServices: true,
        interchangeableRoleIds: [role.id],
      },
      reportingPeriods: [],
      serviceExpenses: [],
    });

    const resourceByLineId = new Map(schedule.slots.map((slot) => [slot.lineId, slot.resourceId]));
    const firstEpicResource = resourceByLineId.get("line-epic-a-brief");

    expect(firstEpicResource).toBeTruthy();
    expect(resourceByLineId.get("line-epic-a-layout")).toBe(firstEpicResource);
    expect(resourceByLineId.get("line-epic-b-layout")).not.toBe(firstEpicResource);
  });

  it("does not substitute employees across selected roles", () => {
    const startDate = new Date(2026, 0, 5);
    const montageRole: Role = { id: "role-montage", name: "Монтажер", color: "#AA5533" };
    const montageTaskType: TaskType = {
      id: "task-montage",
      name: "Монтаж",
      preferredRoleIds: [montageRole.id],
      defaultUnits: 1,
    };
    const designer = createResource({ id: "res-designer" });
    const montage = createResource({
      id: "res-montage",
      roleId: montageRole.id,
      firstName: "Montage",
      lastName: "One",
      color: montageRole.color,
    });
    const catalog: ScenarioCatalog = {
      ...createCatalog([designer, montage]),
      roles: [role, montageRole],
      taskTypes: [taskType, montageTaskType],
    };
    const lines: ScenarioLine[] = [
      {
        id: "line-design",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 8,
        assignments: [{ resourceId: designer.id }],
        dependencies: [],
        epicId: "epic-a",
      },
      {
        id: "line-montage",
        taskTypeId: montageTaskType.id,
        units: 1,
        customHoursPerUnit: 8,
        assignments: [{ resourceId: montage.id }],
        dependencies: [],
        epicId: "epic-a",
      },
    ];

    const schedule = applyScenarioPlanningConstraints({
      lines,
      startDate,
      catalog,
      baseSchedule: createBaseSchedule(lines, startDate, catalog),
      planningConstraint: {
        mode: "none",
        cycleSource: "project_reporting_periods",
        includeServices: true,
        interchangeableRoleIds: [role.id, montageRole.id],
      },
      reportingPeriods: [],
      serviceExpenses: [],
    });

    const resourceByLineId = new Map(schedule.slots.map((slot) => [slot.lineId, slot.resourceId]));

    expect(resourceByLineId.get("line-design")).toBe(designer.id);
    expect(resourceByLineId.get("line-montage")).toBe(montage.id);
  });
});

describe("applyScenarioPlanningConstraints budget_deadline", () => {
  it("returns infeasible diagnostics and concrete recommendations when budget and deadline cannot both fit", () => {
    const startDate = new Date(2026, 0, 5);
    const catalog = createCatalog(createResource({ id: "res-cheap", hourlyRate: 100 }));
    const lines: ScenarioLine[] = [
      {
        id: "line-1",
        taskTypeId: taskType.id,
        units: 1,
        customHoursPerUnit: 16,
        assignments: [],
        dependencies: [],
      },
    ];

    const schedule = applyScenarioPlanningConstraints({
      lines,
      startDate,
      catalog,
      baseSchedule: createBaseSchedule(lines, startDate, catalog),
      planningConstraint: {
        mode: "budget_deadline",
        cycleBudget: 100,
        targetDeadline: "2026-01-05",
        cycleSource: "project_reporting_periods",
        includeServices: false,
      },
      reportingPeriods: [cycles[0]],
      serviceExpenses: [],
    });

    expect(schedule.planningMode).toBe("budget_deadline");
    expect(schedule.optimizationDiagnostics?.feasible).toBe(false);
    expect(schedule.optimizationDiagnostics?.deadlineFeasible).toBe(false);
    expect(schedule.optimizationDiagnostics?.budgetFeasible).toBe(true);
    expect(schedule.optimizationDiagnostics?.recommendations.map((item) => item.type)).toEqual(
      expect.arrayContaining(["increase_budget", "extend_deadline"])
    );
  });
});
