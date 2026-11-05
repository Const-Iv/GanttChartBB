import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { commitConflictQaRepair, resumeTaskConflictResolution } from "./worktree-finish-core.mjs";
import { writeQaFixtureDependencies } from "./qa-fixture-dependencies";

const roots: string[] = [];
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
afterEach(() => roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

const fixture = (qaExit = 0) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "conflict-qa-repair-"));
  roots.push(root);
  const main = path.join(root, "main");
  const repoRoot = path.join(root, "task");
  fs.mkdirSync(main);
  git(main, "init", "-b", "main");
  git(main, "config", "user.name", "Test");
  git(main, "config", "user.email", "test@example.test");
  fs.writeFileSync(path.join(main, "package.json"), JSON.stringify({ scripts: { "qa:agent": `node -e 'process.exit(${qaExit})'` } }));
  writeQaFixtureDependencies(main);
  git(main, "add", ".");
  git(main, "commit", "-m", "base");
  const startedSha = git(main, "rev-parse", "HEAD");
  git(main, "worktree", "add", "-b", "codex/repair", repoRoot);
  fs.writeFileSync(path.join(repoRoot, "fix.txt"), "before\n");
  git(repoRoot, "add", ".");
  git(repoRoot, "commit", "-m", "task");
  const originalTaskSha = git(repoRoot, "rev-parse", "HEAD");
  fs.writeFileSync(path.join(main, "main.txt"), "main\n");
  git(main, "add", ".");
  git(main, "commit", "-m", "main advance");
  const base = git(main, "rev-parse", "HEAD");
  git(repoRoot, "merge", "--no-ff", "main", "-m", "resolve main");
  const parent = git(repoRoot, "rev-parse", "HEAD");
  const state = {
    taskId: "repair", title: "QA repair", branch: "codex/repair", worktreePath: repoRoot,
    originRepoRoot: main, createdAt: "2026-09-25 12:00:00", startedSha, baseRef: "main",
    commitSha: originalTaskSha, conflictResolutionStatus: "qa_pending", conflictResolutionMainSha: base,
    conflictResolutionOriginalTaskSha: originalTaskSha, conflictResolutionHeadSha: parent, qaFinalStatus: "fail",
    mainPublishStatus: null,
  } as Record<string, unknown> & {
    commitSha: string;
    conflictResolutionRepair?: { artifactPath: string; commitSha: string | null };
  };
  const statePath = path.join(root, "state.json");
  fs.writeFileSync(statePath, JSON.stringify(state));
  fs.writeFileSync(path.join(repoRoot, "fix.txt"), "after\n");
  git(repoRoot, "add", "fix.txt");
  const treeSha = git(repoRoot, "write-tree");
  return { repoRoot, state, statePath, treeSha, parent, main, base, originalTaskSha };
};

