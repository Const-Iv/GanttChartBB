import { describe, expect, it } from "vitest";
import { buildResumeCommand, pickMergeTarget, shouldContinuePublishedRecovery } from "./worktree-merge-main.mjs";

type StateEntry = {
  statePath: string;
  state: {
    taskId: string;
    branch: string;
    commitSha: string | null;
    pushStatus: string | null;
    finishedAt: string | null;
    mainMergeStatus: string | null;
    mainPublishStatus?: string | null;
    createdAt?: string | null;
    operationalSyncStatus?: string | null;
    operationalArtifactHashes?: Record<string, string>;
  };
};

const makeEntry = (
  taskId: string,
  branch: string,
  finishedAt: string,
  mainMergeStatus: string | null = null,
  mainPublishStatus: string | null = null,
): StateEntry => {
  return {
    statePath: `/tmp/${taskId}.json`,
    state: {
      taskId,
      branch,
      commitSha: `${taskId}-sha`,
      pushStatus: "ok",
      finishedAt,
      mainMergeStatus,
      mainPublishStatus,
      createdAt: finishedAt,
    },
  };
};

describe("worktree-merge-main helpers", () => {
  it("prefers taskId over branch selector", () => {
    const entries = [
      makeEntry("task-a", "codex/task-a", "2026-02-24 10:00:00"),
      makeEntry("task-b", "codex/task-b", "2026-02-24 11:00:00"),
    ];

    const picked = pickMergeTarget(entries, {
      taskId: "task-a",
      branch: "codex/task-b",
    });

    expect(picked.state.taskId).toBe("task-a");
  });

  it("picks latest finished unmerged task by default", () => {
    const entries = [
      makeEntry("task-old", "codex/task-old", "2026-02-24 08:00:00"),
      makeEntry("task-published", "codex/task-published", "2026-02-24 12:00:00", "done", "done"),
      makeEntry("task-new", "codex/task-new", "2026-02-24 11:00:00"),
    ];

    const picked = pickMergeTarget(entries, {
      taskId: null,
      branch: null,
    });

    expect(picked.state.taskId).toBe("task-new");
  });

  it("auto-selects an already-published task when operational artifacts are pending", () => {
    const pendingPublished = makeEntry(
      "task-recovery",
      "codex/task-recovery",
      "2026-02-24 13:00:00",
      "done",
      "done",
    );
    pendingPublished.state.operationalSyncStatus = "captured";
    pendingPublished.state.operationalArtifactHashes = { "triz.md": "hash" };

    const picked = pickMergeTarget([
      makeEntry("task-published", "codex/task-published", "2026-02-24 12:00:00", "done", "done"),
      pendingPublished,
    ], {
      taskId: null,
      branch: null,
    });

    expect(picked.state.taskId).toBe("task-recovery");
  });

  it("builds deterministic resume command", () => {
    expect(buildResumeCommand({ taskId: "task-1", branch: null })).toBe(
      "npm run task:merge:main -- --task-id task-1",
    );
    expect(buildResumeCommand({ taskId: null, branch: "codex/task-2" })).toBe(
      "npm run task:merge:main -- --branch codex/task-2",
    );
    expect(buildResumeCommand({ taskId: null, branch: null })).toBe("npm run task:merge:main");
  });

  it("continues an already-published task only for pending operational artifacts", () => {
    expect(shouldContinuePublishedRecovery({
      alreadyPublished: true,
      state: {
        operationalSyncStatus: "captured",
        operationalArtifactHashes: { "triz.md": "hash" },
      },
    })).toBe(true);
    expect(shouldContinuePublishedRecovery({
      alreadyPublished: true,
      state: {
        operationalSyncStatus: "synced",
        operationalArtifactHashes: { "triz.md": "hash" },
      },
    })).toBe(false);
    expect(shouldContinuePublishedRecovery({
      alreadyPublished: false,
      state: {
        operationalSyncStatus: "captured",
        operationalArtifactHashes: { "triz.md": "hash" },
      },
    })).toBe(false);
  });
});
