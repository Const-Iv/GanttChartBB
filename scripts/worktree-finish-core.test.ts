import { describe, expect, it } from "vitest";
import {
  buildLocalMergeResumeCommand,
  ensureStateDefaults,
  parsePreviewRuntimeInfoFromLog,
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
    expect(state.mainAutoCommitSha).toBeNull();
    expect(state.mainAutoCommitAt).toBeNull();
    expect(state.previewStatus).toBeNull();
    expect(state.pendingPreviewDecision).toBe(false);
    expect(state.previewPid).toBeNull();
    expect(state.previewManagedByTask).toBe(false);
    expect(state.previewStartedAt).toBeNull();
    expect(state.previewFrontendUrl).toBe("http://localhost:3000/gant");
    expect(state.previewBackendUrl).toBe("http://localhost:4000/api/health");
    expect(state.previewBackendIssue).toBeNull();
    expect(state.previewResolvedAt).toBeNull();
    expect(state.previewLogPath).toBeNull();
    expect(state.previewPreparedSha).toBeNull();
    expect(state.previewPreparedAt).toBeNull();
    expect(state.previewPreparedBy).toBeNull();
    expect(state.trizStatus).toBe("not_needed");
    expect(state.trizTriggerReasons).toEqual([]);
    expect(state.trizTriggeredAt).toBeNull();
    expect(state.trizLastAppliedAt).toBeNull();
    expect(state.trizLastSummary).toBeNull();
  });

  it("builds deterministic local merge resume command", () => {
    expect(buildLocalMergeResumeCommand()).toBe("npm run task:finish:core -- --publish-main retry");
  });

  it("parses preview runtime URLs from dev logs", () => {
    const parsed = parsePreviewRuntimeInfoFromLog([
      "[0] Local: http://localhost:3002",
      "[1] Backend listening on http://localhost:4100",
    ].join("\n"));

    expect(parsed.frontendBaseUrl).toBe("http://localhost:3002");
    expect(parsed.backendBaseUrl).toBe("http://localhost:4100");
    expect(parsed.backendIssue).toBeNull();
  });

  it("parses backend port conflict from dev logs", () => {
    const parsed = parsePreviewRuntimeInfoFromLog("Error: listen EADDRINUSE: address already in use :::4000");
    expect(parsed.frontendBaseUrl).toBeNull();
    expect(parsed.backendBaseUrl).toBeNull();
    expect(parsed.backendIssue).toBe("EADDRINUSE:4000");
  });

  it("parses decision and cleanup args", () => {
    const parsed = parseArgs([
      "--decision",
      "retry",
      "--preview",
      "ok",
      "--preview-mode",
      "reuse",
      "--publish-main",
      "retry",
      "--cleanup",
      "yes",
      "--max-attempts",
      "5",
      "--triz-summary",
      "Применены принципы 1 и 10",
    ]);
    expect(parsed.decision).toBe("retry");
    expect(parsed.preview).toBe("ok");
    expect(parsed.previewMode).toBe("reuse");
    expect(parsed.publishMain).toBe("retry");
    expect(parsed.cleanup).toBe("yes");
    expect(parsed.maxAttempts).toBe(5);
    expect(parsed.trizSummary).toBe("Применены принципы 1 и 10");
  });
});
