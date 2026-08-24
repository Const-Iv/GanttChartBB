import fs from "node:fs";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import {
  beginPublishedContinuation,
  pullMainWithTaskHistoryNormalization,
  startTaskConflictResolution,
} from "./worktree-finish-core.mjs";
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
  it("reopens an explicitly continued published task only from the published main SHA", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-continuation-"));
    tempRoots.push(sandboxRoot);
    const bareRepo = path.join(sandboxRoot, "origin.git");
    const localRepo = path.join(sandboxRoot, "local");
    const taskWorktree = path.join(sandboxRoot, "task");
    const branch = "codex/continued-task";

    runCommand(sandboxRoot, "git", ["init", "--bare", bareRepo]);
    runCommand(sandboxRoot, "git", ["clone", bareRepo, localRepo]);
    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(localRepo, "git", ["checkout", "-b", "main"]);
    fs.writeFileSync(path.join(localRepo, "README.md"), "base\n");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "base"]);
    runCommand(localRepo, "git", ["push", "-u", "origin", "main"]);
    runCommand(localRepo, "git", ["worktree", "add", "-b", branch, taskWorktree, "main"]);
    fs.writeFileSync(path.join(taskWorktree, "feature.txt"), "feature\n");
    runCommand(taskWorktree, "git", ["add", "."]);
    runCommand(taskWorktree, "git", ["commit", "-m", "feature"]);
    const oldTaskSha = runCommand(taskWorktree, "git", ["rev-parse", "HEAD"]);
    runCommand(taskWorktree, "git", ["push", "-u", "origin", branch]);
    runCommand(localRepo, "git", ["merge", "--no-ff", branch, "-m", "publish"]);
    runCommand(localRepo, "git", ["push", "origin", "main"]);
    const publishedMainSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);
    runCommand(taskWorktree, "git", ["merge", "--ff-only", "main"]);
    fs.writeFileSync(path.join(taskWorktree, "continuation.txt"), "continued\n");

    const statePath = path.join(sandboxRoot, "state.json");
    const state: {
      taskId: string;
      title: string;
      branch: string;
      worktreePath: string;
      originRepoRoot: string;
      createdAt: string;
      baseRef: string;
      startedSha: string;
      initialStartedSha?: string;
      commitSha: string | null;
      mainPublishStatus: string | null;
      mainPublishCommitSha: string | null;
      pendingCleanupDecision: boolean;
      publishedContinuations: Array<{ continuedFromSha: string }>;
      operationalSyncStatus?: string;
    } = {
      taskId: "continued-task",
      title: "Continued task",
      branch,
      worktreePath: taskWorktree,
      originRepoRoot: localRepo,
      createdAt: "2026-08-05 10:00:00",
      baseRef: "main",
      startedSha: oldTaskSha,
      commitSha: oldTaskSha,
      mainPublishStatus: "done",
      mainPublishCommitSha: publishedMainSha,
      pendingCleanupDecision: true,
      publishedContinuations: [],
    };
    fs.writeFileSync(statePath, JSON.stringify(state));

    expect(beginPublishedContinuation({ repoRoot: taskWorktree, state, statePath, requested: true })).toBe(true);
    expect(state.commitSha).toBeNull();
    expect(state.mainPublishStatus).toBeNull();
    expect(state.pendingCleanupDecision).toBe(false);
    expect(state.publishedContinuations).toHaveLength(1);
    expect(state.publishedContinuations[0]?.continuedFromSha).toBe(publishedMainSha);
    expect(state.startedSha).toBe(publishedMainSha);
    expect(state.initialStartedSha).toBe(oldTaskSha);
    expect(state.operationalSyncStatus).toBe("none");
  });

  it("prepares code conflicts in the task worktree and leaves main clean", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-task-conflict-"));
    tempRoots.push(sandboxRoot);
    const localRepo = path.join(sandboxRoot, "local");
    const taskWorktree = path.join(sandboxRoot, "task");
    const branch = "codex/conflicting-task";
    fs.mkdirSync(localRepo);
    runCommand(localRepo, "git", ["init", "-b", "main"]);
    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    fs.writeFileSync(path.join(localRepo, "shared.txt"), "base\n");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "base"]);
    runCommand(localRepo, "git", ["worktree", "add", "-b", branch, taskWorktree, "main"]);
    fs.writeFileSync(path.join(taskWorktree, "shared.txt"), "task\n");
    runCommand(taskWorktree, "git", ["commit", "-am", "task"]);
    const taskSha = runCommand(taskWorktree, "git", ["rev-parse", "HEAD"]);
    fs.writeFileSync(path.join(localRepo, "shared.txt"), "main\n");
    runCommand(localRepo, "git", ["commit", "-am", "main"]);
    const mainSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);
    const statePath = path.join(sandboxRoot, "state.json");
    const state: {
      taskId: string;
      title: string;
      branch: string;
      worktreePath: string;
      createdAt: string;
      baseRef: string;
      startedSha: string;
      commitSha: string;
      conflictResolutionFiles: string[];
      conflictResolutionStatus?: string;
      conflictResolutionMainSha?: string;
    } = {
      taskId: "conflicting-task",
      title: "Conflicting task",
      branch,
      worktreePath: taskWorktree,
      createdAt: "2026-08-05 10:00:00",
      baseRef: "main",
      startedSha: taskSha,
      commitSha: taskSha,
      conflictResolutionFiles: [],
    };
    fs.writeFileSync(statePath, JSON.stringify(state));

    startTaskConflictResolution({
      state,
      statePath,
      mainSha,
      conflictFiles: ["shared.txt"],
    });

    expect(runCommand(localRepo, "git", ["status", "--porcelain"])).toBe("");
    expect(runCommand(taskWorktree, "git", ["diff", "--name-only", "--diff-filter=U"])).toBe("shared.txt");
    expect(state.conflictResolutionStatus).toBe("pending");
    expect(state.conflictResolutionMainSha).toBe(mainSha);
  });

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

  it("reopens a kept task and runs cleanup with finish-profile backup and post-removal proof", () => {
    const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), "finish-core-standard-cleanup-"));
    tempRoots.push(sandboxRoot);
    const bareRepo = path.join(sandboxRoot, "origin.git");
    const localRepo = path.join(sandboxRoot, "local");
    const taskWorktree = path.join(sandboxRoot, "task-worktree");
    const stubBin = path.join(sandboxRoot, "bin");
    const branch = "codex/standard-cleanup";
    const taskId = "standard-cleanup";
    const finishScript = path.resolve(process.cwd(), "scripts", "worktree-finish-core.mjs");

    runCommand(sandboxRoot, "git", ["init", "--bare", bareRepo]);
    runCommand(sandboxRoot, "git", ["clone", bareRepo, localRepo]);
    runCommand(localRepo, "git", ["config", "user.name", "Codex Test"]);
    runCommand(localRepo, "git", ["config", "user.email", "codex@example.com"]);
    runCommand(localRepo, "git", ["checkout", "-b", "main"]);
    fs.mkdirSync(path.join(localRepo, ".memory-bank"), { recursive: true });
    fs.writeFileSync(
      path.join(localRepo, ".gitignore"),
      "backend/data/\n_bmad-output/\n.agent-optimization/outputs/\nruntime/preserved-worktree-artifacts/\n",
    );
    fs.writeFileSync(
      path.join(localRepo, ".memory-bank", "finish-profile.json"),
      JSON.stringify({
        version: 1,
        localOnlyPaths: [{ path: "backend/data/gantt-bb.sqlite", required: true, exact: true }],
        disposableLocalOnlyPaths: [
          {
            path: "_bmad-output",
            exact: true,
            reason: "BMAD execution scratch",
          },
          {
            path: ".agent-optimization/outputs",
            exact: true,
            reason: "Browser-oracle runtime scratch",
          },
        ],
      }),
    );
    fs.writeFileSync(path.join(localRepo, "README.md"), "base\n");
    runCommand(localRepo, "git", ["add", "."]);
    runCommand(localRepo, "git", ["commit", "-m", "base"]);
    runCommand(localRepo, "git", ["push", "-u", "origin", "main"]);
    const startedSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);

    runCommand(localRepo, "git", ["worktree", "add", "-b", branch, taskWorktree, "main"]);
    fs.writeFileSync(path.join(taskWorktree, "README.md"), "task\n");
    runCommand(taskWorktree, "git", ["commit", "-am", "task"]);
    const commitSha = runCommand(taskWorktree, "git", ["rev-parse", "HEAD"]);
    runCommand(taskWorktree, "git", ["push", "-u", "origin", branch]);
    fs.mkdirSync(path.join(taskWorktree, "backend", "data"), { recursive: true });
    fs.writeFileSync(path.join(taskWorktree, "backend", "data", "gantt-bb.sqlite"), "task-local-db");
    const bmadScratch = path.join(taskWorktree, "_bmad-output", "implementation-artifacts", "spec.md");
    fs.mkdirSync(path.dirname(bmadScratch), { recursive: true });
    fs.writeFileSync(bmadScratch, "completed execution scratch");
    const scratchStat = fs.statSync(bmadScratch);
    const expectedScratchDigest = crypto.createHash("sha256").update(JSON.stringify([{
      path: "implementation-artifacts/spec.md",
      size: scratchStat.size,
      mode: scratchStat.mode & 0o777,
      sha256: crypto.createHash("sha256").update("completed execution scratch").digest("hex"),
    }])).digest("hex");
    const browserOracleScratch = path.join(
      taskWorktree,
      ".agent-optimization",
      "outputs",
      "browser-oracles",
      "run-1",
      "action-log.md",
    );
    fs.mkdirSync(path.dirname(browserOracleScratch), { recursive: true });
    fs.writeFileSync(browserOracleScratch, "browser oracle evidence");
    const browserOracleStat = fs.statSync(browserOracleScratch);
    const expectedBrowserOracleDigest = crypto.createHash("sha256").update(JSON.stringify([{
      path: "browser-oracles/run-1/action-log.md",
      size: browserOracleStat.size,
      mode: browserOracleStat.mode & 0o777,
      sha256: crypto.createHash("sha256").update("browser oracle evidence").digest("hex"),
    }])).digest("hex");
    runCommand(localRepo, "git", ["merge", "--no-ff", branch, "-m", "publish task"]);
    runCommand(localRepo, "git", ["push", "origin", "main"]);
    const publishedMainSha = runCommand(localRepo, "git", ["rev-parse", "HEAD"]);

    const rawCommonDir = runCommand(localRepo, "git", ["rev-parse", "--git-common-dir"]);
    const commonDir = path.isAbsolute(rawCommonDir) ? rawCommonDir : path.resolve(localRepo, rawCommonDir);
    const statePath = path.join(commonDir, "codex-task-pipeline", "tasks", `${encodeURIComponent(branch)}.json`);
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.writeFileSync(statePath, JSON.stringify({
      taskId,
      title: "Standard cleanup",
      branch,
      worktreePath: taskWorktree,
      originRepoRoot: localRepo,
      createdAt: "2026-08-05 10:00:00",
      baseRef: "main",
      startedSha,
      commitSha,
      pushStatus: "ok",
      qaAttempts: [],
      qaFinalStatus: "pass",
      localMainMergeStatus: "done",
      localMainMergeCommitSha: publishedMainSha,
      mainMergeStatus: "done",
      mainPublishStatus: "done",
      mainPublishCommitSha: publishedMainSha,
      pendingCleanupDecision: false,
      cleanupStatus: "kept",
    }, null, 2));

    fs.mkdirSync(stubBin, { recursive: true });
    fs.writeFileSync(
      path.join(stubBin, "npm"),
      `#!/bin/sh\necho '{"status":"passed","runtimeSourcePaths":["${localRepo}"],"blocked":[]}'\nexit 0\n`,
      { mode: 0o755 },
    );
    const result = spawnSync(process.execPath, [
      finishScript,
      "--cleanup-only",
      "--task-id",
      taskId,
      "--cleanup",
      "yes",
    ], {
      cwd: localRepo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PATH: `${stubBin}:${process.env.PATH ?? ""}` },
    });
    expect(result.status, result.stderr).toBe(0);

    const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    const backupPath = path.join(
      localRepo,
      "runtime",
      "preserved-worktree-artifacts",
      taskId,
      "backend",
      "data",
      "gantt-bb.sqlite",
    );
    expect(state.cleanupStatus).toBe("passed");
    expect(state.cleanupReopenedAt).toBeTruthy();
    expect(state.localOnlyPreRemovalVerificationStatus).toBe("passed");
    expect(fs.readFileSync(backupPath, "utf8")).toBe("task-local-db");
    expect(fs.existsSync(state.localOnlyInventoryPath)).toBe(true);
    const inventory = JSON.parse(fs.readFileSync(state.localOnlyInventoryPath, "utf8"));
    expect(inventory.disposablePolicySource).toEqual({
      path: ".memory-bank/finish-profile.json",
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(inventory.disposableRoots).toEqual([".agent-optimization/outputs", "_bmad-output"]);
    expect(inventory.disposable).toEqual(expect.arrayContaining([
      expect.objectContaining({
        relativePath: "_bmad-output",
        entryCount: 1,
        sizeBytes: 27,
        digest: expectedScratchDigest,
        reason: "BMAD execution scratch",
      }),
      expect.objectContaining({
        relativePath: ".agent-optimization/outputs",
        entryCount: 1,
        sizeBytes: 23,
        digest: expectedBrowserOracleDigest,
        reason: "Browser-oracle runtime scratch",
      }),
    ]));
    expect(fs.existsSync(path.join(path.dirname(backupPath), "..", "..", "_bmad-output"))).toBe(false);
    expect(fs.existsSync(path.join(
      path.dirname(backupPath),
      "..",
      "..",
      ".agent-optimization",
      "outputs",
    ))).toBe(false);
    expect(fs.existsSync(taskWorktree)).toBe(false);
    expect(spawnSync("git", ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], { cwd: localRepo }).status).not.toBe(0);
    expect(runCommand(localRepo, "git", ["rev-parse", "HEAD"])).toBe(publishedMainSha);
    expect(runCommand(localRepo, "git", ["rev-parse", "origin/main"])).toBe(publishedMainSha);
  }, 15_000);
});
