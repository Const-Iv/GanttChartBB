import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { afterEach, describe, expect, it } from "vitest";
import {
  assertComposedSuccessorSafetyState,
  assertComposedSuccessorTaskWorktreeExact,
  buildCleanupLifecycleSnapshot,
  buildComposedSuccessorSafetyState,
  buildLocalMergeResumeCommand,
  canReuseQaCheckpoint,
  classifyQaFailure,
  determineQaAttemptBudget,
  ensureStateDefaults,
  formatCommandFailureDetails,
  forecastMergeConflicts,
  isFailedPostCleanupVerificationRetryCandidate,
  normalizePreviewStateForFinish,
  parsePreviewRuntimeInfoFromLog,
  parseArgs,
  readFinishProfile,
  refreshCleanupStateAfterLock,
  reopenKeptCleanupDecision,
  removeTaskWorktreeForCleanup,
  resetFailedPublishForNewHead,
  resolveFinishTaskState,
  restoreGeneratedDependencyArtifacts,
  shouldRunTaskQaPhase,
  validateSuccessorCleanupArgs,
  withComposedSuccessorCleanupBoundary,
} from "./worktree-finish-core.mjs";
import { sha256Json } from "./worktree-reconciliation-contracts.mjs";

const tempRoots: string[] = [];

