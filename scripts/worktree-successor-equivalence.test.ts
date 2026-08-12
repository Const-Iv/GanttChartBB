import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { proveSuccessorCleanupLineage } from "./worktree-successor-equivalence.mjs";

const roots: string[] = [];
const git = (root: string, args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const commitAll = (root: string, message: string) => {
  git(root, ["add", "."]);
  git(root, ["commit", "-m", message]);
  return git(root, ["rev-parse", "HEAD"]);
};

const createDeterministicBinary = (size: number) => {
  const data = Buffer.allocUnsafe(size);
  let state = 0x9e3779b9;
  for (let index = 0; index < size; index += 1) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    data[index] = state & 0xff;
  }
  return data;
};

const createFixture = ({ largeBinary = false } = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-successor-proof-"));
  roots.push(root);
  git(root, ["init", "-b", "main"]);
  git(root, ["config", "user.email", "test@example.com"]);
  git(root, ["config", "user.name", "Test User"]);
  fs.writeFileSync(path.join(root, "result.txt"), "base\n");
  fs.writeFileSync(path.join(root, "deleted.txt"), "remove me\n");
  const baseSha = commitAll(root, "base");
  git(root, ["switch", "-c", "task"]);
  fs.writeFileSync(path.join(root, "result.txt"), "task result\n");
  fs.writeFileSync(path.join(root, "task-added.txt"), "task file\n");
  if (largeBinary) {
    fs.writeFileSync(path.join(root, "large-evidence.bin"), createDeterministicBinary(2 * 1024 * 1024));
  }
  fs.rmSync(path.join(root, "deleted.txt"));
  const taskSha = commitAll(root, "task");
  git(root, ["switch", "main"]);
  git(root, ["merge", "--no-ff", "task", "-m", "merge task"]);
  fs.writeFileSync(path.join(root, "result.txt"), "successor result\n");
  const successorSha = commitAll(root, "successor rewrite");
  fs.appendFileSync(path.join(root, "task-added.txt"), "later addition\n");
  commitAll(root, "later main change");
  return { root, baseSha, taskSha, successorSha };
};

afterEach(() => {
  while (roots.length > 0) fs.rmSync(roots.pop()!, { recursive: true, force: true });
});

describe("proveSuccessorCleanupLineage", () => {
  it("accepts an explicit published successor while retaining task-created and task-deleted paths", () => {
    const fixture = createFixture();
    const proof = proveSuccessorCleanupLineage({
      repoRoot: fixture.root,
      taskCommitish: fixture.taskSha,
      successorCommitish: fixture.successorSha,
      expectedBaseCommitish: fixture.baseSha,
      mainRef: "HEAD",
    });
    expect(proof.proofMethod).toBe("explicit_successor_ancestry_and_acceptance");
    expect(proof.changedFiles).toEqual(expect.arrayContaining(["result.txt", "task-added.txt", "deleted.txt"]));
    expect(proof.taskPatchId).toMatch(/^[0-9a-f]{40}$/);
    expect(proof.ancestryDigest).toMatch(/^[0-9a-f]{64}$/);
  });

  it("handles binary task patches larger than the Node spawnSync default buffer", () => {
    const fixture = createFixture({ largeBinary: true });
    const proof = proveSuccessorCleanupLineage({
      repoRoot: fixture.root,
      taskCommitish: fixture.taskSha,
      successorCommitish: fixture.successorSha,
      expectedBaseCommitish: fixture.baseSha,
      mainRef: "HEAD",
    });

    expect(proof.changedFiles).toContain("large-evidence.bin");
    expect(proof.taskPatchId).toMatch(/^[0-9a-f]{40}$/);
  });

  it("rejects a successor outside the task ancestry", () => {
    const fixture = createFixture();
    git(fixture.root, ["switch", "-c", "unrelated", fixture.baseSha]);
    fs.writeFileSync(path.join(fixture.root, "unrelated.txt"), "x\n");
    const unrelatedSha = commitAll(fixture.root, "unrelated");
    git(fixture.root, ["switch", "main"]);
    expect(() => proveSuccessorCleanupLineage({
      repoRoot: fixture.root,
      taskCommitish: fixture.taskSha,
      successorCommitish: unrelatedSha,
      expectedBaseCommitish: fixture.baseSha,
    })).toThrow(/not an ancestor/);
  });

  it("rejects deletion of a task-created path", () => {
    const fixture = createFixture();
    fs.rmSync(path.join(fixture.root, "task-added.txt"));
    commitAll(fixture.root, "drop task file");
    expect(() => proveSuccessorCleanupLineage({
      repoRoot: fixture.root,
      taskCommitish: fixture.taskSha,
      successorCommitish: fixture.successorSha,
      expectedBaseCommitish: fixture.baseSha,
    })).toThrow(/Current main dropped a task path/);
  });

  it("rejects reintroduction of a task-deleted path", () => {
    const fixture = createFixture();
    fs.writeFileSync(path.join(fixture.root, "deleted.txt"), "back\n");
    commitAll(fixture.root, "reintroduce deleted path");
    expect(() => proveSuccessorCleanupLineage({
      repoRoot: fixture.root,
      taskCommitish: fixture.taskSha,
      successorCommitish: fixture.successorSha,
      expectedBaseCommitish: fixture.baseSha,
    })).toThrow(/reintroduced/);
  });
});
