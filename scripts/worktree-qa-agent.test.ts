import { describe, expect, it } from "vitest";
import {
  applyQaCheckpoint,
  ensureStateDefaults,
  parseArgs,
  shouldRunUiSmokeForChangedFiles,
  shouldPreparePreviewForChangedFiles,
} from "./worktree-qa-agent.mjs";

describe("worktree-qa-agent helpers", () => {
  it("stores non-runtime QA without starting a preview", () => {
    expect(shouldPreparePreviewForChangedFiles(["scripts/worktree-finish-core.mjs", ".memory-bank/qa-playbook.md"])).toBe(false);
    expect(shouldPreparePreviewForChangedFiles(["src/app/page.tsx"])).toBe(true);
    expect(shouldPreparePreviewForChangedFiles(["backend/src/routes/projects.js"])).toBe(true);
    for (const file of ["public/logo.svg", "next.config.ts", "package-lock.json", "middleware.ts", "backend/migrations/schema.sql"]) {
      expect(shouldPreparePreviewForChangedFiles([file])).toBe(true);
    }
  });
  it("fills backward-compatible state defaults", () => {
    const state = ensureStateDefaults({
      taskId: "20260224-010101-abcd",
      branch: "codex/20260224-010101-abcd-test",
      qaAttempts: [],
    });

    expect(state.qaLastPassSha).toBeNull();
    expect(state.qaLastPassAt).toBeNull();
    expect(state.qaLastPassSnapshotDigest).toBeNull();
    expect(state.mainMergeStatus).toBeNull();
    expect(state.mainMergeCommitSha).toBeNull();
    expect(state.mainMergedAt).toBeNull();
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
    expect(state.previewFrontendPort).toBeNull();
    expect(state.previewBackendPort).toBeNull();
    expect(state.previewDistDir).toBeNull();
    expect(state.trizStatus).toBe("not_needed");
    expect(state.trizTriggerReasons).toEqual([]);
    expect(state.trizTriggeredAt).toBeNull();
    expect(state.trizLastAppliedAt).toBeNull();
    expect(state.trizLastSummary).toBeNull();
  });

  it("stores qa checkpoint for current head", () => {
    const state = ensureStateDefaults({
      taskId: "20260224-010101-abcd",
      branch: "codex/20260224-010101-abcd-test",
      qaAttempts: [],
      qaFinalStatus: null,
      pendingQaDecision: true,
    });

    applyQaCheckpoint(state, "abc123", "2026-02-24 13:10:00", "snapshot123");

    expect(state.qaLastPassSha).toBe("abc123");
    expect(state.qaLastPassAt).toBe("2026-02-24 13:10:00");
    expect(state.qaLastPassSnapshotDigest).toBe("snapshot123");
    expect(state.qaFinalStatus).toBe("pass");
    expect(state.pendingQaDecision).toBe(false);
  });

  it("parses preview mode args", () => {
    const parsed = parseArgs(["--preview-mode", "restart"]);
    expect(parsed.previewMode).toBe("restart");
    expect(parsed.help).toBe(false);
  });

  it("enables ui smoke for relevant frontend changes", () => {
    expect(
      shouldRunUiSmokeForChangedFiles([
        "src/app/_components/ProjectsList.tsx",
        "Docs/qa-implementation-log.md",
      ]),
    ).toBe(true);
  });

  it("enables ui smoke for relevant backend routes", () => {
    expect(
      shouldRunUiSmokeForChangedFiles([
        "backend/src/routes/projects.js",
      ]),
    ).toBe(true);
  });

  it("skips ui smoke for unrelated changes", () => {
    expect(
      shouldRunUiSmokeForChangedFiles([
        "scripts/worktree-history.mjs",
        "Docs/task-history.md",
      ]),
    ).toBe(false);
  });
});
