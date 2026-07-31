import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { sha256Json } from "./worktree-reconciliation-contracts.mjs";
import { proveRewrittenSuccessorLineage } from "./worktree-rewritten-successor-lineage.mjs";

const roots: string[] = [];
const git = (root: string, args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const commitAll = (root: string, message: string) => {
  git(root, ["add", "."]);
  git(root, ["commit", "-m", message]);
  return git(root, ["rev-parse", "HEAD"]);
};

const writeEvents = (commonDir: string, taskId: string, commitSha: string, publishedSha: string) => {
  const eventsPath = path.join(commonDir, "codex-task-pipeline", "history", "events.ndjson");
  fs.mkdirSync(path.dirname(eventsPath), { recursive: true });
  const events = [
    { taskId, eventName: "COMMIT_PUSH", fields: { commit_sha: commitSha, push_status: "ok" } },
    { taskId, eventName: "MERGE_MAIN", fields: { status: "SUCCESS" } },
    { taskId, eventName: "PUSH_MAIN", fields: { status: "SUCCESS", commit_sha: publishedSha } },
    { taskId, eventName: "FINISH", fields: { commit_sha: commitSha } },
  ];
  fs.writeFileSync(eventsPath, `${events.map((entry) => JSON.stringify(entry)).join("\n")}\n`);
};

const createFixture = () => {
  const container = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-rewritten-successor-"));
  roots.push(container);
  const remote = path.join(container, "remote.git");
  const main = path.join(container, "main");
  const originalWorktree = path.join(container, "original-worktree");
  execFileSync("git", ["init", "--bare", remote]);
  git(container, ["clone", remote, main]);
  git(main, ["config", "user.email", "test@example.com"]);
  git(main, ["config", "user.name", "Test User"]);
  git(main, ["switch", "-c", "main"]);
  fs.writeFileSync(path.join(main, "result.txt"), "base\n");
  fs.writeFileSync(path.join(main, "deleted.txt"), "remove\n");
  const originalBaseSha = commitAll(main, "base");
  git(main, ["push", "-u", "origin", "main"]);

  git(main, ["switch", "-c", "original"]);
  fs.writeFileSync(path.join(main, "result.txt"), "original implementation\n");
  fs.writeFileSync(path.join(main, "created.txt"), "created by original\n");
  fs.rmSync(path.join(main, "deleted.txt"));
  const originalCommitSha = commitAll(main, "original task");
  git(main, ["switch", "main"]);
  git(main, ["worktree", "add", "--detach", originalWorktree, originalCommitSha]);

  fs.writeFileSync(path.join(main, "unrelated.txt"), "main evolved\n");
  const successorBaseSha = commitAll(main, "main evolved before replacement");
  git(main, ["switch", "-c", "successor"]);
  fs.writeFileSync(path.join(main, "result.txt"), "conflict-resolved implementation\n");
  fs.writeFileSync(path.join(main, "created.txt"), "created by successor\n");
  fs.writeFileSync(path.join(main, "support.txt"), "successor-only support\n");
  fs.rmSync(path.join(main, "deleted.txt"));
  const successorQaSha = commitAll(main, "successor implementation");
  fs.writeFileSync(path.join(main, "CODEX_MEMORY.md"), "operational only\n");
  const successorCommitSha = commitAll(main, "successor operational evidence");
  git(main, ["switch", "main"]);
  git(main, ["merge", "--no-ff", "successor", "-m", "merge successor"]);
  const publishedMainSha = git(main, ["rev-parse", "HEAD"]);
  git(main, ["push", "origin", "main"]);

  const commonDir = path.join(main, ".git");
  const originalState = {
    taskId: "original-task",
    branch: "codex/original-task",
    worktreePath: originalWorktree,
    startedSha: originalBaseSha,
    commitSha: originalCommitSha,
    cleanupStatus: "pending",
  };
  const successorState = {
    taskId: "successor-task",
    branch: "codex/successor-task",
    startedSha: successorBaseSha,
    commitSha: successorCommitSha,
    qaFinalStatus: "pass",
    qaLastPassSha: successorQaSha,
    mainPublishStatus: "done",
    mainPublishCommitSha: publishedMainSha,
    cleanupStatus: "done",
  };
  const tasksDir = path.join(commonDir, "codex-task-pipeline", "tasks");
  fs.mkdirSync(tasksDir, { recursive: true });
  fs.writeFileSync(path.join(tasksDir, `${encodeURIComponent(successorState.branch)}.json`), JSON.stringify(successorState));
  writeEvents(commonDir, successorState.taskId, successorCommitSha, publishedMainSha);
  const manifest = {
    taskId: originalState.taskId,
    branch: originalState.branch,
    expectedStateSha256: sha256Json(originalState),
    taskBaseSha: originalBaseSha,
    taskCommitSha: originalCommitSha,
    currentMainSha: publishedMainSha,
    successors: [{
      taskId: successorState.taskId,
      branch: successorState.branch,
      expectedStateSha256: sha256Json(successorState),
      baseSha: successorBaseSha,
      commitSha: successorCommitSha,
      paths: ["created.txt", "deleted.txt", "result.txt", "support.txt"],
    }],
  };
  return { main, commonDir, originalState, successorState, manifest };
};

afterEach(() => {
  while (roots.length > 0) fs.rmSync(roots.pop()!, { recursive: true, force: true });
});

describe("proveRewrittenSuccessorLineage", () => {
  it("accepts an explicitly declared conflict-resolved successor without claiming commit equivalence", () => {
    const fixture = createFixture();
    const proof = proveRewrittenSuccessorLineage({
      repoRoot: fixture.main,
      commonDir: fixture.commonDir,
      state: fixture.originalState,
      manifest: fixture.manifest,
    });
    expect(proof.proofMethod).toBe("declared_rewritten_successor_lineage");
    expect(proof.result).toBe("superseded_verified");
    expect(proof.originalPaths).toEqual(["created.txt", "deleted.txt", "result.txt"]);
    expect(proof.successors[0].paths).toEqual(["created.txt", "deleted.txt", "result.txt", "support.txt"]);
    expect(proof.successors[0].coveredOriginalPaths).toEqual(["created.txt", "deleted.txt", "result.txt"]);
    expect(proof.proofDigest).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects stale task state and incomplete path coverage", () => {
    const fixture = createFixture();
    expect(() => proveRewrittenSuccessorLineage({
      repoRoot: fixture.main,
      commonDir: fixture.commonDir,
      state: { ...fixture.originalState, cleanupStatus: "changed" },
      manifest: fixture.manifest,
    })).toThrow(/state changed/);

    fixture.manifest.successors[0].paths = ["created.txt", "result.txt"];
    expect(() => proveRewrittenSuccessorLineage({
      repoRoot: fixture.main,
      commonDir: fixture.commonDir,
      state: fixture.originalState,
      manifest: fixture.manifest,
    })).toThrow(/declared paths mismatch/);
  });

  it("rejects an undeclared later commit touching a superseded path", () => {
    const fixture = createFixture();
    fs.writeFileSync(path.join(fixture.main, "result.txt"), "later mutation\n");
    const laterSha = commitAll(fixture.main, "later mutation");
    git(fixture.main, ["push", "origin", "main"]);
    fixture.manifest.currentMainSha = laterSha;
    expect(() => proveRewrittenSuccessorLineage({
      repoRoot: fixture.main,
      commonDir: fixture.commonDir,
      state: fixture.originalState,
      manifest: fixture.manifest,
    })).toThrow(/Undeclared commit/);
  });

  it("rejects missing successor runtime provenance", () => {
    const fixture = createFixture();
    const eventsPath = path.join(fixture.commonDir, "codex-task-pipeline", "history", "events.ndjson");
    fs.writeFileSync(eventsPath, "");
    expect(() => proveRewrittenSuccessorLineage({
      repoRoot: fixture.main,
      commonDir: fixture.commonDir,
      state: fixture.originalState,
      manifest: fixture.manifest,
    })).toThrow(/lacks exact COMMIT_PUSH/);
  });
});
