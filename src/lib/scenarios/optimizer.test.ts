import { describe, expect, it } from "vitest";
import { resolveReportingPeriodForDate } from "@/lib/reportingCalendar";
import { optimizeScenarioTeam } from "@/lib/scenarios/optimizer";
import { formatProjectDateKey, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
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

  it("строит frontier и ускоряет сценарий за счет распределения по существующим сотрудникам той же роли", () => {
    const resources: Resource[] = [
      {
        id: "res-d-1",
        firstName: "Designer",
        lastName: "One",
        roleId: "role-design",
        color: "#FBBF24",
        maxUnits: 40,
        hourlyRate: 50,
        isActive: true,
      },
      {
        id: "res-d-2",
        firstName: "Designer",
        lastName: "Two",
        roleId: "role-design",
        color: "#FBBF24",
        maxUnits: 40,
        hourlyRate: 50,
        isActive: true,
      },
    ];
    const catalog = buildCatalog({ resources });

    const scenario: Scenario = {
      id: "sc-duration",
      name: "Duration scenario",
      createdAt: new Date(2026, 0, 1),
      startDate: new Date(projectStartDate),
      lines: [
        {
          id: "line-1",
          taskTypeId: "tt-design",
          units: 80,
          assignments: [{ resourceId: "res-d-1" }],
          dependencies: [],
        },
        {
          id: "line-2",
          taskTypeId: "tt-design",
          units: 80,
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
    expect(result.methodology.baselineScopeHash).toBeTruthy();
    expect(result.methodology.paretoIds).toContain(result.selectedCandidate?.id);
    expect(result.frontier.fastest).toBeTruthy();
    expect(result.selectedCandidate).toBeTruthy();
    expect(result.selectedCandidate?.isParetoOptimal).toBe(true);
    expect(result.selectedCandidate?.row.durationDays).toBeLessThan(result.before.durationDays);
    expect(result.selectedCandidate?.changes.some(change => change.type === "assignment")).toBe(true);
  });

  it("бюджетный режим выбирает существующего более дешевого сотрудника и не мутирует каталог", () => {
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
    const catalogBefore = JSON.stringify(catalog);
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

    expect(result.selectedCandidate).toBeTruthy();
    expect(result.selectedCandidate?.row.totalBudget).toBeLessThan(result.before.totalBudget);
    expect(result.selectedCandidate?.lines[0]?.assignments?.[0]?.resourceId).toBe("res-cheap");
    expect(result.selectedCandidate?.iterationCount).toBe(1);
    expect(result.frontier.alternatives.length).toBeGreaterThanOrEqual(result.frontier.candidates.length);
    expect(result.selectedCandidate?.iterations[0]?.title).toBe("Переназначение строк");
    expect(result.selectedCandidate?.iterations[0]?.lineMoves[0]).toMatchObject({
      title: "Design",
      beforeResource: "Exp Designer",
      afterResource: "Cheap Designer",
    });
    expect(JSON.stringify(catalog)).toBe(catalogBefore);
    expect(result.selectedCandidate && "applyPatch" in result.selectedCandidate).toBe(false);
  });

  it("возвращает понятный fallback без фиктивного улучшения", () => {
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
    expect(result.fallbackMessage).toContain("не найдены");
    expect(result.fallbackMessage).toContain("Каталог");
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
        changes: candidate.changes,
        planningConstraint: candidate.planningConstraint,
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

  it("сохраняет объем работ, зависимости, эпики и interchangeableRoleIds в альтернативе", () => {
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
    const originalLine = {
      id: "line-1",
      taskTypeId: "tt-design",
      units: 7,
      customHoursPerUnit: 3.5,
      assignments: [{ resourceId: "res-expensive" }],
      dependencies: [{ predecessorLineId: "line-0", type: "FS" as const, lag: 0 }],
      epicId: "epic-1",
      epicName: "Checkout",
      epicGroupId: "group-1",
      epicGroupName: "Product",
      epicGroupOrder: 2,
      epicTypeOrder: 3,
    };
    const scenario: Scenario = {
      id: "sc-preserve",
      name: "Preserve scenario",
      createdAt: new Date(2026, 0, 1),
      startDate: new Date(projectStartDate),
      lines: [originalLine],
      calculatedSchedule: null,
      planningConstraint: {
        mode: "cycle_budget",
        cycleBudget: 10000,
        cycleSource: "project_reporting_periods",
        includeServices: true,
        activeBlockLimitPerResource: 2,
        interchangeableRoleIds: ["role-other"],
      },
    };
    const scenarioBefore = JSON.stringify(scenario);

    const result = optimizeScenarioTeam({
      scenario,
      projectStartDate,
      catalog,
      serviceExpenses: emptyServices,
      mode: "budget",
    });

    const selected = result.selectedCandidate;
    expect(selected, JSON.stringify(result)).toBeTruthy();
    if (!selected) return;
    expect(selected.lines[0]).toMatchObject({
      units: originalLine.units,
      customHoursPerUnit: originalLine.customHoursPerUnit,
      dependencies: originalLine.dependencies,
      epicId: originalLine.epicId,
      epicName: originalLine.epicName,
      epicGroupId: originalLine.epicGroupId,
      epicGroupName: originalLine.epicGroupName,
      epicGroupOrder: originalLine.epicGroupOrder,
      epicTypeOrder: originalLine.epicTypeOrder,
    });
    expect(selected.planningConstraint.interchangeableRoleIds).toEqual(["role-other"]);
    expect(selected.lines[0]?.assignments?.[0]?.resourceId).toBe("res-cheap");
    expect(JSON.stringify(scenario)).toBe(scenarioBefore);
  });

  it("сохраняет даты сценария в календаре GMT+3 независимо от часового пояса процесса", () => {
    const originalTimezone = process.env.TZ;
    const timezones = [
      "Europe/Moscow",
      "Asia/Yekaterinburg",
      "America/New_York",
      "Pacific/Kiritimati",
      "Pacific/Pago_Pago",
    ];

    try {
      const runTimezoneScenario = (
        timezone: string,
        dateKey: string,
        targetDeadline?: string,
      ) => {
        process.env.TZ = timezone;
        const startDate = parseProjectDateKey(dateKey);
        const reportingPeriod = resolveReportingPeriodForDate("cycle", startDate);
        if (!reportingPeriod) throw new Error("Expected reporting cycle.");
        const resources: Resource[] = [
          {
            id: "res-timezone",
            firstName: "Timezone",
            lastName: "Stable",
            roleId: "role-design",
            color: "#FBBF24",
            maxUnits: 40,
            hourlyRate: 50,
            isActive: true,
          },
        ];
        const scenario: Scenario = {
          id: `sc-timezone-${timezone}-${dateKey}`,
          name: "Timezone scenario",
          createdAt: startDate,
          startDate,
          lines: [
            {
              id: "line-timezone",
              taskTypeId: "tt-design",
              units: 8,
              assignments: [{ resourceId: "res-timezone" }],
              dependencies: [],
            },
          ],
          calculatedSchedule: null,
          planningConstraint: {
            mode: "cycle_budget",
            cycleBudget: 100_000,
            cycleSource: "project_reporting_periods",
            includeServices: true,
            activeBlockLimitPerResource: 2,
            interchangeableRoleIds: [],
            targetDeadline,
          },
        };

        const result = optimizeScenarioTeam({
          scenario,
          projectStartDate: startDate,
          catalog: buildCatalog({ resources }),
          serviceExpenses: emptyServices,
          reportingPeriods: [reportingPeriod],
          mode: "duration",
          limits: { maxAddedResourcesPerRole: 0, accelerationFactors: [1.15] },
        });

        return {
          startDate: formatProjectDateKey(result.before.startDate),
          startTimestamp: result.before.startDate.getTime(),
          finishDate: formatProjectDateKey(result.before.finishDate),
        };
      };
      const results = timezones.map((timezone) => ({
        timezone,
        ...runTimezoneScenario(timezone, "2026-08-19"),
      }));

      expect(results, JSON.stringify(results)).toEqual(
        timezones.map((timezone) => ({
          timezone,
          startDate: "2026-08-19",
          startTimestamp: parseProjectDateKey("2026-08-19").getTime(),
          finishDate: "2026-08-19",
        }))
      );
      expect(runTimezoneScenario("Pacific/Kiritimati", "2026-08-23")).toEqual({
        startDate: "2026-08-23",
        startTimestamp: parseProjectDateKey("2026-08-23").getTime(),
        finishDate: "2026-08-24",
      });
      expect(() =>
        runTimezoneScenario("Europe/Moscow", "2026-08-19", "2026-02-30")
      ).not.toThrow();
    } finally {
      if (originalTimezone === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = originalTimezone;
      }
    }
  });
});
