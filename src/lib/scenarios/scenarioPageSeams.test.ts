import { describe, expect, it } from "vitest";

import {
  calculateScenarioScheduleIteratively,
  calculateScenarioScheduleWithValidation,
  migrateLegacyScenarioLines,
  normalizeScenarioLines,
} from "@/lib/scenarios/scenarioPageSeams";
import type { ScenarioCatalog, ScenarioLine } from "@/lib/types";

describe("scenarioPageSeams", () => {
  it("normalizes scenario lines with default FS dependency and zero lag", () => {
    const lines: ScenarioLine[] = [
      {
        id: "line-1",
        taskTypeId: "task-type-1",
        units: 1.4,
      },
      {
        id: "line-2",
        taskTypeId: "task-type-2",
        roleId: "role-methodist",
        units: 2.6,
      },
    ];

    const normalized = normalizeScenarioLines(lines);

    expect(normalized[0].units).toBe(1);
    expect(normalized[1].units).toBe(3);
    expect(normalized[1].dependencies).toEqual([
      { predecessorLineId: "line-1", type: "FS", lag: 0 },
    ]);
    expect(normalized[1].roleId).toBe("role-methodist");
  });

  it("migrates legacy hoursOverride and strips deprecated assignment fields", () => {
    const lines = [
      {
        id: "line-1",
        taskTypeId: "task-type-1",
        roleId: "role-methodist",
        units: 1,
        assignments: [
          {
            resourceId: "res-1",
            loadHours: 16,
            units: 100,
          },
        ],
        hoursOverride: 6,
      },
    ] as unknown as Array<ScenarioLine & { hoursOverride?: number }>;

    const migrated = migrateLegacyScenarioLines(lines);

    expect(migrated[0].customHoursPerUnit).toBe(6);
    expect(migrated[0].roleId).toBe("role-methodist");
    expect(migrated[0].assignments).toEqual([{ resourceId: "res-1" }]);
  });

  it("builds validated scenario schedule through extracted runner", () => {
    const catalog: ScenarioCatalog = {
      roles: [],
      taskTypes: [
        {
          id: "task-type-1",
          name: "Task Type",
          preferredRoleIds: [],
          defaultUnits: 1,
        },
      ],
      workNorms: [
        {
          id: "norm-1",
          taskTypeId: "task-type-1",
          unitCount: 1,
          unitName: "шт",
          minutesPerUnit: 480,
        },
      ],
      resources: [
        {
          id: "res-1",
          firstName: "Иван",
          lastName: "Иванов",
          nickname: "",
          roleId: null,
          color: "#000000",
          maxUnits: 40,
          hourlyRate: 0,
          isActive: true,
        },
      ],
      resourceRates: [],
      resourceLoads: [],
      resourcePayments: [],
      resourceCalendars: [],
    };

    const result = calculateScenarioScheduleWithValidation(
      [
        {
          id: "line-1",
          taskTypeId: "task-type-1",
          units: 1,
          assignments: [{ resourceId: "res-1" }],
        },
      ],
      new Date("2026-03-16T00:00:00.000Z"),
      catalog,
    );

    expect(result).not.toBeNull();
    expect(result?.schedule.slots).toHaveLength(1);
    expect(result?.unfixableErrors).toEqual([]);
  });

  it("runs iterative scenario calculation without changing manual planning limits", () => {
    const catalog: ScenarioCatalog = {
      roles: [],
      taskTypes: [
        {
          id: "task-type-1",
          name: "Task Type",
          preferredRoleIds: [],
          defaultUnits: 1,
        },
      ],
      workNorms: [
        {
          id: "norm-1",
          taskTypeId: "task-type-1",
          unitCount: 1,
          unitName: "шт",
          minutesPerUnit: 480,
        },
      ],
      resources: [
        {
          id: "res-1",
          firstName: "Иван",
          lastName: "Иванов",
          nickname: "",
          roleId: null,
          color: "#000000",
          maxUnits: 40,
          hourlyRate: 100,
          isActive: true,
        },
      ],
      resourceRates: [],
      resourceLoads: [],
      resourcePayments: [],
      resourceCalendars: [],
    };

    const result = calculateScenarioScheduleIteratively(
      [
        {
          id: "line-1",
          taskTypeId: "task-type-1",
          units: 3,
          assignments: [{ resourceId: "res-1" }],
        },
      ],
      new Date("2026-03-16T00:00:00.000Z"),
      catalog,
      null,
      {
        planningConstraint: {
          mode: "none",
          cycleBudget: null,
          targetDeadline: null,
          cycleSource: "project_reporting_periods",
          includeServices: true,
          activeBlockLimitPerResource: 3,
          interchangeableRoleIds: [],
        },
        reportingPeriods: [],
        serviceExpenses: [],
      },
    );

    expect(result).not.toBeNull();
    expect(result?.schedule.iterationDiagnostics?.stopReason).toBe("fixed_constraints_optimized");
    expect(result?.schedule.iterationDiagnostics?.iterations.length).toBeGreaterThan(1);
    expect(result?.schedule.iterationDiagnostics?.selectedIteration).toBeGreaterThanOrEqual(1);
    expect(
      result?.schedule.iterationDiagnostics?.iterations.every(
        iteration =>
          iteration.activeBlockLimitPerResource !== null &&
          iteration.activeBlockLimitPerResource === 3,
      ),
    ).toBe(true);
  });

  it("keeps single pass diagnostics when no planning context is provided", () => {
    const catalog: ScenarioCatalog = {
      roles: [],
      taskTypes: [
        {
          id: "task-type-1",
          name: "Task Type",
          preferredRoleIds: [],
          defaultUnits: 1,
        },
      ],
      workNorms: [
        {
          id: "norm-1",
          taskTypeId: "task-type-1",
          unitCount: 1,
          unitName: "шт",
          minutesPerUnit: 480,
        },
      ],
      resources: [
        {
          id: "res-1",
          firstName: "Иван",
          lastName: "Иванов",
          nickname: "",
          roleId: null,
          color: "#000000",
          maxUnits: 40,
          hourlyRate: 100,
          isActive: true,
        },
      ],
      resourceRates: [],
      resourceLoads: [],
      resourcePayments: [],
      resourceCalendars: [],
    };

    const result = calculateScenarioScheduleIteratively(
      [
        {
          id: "line-1",
          taskTypeId: "task-type-1",
          units: 1,
          assignments: [{ resourceId: "res-1" }],
        },
      ],
      new Date("2026-03-16T00:00:00.000Z"),
      catalog,
    );

    expect(result).not.toBeNull();
    expect(result?.schedule.iterationDiagnostics).toMatchObject({
      selectedIteration: 1,
      stopReason: "single_pass",
    });
    expect(result?.schedule.iterationDiagnostics?.iterations).toHaveLength(1);
  });
});
