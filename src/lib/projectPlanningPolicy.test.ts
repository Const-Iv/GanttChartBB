import { describe, expect, it } from "vitest";

import { deserializeSnapshot, serializeSnapshot } from "@/lib/api";
import { createInitialSnapshot } from "@/lib/initialState";
import * as projectPlanningPolicyModule from "@/lib/projectPlanningPolicy";

describe("project planning policy", () => {
  it.each(["percent", "days"] as const)("preserves the %s deadline buffer across a period replan", mode => {
    const previous = projectPlanningPolicyModule.normalizeProjectPlanningPolicy({
      deadlineBufferMode: mode, deadlineBufferValue: 15, budgetReservePercent: 15,
    });
    const next = projectPlanningPolicyModule.createProjectPlanningPolicyFromPeriodReplan(7, previous);
    expect(next).toMatchObject({ activeBlockLimitPerResource: 7, deadlineBufferMode: mode,
      deadlineBufferValue: 15, budgetReservePercent: 15, source: "period_replan" });
    const snapshot = { ...createInitialSnapshot(), planningPolicy: next };
    expect(deserializeSnapshot(serializeSnapshot(snapshot)).planningPolicy).toEqual(next);
  });

  it("hydrates a legacy project with an explicit WIP default and provenance", () => {
    const legacyDto = serializeSnapshot(createInitialSnapshot()) as Record<string, unknown>;
    delete legacyDto.planningPolicy;

    const restored = deserializeSnapshot(legacyDto as never) as unknown as {
      planningPolicy: Record<string, unknown>;
    };

    expect(restored.planningPolicy).toEqual({
      activeBlockLimitPerResource: 5,
      source: "legacy_default",
      sourceScenarioId: null,
      deadlineBufferMode: "none",
      deadlineBufferValue: 0,
    });
  });

  it("round-trips normalized scenario WIP provenance", () => {
    const snapshot = {
      ...createInitialSnapshot(),
      planningPolicy: {
        activeBlockLimitPerResource: 8.4,
        source: "scenario",
        sourceScenarioId: "scenario-1",
      },
    } as ReturnType<typeof createInitialSnapshot> & {
      planningPolicy: Record<string, unknown>;
    };

    const restored = deserializeSnapshot(serializeSnapshot(snapshot)) as unknown as {
      planningPolicy: Record<string, unknown>;
    };

    expect(restored.planningPolicy).toEqual({
      activeBlockLimitPerResource: 8,
      source: "scenario",
      sourceScenarioId: "scenario-1",
      deadlineBufferMode: "none",
      deadlineBufferValue: 0,
    });
  });

  it("creates the project policy from the selected scenario WIP", () => {
    const createFromScenario = (
      projectPlanningPolicyModule as unknown as {
        createProjectPlanningPolicyFromScenario?: (input: {
          scenarioId: string;
          planningConstraint: { activeBlockLimitPerResource?: number | null } | null;
        }) => Record<string, unknown>;
      }
    ).createProjectPlanningPolicyFromScenario;

    expect(createFromScenario).toBeTypeOf("function");
    expect(createFromScenario?.({
      scenarioId: "scenario-7",
      planningConstraint: { activeBlockLimitPerResource: 6.2 },
    })).toEqual({
      activeBlockLimitPerResource: 6,
      source: "scenario",
      sourceScenarioId: "scenario-7",
      deadlineBufferMode: "none",
      deadlineBufferValue: 0,
    });
  });

  it("creates the project policy from an applied period replan", () => {
    const createFromPeriodReplan = (
      projectPlanningPolicyModule as unknown as {
        createProjectPlanningPolicyFromPeriodReplan?: (
          activeBlockLimitPerResource: number | null | undefined
        ) => Record<string, unknown>;
      }
    ).createProjectPlanningPolicyFromPeriodReplan;

    expect(createFromPeriodReplan).toBeTypeOf("function");
    expect(createFromPeriodReplan?.(6)).toEqual({
      activeBlockLimitPerResource: 6,
      source: "period_replan",
      sourceScenarioId: null,
      deadlineBufferMode: "none",
      deadlineBufferValue: 0,
    });
  });
});
