import { describe, expect, it } from "vitest";
import {
  formatHistoryEventBlock,
  inferCommitType,
  nextMvpVersionFromLogLine,
  slugifyTaskTitle,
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
      changedFiles: ["Docs/task-history.md", "AGENTS.md"],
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
});

