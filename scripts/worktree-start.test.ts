import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildDirtyTreeGuardLines,
  buildGoalSeedMessage,
  buildRetryTaskStartCommand,
  bootstrapWorktreeDb,
  openCodexDesktop,
  parseWorktreePorcelain,
  resolveTaskSeedMessage,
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
  it("builds a goal-command seed with project constraints and QA criteria", () => {
    const seed = buildGoalSeedMessage({
      title: "Goal seed",
      request: 'Создай новый worktree "починить даты"',
    });

    expect(seed).toContain("/goal");
    expect(seed).toContain('Создай новый worktree "починить даты"');
    expect(seed).toContain("AGENTS.md");
    expect(seed).toContain(".memory-bank/product-charter.md");
    expect(seed).toContain("Definition of Done");
    expect(seed).toContain("npm run task:qa:agent");
    expect(seed).toContain("только когда нужен conveyor checkpoint");
    expect(seed).toContain("не поднимай frontend/backend только ради финального preview");
    expect(seed).toContain("Stop conditions");
  });

  it("uses the goal seed by default while preserving explicit raw mode", () => {
    const goalSeed = resolveTaskSeedMessage({
      title: "Goal seed",
      seedMessage: "Короткая задача",
      goalSeed: true,
    });
    const rawSeed = resolveTaskSeedMessage({
      title: "Goal seed",
      seedMessage: "Короткая задача",
      goalSeed: false,
    });

    expect(goalSeed).toContain("/goal");
    expect(goalSeed).toContain("Короткая задача");
    expect(rawSeed).toBe("Короткая задача");
  });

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
      goalSeed: false,
    });

    expect(command).toBe(
      'npm run task:start -- --title "Цвет дедлайна" --seed-message "Подробный seed" --no-copy-main-db --no-open --no-new-chat --no-seed-message --no-goal-seed',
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

  it("reports Codex open attempt separately from verified chat creation", () => {
    const tempRoot = makeTempDir("worktree-start-codex-open-");
    const fakeBin = path.join(tempRoot, "bin");
    const fakeCodexHome = path.join(tempRoot, "codex-home");
    const worktreePath = path.join(tempRoot, "repo-task");
    const previousPath = process.env.PATH;
    const previousCodexHome = process.env.CODEX_HOME;

    fs.mkdirSync(fakeBin, { recursive: true });
    fs.mkdirSync(fakeCodexHome, { recursive: true });
    fs.mkdirSync(worktreePath, { recursive: true });
    const fakeCodex = path.join(fakeBin, "codex");
    fs.writeFileSync(fakeCodex, "#!/bin/sh\nexit 0\n", "utf8");
    fs.chmodSync(fakeCodex, 0o755);

    try {
      process.env.PATH = `${fakeBin}${path.delimiter}${previousPath ?? ""}`;
      process.env.CODEX_HOME = fakeCodexHome;

      const result = openCodexDesktop({
        worktreePath,
        requestNewChat: false,
        sendSeedMessage: false,
        seedMessage: "Seed",
      });

      expect(result.openAttempted).toBe(true);
      expect(result.openStatus).toBe("unverified");
      expect(result.opened).toBe(false);
      expect(result.openedChat).toBe(false);
      expect(result.openThreadId).toBeNull();
      expect(result.openDiagnostics).toContain("Codex state db was not found");
    } finally {
      if (previousPath === undefined) {
        delete process.env.PATH;
      } else {
        process.env.PATH = previousPath;
      }
      if (previousCodexHome === undefined) {
        delete process.env.CODEX_HOME;
      } else {
        process.env.CODEX_HOME = previousCodexHome;
      }
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
