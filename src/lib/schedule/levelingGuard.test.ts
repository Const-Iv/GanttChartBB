import { describe, expect, it } from "vitest";

import {
  clampTaskDurationForLeveling,
  createLevelingProgressState,
  evaluateLevelingProgress,
} from "@/lib/schedule/levelingGuard";

describe("levelingGuard", () => {
  it("stops after repeated non-improving spillover iterations", () => {
    let state = createLevelingProgressState();

    state = evaluateLevelingProgress(state, 120);
    expect(state.shouldStop).toBe(false);

    state = evaluateLevelingProgress(state, 119.995);
    expect(state.shouldStop).toBe(false);

    state = evaluateLevelingProgress(state, 119.992);
    expect(state.shouldStop).toBe(false);

    state = evaluateLevelingProgress(state, 119.991);
    expect(state.shouldStop).toBe(true);
  });

  it("resets stagnation when spillover improves materially", () => {
    let state = createLevelingProgressState();
    state = evaluateLevelingProgress(state, 100);
    state = evaluateLevelingProgress(state, 99.995);
    expect(state.stagnantIterations).toBe(1);

    state = evaluateLevelingProgress(state, 95);
    expect(state.shouldStop).toBe(false);
    expect(state.stagnantIterations).toBe(0);
  });

  it("clamps duration growth to max allowed value", () => {
    expect(clampTaskDurationForLeveling(10, 5)).toBe(15);
    expect(clampTaskDurationForLeveling(800, 100)).toBe(730);
  });
});
