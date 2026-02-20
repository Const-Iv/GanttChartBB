#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  createTaskId,
  encodeBranchName,
  slugifyTaskTitle,
  toIsoDateTime,
} from "./worktree-task-utils.mjs";
import { appendTaskHistoryEvent, resolveRepoRoot } from "./worktree-history.mjs";

const EXIT_DIRTY_TREE = 21;

const parseArgs = (argv) => {
  const parsed = {
    title: "",
    baseRef: "origin/main",
    allowDirty: false,
    open: true,
    _: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === "--title") {
      parsed.title = argv[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (arg === "--base-ref") {
      parsed.baseRef = argv[i + 1] ?? "origin/main";
      i += 1;
      continue;
    }
    if (arg === "--allow-dirty") {
      parsed.allowDirty = true;
      continue;
    }
    if (arg === "--no-open") {
      parsed.open = false;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
    parsed._.push(arg);
  }

  if (!parsed.title) {
    parsed.title = parsed._.join(" ").trim();
  }

  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/worktree-start.mjs --title \"Тело задачи\"");
  console.log("Options:");
  console.log("  --base-ref <ref>     Base ref for new branch (default: origin/main)");
  console.log("  --allow-dirty        Continue even if current worktree has uncommitted changes");
  console.log("  --no-open            Do not auto-open Codex Desktop for created worktree");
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
  const result = runCommand("git", ["rev-parse", "--git-common-dir"], { cwd: repoRoot });
  const raw = result.stdout.trim();
  return path.isAbsolute(raw) ? raw : path.resolve(repoRoot, raw);
};

const ensureTaskStateDir = (commonDir) => {
  const taskDir = path.join(commonDir, "codex-task-pipeline", "tasks");
  fs.mkdirSync(taskDir, { recursive: true });
  return taskDir;
};

const saveTaskState = (commonDir, branch, payload) => {
  const taskDir = ensureTaskStateDir(commonDir);
  const statePath = path.join(taskDir, `${encodeBranchName(branch)}.json`);
  fs.writeFileSync(statePath, JSON.stringify(payload, null, 2), "utf8");
  return statePath;
};

const openCodexDesktop = (worktreePath) => {
  const child = spawn("codex", ["app", worktreePath], {
    stdio: "ignore",
    detached: true,
  });
  child.unref();
};

const run = () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  if (!args.title) {
    throw new Error("Task title is required. Use --title \"...\".");
  }

  const repoRoot = resolveRepoRoot();
  const commonDir = resolveGitCommonDir(repoRoot);
  const dirtyStatus = runCommand("git", ["status", "--porcelain"], { cwd: repoRoot }).stdout.trim();
  const changedEntries = dirtyStatus.length > 0 ? dirtyStatus.split("\n") : [];

  if (!args.allowDirty && changedEntries.length > 0) {
    console.error("[worktree-start] Working tree has local changes.");
    for (const entry of changedEntries) {
      console.error(`- ${entry}`);
    }
    console.error("Rerun with --allow-dirty after explicit confirmation.");
    process.exit(EXIT_DIRTY_TREE);
  }

  runCommand("git", ["fetch", "origin"], { cwd: repoRoot, stdio: "inherit" });

  const taskId = createTaskId(new Date());
  const slug = slugifyTaskTitle(args.title);
  const branch = `codex/${taskId}-${slug}`;
  const worktreePath = path.join(os.homedir(), ".codex", "worktrees", taskId, "gantt-bb");

  const localBranchCheck = runCommand("git", ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], {
    cwd: repoRoot,
    allowFailure: true,
  });
  if (localBranchCheck.status === 0) {
    throw new Error(`Branch already exists locally: ${branch}`);
  }

  fs.mkdirSync(path.dirname(worktreePath), { recursive: true });
  runCommand("git", ["worktree", "add", "-b", branch, worktreePath, args.baseRef], {
    cwd: repoRoot,
    stdio: "inherit",
  });

  const startedSha = runCommand("git", ["rev-parse", "HEAD"], { cwd: worktreePath }).stdout.trim();
  const createdAt = toIsoDateTime(new Date());
  const statePayload = {
    taskId,
    title: args.title,
    slug,
    branch,
    baseRef: args.baseRef,
    worktreePath,
    originRepoRoot: repoRoot,
    commonDir,
    createdAt,
    startedSha,
    qaAttempts: [],
    qaFinalStatus: null,
    pendingQaDecision: false,
    pendingCleanupDecision: false,
    cleanupStatus: "pending",
    commitSha: null,
    commitMessage: null,
    pushStatus: "pending",
    finishedAt: null,
  };

  const statePath = saveTaskState(commonDir, branch, statePayload);

  const historyPath = appendTaskHistoryEvent({
    repoRoot,
    taskId,
    title: args.title,
    branch,
    worktreePath,
    createdAt,
    baseRef: args.baseRef,
    startedSha,
    eventName: "START",
    eventTimestamp: createdAt,
    fields: {
      task_id: taskId,
      title: args.title,
      branch,
      worktree_path: worktreePath,
      base_ref: args.baseRef,
      start_sha: startedSha,
    },
  });

  if (args.open) {
    openCodexDesktop(worktreePath);
  }

  console.log(
    JSON.stringify(
      {
        status: "ok",
        taskId,
        branch,
        worktreePath,
        statePath,
        historyPath,
        nextStep: `Open ${worktreePath} and start implementation.`,
      },
      null,
      2,
    ),
  );
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[worktree-start] ${message}`);
    process.exit(1);
  }
}

