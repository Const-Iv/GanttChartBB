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

  it("режим duration сокращает срок", () => {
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
      limits: {
        minLoadHoursPerWeek: 10,
        maxLoadHoursPerWeek: 40,
        loadStepHoursPerWeek: 5,
      },
    });

    expect(result.improved).toBe(true);
    expect(result.after.durationDays).toBeLessThan(result.before.durationDays);
    expect(result.actions.some(action => action.type === "load_change" || action.type === "add_hire")).toBe(true);
  });

  it("режим budget снижает бюджет через reassign на более дешевый ресурс", () => {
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

    expect(result.improved).toBe(true);
    expect(result.after.totalBudget).toBeLessThan(result.before.totalBudget);
    expect(result.actions.some(action => action.type === "reassign_line")).toBe(true);
    expect(result.applyPatch.lineAssignments.length).toBeGreaterThan(0);
  });

  it("соблюдает лимит по добавлению сотрудников", () => {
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
      mode: "duration",
      limits: {
        maxAddedResourcesPerRole: 0,
      },
    });

    expect(result.actions.some(action => action.type === "add_hire")).toBe(false);
    expect(result.applyPatch.resourcesUpsert.length).toBe(0);
  });
});