describe("sealed conflict QA repair", () => {
  it("creates one child commit, invalidates QA and replays without another commit", () => {
    const f = fixture();
    const sha = commitConflictQaRepair(f);
    expect(git(f.repoRoot, "show", "-s", "--format=%P", sha)).toBe(f.parent);
    expect(f.state.conflictResolutionHeadSha).toBe(sha);
    expect(f.state.qaFinalStatus).toBeNull();
    expect(f.state.commitSha).toBe(f.originalTaskSha);
    expect(commitConflictQaRepair(f)).toBe(sha);
    expect(git(f.main, "rev-parse", "HEAD")).toBe(f.base);
    expect(git(f.main, "status", "--porcelain")).toBe("");
    expect(JSON.parse(fs.readFileSync(f.state.conflictResolutionRepair!.artifactPath, "utf8")).treeSha).toBe(f.treeSha);
  });

  it("recovers a commit written before the state receipt without duplicate commit", () => {
    const f = fixture();
    const sha = commitConflictQaRepair(f);
    f.state.conflictResolutionRepair!.commitSha = null;
    f.state.conflictResolutionHeadSha = f.parent;
    f.state.qaFinalStatus = "fail";
    fs.writeFileSync(f.statePath, JSON.stringify(f.state));
    expect(commitConflictQaRepair(f)).toBe(sha);
    expect(f.state.conflictResolutionHeadSha).toBe(sha);
    expect(git(f.repoRoot, "rev-list", "--count", `${f.parent}..HEAD`)).toBe("1");
  });

  it("resumes a sealed intent before its commit", () => {
    const f = fixture();
    commitConflictQaRepair(f);
    // Reconstruct the crash boundary in this disposable repository only.
    git(f.repoRoot, "reset", "--soft", f.parent);
    f.state.conflictResolutionRepair!.commitSha = null;
    f.state.conflictResolutionHeadSha = f.parent;
    f.state.qaFinalStatus = "fail";
    expect(commitConflictQaRepair(f)).not.toBe(f.parent);
    expect(git(f.repoRoot, "rev-list", "--count", `${f.parent}..HEAD`)).toBe("1");
  });

  it.each(["tree", "main", "head", "parents", "branch", "unstaged", "untracked", "passed", "empty"])("rejects %s drift before committing", (kind) => {
    const f = fixture();
    if (kind === "tree") f.treeSha = "f".repeat(40);
    if (kind === "main") {
      fs.writeFileSync(path.join(f.main, "foreign.txt"), "foreign");
      git(f.main, "add", "."); git(f.main, "commit", "-m", "foreign");
    }
    if (kind === "head") git(f.repoRoot, "commit", "-m", "unrecorded");
    if (kind === "parents") f.state.conflictResolutionOriginalTaskSha = f.base;
    if (kind === "branch") f.state.branch = "codex/foreign";
    if (kind === "unstaged") fs.appendFileSync(path.join(f.repoRoot, "fix.txt"), "drift");
    if (kind === "untracked") fs.writeFileSync(path.join(f.repoRoot, "foreign.txt"), "foreign");
    if (kind === "passed") f.state.qaFinalStatus = "pass";
    if (kind === "empty") {
      git(f.repoRoot, "restore", "--source=HEAD", "--staged", "--worktree", "fix.txt");
      f.treeSha = git(f.repoRoot, "write-tree");
    }
    const head = git(f.repoRoot, "rev-parse", "HEAD");
    const before = fs.readFileSync(f.statePath, "utf8");
    expect(() => commitConflictQaRepair(f)).toThrow();
    expect(git(f.repoRoot, "rev-parse", "HEAD")).toBe(head);
    expect(fs.readFileSync(f.statePath, "utf8")).toBe(before);
  });

  it("rejects modified sealed evidence", () => {
    const f = fixture();
    commitConflictQaRepair(f);
    fs.appendFileSync(f.state.conflictResolutionRepair!.artifactPath, " ");
    expect(() => commitConflictQaRepair(f)).toThrow(/evidence mismatch/);
  });

  it("keeps a failed repair QA pending without pushing or accepting it", () => {
    const f = fixture(1);
    expect(() => resumeTaskConflictResolution({ ...f, requested: `repair:${f.treeSha}` })).toThrow(/не прошёл task QA/);
    expect(f.state.qaFinalStatus).toBe("fail");
    expect(f.state.conflictResolutionStatus).toBe("qa_pending");
    expect(f.state.commitSha).toBe(f.originalTaskSha);
    expect(f.state.mainPublishStatus).toBeNull();
    expect(git(f.main, "rev-parse", "HEAD")).toBe(f.base);
  });

  it("blocks QA that exits successfully but changes the sealed files", () => {
    const f = fixture();
    fs.writeFileSync(path.join(f.repoRoot, "package.json"), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(f.repoRoot, "package.json"), "utf8")), scripts: {
      "qa:agent": "node -e 'require(\"fs\").appendFileSync(\"fix.txt\",\"drift\")'",
    } }));
    git(f.repoRoot, "add", "package.json");
    f.treeSha = git(f.repoRoot, "write-tree");
    expect(() => resumeTaskConflictResolution({ ...f, requested: `repair:${f.treeSha}` })).toThrow(/не прошёл task QA/);
    expect(f.state.commitSha).toBe(f.originalTaskSha);
    expect(f.state.conflictResolutionStatus).toBe("qa_pending");
  });

  it("accepts and pushes a repair only after passing QA", () => {
    const f = fixture();
    const origin = path.join(path.dirname(f.main), "origin.git");
    git(f.main, "init", "--bare", origin);
    git(f.repoRoot, "remote", "add", "origin", origin);
    expect(resumeTaskConflictResolution({ ...f, requested: `repair:${f.treeSha}` })).toBe(true);
    expect(f.state.qaFinalStatus).toBe("pass");
    expect(f.state.conflictResolutionStatus).toBe("resolved");
    expect(git(origin, "rev-parse", "refs/heads/codex/repair")).toBe(f.state.commitSha);
    expect(resumeTaskConflictResolution({ ...f, requested: `repair:${f.treeSha}` })).toBe(false);
    expect(git(f.main, "rev-parse", "HEAD")).toBe(f.base);
  });
});
