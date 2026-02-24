import { describe, expect, it } from "vitest";
import {
  buildLocalMergeResumeCommand,
  ensureStateDefaults,
  parseArgs,
} from "./worktree-finish-core.mjs";

describe("worktree-finish-core helpers", () => {
  it("fills backward-compatible local merge defaults", () => {
    const state = ensureStateDefaults({
      taskId: "20260224-010101-abcd",
      branch: "codex/20260224-010101-abcd-test",
      qaAttempts: [],
    });

    expect(state.localMainMergeStatus).toBeNull();
    expect(state.localMainMergeCommitSha).toBeNull();
    expect(state.localMainMergedAt).toBeNull();
    expect(state.mainPublishStatus).toBeNull();
    expect(state.mainPublishCommitSha).toBeNull();
    expect(state.mainPublishedAt).toBeNull();
    expect(state.mainPublishQaStatus).toBeNull();
    expect(state.previewStatus).toBeNull();
    expect(state.pendingPreviewDecision).toBe(false);
    expect(state.previewPid).toBeNull();
    expect(state.previewStartedAt).toBeNull();
    expect(state.previewFrontendUrl).toBe("http://localhost:3000/gant");
    expect(state.previewBackendUrl).toBe("http://localhost:4000/api/health");
    expect(state.previewLogPath).toBeNull();
  });

  it("builds deterministic local merge resume command", () => {
    expect(buildLocalMergeResumeCommand()).toBe("npm run task:finish:core -- --publish-main retry");
  });

  it("parses decision and cleanup args", () => {
    const parsed = parseArgs([
      "--decision",
      "retry",
      "--preview",
      "ok",
      "--publish-main",
      "retry",
      "--cleanup",
      "yes",
      "--max-attempts",
      "5",
    ]);
    expect(parsed.decision).toBe("retry");
    expect(parsed.preview).toBe("ok");
    expect(parsed.publishMain).toBe("retry");
    expect(parsed.cleanup).toBe("yes");
    expect(parsed.maxAttempts).toBe(5);
  });
});
