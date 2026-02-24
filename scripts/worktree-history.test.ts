import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import {
  appendTaskHistoryEvent,
  resolveHistoryPath,
  resolveRuntimeHistoryPaths,
  syncTaskHistorySnapshot,
  tailTaskHistory,
} from "./worktree-history.mjs";

const tempRepos: string[] = [];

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

const createTempRepo = ({ withDocsHistory = false }: { withDocsHistory?: boolean } = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "worktree-history-test-"));
  tempRepos.push(root);

  runCommand(root, "git", ["init"]);
  runCommand(root, "git", ["config", "user.name", "Codex Test"]);
  runCommand(root, "git", ["config", "user.email", "codex@example.com"]);

  if (withDocsHistory) {
    const docsPath = path.join(root, "Docs", "task-history.md");
    fs.mkdirSync(path.dirname(docsPath), { recursive: true });
    fs.writeFileSync(
      docsPath,
      [
        "# Task History",
        "",
        "Журнал автоматического конвейера worktree-задач.",
        "",
        "## Task task-migrate — Migration task",
        "<!-- TASK:task-migrate -->",
        "- Task ID: `task-migrate`",
        "- Title: Migration task",
        "- Branch: `codex/task-migrate`",
        "- Worktree Path: `/tmp/task-migrate`",
        "- Created At: 2026-02-24 10:00:00",
        "- Base Ref: `origin/main`",
        "- Start SHA: `abc123`",
        "",
        "### START — 2026-02-24 10:00:00",
        "- task_id: task-migrate",
        "- title: Migration task",
        "",
        "<!-- /TASK:task-migrate -->",
        "",
      ].join("\n"),
      "utf8",
    );
  }

  return root;
};

afterEach(() => {
  for (const repoPath of tempRepos.splice(0, tempRepos.length)) {
    fs.rmSync(repoPath, { recursive: true, force: true });
  }
});

describe("worktree-history runtime storage", () => {
  it("deduplicates runtime events by deterministic eventId", () => {
    const repoRoot = createTempRepo();

    const payload = {
      repoRoot,
      taskId: "task-dedup",
      title: "Dedup task",
      branch: "codex/task-dedup",
      worktreePath: "/tmp/task-dedup",
      createdAt: "2026-02-24 11:00:00",
      baseRef: "origin/main",
      startedSha: "abc111",
      eventName: "START",
      eventTimestamp: "2026-02-24 11:00:00",
      fields: {
        task_id: "task-dedup",
      },
    };

    appendTaskHistoryEvent(payload);
    appendTaskHistoryEvent(payload);

    const { eventsPath } = resolveRuntimeHistoryPaths(repoRoot);
    const lines = fs
      .readFileSync(eventsPath, "utf8")
      .split("\n")
      .filter((line) => line.trim().length > 0);

    expect(lines).toHaveLength(1);
  });

  it("migrates docs history to runtime on first runtime read", () => {
    const repoRoot = createTempRepo({ withDocsHistory: true });
    const tail = tailTaskHistory({
      repoRoot,
      lines: 80,
      source: "runtime",
    });

    const { eventsPath, metaPath } = resolveRuntimeHistoryPaths(repoRoot);
    const runtimeLines = fs
      .readFileSync(eventsPath, "utf8")
      .split("\n")
      .filter((line) => line.trim().length > 0);
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));

    expect(tail.historyPath).toBe(eventsPath);
    expect(tail.content).toContain("task-migrate");
    expect(runtimeLines.length).toBeGreaterThan(0);
    expect(meta.docsMigrationCompleted).toBe(true);
  });

  it("syncs runtime snapshot into docs and supports partial task sync", () => {
    const repoRoot = createTempRepo();

    appendTaskHistoryEvent({
      repoRoot,
      taskId: "task-a",
      title: "Task A",
      branch: "codex/task-a",
      worktreePath: "/tmp/task-a",
      createdAt: "2026-02-24 12:00:00",
      baseRef: "origin/main",
      startedSha: "aaa111",
      eventName: "START",
      eventTimestamp: "2026-02-24 12:00:00",
      fields: { task_id: "task-a" },
    });
    appendTaskHistoryEvent({
      repoRoot,
      taskId: "task-b",
      title: "Task B",
      branch: "codex/task-b",
      worktreePath: "/tmp/task-b",
      createdAt: "2026-02-24 12:05:00",
      baseRef: "origin/main",
      startedSha: "bbb111",
      eventName: "START",
      eventTimestamp: "2026-02-24 12:05:00",
      fields: { task_id: "task-b" },
    });

    const fullSync = syncTaskHistorySnapshot({
      repoRoot,
      dryRun: false,
    });
    expect(fullSync.changed).toBe(true);

    const docsPath = resolveHistoryPath(repoRoot);
    const docsBefore = fs.readFileSync(docsPath, "utf8");
    expect(docsBefore).toContain("Task task-a");
    expect(docsBefore).toContain("Task task-b");

    appendTaskHistoryEvent({
      repoRoot,
      taskId: "task-a",
      title: "Task A",
      branch: "codex/task-a",
      worktreePath: "/tmp/task-a",
      createdAt: "2026-02-24 12:00:00",
      baseRef: "origin/main",
      startedSha: "aaa111",
      eventName: "QA_ATTEMPT #1",
      eventTimestamp: "2026-02-24 12:10:00",
      fields: {
        status: "PASS",
      },
    });

    const partialSync = syncTaskHistorySnapshot({
      repoRoot,
      taskId: "task-a",
      dryRun: false,
    });
    expect(partialSync.changed).toBe(true);

    const docsAfter = fs.readFileSync(docsPath, "utf8");
    expect(docsAfter).toContain("Task task-b");
    expect(docsAfter).toContain("QA_ATTEMPT #1");
  });
});
