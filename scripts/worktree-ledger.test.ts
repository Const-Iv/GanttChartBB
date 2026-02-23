import { describe, expect, it } from "vitest";
import {
  parseCommitMessageMeta,
  parsePlanDocument,
  parseWorktreePorcelain,
  isStableCommit,
  parseDateToEpoch,
  renderLedgerSnapshot,
} from "./worktree-ledger.mjs";

describe("worktree-ledger helpers", () => {
  it("parses modern plan format metadata", () => {
    const content = [
      "Название задачи: Фильтр по группам",
      "Тип задачи: feature | behavior-change",
      "Дата создания: 2026-02-23 13:35",
      "",
      "Статус задачи (отметить один пункт):",
      "- [ ] Не начато",
      "- [ ] В процессе",
      "- [x] Завершено",
    ].join("\n");

    const parsed = parsePlanDocument({
      content,
      planPath: "plans/2026-02-23-1335-gantt-group-filter.md",
    });

    expect(parsed.title).toBe("Фильтр по группам");
    expect(parsed.kind).toBe("feature");
    expect(parsed.status).toBe("completed");
    expect(parsed.createdAt).toBe("2026-02-23 13:35");
  });

  it("falls back to heading for legacy plan format", () => {
    const content = [
      "# Детерминированный Feedback Loop и русскоязычные планы",
      "",
      "## Goal",
      "- Внедрить quality gate",
    ].join("\n");

    const parsed = parsePlanDocument({
      content,
      planPath: "plans/2026-02-19-1237-deterministic-feedback-loop.md",
    });

    expect(parsed.title).toContain("Feedback Loop");
    expect(parsed.kind).toBe("unknown");
    expect(parsed.createdAt).toBe("2026-02-19 12:37");
  });

  it("parses worktree porcelain output with spaces in path", () => {
    const porcelain = [
      "worktree /Users/user/Project With Spaces/gantt-bb",
      "HEAD 25a8f495089251692b6ff6ffdff55fd23248660a",
      "branch refs/heads/main",
      "",
      "worktree /Users/user/.codex/worktrees/42c2/gantt-bb",
      "HEAD 1eeb5baf55f8dfcf996681336aca67ffdd87840f",
      "branch refs/heads/codex/42c2-merge-main",
      "",
    ].join("\n");

    const parsed = parseWorktreePorcelain(porcelain);

    expect(parsed).toHaveLength(2);
    expect(parsed[0].path).toBe("/Users/user/Project With Spaces/gantt-bb");
    expect(parsed[1].branch).toBe("codex/42c2-merge-main");
  });

  it("detects commit meta and stable flag", () => {
    const passMeta = parseCommitMessageMeta("MVP 2.37 feat: implement qa gates | билд прошел");
    const failMeta = parseCommitMessageMeta("MVP 2.36 fix: service import | билд не прошел");

    expect(passMeta.kind).toBe("feature");
    expect(passMeta.qaResult).toBe("pass");
    expect(failMeta.kind).toBe("fix");
    expect(failMeta.qaResult).toBe("fail");

    expect(isStableCommit({ onMain: true, qaResult: passMeta.qaResult })).toBe(true);
    expect(isStableCommit({ onMain: false, qaResult: passMeta.qaResult })).toBe(false);
    expect(isStableCommit({ onMain: true, qaResult: failMeta.qaResult })).toBe(false);
  });

  it("parses date variants including MSK", () => {
    const msk = parseDateToEpoch("2026-02-23 15:07 MSK");
    const iso = parseDateToEpoch("2026-02-23T13:33:24+03:00");

    expect(Number.isNaN(msk)).toBe(false);
    expect(Number.isNaN(iso)).toBe(false);
  });

  it("renders snapshot sections", () => {
    const markdown = renderLedgerSnapshot({
      meta: {
        generatedAt: "2026-02-23 15:10:00",
        mainRef: "origin/main",
        entryCount: 1,
        stableCount: 1,
        wipCount: 1,
      },
      stable: [
        {
          commitSha: "cea824b8aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          committedAt: "2026-02-23 13:33:24",
          kind: "feature",
          qaResult: "pass",
          taskId: "20260220-230038-dab9",
          planPath: "plans/2026-02-23-1335-gantt-group-filter.md",
          commitMessage: "MVP 2.37 feat: implement zero regression qa gates | билд прошел",
        },
      ],
      entries: [
        {
          id: "commit:cea824b8",
          committedAt: "2026-02-23 13:33:24",
          createdAt: "2026-02-23 13:33:24",
          kind: "feature",
          status: "stable",
          taskId: "20260220-230038-dab9",
          planPath: "plans/2026-02-23-1335-gantt-group-filter.md",
          commitSha: "cea824b8aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          title: "MVP 2.37 feat: implement zero regression qa gates | билд прошел",
        },
      ],
      wip: [
        {
          taskId: "20260220-232545-1f57",
          branch: "codex/20260220-232545-1f57-qa",
          status: "in_progress",
          dirty: false,
          commitSha: "2295a83a",
          title: "QA",
        },
      ],
      warnings: ["Unlinked plan: plans/example.md"],
    });

    expect(markdown).toContain("## Стабильные версии");
    expect(markdown).toContain("## WIP");
    expect(markdown).toContain("## Warnings");
  });
});