afterEach(() => {
  for (const tempRoot of tempRoots.splice(0, tempRoots.length)) {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

const runCommand = (cwd: string, command: string, args: string[]) => {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed: ${result.error?.message || result.stderr || `exit ${String(result.status)}`}`,
    );
  }
};

describe("worktree-finish-core helpers", () => {
  it("declares browser-oracle runtime outputs as exact disposable task scratch", () => {
    const profile = readFinishProfile(process.cwd());
    expect(profile.disposableDeclarations).toContainEqual(expect.objectContaining({
      path: ".agent-optimization/outputs",
      exact: true,
      reason: expect.stringMatching(/browser|runtime|scratch/i),
    }));
  });

  it("keeps inherited subprocess failures null-safe", () => {
    expect(formatCommandFailureDetails({ stderr: null, stdout: null })).toBe("unknown error");
    expect(formatCommandFailureDetails({ stderr: "", stdout: "fallback output\n" })).toBe("fallback output");
    expect(formatCommandFailureDetails({ stderr: "explicit stderr\n", stdout: "ignored" })).toBe("explicit stderr");
  });

  it("reopens a failed publish for a QA-verified linear task head", () => {
    const state = {
      commitSha: "old-sha",
      commitMessage: "old message",
      pushStatus: "ok",
      pendingCleanupDecision: true,
      mainMergeStatus: "done",
      mainMergeCommitSha: "old-main-merge",
      mainMergedAt: "earlier",
      localMainMergeStatus: "done",
      localMainMergeCommitSha: "old-local-merge",
      localMainMergedAt: "earlier",
      mainPublishStatus: "fail",
      mainPublishCommitSha: null,
      mainPublishedAt: null,
      mainPublishQaStatus: "fail",
    };

    expect(resetFailedPublishForNewHead({
      state,
      headSha: "new-sha",
      commitMessage: "new message",
    })).toBe("old-sha");
    expect(state).toMatchObject({
      commitSha: "new-sha",
      commitMessage: "new message",
      pushStatus: "ok",
      pendingCleanupDecision: false,
      mainMergeStatus: null,
      mainMergeCommitSha: null,
      mainMergedAt: null,
      localMainMergeStatus: null,
      localMainMergeCommitSha: null,
      localMainMergedAt: null,
      mainPublishStatus: null,
      mainPublishCommitSha: null,
      mainPublishedAt: null,
      mainPublishQaStatus: null,
    });
  });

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
    expect(state.qaFailureClass).toBeNull();
    expect(state.qaFailureFingerprint).toBeNull();
    expect(state.qaFailureScopeRelation).toBeNull();
    expect(state.qaFailureRecommendedAction).toBeNull();
    expect(state.qaFailureBaselineId).toBeNull();
    expect(state.qaFailureDetectedAt).toBeNull();
    expect(state.qaFailureFirstStage).toBeNull();
    expect(state.qaLastPassSnapshotDigest).toBeNull();
    expect(state.publishedContinuations).toEqual([]);
    expect(state.conflictResolutionStatus).toBeNull();
    expect(state.conflictResolutionMainSha).toBeNull();
    expect(state.conflictResolutionOriginalTaskSha).toBeNull();
    expect(state.conflictResolutionHeadSha).toBeNull();
    expect(state.conflictResolutionFiles).toEqual([]);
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

  it("builds deterministic local merge resume command", () => {
    expect(buildLocalMergeResumeCommand()).toBe("npm run task:finish:core -- --publish-main retry");
  });

  it("reuses QA only for an exact HEAD and worktree snapshot", () => {
    const state = {
      qaFinalStatus: "pass",
      qaLastPassSha: "head-1",
      qaLastPassSnapshotDigest: "snapshot-1",
      qaLastPassInputsDigest: "inputs-1",
    };
    expect(canReuseQaCheckpoint({ state, headSha: "head-1", snapshotDigest: "snapshot-1", inputsDigest: "inputs-1" })).toBe(true);
    expect(canReuseQaCheckpoint({ state, headSha: "head-1", snapshotDigest: "snapshot-1", inputsDigest: "changed" })).toBe(false);
    expect(canReuseQaCheckpoint({ state, headSha: "head-1", snapshotDigest: "snapshot-2" })).toBe(false);
    expect(canReuseQaCheckpoint({ state: { qaLastPassSha: "head-1" }, headSha: "head-1", snapshotDigest: "snapshot-1" })).toBe(false);
  });

  it("clears legacy preview-gate state before non-blocking finish", () => {
    const state = ensureStateDefaults({
      taskId: "20260224-010101-abcd",
      branch: "codex/20260224-010101-abcd-test",
      qaAttempts: [],
      pendingPreviewDecision: true,
      previewStatus: "approved",
      previewPreparedSha: "abc123",
    });

    normalizePreviewStateForFinish(state);

    expect(state.pendingPreviewDecision).toBe(false);
    expect(state.previewStatus).toBe("prepared");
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
      "--branch",
      "codex/20260224-010101-abcd-test",
      "--task-id",
      "20260224-010101-abcd",
      "--successor-commit",
      "abc123",
      "--continue-published",
      "--resolve-conflicts",
      "resume",
      "--preserve-local-only",
      "backend/data",
      "--preserve-local-only",
      "_bmad-output",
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
    expect(parsed.branch).toBe("codex/20260224-010101-abcd-test");
    expect(parsed.taskId).toBe("20260224-010101-abcd");
    expect(parsed.successorCommit).toBe("abc123");
    expect(parsed.composedSuccessors).toEqual([]);
    expect(parsed.composedMerge).toBeNull();
    expect(parsed.continuePublished).toBe(true);
    expect(parsed.resolveConflicts).toBe("resume");
    expect(parsed.successorLineage).toBeNull();
    expect(parsed.preserveLocalOnly).toEqual(["backend/data", "_bmad-output"]);
    expect(parsed.maxAttempts).toBe(5);
    expect(parsed.trizSummary).toBe("Применены принципы 1 и 10");
  });

  it("resolves one pending cleanup state from main by exact task id", () => {
    const commonDir = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-main-task-id-"));
    tempRoots.push(commonDir);
    const tasksDir = path.join(commonDir, "codex-task-pipeline", "tasks");
    fs.mkdirSync(tasksDir, { recursive: true });
    for (const taskId of ["task-a", "task-b"]) {
      const branch = `codex/${taskId}`;
      fs.writeFileSync(
        path.join(tasksDir, `${encodeURIComponent(branch)}.json`),
        JSON.stringify({ taskId, branch, qaAttempts: [], pendingCleanupDecision: true }),
        "utf8",
      );
    }
    const resolved = resolveFinishTaskState({
      commonDir,
      currentBranch: "main",
      cleanupDecision: "yes",
      requestedTaskId: "task-b",
    });
    expect(resolved.branch).toBe("codex/task-b");
    expect(resolved.state?.taskId).toBe("task-b");
  });

  it("keeps successor cleanup explicit and cleanup-only", () => {
    const base = {
      cleanup: "1",
      successorCommit: "abc123",
      taskId: "task-a",
      preserveLocalOnly: ["backend/data"],
    };
    expect(validateSuccessorCleanupArgs(base)).toBe("yes");
    expect(() => validateSuccessorCleanupArgs({ ...base, cleanup: "2" })).toThrow(/cleanup-only/);
    expect(() => validateSuccessorCleanupArgs({ ...base, taskId: null })).toThrow(/exact --task-id/);
    expect(() => validateSuccessorCleanupArgs({
      cleanup: "yes",
      successorCommit: null,
      taskId: "task-a",
      preserveLocalOnly: ["backend/data"],
    })).toThrow(/only with successor cleanup/);
  });

  it.each([
    [{ path: "_bmad-output", exact: false, reason: "scratch" }, /exact=true/],
    [{ path: "_bmad-output", exact: true, reason: "" }, /non-empty reason/],
    [{ path: "../_bmad-output", exact: true, reason: "scratch" }, /stay inside/],
  ])("blocks malformed finish-profile disposable policy %#", (disposableEntry, expected) => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-profile-malformed-"));
    tempRoots.push(repoRoot);
    fs.mkdirSync(path.join(repoRoot, ".memory-bank"), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, ".memory-bank", "finish-profile.json"), JSON.stringify({
      localOnlyPaths: [],
      disposableLocalOnlyPaths: [disposableEntry],
    }));
    expect(() => readFinishProfile(repoRoot)).toThrow(expected);
  });

  it("blocks preserve/disposable overlap in the tracked profile before mode-specific cleanup", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-profile-overlap-"));
    tempRoots.push(repoRoot);
    fs.mkdirSync(path.join(repoRoot, ".memory-bank"), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, ".memory-bank", "finish-profile.json"), JSON.stringify({
      localOnlyPaths: [{ path: "_bmad-output/keep", required: true, exact: true }],
      disposableLocalOnlyPaths: [{
        path: "_bmad-output",
        exact: true,
        reason: "scratch",
      }],
    }));
    expect(() => readFinishProfile(repoRoot)).toThrow(/both preserved and disposable/);
  });

  it("routes standard, successor, and rewritten-successor cleanup through one profile inventory seam", () => {
    const source = fs.readFileSync(path.resolve(process.cwd(), "scripts", "worktree-finish-core.mjs"), "utf8");
    const functionSections = [
      ["const prepareSuccessorCleanup =", "const runExactAcceptance ="],
      ["const prepareComposedSuccessorCleanup =", "const prepareRewrittenSuccessorCleanup ="],
      ["const prepareRewrittenSuccessorCleanup =", "const finalizeSuccessorCleanup ="],
      ["const prepareStandardCleanup =", "const finalizeStandardCleanup ="],
    ];
    for (const [startMarker, endMarker] of functionSections) {
      const start = source.indexOf(startMarker);
      const end = source.indexOf(endMarker, start + startMarker.length);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(end).toBeGreaterThan(start);
      const section = source.slice(start, end);
      expect(section).toContain("prepareFinishProfileInventory({");
      expect(section).not.toContain("prepareLocalOnlyInventory({");
    }
  });

  it("replaces a stale cleanup recovery mode before sealing rewritten successor evidence", () => {
    const source = fs.readFileSync(path.resolve(process.cwd(), "scripts", "worktree-finish-core.mjs"), "utf8");
    const start = source.indexOf("const prepareRewrittenSuccessorCleanup =");
    const end = source.indexOf("const finalizeSuccessorCleanup =", start);
    const section = source.slice(start, end);
    const modeAssignment = section.indexOf('state.cleanupRecoveryMode = "rewritten_successor_lineage";');
    const stateSave = section.indexOf("saveState(statePath, state);");

    expect(modeAssignment).toBeGreaterThanOrEqual(0);
    expect(modeAssignment).toBeLessThan(stateSave);
  });

  it("keeps rewritten successor lineage manifest-only and mutually exclusive", () => {
    const parsed = parseArgs([
      "--task-id",
      "task-a",
      "--successor-lineage",
      "runtime/approved.json",
      "--cleanup",
      "1",
      "--preserve-local-only",
      "backend/data/gantt-bb.sqlite",
    ]);
    expect(parsed.successorLineage).toBe("runtime/approved.json");
    expect(validateSuccessorCleanupArgs(parsed)).toBe("yes");
    expect(() => validateSuccessorCleanupArgs({ ...parsed, cleanup: "no" })).toThrow(/cleanup-only/);
    expect(() => validateSuccessorCleanupArgs({ ...parsed, successorCommit: "a".repeat(40) })).toThrow(/exactly one/);
  });

  it("keeps composed merge proof separate from cleanup and successor modes", () => {
    const parsed = parseArgs([
      "--task-id",
      "task-a",
      "--composed-merge",
      "a".repeat(40),
    ]);
    expect(parsed.composedMerge).toBe("a".repeat(40));
    expect(validateSuccessorCleanupArgs(parsed)).toBeNull();
    expect(() => validateSuccessorCleanupArgs({ ...parsed, cleanup: "1" })).toThrow(/proof-only/);
    expect(() => validateSuccessorCleanupArgs({ ...parsed, taskId: null })).toThrow(/exact --task-id/);
    expect(() => validateSuccessorCleanupArgs({ ...parsed, successorCommit: "b".repeat(40) })).toThrow(/cannot be combined/);
    expect(() => validateSuccessorCleanupArgs({
      ...parsed,
      composedSuccessors: ["b".repeat(40)],
    })).toThrow(/cannot be combined/);
  });

  it("keeps composed successor recovery explicit, ordered, and cleanup-only", () => {
    const parsed = parseArgs([
      "--task-id",
      "task-a",
      "--cleanup-only",
      "--composed-successor",
      "a".repeat(40),
      "--composed-successor",
      "b".repeat(40),
      "--cleanup",
      "1",
      "--preserve-local-only",
      "backend/data/gantt-bb.sqlite",
    ]);
    expect(parsed.composedSuccessors).toEqual(["a".repeat(40), "b".repeat(40)]);
    expect(validateSuccessorCleanupArgs(parsed)).toBe("yes");
    expect(() => validateSuccessorCleanupArgs({ ...parsed, cleanup: "no" })).toThrow(/cleanup-only/);
    expect(() => validateSuccessorCleanupArgs({ ...parsed, taskId: null })).toThrow(/exact --task-id/);
    expect(() => validateSuccessorCleanupArgs({ ...parsed, cleanupOnly: false })).toThrow(/task:cleanup entrypoint/);
    expect(() => validateSuccessorCleanupArgs({
      ...parsed,
      successorCommit: "c".repeat(40),
    })).toThrow(/exactly one successor cleanup mode/);
  });

  it("parses cleanup-only as an explicit boolean entrypoint", () => {
    const parsed = parseArgs(["--cleanup-only", "--task-id", "task-a", "--cleanup", "1"]);
    expect(parsed.cleanupOnly).toBe(true);
    expect(parsed.taskId).toBe("task-a");
    expect(validateSuccessorCleanupArgs(parsed)).toBe("yes");
  });

  it("reopens kept cleanup through the repository state writer", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-cleanup-reopen-"));
    tempRoots.push(repoRoot);
    runCommand(repoRoot, "git", ["init", "-b", "main"]);
    const statePath = path.join(repoRoot, "state.json");
    const state = {
      taskId: "task-a",
      title: "Task A",
      branch: "codex/task-a",
      worktreePath: path.join(repoRoot, "task-a"),
      createdAt: "2026-08-24 12:00:00",
      baseRef: "main",
      startedSha: "a".repeat(40),
      cleanupStatus: "kept",
      pendingCleanupDecision: false,
    };
    fs.writeFileSync(statePath, JSON.stringify(state));

    expect(reopenKeptCleanupDecision({ repoRoot, state, statePath })).toBe(true);
    const saved = JSON.parse(fs.readFileSync(statePath, "utf8"));
    expect(saved.cleanupStatus).toBe("pending");
    expect(saved.pendingCleanupDecision).toBe(true);
    expect(saved.cleanupReopenedAt).toBeTruthy();
    expect(reopenKeptCleanupDecision({ repoRoot, state, statePath })).toBe(false);
  });

  it("retries only an exact failed post-cleanup verification state", () => {
    const retryable = {
      cleanupStatus: "failed",
      postCleanupVerificationStatus: "failed",
      pendingCleanupDecision: false,
      localOnlyInventoryStatus: "passed",
    };
    expect(isFailedPostCleanupVerificationRetryCandidate(retryable)).toBe(true);
    expect(isFailedPostCleanupVerificationRetryCandidate({ ...retryable, pendingCleanupDecision: true })).toBe(false);
    expect(isFailedPostCleanupVerificationRetryCandidate({ ...retryable, cleanupStatus: "passed" })).toBe(false);
    expect(isFailedPostCleanupVerificationRetryCandidate({ ...retryable, postCleanupVerificationStatus: null })).toBe(false);
    expect(isFailedPostCleanupVerificationRetryCandidate({ ...retryable, localOnlyInventoryStatus: "failed" })).toBe(false);
    expect(isFailedPostCleanupVerificationRetryCandidate({
      cleanupRecoveryMode: "composed_successor_lineage",
      cleanupStatus: "removal_in_progress",
      cleanupRemovalStatus: "in_progress",
      pendingCleanupDecision: false,
      localOnlyInventoryStatus: "passed",
    })).toBe(true);
    expect(isFailedPostCleanupVerificationRetryCandidate({
      cleanupRecoveryMode: "successor_commit",
      cleanupStatus: "removal_in_progress",
      cleanupRemovalStatus: "in_progress",
      pendingCleanupDecision: false,
      localOnlyInventoryStatus: "passed",
    })).toBe(false);
    expect(isFailedPostCleanupVerificationRetryCandidate({
      cleanupRecoveryMode: "composed_successor_lineage",
      cleanupStatus: "finalizing",
      cleanupRemovalStatus: "passed",
      postCleanupVerificationStatus: "finalizing",
      pendingCleanupDecision: false,
      localOnlyInventoryStatus: "passed",
    })).toBe(true);
    expect(isFailedPostCleanupVerificationRetryCandidate({
      cleanupRecoveryMode: "rewritten_successor_lineage",
      cleanupStatus: "finalizing",
      cleanupRemovalStatus: "passed",
      postCleanupVerificationStatus: "finalizing",
      pendingCleanupDecision: false,
      localOnlyInventoryStatus: "passed",
    })).toBe(false);
  });

  it("blocks a stale cleanup decision after acquiring the pipeline lock", () => {
    const stateRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-cleanup-state-lock-"));
    tempRoots.push(stateRoot);
    const statePath = path.join(stateRoot, "task.json");
    const pendingState = {
      taskId: "task-lock",
      branch: "codex/task-lock",
      worktreePath: "/tmp/task-lock",
      commitSha: "a".repeat(40),
      mainPublishStatus: "done",
      pendingCleanupDecision: true,
      cleanupStatus: "pending",
    };
    fs.writeFileSync(statePath, JSON.stringify(pendingState, null, 2));
    const expectedLifecycleDigest = sha256Json(buildCleanupLifecycleSnapshot(pendingState));
    fs.writeFileSync(statePath, JSON.stringify({
      ...pendingState,
      pendingCleanupDecision: false,
      cleanupStatus: "kept",
    }, null, 2));

    expect(() => refreshCleanupStateAfterLock({
      state: pendingState,
      statePath,
      expectedLifecycleDigest,
    })).toThrow(/lifecycle changed while waiting/);
    expect(pendingState.cleanupStatus).toBe("pending");
  });

  it("routes failed post-cleanup retry before any removal call", () => {
    const source = fs.readFileSync(path.resolve(process.cwd(), "scripts", "worktree-finish-core.mjs"), "utf8");
    const start = source.indexOf("const runCleanupOnly =");
    const end = source.indexOf("const getWorkingTreeStatus =", start);
    const section = source.slice(start, end);
    expect(section.indexOf("if (failedPostCleanupRetry)")).toBeGreaterThanOrEqual(0);
    expect(section.indexOf("if (failedPostCleanupRetry)")).toBeLessThan(section.indexOf("performCleanup({"));
  });

  it("blocks cleanup when sealed lifecycle or proof metadata drifts before removal", () => {
    const state = {
      cleanupRecoveryMode: "composed_successor_lineage",
      taskId: "task-a",
      branch: "codex/task-a",
      worktreePath: "/tmp/task-a",
      startedSha: "a".repeat(40),
      commitSha: "b".repeat(40),
      localMainMergeStatus: "done",
      localMainMergeCommitSha: "c".repeat(40),
      mainPublishStatus: "done",
      mainPublishCommitSha: "d".repeat(40),
      pendingCleanupDecision: true,
      cleanupStatus: "pending",
      composedSuccessorLineageStatus: "passed",
      composedSuccessorLineageProofPath: "/tmp/proof.json",
      composedSuccessorLineageProofSha256: "e".repeat(64),
      composedSuccessorLineageProofDigest: "f".repeat(64),
      composedSuccessorLineageMainSha: "1".repeat(40),
      composedSuccessorMergeShas: ["2".repeat(40)],
      composedSuccessorVerificationMode: "historical_recorded_merge_with_managed_successors",
      mainVerificationStatus: "passed",
      mainVerificationSha: "1".repeat(40),
      localOnlyInventoryStatus: "passed",
      localOnlyInventoryPath: "/tmp/inventory.json",
      localOnlyInventoryFingerprint: "3".repeat(64),
      preCleanupVerificationStatus: "passed",
    };
    const safetySeal = buildComposedSuccessorSafetyState(state);
    const safetyDigest = sha256Json(safetySeal);
    const sealedState = {
      ...state,
      composedSuccessorSafetyStateSeal: safetySeal,
      composedSuccessorSafetyStateDigest: safetyDigest,
    };
    const evidence = { stateSafetyDigest: safetyDigest };

    expect(assertComposedSuccessorSafetyState({
      diskState: sealedState,
      evidence,
      allowRemovedRetry: false,
    })).toEqual(safetySeal);
    expect(() => assertComposedSuccessorSafetyState({
      diskState: { ...sealedState, pendingCleanupDecision: false, cleanupStatus: "kept" },
      evidence,
      allowRemovedRetry: false,
    })).toThrow(/lifecycle or proof state drifted/);
    expect(() => assertComposedSuccessorSafetyState({
      diskState: { ...sealedState, composedSuccessorLineageProofDigest: "4".repeat(64) },
      evidence,
      allowRemovedRetry: false,
    })).toThrow(/lifecycle or proof state drifted/);

    expect(assertComposedSuccessorSafetyState({
      diskState: {
        ...sealedState,
        pendingCleanupDecision: false,
        cleanupStatus: "failed",
        postCleanupVerificationStatus: "failed",
      },
      evidence,
      allowRemovedRetry: true,
    })).toEqual(safetySeal);
  });

  it("blocks removal when the exact task worktree becomes dirty after proof", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-composed-dirty-race-"));
    tempRoots.push(repoRoot);
    runCommand(repoRoot, "git", ["init", "-b", "main"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.test"]);
    fs.writeFileSync(path.join(repoRoot, "tracked.txt"), "base\n", "utf8");
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "base"]);
    const branch = "codex/task-race";
    const taskWorktree = path.join(repoRoot, "task-worktree");
    runCommand(repoRoot, "git", ["worktree", "add", "-b", branch, taskWorktree, "main"]);
    const commitSha = spawnSync("git", ["rev-parse", "HEAD"], {
      cwd: taskWorktree,
      encoding: "utf8",
    }).stdout.trim();
    const state = { branch, worktreePath: taskWorktree, commitSha };
    const staleWorktree = path.join(repoRoot, "stale-worktree");
    runCommand(repoRoot, "git", ["worktree", "add", "-b", "codex/stale-race", staleWorktree, "main"]);
    fs.rmSync(staleWorktree, { recursive: true, force: true });

    expect(() => assertComposedSuccessorTaskWorktreeExact({ controlRoot: repoRoot, state })).not.toThrow();
    fs.writeFileSync(path.join(taskWorktree, "tracked.txt"), "dirty\n", "utf8");
    expect(() => assertComposedSuccessorTaskWorktreeExact({ controlRoot: repoRoot, state }))
      .toThrow(/became dirty/);
    expect(() => removeTaskWorktreeForCleanup({ controlRoot: repoRoot, worktreePath: taskWorktree }))
      .toThrow(/Refusing forced worktree cleanup/);
    expect(fs.existsSync(taskWorktree)).toBe(true);
  });

  it("keeps revalidation, removal, and finalization inside the pipeline mutation lock", () => {
    const commonDir = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-composed-boundary-"));
    tempRoots.push(commonDir);
    const lockPath = path.join(commonDir, "codex-task-pipeline", "locks", "main-publish.lock");
    const stages: string[] = [];

    withComposedSuccessorCleanupBoundary({
      commonDir,
      state: { taskId: "task-boundary", branch: "codex/task-boundary" },
    }, () => {
      expect(fs.existsSync(lockPath)).toBe(true);
      stages.push("revalidate");
      stages.push("remove");
      stages.push("finalize");
    });

    expect(stages).toEqual(["revalidate", "remove", "finalize"]);
    expect(fs.existsSync(lockPath)).toBe(false);
  });

  it("resolves a single pending cleanup state from main", () => {
    const commonDir = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-main-cleanup-"));
    tempRoots.push(commonDir);

    const tasksDir = path.join(commonDir, "codex-task-pipeline", "tasks");
    fs.mkdirSync(tasksDir, { recursive: true });
    const branch = "codex/20260417-130253-59d4-palitra";
    fs.writeFileSync(
      path.join(tasksDir, `${encodeURIComponent(branch)}.json`),
      JSON.stringify({
        taskId: "20260417-130253-59d4",
        branch,
        qaAttempts: [],
        pendingCleanupDecision: true,
      }),
      "utf8",
    );

    const resolved = resolveFinishTaskState({
      commonDir,
      currentBranch: "main",
      cleanupDecision: "yes",
    });

    expect(resolved.branch).toBe(branch);
    expect(resolved.statePath).toBe(path.join(tasksDir, `${encodeURIComponent(branch)}.json`));
    expect(resolved.state?.pendingCleanupDecision).toBe(true);
  });

  it("resolves an exact kept task from main for cleanup-only preview", () => {
    const commonDir = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-main-kept-cleanup-"));
    tempRoots.push(commonDir);
    const tasksDir = path.join(commonDir, "codex-task-pipeline", "tasks");
    fs.mkdirSync(tasksDir, { recursive: true });
    const branch = "codex/kept-task";
    fs.writeFileSync(
      path.join(tasksDir, `${encodeURIComponent(branch)}.json`),
      JSON.stringify({ taskId: "kept-task", branch, cleanupStatus: "kept", pendingCleanupDecision: false }),
    );

    const resolved = resolveFinishTaskState({
      commonDir,
      currentBranch: "main",
      requestedTaskId: "kept-task",
      cleanupOnly: true,
    });
    expect(resolved.branch).toBe(branch);
    expect(resolved.state?.cleanupStatus).toBe("kept");
  });

  it("requires explicit branch when main sees multiple pending cleanup states", () => {
    const commonDir = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-main-cleanup-multi-"));
    tempRoots.push(commonDir);

    const tasksDir = path.join(commonDir, "codex-task-pipeline", "tasks");
    fs.mkdirSync(tasksDir, { recursive: true });
    for (const branch of ["codex/task-a", "codex/task-b"]) {
      fs.writeFileSync(
        path.join(tasksDir, `${encodeURIComponent(branch)}.json`),
        JSON.stringify({
          taskId: branch,
          branch,
          qaAttempts: [],
          pendingCleanupDecision: true,
        }),
        "utf8",
      );
    }

    expect(() =>
      resolveFinishTaskState({
        commonDir,
        currentBranch: "main",
        cleanupDecision: "yes",
      }),
    ).toThrow(/Укажите --branch/);
  });

  it("skips task QA phase after commit has been created", () => {
    expect(shouldRunTaskQaPhase({ commitSha: null })).toBe(true);
    expect(shouldRunTaskQaPhase({ commitSha: "abc123" })).toBe(false);
  });

  it("keeps single attempt for known baseline debt", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-baseline-"));
    tempRoots.push(repoRoot);
    fs.mkdirSync(path.join(repoRoot, "Docs"), { recursive: true });
    fs.writeFileSync(
      path.join(repoRoot, "Docs", "qa-baseline.md"),
      [
        "# QA baseline debt register",
        "",
        "## Active debt items",
        "",
        "| ID | Failure Class | Fingerprint | Match Pattern | Area | Scope | Why temporary | Owner | Remove by | Recommended action |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
        "| QAB-900 | baseline_debt | lint-no-require-imports | @typescript-eslint/no-require-imports | lint baseline | backend/src/**/*.js | legacy | Platform | 2026-04-30 | Устранить baseline lint debt перед новым finish. |",
      ].join("\n"),
      "utf8",
    );

    const classification = classifyQaFailure({
      repoRoot,
      changedFiles: ["src/app/page.tsx"],
      qaSummary: {
        firstFailedStage: "lintInitial",
        firstFailedStageTitle: "lint (initial)",
        firstFailedStageOutputExcerpt: "error  @typescript-eslint/no-require-imports  legacy import",
        firstFailedStageOutputDigest: "digest-1",
        failureAudit: ["lint (initial): exit 1"],
      },
    });

    expect(classification.failureClass).toBe("baseline_debt");
    expect(classification.failureFingerprint).toBe("lint-no-require-imports");
    expect(classification.scopeRelation).toBe("outside_changed_scope");
    expect(classification.baselineEntryId).toBe("QAB-900");
    expect(determineQaAttemptBudget(classification, 3)).toBe(1);
  });

  it("keeps retry chunk for retryable flake failures", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-flake-"));
    tempRoots.push(repoRoot);

    const classification = classifyQaFailure({
      repoRoot,
      changedFiles: ["scripts/worktree-finish-core.mjs"],
      qaSummary: {
        firstFailedStage: "tests",
        firstFailedStageTitle: "tests",
        firstFailedStageOutputExcerpt: "Test timed out after 30000ms while worker exited unexpectedly",
        firstFailedStageOutputDigest: "digest-2",
        failureAudit: ["tests: exit 1"],
      },
    });

    expect(classification.failureClass).toBe("retryable_flake");
    expect(determineQaAttemptBudget(classification, 3)).toBe(3);
  });

  it("restores tracked generated backend dependencies before task commit", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-generated-deps-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);

    const generatedPath = path.join(repoRoot, "backend", "node_modules", "better-sqlite3", "native.node");
    fs.mkdirSync(path.dirname(generatedPath), { recursive: true });
    fs.writeFileSync(generatedPath, "tracked native binding\n", "utf8");
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);

    fs.writeFileSync(generatedPath, "qa rebuilt binding\n", "utf8");

    const restored = restoreGeneratedDependencyArtifacts(repoRoot);

    expect(restored).toEqual(["backend/node_modules/better-sqlite3/native.node"]);
    expect(fs.readFileSync(generatedPath, "utf8")).toBe("tracked native binding\n");
    const status = spawnSync("git", ["status", "--short"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(status.stdout.trim()).toBe("");
  });

  it("leaves ordinary task changes dirty while restoring generated backend dependencies", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-generated-deps-scope-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);

    const sourcePath = path.join(repoRoot, "scripts", "finish.js");
    const generatedPath = path.join(repoRoot, "backend", "node_modules", "express", "index.js");
    fs.mkdirSync(path.dirname(sourcePath), { recursive: true });
    fs.mkdirSync(path.dirname(generatedPath), { recursive: true });
    fs.writeFileSync(sourcePath, "export const value = 'base';\n", "utf8");
    fs.writeFileSync(generatedPath, "module.exports = 'tracked';\n", "utf8");
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);

    fs.writeFileSync(sourcePath, "export const value = 'task';\n", "utf8");
    fs.writeFileSync(generatedPath, "module.exports = 'qa-rebuilt';\n", "utf8");

    const restored = restoreGeneratedDependencyArtifacts(repoRoot);

    expect(restored).toEqual(["backend/node_modules/express/index.js"]);
    expect(fs.readFileSync(sourcePath, "utf8")).toBe("export const value = 'task';\n");
    expect(fs.readFileSync(generatedPath, "utf8")).toBe("module.exports = 'tracked';\n");
    const status = spawnSync("git", ["status", "--short"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(status.stdout.trim()).toBe("M scripts/finish.js");
  });

  it("preserves owner-approved staged generated dependency removal when explicitly allowed", () => {
    const previousAllowValue = process.env.GANTTBB_ALLOW_GENERATED_DEPENDENCY_REMOVAL;
    process.env.GANTTBB_ALLOW_GENERATED_DEPENDENCY_REMOVAL = "1";

    try {
      const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-generated-deps-removal-"));
      tempRoots.push(repoRoot);

      runCommand(repoRoot, "git", ["init"]);
      runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
      runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
      runCommand(repoRoot, "git", ["checkout", "-b", "main"]);

      const generatedPath = path.join(repoRoot, "backend", "node_modules", "express", "index.js");
      fs.mkdirSync(path.dirname(generatedPath), { recursive: true });
      fs.writeFileSync(path.join(repoRoot, ".gitignore"), "backend/node_modules/\n", "utf8");
      fs.writeFileSync(generatedPath, "module.exports = 'tracked';\n", "utf8");
      runCommand(repoRoot, "git", ["add", "-f", ".gitignore", "backend/node_modules"]);
      runCommand(repoRoot, "git", ["commit", "-m", "init"]);

      runCommand(repoRoot, "git", ["rm", "-r", "--cached", "backend/node_modules"]);

      const preserved = restoreGeneratedDependencyArtifacts(repoRoot);

      expect(preserved).toEqual(["backend/node_modules/express/index.js"]);
      expect(fs.existsSync(generatedPath)).toBe(true);
      const status = spawnSync("git", ["status", "--short", "--untracked-files=no"], {
        cwd: repoRoot,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      expect(status.stdout.trim()).toBe("D  backend/node_modules/express/index.js");
    } finally {
      if (previousAllowValue === undefined) {
        delete process.env.GANTTBB_ALLOW_GENERATED_DEPENDENCY_REMOVAL;
      } else {
        process.env.GANTTBB_ALLOW_GENERATED_DEPENDENCY_REMOVAL = previousAllowValue;
      }
    }
  });

  it("prunes stale missing worktree registration before branch cleanup", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-stale-worktree-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);
    fs.writeFileSync(path.join(repoRoot, "README.md"), "root\n", "utf8");
    runCommand(repoRoot, "git", ["add", "README.md"]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);

    const worktreePath = path.join(repoRoot, "tmp-worktree");
    runCommand(repoRoot, "git", ["worktree", "add", "-b", "codex/test-cleanup", worktreePath, "HEAD"]);
    fs.rmSync(worktreePath, { recursive: true, force: true });

    const cleanupResult = removeTaskWorktreeForCleanup({
      controlRoot: repoRoot,
      worktreePath,
    });

    expect(cleanupResult.forced).toBe(false);
    expect(cleanupResult.prunedMissingPath).toBe(true);
    expect(cleanupResult.worktreeExisted).toBe(false);

    const worktreeList = spawnSync("git", ["worktree", "list", "--porcelain"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(worktreeList.stdout).not.toContain("refs/heads/codex/test-cleanup");

    runCommand(repoRoot, "git", ["branch", "-D", "codex/test-cleanup"]);
  });

  it("removes orphaned worktree path after git registration has already disappeared", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-detached-worktree-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);
    fs.writeFileSync(path.join(repoRoot, "README.md"), "root\n", "utf8");
    runCommand(repoRoot, "git", ["add", "README.md"]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);

    const worktreePath = path.join(repoRoot, "tmp-detached-worktree");
    runCommand(repoRoot, "git", ["worktree", "add", "-b", "codex/test-detached", worktreePath, "HEAD"]);

    const registrationRoot = path.join(repoRoot, ".git", "worktrees");
    for (const entry of fs.readdirSync(registrationRoot)) {
      fs.rmSync(path.join(registrationRoot, entry), { recursive: true, force: true });
    }

    const cleanupResult = removeTaskWorktreeForCleanup({
      controlRoot: repoRoot,
      worktreePath,
    });

    expect(cleanupResult.directPathRemoval).toBe(true);
    expect(cleanupResult.registrationMissing).toBe(true);
    expect(cleanupResult.worktreeExisted).toBe(true);
    expect(fs.existsSync(worktreePath)).toBe(false);

    runCommand(repoRoot, "git", ["branch", "-D", "codex/test-detached"]);
  });

  it("forecasts blocking local-main merge conflicts without dirtying the worktree", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-preflight-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);

    fs.mkdirSync(path.join(repoRoot, "src", "app"), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, "src", "app", "page.tsx"), "export const value = 'base';\n", "utf8");
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);

    runCommand(repoRoot, "git", ["checkout", "-b", "codex/conflict"]);
    fs.writeFileSync(path.join(repoRoot, "src", "app", "page.tsx"), "export const value = 'branch';\n", "utf8");
    runCommand(repoRoot, "git", ["commit", "-am", "branch"]);

    runCommand(repoRoot, "git", ["checkout", "main"]);
    fs.writeFileSync(path.join(repoRoot, "src", "app", "page.tsx"), "export const value = 'main';\n", "utf8");
    runCommand(repoRoot, "git", ["commit", "-am", "main"]);

    const forecast = forecastMergeConflicts({
      repoRoot,
      targetRef: "main",
      sourceRef: "codex/conflict",
    });

    expect(forecast.hasConflicts).toBe(true);
    expect(forecast.blockingConflictFiles).toEqual(["src/app/page.tsx"]);
    expect(forecast.autoResolvableConflictFiles).toEqual([]);

    const mergeHead = spawnSync("git", ["rev-parse", "-q", "--verify", "MERGE_HEAD"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(mergeHead.status).not.toBe(0);

    const status = spawnSync("git", ["status", "--short"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    expect(status.stdout.trim()).toBe("");
  });

  it("forecasts a large blocking conflict without reading the conflicting blobs", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-large-preflight-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);

    fs.mkdirSync(path.join(repoRoot, "src", "app"), { recursive: true });
    const largeBase = `${"const stable = true;\n".repeat(70_000)}export const value = 'base';\n`;
    fs.writeFileSync(path.join(repoRoot, "src", "app", "page.tsx"), largeBase, "utf8");
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);

    runCommand(repoRoot, "git", ["checkout", "-b", "codex/large-conflict"]);
    fs.writeFileSync(
      path.join(repoRoot, "src", "app", "page.tsx"),
      largeBase.replace("export const value = 'base';", "export const value = 'branch';"),
      "utf8",
    );
    runCommand(repoRoot, "git", ["commit", "-am", "branch"]);

    runCommand(repoRoot, "git", ["checkout", "main"]);
    fs.writeFileSync(
      path.join(repoRoot, "src", "app", "page.tsx"),
      largeBase.replace("export const value = 'base';", "export const value = 'main';"),
      "utf8",
    );
    runCommand(repoRoot, "git", ["commit", "-am", "main"]);

    const forecast = forecastMergeConflicts({
      repoRoot,
      targetRef: "main",
      sourceRef: "codex/large-conflict",
    });

    expect(forecast.hasConflicts).toBe(true);
    expect(forecast.blockingConflictFiles).toEqual(["src/app/page.tsx"]);
    expect(forecast.autoResolvableConflictFiles).toEqual([]);
  });

  it("marks docs-only merge conflicts as auto-resolvable in preflight", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-doc-preflight-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);

    fs.mkdirSync(path.join(repoRoot, "Docs"), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, "Docs", "qa-implementation-log.md"), "# Log\n\n## main\n- base\n", "utf8");
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);

    runCommand(repoRoot, "git", ["checkout", "-b", "codex/docs"]);
    fs.writeFileSync(
      path.join(repoRoot, "Docs", "qa-implementation-log.md"),
      "# Log\n\n## branch\n- branch\n",
      "utf8",
    );
    runCommand(repoRoot, "git", ["commit", "-am", "branch"]);

    runCommand(repoRoot, "git", ["checkout", "main"]);
    fs.writeFileSync(path.join(repoRoot, "Docs", "qa-implementation-log.md"), "# Log\n\n## main\n- main\n", "utf8");
    runCommand(repoRoot, "git", ["commit", "-am", "main"]);

    const forecast = forecastMergeConflicts({
      repoRoot,
      targetRef: "main",
      sourceRef: "codex/docs",
    });

    expect(forecast.hasConflicts).toBe(true);
    expect(forecast.blockingConflictFiles).toEqual([]);
    expect(forecast.autoResolvableConflictFiles).toEqual(["Docs/qa-implementation-log.md"]);
  });

  it("treats legacy preview tsconfig conflicts as auto-resolvable in preflight", () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-tsconfig-preflight-"));
    tempRoots.push(repoRoot);

    runCommand(repoRoot, "git", ["init"]);
    runCommand(repoRoot, "git", ["config", "user.name", "Codex Test"]);
    runCommand(repoRoot, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(repoRoot, "git", ["checkout", "-b", "main"]);

    fs.writeFileSync(
      path.join(repoRoot, "tsconfig.json"),
      [
        "{",
        "  \"include\": [",
        "    \"next-env.d.ts\",",
        "    \"tmp/qa-next-runs/preview-main/types/**/*.ts\",",
        "    \"tmp/qa-next-runs/preview-main/dev/types/**/*.ts\"",
        "  ]",
        "}",
        "",
      ].join("\n"),
      "utf8",
    );
    runCommand(repoRoot, "git", ["add", "."]);
    runCommand(repoRoot, "git", ["commit", "-m", "init"]);

    runCommand(repoRoot, "git", ["checkout", "-b", "codex/preview-conflict"]);
    fs.writeFileSync(
      path.join(repoRoot, "tsconfig.json"),
      [
        "{",
        "  \"include\": [",
        "    \"next-env.d.ts\",",
        "    \"tmp/qa-next-runs/preview-branch/types/**/*.ts\",",
        "    \"tmp/qa-next-runs/preview-branch/dev/types/**/*.ts\"",
        "  ]",
        "}",
        "",
      ].join("\n"),
      "utf8",
    );
    runCommand(repoRoot, "git", ["commit", "-am", "branch tsconfig"]);

    runCommand(repoRoot, "git", ["checkout", "main"]);
    fs.writeFileSync(
      path.join(repoRoot, "tsconfig.json"),
      [
        "{",
        "  \"include\": [",
        "    \"next-env.d.ts\",",
        "    \"tmp/qa-next-runs/preview-main-updated/types/**/*.ts\",",
        "    \"tmp/qa-next-runs/preview-main-updated/dev/types/**/*.ts\"",
        "  ]",
        "}",
        "",
      ].join("\n"),
      "utf8",
    );
    runCommand(repoRoot, "git", ["commit", "-am", "main tsconfig"]);

    const forecast = forecastMergeConflicts({
      repoRoot,
      targetRef: "main",
      sourceRef: "codex/preview-conflict",
    });

    expect(forecast.hasConflicts).toBe(true);
    expect(forecast.blockingConflictFiles).toEqual([]);
    expect(forecast.autoResolvableConflictFiles).toEqual(["tsconfig.json"]);
  });
});
