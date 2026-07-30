import { describe, expect, it } from "vitest";

import {
  completeProjectCalculation,
  createProjectCalculationState,
  failProjectCalculation,
  invalidateProjectCalculation,
  isProjectCalculationCurrent,
  startProjectCalculation,
} from "@/lib/calculation/projectCalculationState";

describe("project calculation revision state", () => {
  it("keeps the last good snapshot while inputs become stale", () => {
    const started = startProjectCalculation(createProjectCalculationState<string>());
    const fresh = completeProjectCalculation({
      state: started,
      sourceRevision: 0,
      snapshot: "revision-0",
    }).state;
    const stale = invalidateProjectCalculation(fresh);

    expect(isProjectCalculationCurrent(fresh)).toBe(true);
    expect(stale).toMatchObject({
      inputRevision: 1,
      calculatedRevision: 0,
      status: "stale",
      snapshot: "revision-0",
    });
    expect(isProjectCalculationCurrent(stale)).toBe(false);
  });

  it("does not start a second calculation while one is running", () => {
    const started = startProjectCalculation(createProjectCalculationState<string>());
    expect(startProjectCalculation(started)).toBe(started);
  });

  it("discards revision N when inputs move to N+1 during the run", () => {
    const started = startProjectCalculation(createProjectCalculationState<string>());
    const changedDuringRun = invalidateProjectCalculation(started);
    const completion = completeProjectCalculation({
      state: changedDuringRun,
      sourceRevision: 0,
      snapshot: "obsolete",
    });

    expect(completion.accepted).toBe(false);
    expect(completion.state).toMatchObject({
      inputRevision: 1,
      calculatedRevision: null,
      sourceRevision: null,
      status: "stale",
      snapshot: null,
    });
  });

  it("keeps last-good data and exposes retry state after an error", () => {
    const initialRun = startProjectCalculation(createProjectCalculationState<string>());
    const fresh = completeProjectCalculation({
      state: initialRun,
      sourceRevision: 0,
      snapshot: "last-good",
    }).state;
    const stale = invalidateProjectCalculation(fresh);
    const retry = startProjectCalculation(stale);
    const failed = failProjectCalculation({
      state: retry,
      sourceRevision: 1,
      error: "calculation failed",
    });

    expect(failed).toMatchObject({
      calculatedRevision: 0,
      status: "error",
      snapshot: "last-good",
      error: "calculation failed",
    });
    expect(isProjectCalculationCurrent(failed)).toBe(false);
  });
});
