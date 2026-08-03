import fs from "node:fs";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { pullMainWithTaskHistoryNormalization } from "./worktree-finish-core.mjs";
import { TASK_HISTORY_PATH } from "./worktree-task-utils.mjs";
import {
  markOperationalArtifactsSynced,
  resolveOperationalArtifactPaths,
  shouldContinuePublishedRecovery,
  syncOperationalDocs,
} from "./worktree-operational-docs.mjs";

const tempRoots: string[] = [];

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
  return result.stdout.trim();
};

afterEach(() => {
  for (const rootPath of tempRoots.splice(0, tempRoots.length)) {
    fs.rmSync(rootPath, { recursive: true, force: true });
  }
});

describe("worktree-finish-core main normalization integration", () => {
  it("clears legacy dirty task-history before pull and keeps main clean", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-integration-"));
    tempRoots.push(sandboxRoot);

    const bareRepo = path.join(sandboxRoot, "origin.git");
    const localRepo = path.join(sandboxRoot, "local");

    runCommand(sandboxRoot, "git", ["init", "--bare", bareRepo]);
    runCommand(sandboxRoot, "git", ["clone", bareRepo, localRepo]);

    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(localRepo, "git", ["checkout", "-b", "main"]);

    const historyPath = path.join(localRepo, TASK_HISTORY_PATH);
    fs.mkdirSync(path.dirname(historyPath), { recursive: true });
    fs.writeFileSync(historyPath, "# Task History\n\ninitial\n", "utf8");

    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "init"]);
    runCommand(localRepo, "git", ["push", "-u", "origin", "main"]);

    fs.appendFileSync(historyPath, "\nlegacy-dirty-change\n", "utf8");
    const dirtyBefore = runCommand(localRepo, "git", ["status", "--porcelain"]);
    expect(dirtyBefore).toContain(TASK_HISTORY_PATH);

    const rawCommonDir = runCommand(localRepo, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(rawCommonDir) ? rawCommonDir : path.resolve(localRepo, rawCommonDir);

    pullMainWithTaskHistoryNormalization({
      repoRoot: localRepo,
      commonDir,
      blockingMessagePrefix: "integration",
    });

    const dirtyAfter = runCommand(localRepo, "git", ["status", "--porcelain"]);
    expect(dirtyAfter).toBe("");

    const legacyDir = path.join(commonDir, "codex-task-pipeline", "history", "legacy");
    expect(fs.existsSync(legacyDir)).toBe(true);
    const archived = fs.readdirSync(legacyDir).filter((fileName) => fileName.endsWith(".md"));
    expect(archived.length).toBeGreaterThan(0);
  });

  it("keeps already-published recovery pending until its operational commit is pushed", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-published-recovery-"));
    tempRoots.push(sandboxRoot);

    const bareRepo = path.join(sandboxRoot, "origin.git");
    const localRepo = path.join(sandboxRoot, "local");
    runCommand(sandboxRoot, "git", ["init", "--bare", bareRepo]);
    runCommand(sandboxRoot, "git", ["clone", bareRepo, localRepo]);
    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(localRepo, "git", ["checkout", "-b", "main"]);

    fs.mkdirSync(path.join(localRepo, "Docs"), { recursive: true });
    fs.writeFileSync(
      path.join(localRepo, "Docs", "qa-implementation-log.md"),
      "# QA implementation log\n\n## Base QA\n- value: base\n",
      "utf8",
    );
    fs.writeFileSync(
      path.join(localRepo, "Docs", "triz-usage-log.md"),
      "# TRIZ Usage Log\n\n## Base TRIZ\n- value: base\n",
      "utf8",
    );
    fs.writeFileSync(
      path.join(localRepo, "CODEX_MEMORY.md"),
      "# CODEX Project Memory\n\n## Hard Rules\n\n- base\n\n## Learned Rules\n\nEntries:\n\n## Project Notes\n\nEntries:\n",
      "utf8",
    );
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "published task"]);
    runCommand(localRepo, "git", ["push", "-u", "origin", "main"]);

    const rawCommonDir = runCommand(localRepo, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(rawCommonDir) ? rawCommonDir : path.resolve(localRepo, rawCommonDir);
    const artifactPaths = resolveOperationalArtifactPaths(commonDir, "published-recovery");
    const trizArtifact = "## Late TRIZ\n- value: recovered\n";
    fs.mkdirSync(artifactPaths.dir, { recursive: true });
    fs.writeFileSync(artifactPaths.trizLog, trizArtifact, "utf8");
    const state = {
      taskId: "published-recovery",
      operationalSyncStatus: "captured",
      operationalSyncedAt: null,
      operationalArtifactHashes: {
        "triz.md": crypto.createHash("sha1").update(trizArtifact, "utf8").digest("hex"),
      },
    };

    syncOperationalDocs({ repoRoot: localRepo, commonDir, state });
    expect(state.operationalSyncStatus).toBe("applied");
    expect(shouldContinuePublishedRecovery({ alreadyPublished: true, state })).toBe(true);
    expect(fs.readFileSync(path.join(localRepo, "Docs", "triz-usage-log.md"), "utf8")).toContain("Late TRIZ");

    runCommand(localRepo, "git", ["add", "Docs/triz-usage-log.md"]);
    runCommand(localRepo, "git", ["commit", "-m", "recover operational artifact"]);
    runCommand(localRepo, "git", ["push", "origin", "main"]);
    markOperationalArtifactsSynced({ state });

    expect(state.operationalSyncStatus).toBe("synced");
    expect(shouldContinuePublishedRecovery({ alreadyPublished: true, state })).toBe(false);
    expect(runCommand(localRepo, "git", ["status", "--porcelain"])).toBe("");
  });

  it("runs real already-published finish recovery through push failure, retry, and idempotent cleanup", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-real-recovery-"));
    tempRoots.push(sandboxRoot);

    const bareRepo = path.join(sandboxRoot, "origin.git");
    const localRepo = path.join(sandboxRoot, "local");
    const taskWorktree = path.join(sandboxRoot, "task-worktree");
    const stubBin = path.join(sandboxRoot, "bin");
    const branch = "codex/real-recovery";
    const taskId = "real-recovery";
    const finishScript = path.resolve(process.cwd(), "scripts", "worktree-finish-core.mjs");

    runCommand(sandboxRoot, "git", ["init", "--bare", bareRepo]);
    runCommand(sandboxRoot, "git", ["clone", bareRepo, localRepo]);
    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(localRepo, "git", ["checkout", "-b", "main"]);

    fs.mkdirSync(path.join(localRepo, "Docs"), { recursive: true });
    fs.writeFileSync(path.join(localRepo, "README.md"), "base\n", "utf8");
    fs.writeFileSync(
      path.join(localRepo, "Docs", "qa-implementation-log.md"),
      "# QA implementation log\n\n## Base QA\n- value: base\n",
      "utf8",
    );
    fs.writeFileSync(
      path.join(localRepo, "Docs", "triz-usage-log.md"),
      "# TRIZ Usage Log\n\n## Base TRIZ\n- value: base\n",
      "utf8",
    );
    fs.writeFileSync(
      path.join(localRepo, "CODEX_MEMORY.md"),
      "# CODEX Project Memory\n\n## Hard Rules\n\n- base\n\n## Learned Rules\n\nEntries:\n\n## Project Notes\n\nEntries:\n",
      "utf8",
    );
    fs.writeFileSync(path.join(localRepo, TASK_HISTORY_PATH), "# Task History\n", "utf8");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "base"]);
    runCommand(localRepo, "git", ["push", "-u", "origin", "main"]);
    const startedSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);

    runCommand(localRepo, "git", ["worktree", "add", "-b", branch, taskWorktree, "main"]);
    fs.writeFileSync(path.join(taskWorktree, "README.md"), "task\n", "utf8");
    runCommand(taskWorktree, "git", ["commit", "-am", "task commit"]);
    const commitSha = runCommand(taskWorktree, "git", ["rev-parse", "HEAD"]);
    runCommand(taskWorktree, "git", ["push", "-u", "origin", branch]);
    runCommand(localRepo, "git", ["merge", "--no-ff", branch, "-m", "publish task"]);
    runCommand(localRepo, "git", ["push", "origin", "main"]);
    const publishedTaskMainSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);

    const rawCommonDir = runCommand(localRepo, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(rawCommonDir) ? rawCommonDir : path.resolve(localRepo, rawCommonDir);
    const artifactPaths = resolveOperationalArtifactPaths(commonDir, taskId);
    const trizArtifact = "## Late QA TRIZ\n- value: real recovery\n";
    fs.mkdirSync(artifactPaths.dir, { recursive: true });
    fs.writeFileSync(artifactPaths.trizLog, trizArtifact, "utf8");

    const statePath = path.join(
      commonDir,
      "codex-task-pipeline",
      "tasks",
      `${encodeURIComponent(branch)}.json`,
    );
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.writeFileSync(statePath, JSON.stringify({
      taskId,
      title: "Real published recovery",
      branch,
      worktreePath: taskWorktree,
      originRepoRoot: localRepo,
      createdAt: "2026-07-14 10:00:00",
      baseRef: "main",
      startedSha,
      commitSha,
      pushStatus: "ok",
      qaAttempts: [],
      qaFinalStatus: "pass",
      localMainMergeStatus: "done",
      mainMergeStatus: "done",
      mainPublishStatus: "done",
      mainPublishedAt: "2026-07-14 10:10:00",
      pendingCleanupDecision: false,
      cleanupStatus: null,
      operationalSyncStatus: "captured",
      operationalSyncedAt: null,
      operationalArtifactHashes: {
        "triz.md": crypto.createHash("sha1").update(trizArtifact, "utf8").digest("hex"),
      },
    }, null, 2), "utf8");

    fs.mkdirSync(stubBin, { recursive: true });
    const npmStub = path.join(stubBin, "npm");
    fs.writeFileSync(npmStub, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const finishEnv = {
      ...process.env,
      PATH: `${stubBin}:${process.env.PATH ?? ""}`,
    };
    const runFinish = (args: string[]) => spawnSync(process.execPath, [finishScript, ...args], {
      cwd: taskWorktree,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: finishEnv,
    });

    const rejectHook = path.join(bareRepo, "hooks", "pre-receive");
    fs.writeFileSync(
      rejectHook,
      [
        "#!/bin/sh",
        "while read old new ref; do",
        "  if [ \"$ref\" = \"refs/heads/main\" ]; then exit 1; fi",
        "done",
        "exit 0",
        "",
      ].join("\n"),
      { mode: 0o755 },
    );

    const failedPush = runFinish([]);
    expect(failedPush.status).toBe(1);
    let state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    expect(state.mainPublishStatus).toBe("fail");
    expect(state.operationalSyncStatus).toBe("applied");
    expect(state.mainAutoCommitSha).toBeTruthy();
    expect(runCommand(localRepo, "git", ["ls-remote", "origin", "refs/heads/main"])).toContain(publishedTaskMainSha);

    fs.rmSync(rejectHook);
    const recovered = runFinish(["--publish-main", "retry"]);
    expect(recovered.status).toBe(40);
    state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    expect(state.mainPublishStatus).toBe("done");
    expect(state.operationalSyncStatus).toBe("synced");
    expect(state.pendingCleanupDecision).toBe(true);
    const recoveredOriginSha = runCommand(localRepo, "git", ["rev-parse", "origin/main"]);
    expect(recoveredOriginSha).not.toBe(publishedTaskMainSha);
    expect(runCommand(localRepo, "git", ["show", "origin/main:Docs/triz-usage-log.md"])).toContain("Late QA TRIZ");

    const idempotentFinish = runFinish(["--cleanup", "no"]);
    expect(idempotentFinish.status).toBe(0);
    expect(runCommand(localRepo, "git", ["rev-parse", "origin/main"])).toBe(recoveredOriginSha);
    expect(runCommand(localRepo, "git", ["status", "--porcelain"])).toBe("");
  }, 15_000);
});
