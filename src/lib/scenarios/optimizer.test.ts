import { describe, expect, it } from "vitest";
import { optimizeScenarioTeam } from "@/lib/scenarios/optimizer";
import type {
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ResourceRateEntry,
  Scenario,
  ScenarioCatalog,
  ServiceExpense,
  TaskType,
  WorkNorm,
} from "@/lib/types";

describe("optimizer", () => {
  const projectStartDate = new Date(2026, 0, 5);

  const taskTypes: TaskType[] = [
    { id: "tt-design", name: "Design", preferredRoleIds: ["role-design"], defaultUnits: 1 },
  ];

  const workNorms: WorkNorm[] = [
    { id: "wn-design", taskTypeId: "tt-design", unitCount: 1, minutesPerUnit: 60 },
  ];

  const emptyServices: ServiceExpense[] = [];

  const buildCatalog = (params: {
    resources: Resource[];
    resourceRates?: ResourceRateEntry[];
    resourceLoads?: ResourceLoadEntry[];
    resourceCalendars?: ResourceCalendar[];
  }): ScenarioCatalog => ({
    roles: [{ id: "role-design", name: "Дизайн", color: "#FBBF24" }],
    taskTypes,
    workNorms,
    resources: params.resources,
    resourceRates: params.resourceRates || [],
    resourceLoads: params.resourceLoads || [],
    resourcePayments: [],
    resourceCalendars: params.resourceCalendars || [],
  });

  it("строит frontier и ускоряет сценарий за счет усиления bottleneck-роли", () => {
    const resources: Resource[] = [
      {
        id: "res-d-1",
        firstName: "Designer",
        lastName: "LowLoad",
        roleId: "role-design",
        color: "#FBBF24",
        maxUnits: 10,
        hourlyRate: 50,
        isActive: true,
      },
    ];
    const resourceLoads: ResourceLoadEntry[] = [
      {
        id: "load-res-d-1",
        resourceId: "res-d-1",
        effectiveDate: new Date(2026, 0, 1),
        maxUnits: 10,
      },
    ];
    const catalog = buildCatalog({ resources, resourceLoads });

    const scenario: Scenario = {
      id: "sc-duration",
      name: "Duration scenario",
      createdAt: new Date(2026, 0, 1),
      startDate: new Date(projectStartDate),
      lines: [
        {
          id: "line-1",
          taskTypeId: "tt-design",
          units: 160,
          assignments: [{ resourceId: "res-d-1" }],
          dependencies: [],
        },
      ],
      calculatedSchedule: null,
    };

    const result = optimizeScenarioTeam({
      scenario,
      projectStartDate,
      catalog,
      serviceExpenses: emptyServices,
      mode: "duration",
    });

    expect(result.frontier.candidates.length).toBeGreaterThan(0);
    expect(result.frontier.fastest).toBeTruthy();
    expect(result.selectedCandidate).toBeTruthy();
    expect(result.selectedCandidate?.row.durationDays).toBeLessThanOrEqual(result.before.durationDays);
    expect(result.selectedCandidate?.bottleneckInsights.some(insight => insight.roleId === "role-design")).toBe(true);
  });

  it("бюджетный режим выбирает только кандидата с экономией", () => {
    const resources: Resource[] = [
      {
        id: "res-d-1",
        firstName: "Designer",
        lastName: "LowLoad",
        roleId: "role-design",
        color: "#FBBF24",
        maxUnits: 10,
        hourlyRate: 50,
        isActive: true,
      },
    ];
    const resourceLoads: ResourceLoadEntry[] = [
      {
        id: "load-res-d-1",
        resourceId: "res-d-1",
        effectiveDate: new Date(2026, 0, 1),
        maxUnits: 10,
      },
    ];
    const catalog = buildCatalog({ resources, resourceLoads });
    const scenario: Scenario = {
      id: "sc-budget-no-saving",
      name: "Budget no saving scenario",
      createdAt: new Date(2026, 0, 1),
      startDate: new Date(projectStartDate),
      lines: [
        {
          id: "line-1",
          taskTypeId: "tt-design",
          units: 160,
          assignments: [{ resourceId: "res-d-1" }],
          dependencies: [],
        },
      ],
      calculatedSchedule: null,
    };

    const result = optimizeScenarioTeam({
      scenario,
      projectStartDate,
      catalog,
      serviceExpenses: emptyServices,
      mode: "budget",
    });

    expect(result.frontier.candidates.length).toBeGreaterThan(0);
    if (result.selectedCandidate) {
      expect(result.selectedCandidate.row.totalBudget).toBeLessThan(result.before.totalBudget);
    }
  });

  it("скрывает варианты без улучшения и не показывает фиктивный нулевой эффект", () => {
    const resources: Resource[] = [
      {
        id: "res-d-1",
        firstName: "Designer",
        lastName: "Maxed",
        roleId: "role-design",
        color: "#FBBF24",
        maxUnits: 40,
        hourlyRate: 50,
        isActive: true,
      },
    ];
    const resourceLoads: ResourceLoadEntry[] = [
      {
        id: "load-res-d-1",
        resourceId: "res-d-1",
        effectiveDate: new Date(2026, 0, 1),
        maxUnits: 40,
      },
    ];
    const catalog = buildCatalog({ resources, resourceLoads });
    const scenario: Scenario = {
      id: "sc-no-op",
      name: "No-op scenario",
      createdAt: new Date(2026, 0, 1),
      startDate: new Date(projectStartDate),
      lines: [
        {
          id: "line-1",
          taskTypeId: "tt-design",
          units: 40,
          assignments: [{ resourceId: "res-d-1" }],
          dependencies: [],
        },
      ],
      calculatedSchedule: null,
    };

    const result = optimizeScenarioTeam({
      scenario,
      projectStartDate,
      catalog,
      serviceExpenses: emptyServices,
      mode: "duration",
      limits: { maxAddedResourcesPerRole: 0 },
    });

    expect(result.frontier.candidates).toHaveLength(0);
    expect(result.selectedCandidate).toBeNull();
    expect(result.improved).toBe(false);
  });

  it("схлопывает одинаковые кандидаты после одинаковых acceleration factors", () => {
    const resources: Resource[] = [
      {
        id: "res-d-1",
        firstName: "Designer",
        lastName: "LowLoad",
        roleId: "role-design",
        color: "#FBBF24",
        maxUnits: 10,
        hourlyRate: 50,
        isActive: true,
      },
    ];
    const resourceLoads: ResourceLoadEntry[] = [
      {
        id: "load-res-d-1",
        resourceId: "res-d-1",
        effectiveDate: new Date(2026, 0, 1),
        maxUnits: 10,
      },
    ];
    const catalog = buildCatalog({ resources, resourceLoads });
    const scenario: Scenario = {
      id: "sc-dedupe",
      name: "Dedupe scenario",
      createdAt: new Date(2026, 0, 1),
      startDate: new Date(projectStartDate),
      lines: [
        {
          id: "line-1",
          taskTypeId: "tt-design",
          units: 160,
          assignments: [{ resourceId: "res-d-1" }],
          dependencies: [],
        },
      ],
      calculatedSchedule: null,
    };

    const result = optimizeScenarioTeam({
      scenario,
      projectStartDate,
      catalog,
      serviceExpenses: emptyServices,
      mode: "duration",
      limits: { accelerationFactors: [1.5, 1.5, 1.5] },
    });

    const signatures = result.frontier.candidates.map(candidate =>
      JSON.stringify({
        durationDays: candidate.row.durationDays,
        totalBudget: candidate.row.totalBudget,
        actions: candidate.actions,
      })
    );
    expect(new Set(signatures).size).toBe(signatures.length);
  });

  it("вариант cheaper не ухудшает бюджет относительно baseline", () => {
    const resources: Resource[] = [
      {
        id: "res-expensive",
        firstName: "Exp",
        lastName: "Designer",
        roleId: "role-design",
        color: "#FBBF24",
        maxUnits: 40,
        hourlyRate: 120,
        isActive: true,
      },
      {
        id: "res-cheap",
        firstName: "Cheap",
        lastName: "Designer",
        roleId: "role-design",
        color: "#FBBF24",
        maxUnits: 40,
        hourlyRate: 40,
        isActive: true,
      },
    ];
    const catalog = buildCatalog({ resources });
    const scenario: Scenario = {
      id: "sc-budget",
      name: "Budget scenario",
      createdAt: new Date(2026, 0, 1),
      startDate: new Date(projectStartDate),
      lines: [
        {
          id: "line-1",
          taskTypeId: "tt-design",
          units: 80,
          assignments: [{ resourceId: "res-expensive" }],
          dependencies: [],
        },
      ],
      calculatedSchedule: null,
    };

    const result = optimizeScenarioTeam({
      scenario,
      projectStartDate,
      catalog,
      serviceExpenses: emptyServices,
      mode: "budget",
    });

    expect(result.frontier.cheapest).toBeTruthy();
    expect(result.frontier.cheapest?.row.totalBudget).toBeLessThanOrEqual(result.before.totalBudget);
  });

  it("applyPatch выбранного кандидата маппит role-level решение в ресурсы и назначения", () => {
    const resources: Resource[] = [
      {
        id: "res-d-1",
        firstName: "Designer",
        lastName: "One",
        roleId: "role-design",
        color: "#FBBF24",
        maxUnits: 10,
        hourlyRate: 80,
        isActive: true,
      },
    ];
    const catalog = buildCatalog({ resources });
    const scenario: Scenario = {
      id: "sc-limit",
      name: "Limit scenario",
      createdAt: new Date(2026, 0, 1),
      startDate: new Date(projectStartDate),
      lines: [
        {
          id: "line-1",
          taskTypeId: "tt-design",
          units: 120,
          assignments: [{ resourceId: "res-d-1" }],
          dependencies: [],
        },
      ],
      calculatedSchedule: null,
    };

    const result = optimizeScenarioTeam({
      scenario,
      projectStartDate,
      catalog,
      serviceExpenses: emptyServices,
      mode: "balance",
    });

    const selected = result.selectedCandidate;
    expect(selected).toBeTruthy();
    if (!selected) return;
    expect(selected.recommendations.length).toBeGreaterThan(0);
    expect(
      selected.applyPatch.resourcesUpsert.length +
        selected.applyPatch.resourceLoadsUpsert.length +
        selected.applyPatch.lineAssignments.length
    ).toBeGreaterThan(0);
  });
});
