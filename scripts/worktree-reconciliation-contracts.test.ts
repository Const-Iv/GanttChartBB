import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  appendSuccessorLineageProof,
  applyLegacyStateReconciliation,
  readApprovedIgnoredManifest,
  resolvePreviousSuccessorProof,
  sha256Json,
  validateLegacyStateReconciliation,
  validateSuccessorLineageRefresh,
} from "./worktree-reconciliation-contracts.mjs";

const roots: string[] = [];
const git = (root: string, args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const commitAll = (root: string, message: string) => {
  git(root, ["add", "."]);
  git(root, ["commit", "-m", message]);
  return git(root, ["rev-parse", "HEAD"]);
};

const createPublishedFixture = () => {
  const container = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-reconcile-"));
  roots.push(container);
  const remote = path.join(container, "remote.git");
  const main = path.join(container, "main");
  const taskWorktree = path.join(container, "task-worktree");
  execFileSync("git", ["init", "--bare", remote]);
  git(container, ["clone", remote, main]);
  git(main, ["config", "user.email", "test@example.com"]);
  git(main, ["config", "user.name", "Test User"]);
  git(main, ["switch", "-c", "main"]);
  fs.writeFileSync(path.join(main, ".gitignore"), "runtime/\n");
  fs.writeFileSync(path.join(main, "result.txt"), "base\n");
  const baseSha = commitAll(main, "base");
  git(main, ["push", "-u", "origin", "main"]);
  git(main, ["switch", "-c", "task"]);
  fs.writeFileSync(path.join(main, "result.txt"), "task\n");
  const taskCommitSha = commitAll(main, "task");
  git(main, ["switch", "main"]);
  git(main, ["merge", "--no-ff", "task", "-m", "merge task"]);
  const publishedMainSha = git(main, ["rev-parse", "HEAD"]);
  git(main, ["push", "origin", "main"]);
  git(main, ["worktree", "add", "--detach", taskWorktree, taskCommitSha]);
  const state = {
    taskId: "task-1",
    title: "Legacy task",
    branch: "codex/task-1",
    worktreePath: taskWorktree,
    commitSha: taskCommitSha,
    startedSha: null,
    baseSha: null,
    status: "merged",
    mainPublishStatus: "done",
    mainPublishCommitSha: publishedMainSha,
    qaFinalStatus: "pass",
    qaLastPassSha: taskCommitSha,
    previewStatus: "prepared",
    previewPreparedSha: taskCommitSha,
    cleanupStatus: "pending",
    pendingCleanupDecision: true,
  };
  const events = [
    { eventName: "COMMIT_PUSH", fields: { commit_sha: taskCommitSha } },
    { eventName: "MERGE_MAIN", fields: { status: "SUCCESS" } },
    { eventName: "PUSH_MAIN", fields: { status: "SUCCESS", commit_sha: publishedMainSha } },
    { eventName: "MAIN_EQUIVALENCE", fields: { main_sha: publishedMainSha } },
  ];
  return { main, taskWorktree, baseSha, taskCommitSha, publishedMainSha, state, events };
};

afterEach(() => {
  while (roots.length > 0) fs.rmSync(roots.pop()!, { recursive: true, force: true });
});

describe("worktree reconciliation contracts", () => {
  it("hashes object keys deterministically", () => {
    expect(sha256Json({ b: 2, a: 1 })).toBe(sha256Json({ a: 1, b: 2 }));
  });

  it("accepts only an ignored, non-symlink, owner-confirmed manifest", () => {
    const fixture = createPublishedFixture();
    const manifestPath = path.join(fixture.main, "runtime", "approved.json");
    fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
    fs.writeFileSync(manifestPath, JSON.stringify({
      schemaVersion: 1,
      type: "ganttbb-legacy-state-reconciliation",
      approval: { ownerConfirmed: true, confirmedAt: "2026-07-27T20:00:00Z" },
    }));
    expect(readApprovedIgnoredManifest({
      repoRoot: fixture.main,
      manifestPath,
      type: "ganttbb-legacy-state-reconciliation",
    }).manifestSha256).toMatch(/^[0-9a-f]{64}$/);

    const trackedPath = path.join(fixture.main, "tracked.json");
    fs.writeFileSync(trackedPath, fs.readFileSync(manifestPath));
    expect(() => readApprovedIgnoredManifest({
      repoRoot: fixture.main,
      manifestPath: trackedPath,
      type: "ganttbb-legacy-state-reconciliation",
    })).toThrow(/must be ignored/);
  });

  it("validates exact legacy state and applies the bounded repair", () => {
    const fixture = createPublishedFixture();
    const manifest = {
      taskId: fixture.state.taskId,
      branch: fixture.state.branch,
      expectedStateSha256: sha256Json(fixture.state),
      taskCommitSha: fixture.taskCommitSha,
      currentMainSha: fixture.publishedMainSha,
      baseSha: fixture.baseSha,
    };
    const proof = validateLegacyStateReconciliation({
      repoRoot: fixture.main,
      state: fixture.state,
      manifest,
      events: fixture.events,
    });
    const record = applyLegacyStateReconciliation({
      state: fixture.state,
      proof,
      manifestSha256: "a".repeat(64),
      manifestPath: "runtime/approved.json",
      now: "2026-07-27 20:00:00",
    });
    expect(fixture.state.startedSha).toBe(fixture.baseSha);
    expect(fixture.state.baseSha).toBe(fixture.baseSha);
    expect(fixture.state.status).toBe("finished");
    expect(fixture.state.cleanupStatus).toBe("failed");
    expect(record.result).toBe("legacy_state_reconciled_cleanup_still_pending");
  });

  it("rejects stale legacy manifest state and incomplete history", () => {
    const fixture = createPublishedFixture();
    const manifest = {
      taskId: fixture.state.taskId,
      branch: fixture.state.branch,
      expectedStateSha256: "0".repeat(64),
      taskCommitSha: fixture.taskCommitSha,
      currentMainSha: fixture.publishedMainSha,
      baseSha: fixture.baseSha,
    };
    expect(() => validateLegacyStateReconciliation({
      repoRoot: fixture.main,
      state: fixture.state,
      manifest,
      events: fixture.events,
    })).toThrow(/state changed/);

    manifest.expectedStateSha256 = sha256Json(fixture.state);
    expect(() => validateLegacyStateReconciliation({
      repoRoot: fixture.main,
      state: fixture.state,
      manifest,
      events: fixture.events.filter((event) => event.eventName !== "PUSH_MAIN"),
    })).toThrow(/Runtime history/);
  });

  it("appends successor proofs without replacing the prior record", () => {
    const state: Record<string, unknown> = {};
    const first = appendSuccessorLineageProof({
      state,
      proof: {
        proofMethod: "explicit_successor_ancestry_and_acceptance",
        taskCommitSha: "1".repeat(40),
        successorCommitSha: "2".repeat(40),
        mainSha: "3".repeat(40),
        taskBaseSha: "0".repeat(40),
        taskPatchId: "4".repeat(40),
        ancestryDigest: "5".repeat(64),
        changedFiles: ["result.txt"],
        acceptanceCommands: ["npm run qa:agent"],
      },
      now: "2026-07-27 20:00:00",
    });
    const sealed = JSON.stringify(first);
    appendSuccessorLineageProof({
      state,
      proof: { ...first, mainSha: "6".repeat(40), ancestryDigest: "7".repeat(64) },
      previousProofSha256: sha256Json(first),
      now: "2026-07-27 21:00:00",
    });
    expect(JSON.stringify((state.successorLineageProofs as unknown[])[0])).toBe(sealed);
    expect((state.successorLineageProofs as unknown[])).toHaveLength(2);
    expect(resolvePreviousSuccessorProof(state)).toMatchObject({ mainSha: "6".repeat(40) });
  });

  it("requires previous proof history and descendant main for refresh", () => {
    const fixture = createPublishedFixture();
    const previousProof = {
      version: 1,
      proofMethod: "explicit_successor_ancestry_and_acceptance",
      taskCommitSha: fixture.taskCommitSha,
      successorCommitSha: fixture.publishedMainSha,
      mainSha: fixture.publishedMainSha,
      taskBaseSha: fixture.baseSha,
      taskPatchId: "4".repeat(40),
      ancestryDigest: "5".repeat(64),
      changedFiles: ["result.txt"],
      acceptanceCommands: ["npm run qa:agent"],
    };
    const state = { ...fixture.state, successorLineageProofs: [previousProof] };
    fs.writeFileSync(path.join(fixture.main, "later.txt"), "later\n");
    const newMainSha = commitAll(fixture.main, "later main");
    git(fixture.main, ["push", "origin", "main"]);
    const manifest = {
      taskId: state.taskId,
      branch: state.branch,
      expectedStateSha256: sha256Json(state),
      previousProofSha256: sha256Json(previousProof),
      previousMainSha: fixture.publishedMainSha,
      newMainSha,
    };
    const events = [{
      eventName: "MAIN_EQUIVALENCE",
      fields: {
        main_sha: fixture.publishedMainSha,
        successor_commit: previousProof.successorCommitSha,
        ancestry_digest: previousProof.ancestryDigest,
      },
    }];
    expect(validateSuccessorLineageRefresh({ repoRoot: fixture.main, state, manifest, events })).toMatchObject({
      previousMainSha: fixture.publishedMainSha,
      newMainSha,
    });
    expect(() => validateSuccessorLineageRefresh({ repoRoot: fixture.main, state, manifest, events: [] })).toThrow(/runtime history/);
  });
});

