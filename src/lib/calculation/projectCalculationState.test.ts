import { describe, expect, it } from "vitest";

import {
  isProjectCalculationRequestCurrent,
  completeProjectCalculation,
  createProjectCalculationState,
  failProjectCalculation,
  invalidateProjectCalculation,
  isProjectCalculationCurrent,
  startProjectCalculation,
} from "@/lib/calculation/projectCalculationState";

describe("project calculation revision state", () => {
  it("rejects an obsolete request before it can be posted after yielding to paint", () => {
    const first = startProjectCalculation(createProjectCalculationState(), "first");
    expect(isProjectCalculationRequestCurrent(first, "first", 0)).toBe(true);
    const invalidated = invalidateProjectCalculation(first);
    expect(isProjectCalculationRequestCurrent(invalidated, "first", 0)).toBe(false);
    const second = startProjectCalculation(invalidated, "second");
    expect(isProjectCalculationRequestCurrent(second, "first", 0)).toBe(false);
    expect(isProjectCalculationRequestCurrent(second, "first", 1)).toBe(false);
    expect(isProjectCalculationRequestCurrent(second, "second", 1)).toBe(true);
  });

  it("keeps the last good snapshot while inputs become stale", () => {
    const started = startProjectCalculation(createProjectCalculationState<string>());
    const fresh = completeProjectCalculation({
      state: started,
      requestId: "project-calculation-0",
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
      requestId: "project-calculation-0",
      sourceRevision: 0,
      snapshot: "obsolete",
    });

    expect(completion.accepted).toBe(false);
    expect(completion.state).toMatchObject({
      inputRevision: 1,
      calculatedRevision: null,
      sourceRevision: 0,
      status: "computing",
      snapshot: null,
    });
  });

  it("keeps last-good data and exposes retry state after an error", () => {
    const initialRun = startProjectCalculation(createProjectCalculationState<string>());
    const fresh = completeProjectCalculation({
      state: initialRun,
      requestId: "project-calculation-0",
      sourceRevision: 0,
      snapshot: "last-good",
    }).state;
    const stale = invalidateProjectCalculation(fresh);
    const retry = startProjectCalculation(stale);
    const failed = failProjectCalculation({
      state: retry,
      requestId: "project-calculation-1",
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

  it("starts the newest revision and ignores a superseded request", () => {
    const first = startProjectCalculation(createProjectCalculationState<string>(), "request-0");
    const invalidated = invalidateProjectCalculation(first);
    const second = startProjectCalculation(invalidated, "request-1");

    expect(second).toMatchObject({
      inputRevision: 1,
      sourceRevision: 1,
      requestId: "request-1",
      status: "computing",
    });
    expect(completeProjectCalculation({
      state: second,
      requestId: "request-0",
      sourceRevision: 0,
      snapshot: "obsolete",
    })).toEqual({ accepted: false, state: second });
    expect(failProjectCalculation({
      state: second,
      requestId: "request-0",
      sourceRevision: 0,
      error: "obsolete failure",
    })).toBe(second);
  });
});
