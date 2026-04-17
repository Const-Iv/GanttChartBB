import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildTaskWorktreeFolderName,
  buildTaskWorktreePath,
  COMMIT_MESSAGE_PREFIX,
  formatHistoryEventBlock,
  inferCommitType,
  normalizePorcelainStatusOutput,
  nextCommitVersionFromLogLine,
  parseChangedFilesFromPorcelain,
  parsePorcelainStatusEntries,
  pruneEmptyManagedTaskContainers,
  removeTaskWorktreeContainer,
  resolveTaskWorktreeContainerPath,
  slugifyTaskTitle,
  splitDirtyFilesByAllowlist,
  TASK_HISTORY_PATH,
} from "./worktree-task-utils.mjs";

describe("worktree-task-utils", () => {
  it("builds ASCII-safe slug from Russian title", () => {
    const slug = slugifyTaskTitle("Исправить баг: Загрузка ресурсов");
    expect(slug).toBe("ispravit-bag-zagruzka-resursov");
  });

  it("builds task worktree folder name from repo and title", () => {
    const folderName = buildTaskWorktreeFolderName({
      repoRoot: "/Users/user/Project manager Business Booster/gantt-bb",
      title: "Проверить дубликаты",
    });

    expect(folderName).toBe("gantt-bb-proverit-dublikaty");
  });

  it("builds managed task worktree path with repo-task naming", () => {
    const worktreePath = buildTaskWorktreePath({
      repoRoot: "/Users/user/Project manager Business Booster/gantt-bb",
      taskId: "20260415-111633-049d",
      title: "Создать перенос в группу",
      worktreesRoot: "/Users/user/.codex/worktrees",
    });

    expect(worktreePath).toBe(
      "/Users/user/.codex/worktrees/20260415-111633-049d/gantt-bb-sozdat-perenos-v-gruppu",
    );
  });

  it("starts modern versioning from 4.00 after legacy MVP commits", () => {
    const nextVersion = nextCommitVersionFromLogLine(
      "a42daf0f MVP 3.30 docs: merge main and resolve memory log conflicts | билд не прошел",
    );
    expect(COMMIT_MESSAGE_PREFIX).toBe("Ver.");
    expect(nextVersion).toBe("4.00");
  });

  it("increments modern Ver. version from git log line", () => {
    const nextVersion = nextCommitVersionFromLogLine(
      "a42daf0f Ver. 4.07 docs: merge main and resolve memory log conflicts | билд прошел",
    );
    expect(nextVersion).toBe("4.08");
  });

  it("infers commit type by changed files and title", () => {
    const docsType = inferCommitType({
      title: "обновить правила",
      changedFiles: ["Docs/task-history.md", "AGENTS.md", "research/triz/knowledge-pack.md"],
    });
    const fixType = inferCommitType({
      title: "fix gantt calculation bug",
      changedFiles: ["src/lib/schedule/calculateSchedule.ts"],
    });
    const fallbackType = inferCommitType({
      title: "new task",
      changedFiles: ["src/app/page.tsx"],
    });

    expect(docsType).toBe("docs");
    expect(fixType).toBe("fix");
    expect(fallbackType).toBe("feat");
  });

  it("formats history event block", () => {
    const block = formatHistoryEventBlock({
      eventName: "QA_ATTEMPT #1",
      timestamp: "2026-02-20 23:10:00",
      fields: {
        status: "FAIL",
        exit_code: 1,
      },
    });

    expect(block).toContain("### QA_ATTEMPT #1 — 2026-02-20 23:10:00");
    expect(block).toContain("- status: FAIL");
    expect(block).toContain("- exit_code: 1");
  });

  it("parses changed files from git status porcelain", () => {
    const changed = parseChangedFilesFromPorcelain([
      " M Docs/task-history.md",
      "R  src/old.ts -> src/new.ts",
      "?? scripts/tmp.mjs",
    ].join("\n"));

    expect(changed).toEqual([
      "Docs/task-history.md",
      "src/new.ts",
      "scripts/tmp.mjs",
    ]);
  });

  it("parses porcelain entries without losing leading status markers", () => {
    const entries = parsePorcelainStatusEntries([
      " M Docs/task-history.md",
      "MM src/app/page.tsx",
      "R  src/old.ts -> src/new.ts",
      "?? scripts/tmp.mjs",
    ].join("\n"));

    expect(entries).toEqual([
      {
        raw: " M Docs/task-history.md",
        indexStatus: " ",
        worktreeStatus: "M",
        path: "Docs/task-history.md",
        originalPath: null,
        isUntracked: false,
        hasStagedChange: false,
        hasUnstagedChange: true,
      },
      {
        raw: "MM src/app/page.tsx",
        indexStatus: "M",
        worktreeStatus: "M",
        path: "src/app/page.tsx",
        originalPath: null,
        isUntracked: false,
        hasStagedChange: true,
        hasUnstagedChange: true,
      },
      {
        raw: "R  src/old.ts -> src/new.ts",
        indexStatus: "R",
        worktreeStatus: " ",
        path: "src/new.ts",
        originalPath: "src/old.ts",
        isUntracked: false,
        hasStagedChange: true,
        hasUnstagedChange: false,
      },
      {
        raw: "?? scripts/tmp.mjs",
        indexStatus: "?",
        worktreeStatus: "?",
        path: "scripts/tmp.mjs",
        originalPath: null,
        isUntracked: true,
        hasStagedChange: false,
        hasUnstagedChange: false,
      },
    ]);
  });

  it("keeps leading porcelain markers while trimming trailing newlines", () => {
    const normalized = normalizePorcelainStatusOutput(" M Docs/task-history.md\n M src/app/page.tsx\n\n");
    expect(normalized).toBe(" M Docs/task-history.md\n M src/app/page.tsx");
  });

  it("allows task-history as non-blocking dirty file", () => {
    const status = [
      " M Docs/task-history.md",
      " M src/app/page.tsx",
    ].join("\n");

    const result = splitDirtyFilesByAllowlist({
      statusOutput: status,
      allowedFiles: [TASK_HISTORY_PATH],
    });

    expect(result.allowedDirtyFiles).toEqual(["Docs/task-history.md"]);
    expect(result.blockingFiles).toEqual(["src/app/page.tsx"]);
  });

  it("removes empty task worktree container after cleanup", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "task-worktree-container-"));
    try {
      const worktreesRoot = path.join(sandboxRoot, ".codex", "worktrees");
      const taskId = "20260415-111633-049d";
      const worktreePath = path.join(worktreesRoot, taskId, "gantt-bb-proverit-dublikaty");
      fs.mkdirSync(worktreePath, { recursive: true });
      fs.rmdirSync(worktreePath);

      const result = removeTaskWorktreeContainer({
        worktreePath,
        taskId,
        worktreesRoot,
      });

      expect(result.removed).toBe(true);
      expect(fs.existsSync(path.join(worktreesRoot, taskId))).toBe(false);
    } finally {
      fs.rmSync(sandboxRoot, { recursive: true, force: true });
    }
  });

  it("removes metadata-only task worktree container after cleanup", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "task-worktree-container-metadata-"));
    try {
      const worktreesRoot = path.join(sandboxRoot, ".codex", "worktrees");
      const taskId = "20260416-120139-ad6a";
      const worktreePath = path.join(worktreesRoot, taskId, "gantt-bb-finish");
      const containerPath = path.dirname(worktreePath);
      fs.mkdirSync(worktreePath, { recursive: true });
      fs.rmdirSync(worktreePath);
      fs.writeFileSync(path.join(containerPath, ".DS_Store"), "finder-metadata", "utf8");

      const result = removeTaskWorktreeContainer({
        worktreePath,
        taskId,
        worktreesRoot,
      });

      expect(result.removed).toBe(true);
      expect(result.ignoredEntries).toContain(".DS_Store");
      expect(fs.existsSync(containerPath)).toBe(false);
    } finally {
      fs.rmSync(sandboxRoot, { recursive: true, force: true });
    }
  });

  it("prunes orphan empty managed task containers across worktrees root", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "task-worktree-root-prune-"));
    try {
      const worktreesRoot = path.join(sandboxRoot, ".codex", "worktrees");
      const emptyTaskId = "20260415-111518-f0c7";
      const metadataTaskId = "20260415-112714-7c36";
      const activeTaskId = "20260416-105216-688c";
      const customDir = path.join(worktreesRoot, "shared-cache");

      fs.mkdirSync(path.join(worktreesRoot, emptyTaskId), { recursive: true });
      fs.mkdirSync(path.join(worktreesRoot, metadataTaskId), { recursive: true });
      fs.writeFileSync(path.join(worktreesRoot, metadataTaskId, ".DS_Store"), "finder", "utf8");
      fs.mkdirSync(path.join(worktreesRoot, activeTaskId, "gantt-bb-active-task"), { recursive: true });
      fs.writeFileSync(
        path.join(worktreesRoot, activeTaskId, "gantt-bb-active-task", "README.md"),
        "active",
        "utf8",
      );
      fs.mkdirSync(customDir, { recursive: true });

      const result = pruneEmptyManagedTaskContainers({ worktreesRoot });

      expect(result.removedTaskIds.sort()).toEqual([emptyTaskId, metadataTaskId].sort());
      expect(fs.existsSync(path.join(worktreesRoot, emptyTaskId))).toBe(false);
      expect(fs.existsSync(path.join(worktreesRoot, metadataTaskId))).toBe(false);
      expect(fs.existsSync(path.join(worktreesRoot, activeTaskId))).toBe(true);
      expect(fs.existsSync(customDir)).toBe(true);
    } finally {
      fs.rmSync(sandboxRoot, { recursive: true, force: true });
    }
  });

  it("keeps non-managed container untouched", () => {
    const result = resolveTaskWorktreeContainerPath({
      worktreePath: "/tmp/custom/location/gantt-bb",
      taskId: "20260415-111633-049d",
      worktreesRoot: "/Users/user/.codex/worktrees",
    });

    expect(result.isManagedContainer).toBe(false);
  });
});
