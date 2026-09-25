import { describe, expect, it } from "vitest";
import { selectPeriodPlanningFrontier } from "./periodObjectives";
import type { PlanningFrontierDecision } from "./types";

const candidate = (id: string, day: number, cost: number | null, moves = 1): PlanningFrontierDecision => ({
  candidateId: id, label: id, isBaseline: id === "baseline", isParetoOptimal: true, dominatedById: null,
  semanticStateHash: id, metrics: { durationDays: day, totalBudget: 0, forecastAtCompletion: cost,
    finishDate: `2026-09-${String(day).padStart(2, "0")}`, balanceScore: 0, movedTaskCount: moves },
  valid: true, result: null, continuation: null, needsContinuation: false, stopCode: null,
  counters: { repairAttemptsUsed: 0, repairAttemptsLimit: 1, compactionPassesUsed: 0, compactionPassesLimit: 1 },
  progress: { version: 1, errorsBefore: 0, errorsAfter: 0, movedSlots: 0, finishDeltaDays: 0, costDelta: 0, frontierDelta: 0 },
  risk: [], contribution: [], diagnostics: [],
});

describe("period objectives over the saved feasible frontier", () => {
  it("retains the published incumbent when no improvement was found", () => {
    expect(selectPeriodPlanningFrontier([candidate("baseline", 4, 100, 0)])).toEqual({
      duration: "baseline", budget: "baseline", balance: "baseline",
    });
  });
  it("uses normalized minimax, independent of the former balance score and array order", () => {
    const frontier = [candidate("fast", 2, 1000), candidate("cheap", 10, 200), candidate("middle", 5, 500)];
    const expected = { duration: "fast", budget: "cheap", balance: "middle" };
    expect(selectPeriodPlanningFrontier(frontier)).toEqual(expected);
    expect(selectPeriodPlanningFrontier([...frontier].reverse())).toEqual(expected);
  });
  it("uses fewer changed tasks and then a stable id for an equal objective", () => {
    expect(selectPeriodPlanningFrontier([candidate("z", 5, 400, 2), candidate("b", 5, 400, 1), candidate("a", 5, 400, 1)]))
      .toEqual({ duration: "a", budget: "a", balance: "a" });
  });
  it("makes a constant dimension contribute zero", () => {
    expect(selectPeriodPlanningFrontier([candidate("short", 2, 0), candidate("long", 5, 0)]).balance).toBe("short");
    expect(selectPeriodPlanningFrontier([candidate("cheap", 2, 0), candidate("expensive", 2, 100)]).balance).toBe("cheap");
  });
  it("never turns unavailable full cost into the slot cost zero", () => {
    expect(selectPeriodPlanningFrontier([candidate("unknown", 1, null), candidate("known", 2, 100)]))
      .toEqual({ duration: "unknown", budget: "known", balance: "known" });
    expect(selectPeriodPlanningFrontier([candidate("unknown", 1, null)]).budget).toBeNull();
  });
  it("excludes invalid plans and missing finish dates", () => {
    const invalid = { ...candidate("invalid", 1, 0), valid: false };
    const missing = candidate("missing", 1, 0);
    missing.metrics.finishDate = "";
    expect(selectPeriodPlanningFrontier([invalid, missing])).toEqual({ duration: null, budget: null, balance: null });
  });
});
