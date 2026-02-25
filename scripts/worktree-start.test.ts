import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  bootstrapWorktreeDb,
  parseWorktreePorcelain,
  resolveMainWorktreeDbPath,
} from "./worktree-start.mjs";

const makeTempDir = (prefix: string) =>
  fs.mkdtempSync(path.join(os.tmpdir(), prefix));

const ensureDbFile = (rootPath: string, content: string) => {
  const dbPath = path.join(rootPath, "backend", "data", "gantt-bb.sqlite");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.writeFileSync(dbPath, content, "utf8");
  return dbPath;
};

describe("worktree-start db bootstrap helpers", () => {
  it("parses worktree porcelain output including main branch", () => {
    const parsed = parseWorktreePorcelain(
      [
        "worktree /tmp/repo-main",
        "HEAD abc",
        "branch refs/heads/main",
        "",
        "worktree /tmp/repo-task",
        "HEAD def",
        "branch refs/heads/codex/task-1",
        "",
        "worktree /tmp/repo-detached",
        "HEAD 123",
        "detached",
        "",
      ].join("\n"),
    );

    expect(parsed).toEqual([
      { path: "/tmp/repo-main", branch: "main" },
      { path: "/tmp/repo-task", branch: "codex/task-1" },
      { path: "/tmp/repo-detached", branch: null },
    ]);
  });

  it("prefers db from main worktree when it exists", () => {
    const repoRoot = makeTempDir("worktree-start-repo-");
    const mainWorktree = makeTempDir("worktree-start-main-");

    try {
      const expectedPath = ensureDbFile(mainWorktree, "main-db");
      ensureDbFile(repoRoot, "repo-db");

      const resolved = resolveMainWorktreeDbPath({
        repoRoot,
        worktreeListOutput: [
          `worktree ${mainWorktree}`,
          "HEAD aaa",
          "branch refs/heads/main",
          "",
          `worktree ${repoRoot}`,
          "HEAD bbb",
          "branch refs/heads/codex/task",
          "",
        ].join("\n"),
      });

      expect(resolved).toBe(expectedPath);
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
      fs.rmSync(mainWorktree, { recursive: true, force: true });
    }
  });

  it("falls back to repo-root db when main db is missing", () => {
    const repoRoot = makeTempDir("worktree-start-repo-");
    const mainWorktree = makeTempDir("worktree-start-main-");

    try {
      const expectedPath = ensureDbFile(repoRoot, "repo-db");

      const resolved = resolveMainWorktreeDbPath({
        repoRoot,
        worktreeListOutput: [
          `worktree ${mainWorktree}`,
          "HEAD aaa",
          "branch refs/heads/main",
          "",
        ].join("\n"),
      });

      expect(resolved).toBe(expectedPath);
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
      fs.rmSync(mainWorktree, { recursive: true, force: true });
    }
  });

  it("returns null when no non-empty db file exists", () => {
    const repoRoot = makeTempDir("worktree-start-repo-");

    try {
      const resolved = resolveMainWorktreeDbPath({
        repoRoot,
        worktreeListOutput: [
          `worktree ${repoRoot}`,
          "HEAD aaa",
          "branch refs/heads/main",
          "",
        ].join("\n"),
      });
      expect(resolved).toBeNull();
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
    }
  });

  it("supports explicit skip flag for db bootstrap", () => {
    const repoRoot = makeTempDir("worktree-start-repo-");
    const worktreePath = makeTempDir("worktree-start-target-");

    try {
      const result = bootstrapWorktreeDb({
        repoRoot,
        worktreePath,
        copyMainDb: false,
      });

      expect(result.copied).toBe(false);
      expect(result.skipped).toBe(true);
      expect(result.reason).toBe("disabled_by_flag");
      expect(fs.existsSync(result.targetDbPath)).toBe(false);
    } finally {
      fs.rmSync(repoRoot, { recursive: true, force: true });
      fs.rmSync(worktreePath, { recursive: true, force: true });
    }
  });
});
