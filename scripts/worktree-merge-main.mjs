#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { toIsoDateTime } from "./worktree-task-utils.mjs";
import { appendTaskHistoryEvent, resolveRepoRoot } from "./worktree-history.mjs";

const parseArgs = (argv) => {
  const parsed = {
    taskId: null,
    branch: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--task-id") {
      parsed.taskId = (argv[i + 1] ?? "").trim() || null;
      i += 1;
      continue;
    }
    if (arg === "--branch") {
      parsed.branch = (argv[i + 1] ?? "").trim() || null;
      i += 1;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
    }
  }

  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/worktree-merge-main.mjs");
  console.log("  node scripts/worktree-merge-main.mjs --task-id 20260224-120000-abcd");
  console.log("  node scripts/worktree-merge-main.mjs --branch codex/20260224-120000-abcd-task");
};

const runCommand = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    encoding: "utf8",
    stdio: options.stdio ?? ["ignore", "pipe", "pipe"],
    env: process.env,
  });

  if (result.error) {
    throw new Error(`${command} ${args.join(" ")} failed: ${result.error.message}`);
  }
  if (options.allowFailure) {
    return result;
  }
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed (${result.status}): ${result.stderr.trim()}`);
  }
  return result;
};

const resolveGitCommonDir = (repoRoot) => {
  const common = runCommand("git", ["rev-parse", "--git-common-dir"], { cwd: repoRoot }).stdout.trim();
  return path.isAbsolute(common) ? common : path.resolve(repoRoot, common);
};

const getCurrentBranch = (repoRoot) => {
  return runCommand("git", ["branch", "--show-current"], { cwd: repoRoot }).stdout.trim();
};

const getHeadSha = (repoRoot) => {
  return runCommand("git", ["rev-parse", "HEAD"], { cwd: repoRoot }).stdout.trim();
};

const getWorkingTreeStatus = (repoRoot) => {
  return runCommand("git", ["status", "--porcelain"], { cwd: repoRoot }).stdout.trim();
};

const ensureStateDefaults = (state) => {
  const next = state;
  if (!Array.isArray(next.qaAttempts)) {
    next.qaAttempts = [];
  }
  if (!Object.hasOwn(next, "qaLastPassSha")) {
    next.qaLastPassSha = null;
  }
  if (!Object.hasOwn(next, "qaLastPassAt")) {
    next.qaLastPassAt = null;
  }
  if (!Object.hasOwn(next, "mainMergeStatus")) {
    next.mainMergeStatus = null;
  }
  if (!Object.hasOwn(next, "mainMergeCommitSha")) {
    next.mainMergeCommitSha = null;
  }
  if (!Object.hasOwn(next, "mainMergedAt")) {
    next.mainMergedAt = null;
  }
  return next;
};

const loadState = (statePath) => {
  const raw = fs.readFileSync(statePath, "utf8");
  const parsed = JSON.parse(raw);
  return ensureStateDefaults(parsed);
};

const saveState = (statePath, state) => {
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2), "utf8");
};

const listStateFiles = (tasksDir) => {
  if (!fs.existsSync(tasksDir)) {
    return [];
  }
  return fs.readdirSync(tasksDir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => path.join(tasksDir, name));
};

export const pickMergeTarget = (entries, selectors) => {
  if (selectors.taskId) {
    const byTaskId = entries.find((entry) => entry.state.taskId === selectors.taskId);
    if (!byTaskId) {
      throw new Error(`Task state not found for --task-id ${selectors.taskId}`);
    }
    return byTaskId;
  }

  if (selectors.branch) {
    const byBranch = entries.find((entry) => entry.state.branch === selectors.branch);
    if (!byBranch) {
      throw new Error(`Task state not found for --branch ${selectors.branch}`);
    }
    return byBranch;
  }

  const candidates = entries
    .filter((entry) => {
      const state = entry.state;
      return state.branch?.startsWith("codex/")
        && state.commitSha
        && state.pushStatus === "ok"
        && state.finishedAt
        && state.mainMergeStatus !== "done";
    })
    .sort((a, b) => {
      const aTs = a.state.finishedAt ?? "";
      const bTs = b.state.finishedAt ?? "";
      return bTs.localeCompare(aTs);
    });

  if (candidates.length === 0) {
    throw new Error("Не найдена завершенная codex-задача для merge. Укажите --task-id или --branch.");
  }

  return candidates[0];
};

export const buildResumeCommand = ({ taskId, branch }) => {
  if (taskId) {
    return `npm run task:merge:main -- --task-id ${taskId}`;
  }
  if (branch) {
    return `npm run task:merge:main -- --branch ${branch}`;
  }
  return "npm run task:merge:main";
};

const runQaAgent = (repoRoot) => {
  const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
  return spawnSync(npmCommand, ["run", "qa:agent"], {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env,
  });
};

const appendMergeEvent = ({ repoRoot, state, status, mergeCommitSha, reason, resumeCommand, at }) => {
  appendTaskHistoryEvent({
    repoRoot,
    taskId: state.taskId,
    title: state.title,
    branch: state.branch,
    worktreePath: state.worktreePath,
    createdAt: state.createdAt,
    baseRef: state.baseRef,
    startedSha: state.startedSha,
    eventName: "MERGE_MAIN",
    eventTimestamp: at,
    fields: {
      status,
      source_branch: state.branch,
      merge_commit_sha: mergeCommitSha ?? "-",
      reason: reason ?? "-",
      resume_command: resumeCommand ?? "-",
    },
  });
};

const run = () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const repoRoot = resolveRepoRoot();
  const currentBranch = getCurrentBranch(repoRoot);
  if (currentBranch !== "main") {
    throw new Error(`task:merge:main должен запускаться из main. Текущая ветка: ${currentBranch || "(empty)"}`);
  }

  const dirtyStatus = getWorkingTreeStatus(repoRoot);
  if (dirtyStatus.length > 0) {
    throw new Error("Рабочее дерево не чистое. Завершите или отложите локальные изменения перед merge в main.");
  }

  const commonDir = resolveGitCommonDir(repoRoot);
  const tasksDir = path.join(commonDir, "codex-task-pipeline", "tasks");
  const stateFiles = listStateFiles(tasksDir);
  if (stateFiles.length === 0) {
    throw new Error(`Task states not found in ${tasksDir}`);
  }

  const entries = stateFiles.map((statePath) => ({
    statePath,
    state: loadState(statePath),
  }));
  const target = pickMergeTarget(entries, args);
  const state = target.state;
  const statePath = target.statePath;
  const resumeCommand = buildResumeCommand({
    taskId: args.taskId || state.taskId,
    branch: args.branch || null,
  });

  runCommand("git", ["fetch", "origin"], { cwd: repoRoot, stdio: "inherit" });
  const remoteRef = `origin/${state.branch}`;
  const remoteExists = runCommand(
    "git",
    ["show-ref", "--verify", "--quiet", `refs/remotes/${remoteRef}`],
    { cwd: repoRoot, allowFailure: true },
  );
  if (remoteExists.status !== 0) {
    throw new Error(`Не найдена удаленная ветка ${remoteRef}. Сначала завершите задачу и выполните push.`);
  }

  state.mainMergeStatus = "in_progress";
  saveState(statePath, state);

  try {
    runCommand("git", ["pull", "--ff-only", "origin", "main"], { cwd: repoRoot, stdio: "inherit" });
    runCommand("git", ["merge", "--no-ff", remoteRef], { cwd: repoRoot, stdio: "inherit" });

    const qaRun = runQaAgent(repoRoot);
    const qaExitCode = typeof qaRun.status === "number" ? qaRun.status : 1;
    const qaPassed = !qaRun.error && qaExitCode === 0;
    if (!qaPassed) {
      throw new Error("qa:agent не прошел на merged-состоянии main.");
    }

    runCommand("git", ["push", "origin", "main"], { cwd: repoRoot, stdio: "inherit" });

    const mergedAt = toIsoDateTime(new Date());
    const mergeHeadSha = getHeadSha(repoRoot);
    state.mainMergeStatus = "done";
    state.mainMergeCommitSha = mergeHeadSha;
    state.mainMergedAt = mergedAt;
    saveState(statePath, state);

    appendMergeEvent({
      repoRoot,
      state,
      status: "SUCCESS",
      mergeCommitSha: mergeHeadSha,
      at: mergedAt,
    });

    console.log(`[worktree-merge-main] Merge completed: ${state.branch} -> main (${mergeHeadSha})`);
  } catch (error) {
    const failedAt = toIsoDateTime(new Date());
    const reason = error instanceof Error ? error.message : String(error);
    state.mainMergeStatus = "fail";
    saveState(statePath, state);

    appendMergeEvent({
      repoRoot,
      state,
      status: "FAIL",
      reason,
      resumeCommand,
      at: failedAt,
    });

    console.error(`[worktree-merge-main] Merge failed: ${reason}`);
    console.error(`[worktree-merge-main] Retry command: ${resumeCommand}`);
    process.exit(1);
  }
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[worktree-merge-main] ${message}`);
    process.exit(1);
  }
}

export {
  ensureStateDefaults,
  parseArgs,
  run,
};
