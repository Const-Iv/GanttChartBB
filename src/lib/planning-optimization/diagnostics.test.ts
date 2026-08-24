import { describe, expect, it } from "vitest";

import { buildPlanningStopDiagnostics } from "@/lib/planning-optimization/diagnostics";
import { buildPlanningContribution, buildPlanningRiskProfile } from "@/lib/planning-optimization/risk";
import type { PlanningStopCode } from "@/lib/planning-optimization/types";

const stopCodes: PlanningStopCode[] = [
  "resource_capacity_shortage",
  "required_role_unavailable",
  "deadline_unreachable_in_checked_space",
  "budget_deficit",
  "wip_too_low",
  "wip_contention",
  "dependency_cycle",
  "calendar_no_working_intervals",
  "fixed_scope_conflict",
  "objective_plateau",
];

describe("planning optimization diagnostics", () => {
  it.each(stopCodes)("creates %s only from explicit evidence", code => {
    const diagnostics = buildPlanningStopDiagnostics({
      [code]: {
        affectedObjectIds: ["b", "a", "a"],
        currentValue: 2,
        requiredChange: 1,
        direction: "increase",
        evidence: [`evidence:${code}`],
      },
    });
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      code,
      affectedObjectIds: ["a", "b"],
      currentValue: 2,
      requiredChange: 1,
    });
    expect(diagnostics[0].targetControl).toBeTruthy();
  });

  it("does not invent advice without evidence and marks missing risk inputs as not assessed", () => {
    expect(buildPlanningStopDiagnostics({})).toEqual([]);
    const risk = buildPlanningRiskProfile({ hardBlockerCount: 0 });
    expect(risk.find(item => item.code === "hard_blockers")?.assessed).toBe(true);
    expect(risk.filter(item => item.code !== "hard_blockers").every(item =>
      !item.assessed && item.explanation.startsWith("Не оценено")
    )).toBe(true);
  });

  it("keeps a no-op contribution at zero without an interaction residue", () => {
    const metrics = {
      durationDays: 10,
      totalBudget: 100,
      finishDate: "2026-09-01",
      balanceScore: 2,
    };
    expect(buildPlanningContribution({
      baseline: metrics,
      candidate: metrics,
      source: "optimizer",
    })).toEqual([
      { pmInputs: 0, optimizerLevers: 0, interactionResidual: 0, unit: "days" },
      { pmInputs: 0, optimizerLevers: 0, interactionResidual: 0, unit: "currency" },
    ]);
  });
});
