import { describe, expect, it } from "vitest";
import { applyQaCheckpoint, ensureStateDefaults } from "./worktree-qa-agent.mjs";

describe("worktree-qa-agent helpers", () => {
  it("fills backward-compatible state defaults", () => {
    const state = ensureStateDefaults({
      taskId: "20260224-010101-abcd",
      branch: "codex/20260224-010101-abcd-test",
      qaAttempts: [],
    });

    expect(state.qaLastPassSha).toBeNull();
    expect(state.qaLastPassAt).toBeNull();
    expect(state.mainMergeStatus).toBeNull();
    expect(state.mainMergeCommitSha).toBeNull();
    expect(state.mainMergedAt).toBeNull();
  });

  it("stores qa checkpoint for current head", () => {
    const state = ensureStateDefaults({
      taskId: "20260224-010101-abcd",
      branch: "codex/20260224-010101-abcd-test",
      qaAttempts: [],
      qaFinalStatus: null,
      pendingQaDecision: true,
    });

    applyQaCheckpoint(state, "abc123", "2026-02-24 13:10:00");

    expect(state.qaLastPassSha).toBe("abc123");
    expect(state.qaLastPassAt).toBe("2026-02-24 13:10:00");
    expect(state.qaFinalStatus).toBe("pass");
    expect(state.pendingQaDecision).toBe(false);
  });
});
