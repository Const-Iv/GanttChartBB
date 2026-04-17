import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildDirtyTreeGuardLines,
  buildRetryTaskStartCommand,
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

  it("rebuilds retry command without deprecated allow-dirty flag", () => {
    const command = buildRetryTaskStartCommand({
      title: "Цвет дедлайна",
      seedMessage: "Подробный seed",
      baseRef: "origin/main",
      copyMainDb: false,
      open: false,
      newChat: false,
      sendSeedMessage: false,
    });

    expect(command).toBe(
      'npm run task:start -- --title "Цвет дедлайна" --seed-message "Подробный seed" --no-copy-main-db --no-open --no-new-chat --no-seed-message',
    );
    expect(command).not.toContain("--allow-dirty");
  });

  it("renders dirty-tree guidance with safe recovery options", () => {
    const lines = buildDirtyTreeGuardLines({
      statusOutput: [
        " M Docs/task-history.md",
        "MM src/app/page.tsx",
        "?? scripts/new-helper.mjs",
      ].join("\n"),
      retryCommand: 'npm run task:start -- --title "Цвет дедлайна"',
    });

    expect(lines).toContain("[worktree-start] Новая task-ветка не создана.");
    expect(lines).toContain("[worktree-start] Что осталось незакоммиченным:");
    expect(lines).toContain("- unstaged | Docs/task-history.md |  M Docs/task-history.md");
    expect(lines).toContain("- staged, unstaged | src/app/page.tsx | MM src/app/page.tsx");
    expect(lines).toContain("- untracked | scripts/new-helper.mjs | ?? scripts/new-helper.mjs");
    expect(lines).toContain("[worktree-start] Что можно сделать сейчас:");
    expect(lines.some((line) => line.includes('git stash push -u -m "task-start-preflight"'))).toBe(true);
    expect(lines.at(-1)).toContain('npm run task:start -- --title "Цвет дедлайна"');
  });

  it("rejects deprecated allow-dirty flag even on clean tree", () => {
    const lines = buildDirtyTreeGuardLines({
      statusOutput: "",
      retryCommand: 'npm run task:start -- --title "Цвет дедлайна"',
      allowDirtyRequested: true,
    });

    expect(lines[0]).toContain("--allow-dirty");
    expect(lines).toContain("[worktree-start] Рабочее дерево уже чистое; повторите команду без --allow-dirty.");
  });
});
