#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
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
    seedMessage: "",
    baseRef: "origin/main",
    allowDirty: false,
    open: true,
    newChat: true,
    sendSeedMessage: true,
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
    if (arg === "--seed-message") {
      parsed.seedMessage = argv[i + 1] ?? "";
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
    if (arg === "--no-new-chat") {
      parsed.newChat = false;
      continue;
    }
    if (arg === "--no-seed-message") {
      parsed.sendSeedMessage = false;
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
  if (!parsed.seedMessage) {
    parsed.seedMessage = parsed.title;
  }

  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/worktree-start.mjs --title \"Тело задачи\"");
  console.log("Options:");
  console.log("  --base-ref <ref>     Base ref for new branch (default: origin/main)");
  console.log("  --seed-message <txt> Message to send in new chat (default: title)");
  console.log("  --allow-dirty        Continue even if current worktree has uncommitted changes");
  console.log("  --no-open            Do not auto-open Codex Desktop for created worktree");
  console.log("  --no-new-chat        Open workspace but skip best-effort new chat trigger");
  console.log("  --no-seed-message    Create new chat but do not auto-send seed message");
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

const openCodexDesktop = ({
  worktreePath,
  requestNewChat,
  sendSeedMessage,
  seedMessage,
}) => {
  const appOpen = spawnSync("codex", ["app", worktreePath], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });

  const openOk = !appOpen.error && appOpen.status === 0;
  const result = {
    opened: openOk,
    newChatRequested: requestNewChat,
    newChatTriggered: false,
    seedMessageRequested: sendSeedMessage && requestNewChat,
    seedMessageSent: false,
    warning: null,
  };

  if (!openOk) {
    const stderr = appOpen.stderr?.trim() ?? "";
    const reason = appOpen.error?.message || stderr || `exit ${String(appOpen.status)}`;
    result.warning = `Cannot open Codex Desktop automatically: ${reason}`;
    return result;
  }

  if (!requestNewChat) {
    return result;
  }

  const appleScript = [
    "on run argv",
    "  set shouldSend to (item 1 of argv) is equal to \"1\"",
    "  set seedText to item 2 of argv",
    'tell application "Codex" to activate',
    "delay 0.7",
    'tell application "System Events"',
    '  if exists process "Codex" then',
    '    tell process "Codex"',
    '      keystroke "n" using {command down}',
    "      delay 0.45",
    "      if shouldSend then",
    "        set previousClipboard to the clipboard",
    "        set the clipboard to seedText",
    "        delay 0.1",
    '        keystroke "v" using {command down}',
    "        delay 0.2",
    "        key code 36",
    "        delay 0.1",
    "        set the clipboard to previousClipboard",
    "      end if",
    "    end tell",
    "  end if",
    "end tell",
    "end run",
  ].join("\n");

  const newChatTrigger = spawnSync(
    "osascript",
    [
      "-e",
      appleScript,
      sendSeedMessage ? "1" : "0",
      seedMessage ?? "",
    ],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    },
  );

  const triggerOk = !newChatTrigger.error && newChatTrigger.status === 0;
  result.newChatTriggered = triggerOk;
  if (triggerOk && sendSeedMessage) {
    result.seedMessageSent = true;
  }
  if (!triggerOk) {
    const stderr = newChatTrigger.stderr?.trim() ?? "";
    const reason = newChatTrigger.error?.message || stderr || `exit ${String(newChatTrigger.status)}`;
    result.warning =
      "Workspace opened, but automatic new-chat/message trigger failed. " +
      `Open a new chat manually in path ${worktreePath}. Reason: ${reason}`;
  }

  return result;
};

const buildSeedPreview = (seedMessage) => {
  if (!seedMessage) {
    return "";
  }
  const singleLine = seedMessage.replace(/\s+/g, " ").trim();
  return singleLine.length > 180 ? `${singleLine.slice(0, 180)}...` : singleLine;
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
  const seedPreview = buildSeedPreview(args.seedMessage);
  const statePayload = {
    taskId,
    title: args.title,
    seedMessage: args.seedMessage,
    seedMessagePreview: seedPreview,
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
    qaLastPassSha: null,
    qaLastPassAt: null,
    pendingQaDecision: false,
    pendingCleanupDecision: false,
    cleanupStatus: "pending",
    commitSha: null,
    commitMessage: null,
    pushStatus: "pending",
    mainMergeStatus: null,
    mainMergeCommitSha: null,
    mainMergedAt: null,
    localMainMergeStatus: null,
    localMainMergeCommitSha: null,
    localMainMergedAt: null,
    mainPublishStatus: null,
    mainPublishCommitSha: null,
    mainPublishedAt: null,
    mainPublishQaStatus: null,
    mainAutoCommitSha: null,
    mainAutoCommitAt: null,
    previewStatus: null,
    pendingPreviewDecision: false,
    previewPid: null,
    previewStartedAt: null,
    previewFrontendUrl: "http://localhost:3000/gant",
    previewBackendUrl: "http://localhost:4000/api/health",
    previewBackendIssue: null,
    previewResolvedAt: null,
    previewLogPath: null,
    previewPreparedSha: null,
    previewPreparedAt: null,
    previewPreparedBy: null,
    trizStatus: "not_needed",
    trizTriggerReasons: [],
    trizTriggeredAt: null,
    trizLastAppliedAt: null,
    trizLastSummary: null,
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
      seed_message_preview: seedPreview || "-",
    },
  });

  let openInfo = null;
  if (args.open) {
    openInfo = openCodexDesktop({
      worktreePath,
      requestNewChat: args.newChat,
      sendSeedMessage: args.sendSeedMessage,
      seedMessage: args.seedMessage,
    });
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
        openInfo,
        nextStep: `Continue in new chat at ${worktreePath}.`,
      },
      null,
      2,
    ),
  );

  if (openInfo?.warning) {
    console.error(`[worktree-start] ${openInfo.warning}`);
  }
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
