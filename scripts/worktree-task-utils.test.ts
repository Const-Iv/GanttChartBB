import { describe, expect, it } from "vitest";
import {
  formatHistoryEventBlock,
  inferCommitType,
  normalizePorcelainStatusOutput,
  nextMvpVersionFromLogLine,
  parseChangedFilesFromPorcelain,
  slugifyTaskTitle,
  splitDirtyFilesByAllowlist,
  TASK_HISTORY_PATH,
} from "./worktree-task-utils.mjs";

describe("worktree-task-utils", () => {
  it("builds ASCII-safe slug from Russian title", () => {
    const slug = slugifyTaskTitle("Исправить баг: Загрузка ресурсов");
    expect(slug).toBe("ispravit-bag-zagruzka-resursov");
  });

  it("increments MVP version from git log line", () => {
    const nextVersion = nextMvpVersionFromLogLine(
      "a42daf0f MVP 2.31 docs: merge main and resolve memory log conflicts | билд не прошел",
    );
    expect(nextVersion).toBe("2.32");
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
});
