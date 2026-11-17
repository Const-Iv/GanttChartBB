import { describe, expect, it } from "vitest";
import { calculateBudgetReserve, parseBudgetReservePercent } from "./budgetReserve";
import { serializeSnapshot, deserializeSnapshot } from "./api";
import { createInitialSnapshot } from "./initialState";
import { createProjectPlanningPolicyFromPeriodReplan, createProjectPlanningPolicyFromScenario,
  normalizeProjectPlanningPolicy } from "./projectPlanningPolicy";

describe("budget reserve", () => {
  it("excludes administration but includes services without reserving actuals", () => {
    expect(calculateBudgetReserve(...[300, 15, 100] as [number, number, number])).toEqual({ reserve: 30, total: 330 });
  });

  it("uses the full unrounded plan and rounds money to cents", () => {
    expect(calculateBudgetReserve(15748.45, 15)).toEqual({ reserve: 2362.27, total: 18110.72 });
    expect(calculateBudgetReserve(15748.45, 0)).toEqual({ reserve: 0, total: 15748.45 });
    expect(calculateBudgetReserve(100, 1.005)).toEqual({ reserve: 1.01, total: 101.01 });
    expect(calculateBudgetReserve(200, 12.5)).toEqual({ reserve: 25, total: 225 });
    expect(calculateBudgetReserve(300, 12.5)).toEqual({ reserve: 37.5, total: 337.5 });
    expect(calculateBudgetReserve(15748.45, Number.MAX_VALUE)).toBeNull();
  });

  it.each(["", " ", "-1", "NaN", "Infinity", "1e2", "0x10", "12,3,4", "15%"])(
    "rejects invalid draft %s", input => expect(parseBudgetReservePercent(input)).toBeNull()
  );
  it.each([["0", 0], [" 12,5 ", 12.5], ["12.5", 12.5], ["150", 150]] as const)(
    "accepts decimal draft %s", (input, expected) => expect(parseBudgetReservePercent(input)).toBe(expected)
  );

  it("preserves only the setting through export, import and both planning transitions", () => {
    const original = createInitialSnapshot();
    const policy = normalizeProjectPlanningPolicy({ budgetReservePercent: 12.5 });
    const changed = { ...original, planningPolicy: policy };
    const restored = deserializeSnapshot(JSON.parse(JSON.stringify(serializeSnapshot(changed))));
    expect(restored.planningPolicy?.budgetReservePercent).toBe(12.5);
    expect(serializeSnapshot(restored)).toEqual(serializeSnapshot(changed));
    expect({ ...serializeSnapshot(changed), planningPolicy: undefined }).toEqual({
      ...serializeSnapshot(original), planningPolicy: undefined,
    });
    expect(createProjectPlanningPolicyFromPeriodReplan(4, policy).budgetReservePercent).toBe(12.5);
    expect(createProjectPlanningPolicyFromScenario({ scenarioId: "test", planningConstraint: null,
      previousPolicy: policy }).budgetReservePercent).toBe(12.5);
    expect(normalizeProjectPlanningPolicy(undefined).budgetReservePercent ?? 0).toBe(0);
    expect(normalizeProjectPlanningPolicy({ ...policy, budgetReservePercent: 0 }).budgetReservePercent ?? 0).toBe(0);
  });
});
