import { describe, expect, it } from "vitest";

import { classifyPlanningTermination } from "@/lib/planning-optimization/termination";
import type { PlanningProgressVector } from "@/lib/planning-optimization/types";

const noProgress: PlanningProgressVector = {
  version: 1,
  errorsBefore: 1,
  errorsAfter: 1,
  movedSlots: 0,
  finishDeltaDays: 0,
  costDelta: 0,
  frontierDelta: 0,
};

describe("planning optimization termination", () => {
  it("distinguishes a completed boundary from a cap pause", () => {
    expect(classifyPlanningTermination({
      valid: true,
      workRemaining: false,
      progress: { ...noProgress, errorsAfter: 0 },
      repeatedState: false,
      interrupted: false,
      exhaustedSpace: true,
    })).toMatchObject({ executionState: "complete", capWasPauseReason: false });

    expect(classifyPlanningTermination({
      valid: true,
      workRemaining: true,
      progress: { ...noProgress, movedSlots: 1 },
      repeatedState: false,
      interrupted: false,
      exhaustedSpace: false,
    })).toMatchObject({ executionState: "paused_progress", capWasPauseReason: true });
  });

  it("separates no progress, repeated state, and user interruption", () => {
    expect(classifyPlanningTermination({
      valid: false,
      workRemaining: true,
      progress: noProgress,
      repeatedState: false,
      interrupted: false,
      exhaustedSpace: false,
    }).executionState).toBe("stalled_no_progress");
    expect(classifyPlanningTermination({
      valid: false,
      workRemaining: true,
      progress: noProgress,
      repeatedState: true,
      interrupted: false,
      exhaustedSpace: false,
    }).executionState).toBe("repeated_state");
    expect(classifyPlanningTermination({
      valid: true,
      workRemaining: true,
      progress: noProgress,
      repeatedState: false,
      interrupted: true,
      exhaustedSpace: false,
    }).executionState).toBe("interrupted");
  });
});
