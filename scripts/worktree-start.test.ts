import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  buildDirtyTreeGuardLines,
  buildCodexNewThreadUrl,
  buildGoalSeedMessage,
  buildRetryTaskStartCommand,
  bootstrapWorktreeDb,
  findCodexThreadForWorktree,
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

  it("builds a Codex new-thread deep link for the exact worktree path and seed", () => {
    const url = buildCodexNewThreadUrl({
      worktreePath: "/tmp/worktrees/task repo",
      seedMessage: "/goal Проверка",
      sendSeedMessage: true,
    });

    expect(url).toBe("codex://new?path=%2Ftmp%2Fworktrees%2Ftask+repo&prompt=%2Fgoal+%D0%9F%D1%80%D0%BE%D0%B2%D0%B5%D1%80%D0%BA%D0%B0");
  });

  it("omits prompt for open-only and native handoff deep links", () => {
    const url = buildCodexNewThreadUrl({
      worktreePath: "/tmp/worktrees/task repo",
      seedMessage: "/goal Must remain stored only",
      sendSeedMessage: false,
    });

    expect(url).toBe("codex://new?path=%2Ftmp%2Fworktrees%2Ftask+repo");
    expect(url).not.toContain("prompt=");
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
      "npm run task:start -- --title 'Цвет дедлайна' --seed-message 'Подробный seed' --no-copy-main-db --no-open --no-new-chat --no-seed-message --no-goal-seed",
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

  it("reports Codex open attempt separately from verified chat creation", async () => {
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

      const result = await openCodexDesktop({
        worktreePath,
        requestNewChat: false,
        sendSeedMessage: false,
        seedMessage: "Seed",
        openDeepLink: false,
      });

      expect(result.openAttempted).toBe(true);
      expect(result.openStatus).toBe("unverified");
      expect(result.opened).toBe(true);
      expect(result.workspaceOpened).toBe(true);
      expect(result.handoffStatus).toBe("workspace_opened");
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

  it("does not report a seed message as sent without matching thread read-back", async () => {
    const tempRoot = makeTempDir("worktree-start-seed-readback-");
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
    const fakeOsascript = path.join(fakeBin, "osascript");
    fs.writeFileSync(fakeOsascript, "#!/bin/sh\nexit 0\n", "utf8");
    fs.chmodSync(fakeOsascript, 0o755);

    try {
      process.env.PATH = `${fakeBin}${path.delimiter}${previousPath ?? ""}`;
      process.env.CODEX_HOME = fakeCodexHome;

      const result = await openCodexDesktop({
        worktreePath,
        requestNewChat: true,
        sendSeedMessage: true,
        seedMessage: "Unique seed",
        openDeepLink: false,
      });

      expect(result.newChatTriggered).toBe(false);
      expect(result.seedMessageAttempted).toBe(false);
      expect(result.seedMessageSent).toBe(false);
      expect(result.openedChat).toBe(false);
      expect(result.openStatus).toBe("unverified");
      expect(result.turnStarted).toBe(false);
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

  it("does not claim an empty raw seed was prefilled or sent even when an empty thread exists", async () => {
    const tempRoot = makeTempDir("worktree-start-empty-seed-");
    const fakeBin = path.join(tempRoot, "bin");
    const fakeCodexHome = path.join(tempRoot, "codex-home");
    const worktreePath = path.join(tempRoot, "repo-task");
    const openUrlPath = path.join(tempRoot, "opened-url");
    const previousPath = process.env.PATH;
    const previousCodexHome = process.env.CODEX_HOME;
    const previousOpenUrlPath = process.env.GANTTBB_TEST_OPEN_URL_PATH;
    fs.mkdirSync(fakeBin, { recursive: true });
    fs.mkdirSync(fakeCodexHome, { recursive: true });
    fs.mkdirSync(worktreePath, { recursive: true });
    fs.writeFileSync(path.join(fakeBin, "codex"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    fs.writeFileSync(path.join(fakeBin, "open"), '#!/bin/sh\nprintf "%s" "$1" > "$GANTTBB_TEST_OPEN_URL_PATH"\n', { mode: 0o755 });

    try {
      const now = Date.now();
      const sql = "create table threads (id text, archived integer, source text, cwd text, created_at_ms integer, created_at integer, first_user_message text); " +
        `insert into threads values ('empty-thread', 0, 'vscode', '${worktreePath.replace(/'/g, "''")}', ${now}, ${Math.floor(now / 1000)}, '');`;
      const fixture = spawnSync("sqlite3", [path.join(fakeCodexHome, "state_1.sqlite"), sql], { encoding: "utf8" });
      expect(fixture.status, fixture.stderr).toBe(0);
      process.env.PATH = `${fakeBin}${path.delimiter}${previousPath ?? ""}`;
      process.env.CODEX_HOME = fakeCodexHome;
      process.env.GANTTBB_TEST_OPEN_URL_PATH = openUrlPath;
      const seedMessage = resolveTaskSeedMessage({ title: "Raw empty", seedMessage: "", goalSeed: false });
      expect(seedMessage).toBe("");
      const result = await openCodexDesktop({ worktreePath, requestNewChat: true, sendSeedMessage: true, seedMessage });

      expect(result.workspaceOpened).toBe(true);
      expect(result.seedMessageRequested).toBe(false);
      expect(result.composerPrefilled).toBe(false);
      expect(result.seedMessageAttempted).toBe(false);
      expect(result.manualSendRequired).toBe(false);
      expect(result.threadCreated).toBe(false);
      expect(result.turnStarted).toBe(false);
      expect(result.seedMessageSent).toBe(false);
      expect(result.openedChat).toBe(false);
      expect(result.openThreadId).toBeNull();
      expect(result.openStatus).toBe("unverified");
      expect(result.handoffStatus).toBe("workspace_opened");
      if (process.platform === "darwin") {
        expect(result.composerOpened).toBe(true);
        expect(new URL(fs.readFileSync(openUrlPath, "utf8")).searchParams.has("prompt")).toBe(false);
      }
    } finally {
      if (previousPath === undefined) delete process.env.PATH;
      else process.env.PATH = previousPath;
      if (previousCodexHome === undefined) delete process.env.CODEX_HOME;
      else process.env.CODEX_HOME = previousCodexHome;
      if (previousOpenUrlPath === undefined) delete process.env.GANTTBB_TEST_OPEN_URL_PATH;
      else process.env.GANTTBB_TEST_OPEN_URL_PATH = previousOpenUrlPath;
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it("does not use exec fallback when no seed message was requested", async () => {
    const tempRoot = makeTempDir("worktree-start-no-seed-exec-");
    const fakeBin = path.join(tempRoot, "bin");
    const fakeCodexHome = path.join(tempRoot, "codex-home");
    const worktreePath = path.join(tempRoot, "repo-task");
    const execMarker = path.join(tempRoot, "exec-called");
    const previousPath = process.env.PATH;
    const previousCodexHome = process.env.CODEX_HOME;

    fs.mkdirSync(fakeBin, { recursive: true });
    fs.mkdirSync(fakeCodexHome, { recursive: true });
    fs.mkdirSync(worktreePath, { recursive: true });
    const fakeCodex = path.join(fakeBin, "codex");
    fs.writeFileSync(
      fakeCodex,
      [
        "#!/bin/sh",
        "if [ \"$1\" = \"app\" ]; then exit 0; fi",
        "if [ \"$1\" = \"exec\" ]; then touch \"$EXEC_MARKER\"; exit 0; fi",
        "exit 1",
      ].join("\n"),
      "utf8",
    );
    fs.chmodSync(fakeCodex, 0o755);
    const fakeOsascript = path.join(fakeBin, "osascript");
    fs.writeFileSync(fakeOsascript, "#!/bin/sh\nexit 0\n", "utf8");
    fs.chmodSync(fakeOsascript, 0o755);

    try {
      process.env.PATH = `${fakeBin}${path.delimiter}${previousPath ?? ""}`;
      process.env.CODEX_HOME = fakeCodexHome;
      process.env.EXEC_MARKER = execMarker;

      const result = await openCodexDesktop({
        worktreePath,
        requestNewChat: true,
        sendSeedMessage: false,
        seedMessage: null,
        openDeepLink: false,
      });

      expect(result.openStatus).toBe("unverified");
      expect(result.seedMessageAttempted).toBe(false);
      expect(result.seedMessageSent).toBe(false);
      expect(fs.existsSync(execMarker)).toBe(false);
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
      delete process.env.EXEC_MARKER;
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it("does not use transient app-server fallback when no exact turn is persisted", async () => {
    const tempRoot = makeTempDir("worktree-start-no-app-server-fallback-");
    const fakeBin = path.join(tempRoot, "bin");
    const fakeCodexHome = path.join(tempRoot, "codex-home");
    const worktreePath = path.join(tempRoot, "repo-task");
    const expectedSeed = "/goal App server fallback seed";
    const appServerMarker = path.join(tempRoot, "app-server-called");
    const previousPath = process.env.PATH;
    const previousCodexHome = process.env.CODEX_HOME;

    fs.mkdirSync(fakeBin, { recursive: true });
    fs.mkdirSync(fakeCodexHome, { recursive: true });
    fs.mkdirSync(worktreePath, { recursive: true });
    const fakeCodex = path.join(fakeBin, "codex");
    fs.writeFileSync(fakeCodex, [
      "#!/bin/sh",
      "if [ \"$1\" = \"app\" ]; then exit 0; fi",
      "if [ \"$1\" = \"app-server\" ]; then touch \"$APP_SERVER_MARKER\"; exit 0; fi",
      "exit 1",
    ].join("\n"), "utf8");
    fs.chmodSync(fakeCodex, 0o755);

    try {
      process.env.PATH = `${fakeBin}${path.delimiter}${previousPath ?? ""}`;
      process.env.CODEX_HOME = fakeCodexHome;
      process.env.APP_SERVER_MARKER = appServerMarker;

      const result = await openCodexDesktop({
        worktreePath,
        requestNewChat: true,
        sendSeedMessage: true,
        seedMessage: expectedSeed,
        openDeepLink: false,
      });

      expect(result.openStatus).toBe("unverified");
      expect(result.openedChat).toBe(false);
      expect(result.turnStarted).toBe(false);
      expect(result.seedMessageSent).toBe(false);
      expect(fs.existsSync(appServerMarker)).toBe(false);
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
      delete process.env.APP_SERVER_MARKER;
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it("matches seeded handoff read-back by cwd and first user message", () => {
    const tempRoot = makeTempDir("worktree-start-thread-readback-");
    const fakeCodexHome = path.join(tempRoot, "codex-home");
    const dbPath = path.join(fakeCodexHome, "state_1.sqlite");
    const worktreePath = path.join(tempRoot, "repo-task");
    const expectedSeed = "/goal Expected seed";
    const otherSeed = "/goal Other seed";

    fs.mkdirSync(fakeCodexHome, { recursive: true });
    fs.mkdirSync(worktreePath, { recursive: true });

    try {
      const createSql = [
        "create table threads (id text, archived integer, source text, cwd text, created_at_ms integer, created_at integer, first_user_message text);",
        `insert into threads values ('expected-seed', 0, 'vscode', '${worktreePath.replace(/'/g, "''")}', 3000, 3, '${expectedSeed.replace(/'/g, "''")}');`,
        `insert into threads values ('wrong-seed', 0, 'vscode', '${worktreePath.replace(/'/g, "''")}', 4000, 4, '${otherSeed.replace(/'/g, "''")}');`,
      ].join(" ");
      const sqliteResult = spawnSync("sqlite3", [dbPath, createSql], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      expect(sqliteResult.status).toBe(0);

      const result = findCodexThreadForWorktree({
        cwd: tempRoot,
        codexHome: fakeCodexHome,
        worktreePath,
        notBeforeMs: 1000,
        expectedFirstUserMessage: expectedSeed,
      });

      expect(result.threadId).toBe("expected-seed");
    } finally {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it("does not treat codex exec state rows as visible Desktop handoff", () => {
    const tempRoot = makeTempDir("worktree-start-thread-source-");
    const fakeCodexHome = path.join(tempRoot, "codex-home");
    const dbPath = path.join(fakeCodexHome, "state_1.sqlite");
    const worktreePath = path.join(tempRoot, "repo-task");
    const expectedSeed = "/goal Expected seed";

    fs.mkdirSync(fakeCodexHome, { recursive: true });
    fs.mkdirSync(worktreePath, { recursive: true });

    try {
      const escapedWorktreePath = worktreePath.replace(/'/g, "''");
      const escapedSeed = expectedSeed.replace(/'/g, "''");
      const createSql = [
        "create table threads (id text, archived integer, source text, cwd text, created_at_ms integer, created_at integer, first_user_message text);",
        `insert into threads values ('exec-thread', 0, 'exec', '${escapedWorktreePath}', 3000, 3, '${escapedSeed}');`,
      ].join(" ");
      const sqliteResult = spawnSync("sqlite3", [dbPath, createSql], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      expect(sqliteResult.status).toBe(0);

      const result = findCodexThreadForWorktree({
        cwd: tempRoot,
        codexHome: fakeCodexHome,
        worktreePath,
        notBeforeMs: 1000,
        expectedFirstUserMessage: expectedSeed,
      });

      expect(result.threadId).toBeNull();
    } finally {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it("does not use GUI automation or transient app-server as a handoff fallback", () => {
    const source = fs.readFileSync(new URL("./worktree-start.mjs", import.meta.url), "utf8");

    expect(source).not.toContain("osascript");
    expect(source).not.toContain('["app-server"');
    expect(source).not.toContain('keystroke "n" using {command down}');
  });
});
