import { describe, expect, it } from "vitest";
import { calculateScenarioMetrics } from "@/lib/scenarios/calculateScenarioMetrics";
import {
  buildScenarioComparisonRows,
  selectTopScenarioRows,
  type TopMetric,
} from "@/lib/scenarios/comparisonAnalysis";
import type {
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  Scenario,
  ScenarioCatalog,
  ScenarioLine,
  ServiceExpense,
  TaskType,
  WorkNorm,
} from "@/lib/types";

describe("comparisonAnalysis", () => {
  const projectStartDate = new Date(2026, 0, 5); // 2026-01-05

  const taskTypes: TaskType[] = [
    { id: "tt-design", name: "Design", preferredRoleIds: ["role-design"], defaultUnits: 1 },
  ];
  const workNorms: WorkNorm[] = [
    { id: "wn-design", taskTypeId: "tt-design", unitCount: 1, minutesPerUnit: 60 },
  ];
  const resources: Resource[] = [
    {
      id: "res-design",
      firstName: "D",
      lastName: "One",
      roleId: "role-design",
      color: "#FBBF24",
      maxUnits: 40,
      hourlyRate: 20,
      isActive: true,
    },
    {
      id: "res-fast",
      firstName: "F",
      lastName: "Fast",
      roleId: "role-design",
      color: "#10B981",
      maxUnits: 60,
      hourlyRate: 30,
      isActive: true,
    },
    {
      id: "res-slow",
      firstName: "S",
      lastName: "Slow",
      roleId: "role-design",
      color: "#EF4444",
      maxUnits: 20,
      hourlyRate: 10,
      isActive: true,
    },
  ];
  const resourceLoads: ResourceLoadEntry[] = [];
  const resourceCalendars: ResourceCalendar[] = [];

  const catalog: ScenarioCatalog = {
    roles: [{ id: "role-design", name: "Дизайн", color: "#FBBF24" }],
    taskTypes,
    workNorms,
    resources,
    resourceRates: [],
    resourceLoads,
    resourcePayments: [],
    resourceCalendars,
  };

  const serviceExpenses: ServiceExpense[] = [
    {
      id: "svc-plan-1",
      name: "Figma",
      amount: 100,
      kind: "plan",
      date: new Date(2026, 0, 1),
      note: "",
    },
    {
      id: "svc-plan-2",
      name: "Miro",
      amount: 50,
      kind: "plan",
      date: new Date(2026, 0, 1),
      note: "",
    },
  ];

  const createScenario = (id: string, name: string, units: number, resourceId = "res-design"): Scenario => ({
    id,
    name,
    createdAt: new Date(2026, 0, 1),
    startDate: new Date(projectStartDate),
    lines: [
      {
        id: `line-${id}`,
        taskTypeId: "tt-design",
        units,
        assignments: [{ resourceId }],
        dependencies: [],
      },
    ],
    calculatedSchedule: null,
  });

  const calcMetrics = (lines: ScenarioLine[]) =>
    calculateScenarioMetrics(lines, {
      projectStartDate,
      groups: [{ id: "g-1" }],
      taskTypes,
      workNorms,
      resources,
      resourceLoads,
      resourceCalendars,
    });

  it("считает baseline-дельты, recurring-сервисы и cost-per-1%", () => {
    const scenarioA = createScenario("sc-a", "A", 200);
    const scenarioB = createScenario("sc-b", "B", 200, "res-fast");

    const rows = buildScenarioComparisonRows({
      items: [
        { scenario: scenarioA, metrics: calcMetrics(scenarioA.lines) },
        { scenario: scenarioB, metrics: calcMetrics(scenarioB.lines) },
      ],
      catalog,
      serviceExpenses,
      projectStartDate,
      baselineScenarioId: "sc-a",
    });

    expect(rows).toHaveLength(2);
    const baseline = rows.find(row => row.scenarioId === "sc-a");
    const other = rows.find(row => row.scenarioId === "sc-b");
    expect(baseline).toBeTruthy();
    expect(other).toBeTruthy();
    if (!baseline || !other) return;

    expect(baseline.delta.budget).toBeCloseTo(0, 6);
    expect(baseline.delta.durationDays).toBe(0);
    expect(baseline.delta.costPerPercent).toBeCloseTo(0, 6);

    const monthlyServiceBase = 150;
    expect(baseline.recurringServiceCost).toBeCloseTo(
      baseline.cashFlow.length * monthlyServiceBase,
      6
    );
    expect(other.recurringServiceCost).toBeCloseTo(
      other.cashFlow.length * monthlyServiceBase,
      6
    );
    expect(other.costPerPercent).toBeCloseTo(other.totalBudget / 100, 6);

    expect(other.delta.budget).toBeGreaterThan(0);
    expect(other.delta.durationDays).toBeLessThan(0);
    expect(other.totalHeadcount).toBe(1);
    expect(other.totalWeeklyLoadHours).toBeCloseTo(60, 6);
    expect(other.totalRequiredWeeklyCapacityHours).toBeGreaterThan(0);
  });

  it("берёт бюджет сценария из сохранённого расчёта бюджета цикла", () => {
    const scenario = {
      ...createScenario("sc-cycle-budget", "Cycle budget", 200),
      calculatedSchedule: {
        calculatedAt: "2026-01-01T00:00:00.000Z",
        inputHash: "hash",
        slots: [],
        totalDurationDays: 10,
        totalCalendarDays: 14,
        forecastStart: "2026-01-05",
        forecastFinish: "2026-01-18",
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
      },
    } satisfies Scenario;

    const rows = buildScenarioComparisonRows({
      items: [{ scenario, metrics: calcMetrics(scenario.lines) }],
      catalog,
      serviceExpenses,
      projectStartDate,
      baselineScenarioId: scenario.id,
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]?.laborCost).toBeCloseTo(2000, 6);
    expect(rows[0]?.recurringServiceCost).toBeCloseTo(900, 6);
    expect(rows[0]?.totalBudget).toBeCloseTo(2900, 6);
    expect(rows[0]?.cashFlow.reduce((sum, month) => sum + month.totalCost, 0)).toBeCloseTo(2900, 6);
  });

  it("показывает дефицит роли и bottleneck-insight при недостаточной weekly capacity", () => {
    const constrainedCatalog: ScenarioCatalog = {
      ...catalog,
      resources: [
        {
          ...resources[0],
          id: "res-low-design",
          maxUnits: 10,
          hourlyRate: 20,
        },
      ],
      resourceLoads: [
        {
          id: "load-low-design",
          resourceId: "res-low-design",
          effectiveDate: new Date(2026, 0, 1),
          maxUnits: 10,
        },
      ],
    };

    const scenario = {
      ...createScenario("sc-tight", "Tight", 400),
      lines: [
        {
          id: "line-tight",
          taskTypeId: "tt-design",
          units: 400,
          assignments: [{ resourceId: "res-low-design" }],
          dependencies: [],
        },
      ],
    };

    const rows = buildScenarioComparisonRows({
      items: [
        {
          scenario,
          metrics: calculateScenarioMetrics(scenario.lines, {
            projectStartDate,
            groups: [{ id: "g-1" }],
            taskTypes,
            workNorms,
            resources: constrainedCatalog.resources,
            resourceLoads: constrainedCatalog.resourceLoads,
            resourceCalendars,
          }),
        },
      ],
      catalog: constrainedCatalog,
      serviceExpenses,
      projectStartDate,
      baselineScenarioId: scenario.id,
    });

    expect(rows).toHaveLength(1);
    const role = rows[0]?.roleBreakdown[0];
    expect(role).toBeTruthy();
    if (!role) return;
    expect(role.weeklyShortageHours).toBeGreaterThan(0);
    expect(role.schedulePressure).toBeGreaterThan(1);
    expect(rows[0]?.bottleneckInsights[0]?.roleId).toBe(role.roleId);
  });

  it("выбирает top-2 сценария по метрике", () => {
    const scenario1 = createScenario("s1", "S1", 200, "res-design");
    const scenario2 = createScenario("s2", "S2", 200, "res-fast");
    const scenario3 = createScenario("s3", "S3", 200, "res-slow");
    const rows = buildScenarioComparisonRows({
      items: [
        { scenario: scenario1, metrics: calcMetrics(scenario1.lines) },
        { scenario: scenario2, metrics: calcMetrics(scenario2.lines) },
        { scenario: scenario3, metrics: calcMetrics(scenario3.lines) },
      ],
      catalog,
      serviceExpenses,
      projectStartDate,
      baselineScenarioId: "s1",
    });

    const metrics: TopMetric[] = ["balance", "duration", "budget", "cost_per_percent"];
    metrics.forEach(metric => {
      const top = selectTopScenarioRows(rows, metric, 2);
      expect(top.length).toBe(2);
    });

    const topByDuration = selectTopScenarioRows(rows, "duration", 2);
    expect(topByDuration[0].durationDays).toBeLessThanOrEqual(topByDuration[1].durationDays);
  });

  it("блокирует сравнение сценария с другим scopeHash до score и delta", () => {
    const baseline = createScenario("scope-base", "Base", 200);
    const differentScope = createScenario("scope-other", "Other", 201, "res-fast");

    const rows = buildScenarioComparisonRows({
      items: [
        { scenario: baseline, metrics: calcMetrics(baseline.lines) },
        { scenario: differentScope, metrics: calcMetrics(differentScope.lines) },
      ],
      catalog,
      serviceExpenses,
      projectStartDate,
      baselineScenarioId: baseline.id,
    });

    expect(rows.map(row => row.scenarioId)).toEqual([baseline.id]);
    expect(rows[0]?.forecastLedger.formulaVersion).toBe("forecast-ledger/v1");
    expect(rows[0]?.forecastLedger.totalCost).toBe(rows[0]?.totalBudget);
  });
});
