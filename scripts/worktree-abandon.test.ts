import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { executeAbandon, parseArgs } from "./worktree-abandon.mjs";

const git = (cwd: string, args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

const createFixture = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "worktree-abandon-"));
  const origin = path.join(root, "origin.git");
  const seed = path.join(root, "seed");
  const main = path.join(root, "main");
  const taskContainer = path.join(root, ".codex", "worktrees", "20260810-120000-abcd");
  const managedWorktreesRoot = path.dirname(taskContainer);
  const task = path.join(taskContainer, "gantt-bb-discard");
  execFileSync("git", ["init", "--bare", "--initial-branch=main", origin]);
  execFileSync("git", ["init", "-b", "main", seed]);
  git(seed, ["config", "user.email", "test@example.com"]);
  git(seed, ["config", "user.name", "Test"]);
  fs.mkdirSync(path.join(seed, ".memory-bank"), { recursive: true });
  fs.writeFileSync(path.join(seed, ".memory-bank", "finish-profile.json"), JSON.stringify({
    version: 1,
    localOnlyPaths: [{ path: "backend/data/gantt-bb.sqlite", required: true, exact: true }],
  }));
  fs.writeFileSync(path.join(seed, ".gitignore"), "backend/data/*.sqlite\n");
  fs.writeFileSync(path.join(seed, "tracked.txt"), "base\n");
  git(seed, ["add", "."]);
  git(seed, ["commit", "-m", "initial"]);
  git(seed, ["remote", "add", "origin", origin]);
  git(seed, ["push", "-u", "origin", "main"]);
  execFileSync("git", ["clone", origin, main]);
  git(main, ["config", "user.email", "test@example.com"]);
  git(main, ["config", "user.name", "Test"]);
  fs.mkdirSync(taskContainer, { recursive: true });
  const branch = "codex/20260810-120000-abcd-discard";
  git(main, ["worktree", "add", "-b", branch, task, "origin/main"]);
  fs.appendFileSync(path.join(task, "tracked.txt"), "dirty\n");
  fs.writeFileSync(path.join(task, "untracked.txt"), "keep for rollback\n");
  fs.mkdirSync(path.join(task, "backend", "data"), { recursive: true });
  fs.writeFileSync(path.join(task, "backend", "data", "gantt-bb.sqlite"), "sqlite-fixture");
  git(task, ["add", "tracked.txt"]);
  git(task, ["commit", "-m", "task commit"]);
  git(task, ["push", "-u", "origin", branch]);
  fs.appendFileSync(path.join(task, "tracked.txt"), "dirty-after-commit\n");

  const commonDir = git(main, ["rev-parse", "--git-common-dir"]);
  const tasksDir = path.join(main, commonDir, "codex-task-pipeline", "tasks");
  fs.mkdirSync(tasksDir, { recursive: true });
  const statePath = path.join(tasksDir, "task.json");
  const headSha = git(task, ["rev-parse", "HEAD"]);
  fs.writeFileSync(statePath, `${JSON.stringify({
    taskId: "20260810-120000-abcd",
    title: "Discard fixture",
    branch,
    worktreePath: task,
    originRepoRoot: main,
    createdAt: "2026-08-10 12:00:00",
    baseRef: "origin/main",
    startedSha: git(main, ["rev-parse", "HEAD"]),
    commitSha: headSha,
    cleanupStatus: "pending",
    pendingCleanupDecision: false,
    previewPid: null,
    previewManagedByTask: false,
  }, null, 2)}\n`);
  return { root, main, task, taskContainer, managedWorktreesRoot, branch, statePath, headSha };
};

describe("worktree-abandon", () => {
  it("parses the exact destructive confirmation", () => {
    expect(parseArgs(["--task-id", "task-1", "--confirm", "discard:task-1"])).toEqual({
      taskId: "task-1",
      confirm: "discard:task-1",
      help: false,
    });
  });

  it("refuses a mismatched confirmation without mutating the worktree", () => {
    const fixture = createFixture();
    try {
      expect(() => executeAbandon({
        repoRoot: fixture.main,
        managedWorktreesRoot: fixture.managedWorktreesRoot,
        args: { taskId: "20260810-120000-abcd", confirm: "discard:wrong" },
      })).toThrow(/exact --task-id/);
      expect(fs.existsSync(fixture.task)).toBe(true);
      expect(git(fixture.main, ["rev-parse", fixture.branch])).toBe(fixture.headSha);
    } finally {
      fs.rmSync(fixture.root, { recursive: true, force: true });
    }
  });

  it("seals rollback evidence, removes only local task state and preserves the remote ref", () => {
    const fixture = createFixture();
    try {
      const result = executeAbandon({
        repoRoot: fixture.main,
        managedWorktreesRoot: fixture.managedWorktreesRoot,
        args: { taskId: "20260810-120000-abcd", confirm: "discard:20260810-120000-abcd" },
      });
      expect(result.status).toBe("passed");
      expect(fs.existsSync(fixture.task)).toBe(false);
      expect(fs.existsSync(fixture.taskContainer)).toBe(false);
      expect(() => git(fixture.main, ["rev-parse", `refs/heads/${fixture.branch}`])).toThrow();
      expect(git(fixture.main, ["rev-parse", `refs/remotes/origin/${fixture.branch}`])).toBe(fixture.headSha);

      const backupRoot = result.backupRoot;
      const manifest = JSON.parse(fs.readFileSync(path.join(backupRoot, "manifest.json"), "utf8"));
      expect(manifest.status).toBe("sealed");
      expect(fs.existsSync(path.join(backupRoot, "task.bundle"))).toBe(true);
      expect(fs.readFileSync(path.join(backupRoot, "working-tree.patch"), "utf8")).toContain("dirty-after-commit");
      expect(fs.readFileSync(path.join(backupRoot, "untracked", "untracked.txt"), "utf8")).toBe("keep for rollback\n");
      expect(fs.readFileSync(path.join(backupRoot, "local-only", "backend", "data", "gantt-bb.sqlite"), "utf8")).toBe("sqlite-fixture");

      const state = JSON.parse(fs.readFileSync(fixture.statePath, "utf8"));
      expect(state.abandonStatus).toBe("passed");
      expect(state.cleanupStatus).toBe("passed");
      expect(state.cleanupRemovalStatus).toBe("passed");
      expect(state.postCleanupVerificationStatus).toBe("passed");
      expect(state.pendingCleanupDecision).toBe(false);
    } finally {
      fs.rmSync(fixture.root, { recursive: true, force: true });
    }
  });
});
