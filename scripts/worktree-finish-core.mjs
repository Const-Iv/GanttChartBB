#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  encodeBranchName,
  inferCommitDescription,
  inferCommitType,
  nextMvpVersionFromLogLine,
  toIsoDateTime,
} from "./worktree-task-utils.mjs";
import { appendTaskHistoryEvent, resolveRepoRoot } from "./worktree-history.mjs";

const EXIT_MISSING_STATE = 22;
const EXIT_NEEDS_QA_DECISION = 30;
const EXIT_NEEDS_CLEANUP_DECISION = 40;

const parseArgs = (argv) => {
  const parsed = {
    decision: null,
    cleanup: null,
    maxAttempts: 3,
    type: null,
    description: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--decision") {
      parsed.decision = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--cleanup") {
      parsed.cleanup = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--max-attempts") {
      const parsedValue = Number.parseInt(argv[i + 1] ?? "3", 10);
      parsed.maxAttempts = Number.isNaN(parsedValue) ? 3 : parsedValue;
      i += 1;
      continue;
    }
    if (arg === "--type") {
      parsed.type = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--description") {
      parsed.description = argv[i + 1] ?? null;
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
  console.log("  node scripts/worktree-finish-core.mjs");
  console.log("  node scripts/worktree-finish-core.mjs --decision retry");
  console.log("  node scripts/worktree-finish-core.mjs --decision skip");
  console.log("  node scripts/worktree-finish-core.mjs --cleanup yes");
  console.log("  node scripts/worktree-finish-core.mjs --cleanup no");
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

const resolveStatePath = (commonDir, branch) => {
  return path.join(commonDir, "codex-task-pipeline", "tasks", `${encodeBranchName(branch)}.json`);
};

const loadState = (statePath) => {
  if (!fs.existsSync(statePath)) {
    return null;
  }
  const raw = fs.readFileSync(statePath, "utf8");
  return JSON.parse(raw);
};

const saveState = (statePath, state) => {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2), "utf8");
};

const getCurrentBranch = (repoRoot) => {
  return runCommand("git", ["branch", "--show-current"], { cwd: repoRoot }).stdout.trim();
};

const getHeadSha = (repoRoot) => {
  return runCommand("git", ["rev-parse", "HEAD"], { cwd: repoRoot }).stdout.trim();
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

const getChangedFiles = (repoRoot) => {
  const status = runCommand("git", ["status", "--porcelain"], { cwd: repoRoot }).stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return status.map((line) => {
    const normalized = line.slice(3).trim();
    const renamed = normalized.split("->").map((part) => part.trim());
    return renamed.length > 1 ? renamed[renamed.length - 1] : normalized;
  });
};

const qaResultLabel = (status) => (status === "pass" ? "билд прошел" : "билд не прошел");

const requestQaDecision = (state, statePath) => {
  state.pendingQaDecision = true;
  saveState(statePath, state);
  console.log("");
  console.log("[worktree-finish-core] Требуется решение пользователя:");
  console.log("- qa:agent не прошел после лимита попыток.");
  console.log("- Повторить:   npm run task:finish:core -- --decision retry");
  console.log("- Пропустить:  npm run task:finish:core -- --decision skip");
  process.exit(EXIT_NEEDS_QA_DECISION);
};

const requestCleanupDecision = (state, statePath) => {
  state.pendingCleanupDecision = true;
  saveState(statePath, state);
  console.log("");
  console.log("[worktree-finish-core] Требуется подтверждение cleanup:");
  console.log("- Удалить локальную ветку/worktree: npm run task:finish:core -- --cleanup yes");
  console.log("- Оставить локально:               npm run task:finish:core -- --cleanup no");
  process.exit(EXIT_NEEDS_CLEANUP_DECISION);
};

const runQaAgent = (repoRoot) => {
  const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
  return spawnSync(npmCommand, ["run", "qa:agent"], {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env,
  });
};

const runQaChunk = ({ repoRoot, state, statePath, maxAttempts }) => {
  ensureStateDefaults(state);

  for (let i = 0; i < maxAttempts; i += 1) {
    const attemptNumber = state.qaAttempts.length + 1;
    const startedAt = toIsoDateTime(new Date());
    const result = runQaAgent(repoRoot);
    const exitCode = typeof result.status === "number" ? result.status : 1;
    const passed = !result.error && exitCode === 0;

    const record = {
      attemptNumber,
      startedAt,
      exitCode,
      status: passed ? "PASS" : "FAIL",
    };
    state.qaAttempts.push(record);

    appendTaskHistoryEvent({
      repoRoot,
      taskId: state.taskId,
      title: state.title,
      branch: state.branch,
      worktreePath: state.worktreePath,
      createdAt: state.createdAt,
      baseRef: state.baseRef,
      startedSha: state.startedSha,
      eventName: `QA_ATTEMPT #${attemptNumber}`,
      eventTimestamp: toIsoDateTime(new Date()),
      fields: {
        status: record.status,
        exit_code: exitCode,
      },
    });

    saveState(statePath, state);

    if (passed) {
      state.qaFinalStatus = "pass";
      state.pendingQaDecision = false;
      state.qaLastPassSha = getHeadSha(repoRoot);
      state.qaLastPassAt = toIsoDateTime(new Date());
      saveState(statePath, state);
      return "pass";
    }
  }

  state.qaFinalStatus = "fail";
  saveState(statePath, state);
  return "fail";
};

const getNextVersion = (repoRoot) => {
  const latest = runCommand(
    "git",
    ["log", "--oneline", "--grep", "^MVP [0-9]\\+\\.[0-9]\\+", "-n", "1"],
    { cwd: repoRoot, allowFailure: true },
  );
  const line = latest.status === 0 ? latest.stdout.trim() : "";
  return nextMvpVersionFromLogLine(line);
};

const getLatestCommitSha = (repoRoot) => {
  return runCommand("git", ["rev-parse", "HEAD"], { cwd: repoRoot }).stdout.trim();
};

const getCommitChangedFiles = (repoRoot, sha) => {
  return runCommand("git", ["show", "--name-only", "--pretty=format:", sha], {
    cwd: repoRoot,
  }).stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
};

const performCommitAndPush = ({ repoRoot, state, statePath, forcedType, forcedDescription }) => {
  const changedFiles = getChangedFiles(repoRoot);
  if (changedFiles.length === 0) {
    throw new Error("Нет изменений для commit. Завершение задачи невозможно.");
  }

  const commitType = forcedType || inferCommitType({ title: state.title, changedFiles });
  const commitDescription = forcedDescription || inferCommitDescription({ type: commitType, title: state.title });
  const version = getNextVersion(repoRoot);
  const commitMessage = `MVP ${version} ${commitType}: ${commitDescription} | ${qaResultLabel(state.qaFinalStatus)}`;

  runCommand("git", ["add", "-A"], { cwd: repoRoot, stdio: "inherit" });

  const stagedCheck = runCommand("git", ["diff", "--cached", "--quiet"], {
    cwd: repoRoot,
    allowFailure: true,
  });
  if (stagedCheck.status === 0) {
    throw new Error("После git add нет изменений в staged.");
  }

  runCommand("git", ["commit", "-m", commitMessage], { cwd: repoRoot, stdio: "inherit" });
  runCommand("git", ["push", "-u", "origin", state.branch], { cwd: repoRoot, stdio: "inherit" });

  const commitSha = getLatestCommitSha(repoRoot);
  const committedFiles = getCommitChangedFiles(repoRoot, commitSha);

  state.commitSha = commitSha;
  state.commitMessage = commitMessage;
  state.pushStatus = "ok";
  state.pendingCleanupDecision = true;
  saveState(statePath, state);

  appendTaskHistoryEvent({
    repoRoot,
    taskId: state.taskId,
    title: state.title,
    branch: state.branch,
    worktreePath: state.worktreePath,
    createdAt: state.createdAt,
    baseRef: state.baseRef,
    startedSha: state.startedSha,
    eventName: "COMMIT_PUSH",
    eventTimestamp: toIsoDateTime(new Date()),
    fields: {
      qa_status: state.qaFinalStatus?.toUpperCase() ?? "UNKNOWN",
      commit_sha: commitSha,
      commit_message: commitMessage,
      changed_files: committedFiles,
      push_status: state.pushStatus,
    },
  });
};

const performCleanup = ({ repoRoot, state, statePath, cleanupDecision }) => {
  if (cleanupDecision !== "yes" && cleanupDecision !== "no") {
    requestCleanupDecision(state, statePath);
  }

  if (cleanupDecision === "no") {
    state.cleanupStatus = "skipped";
    state.pendingCleanupDecision = false;
    state.finishedAt = toIsoDateTime(new Date());
    saveState(statePath, state);

    appendTaskHistoryEvent({
      repoRoot,
      taskId: state.taskId,
      title: state.title,
      branch: state.branch,
      worktreePath: state.worktreePath,
      createdAt: state.createdAt,
      baseRef: state.baseRef,
      startedSha: state.startedSha,
      eventName: "CLEANUP",
      eventTimestamp: toIsoDateTime(new Date()),
      fields: {
        decision: "no",
        cleanup_status: "skipped",
      },
    });

    appendTaskHistoryEvent({
      repoRoot,
      taskId: state.taskId,
      title: state.title,
      branch: state.branch,
      worktreePath: state.worktreePath,
      createdAt: state.createdAt,
      baseRef: state.baseRef,
      startedSha: state.startedSha,
      eventName: "FINISH",
      eventTimestamp: toIsoDateTime(new Date()),
      fields: {
        qa_attempts: state.qaAttempts.length,
        qa_final_status: state.qaFinalStatus,
        commit_sha: state.commitSha,
        cleanup_status: state.cleanupStatus,
      },
    });
    return;
  }

  const controlRoot = state.originRepoRoot && fs.existsSync(state.originRepoRoot)
    ? state.originRepoRoot
    : repoRoot;
  if (process.cwd().startsWith(state.worktreePath) && fs.existsSync(controlRoot)) {
    process.chdir(controlRoot);
  }

  let worktreeForce = false;
  const removeResult = runCommand(
    "git",
    ["worktree", "remove", state.worktreePath],
    { cwd: controlRoot, allowFailure: true, stdio: "inherit" },
  );
  if (removeResult.status !== 0) {
    runCommand("git", ["worktree", "remove", "--force", state.worktreePath], {
      cwd: controlRoot,
      stdio: "inherit",
    });
    worktreeForce = true;
  }

  let branchForce = false;
  const deleteResult = runCommand("git", ["branch", "-d", state.branch], {
    cwd: controlRoot,
    allowFailure: true,
    stdio: "inherit",
  });
  if (deleteResult.status !== 0) {
    runCommand("git", ["branch", "-D", state.branch], { cwd: controlRoot, stdio: "inherit" });
    branchForce = true;
  }

  state.cleanupStatus = "done";
  state.pendingCleanupDecision = false;
  state.finishedAt = toIsoDateTime(new Date());
  saveState(statePath, state);

  appendTaskHistoryEvent({
    repoRoot: controlRoot,
    taskId: state.taskId,
    title: state.title,
    branch: state.branch,
    worktreePath: state.worktreePath,
    createdAt: state.createdAt,
    baseRef: state.baseRef,
    startedSha: state.startedSha,
    eventName: "CLEANUP",
    eventTimestamp: toIsoDateTime(new Date()),
    fields: {
      decision: "yes",
      worktree_removed: "true",
      worktree_force: String(worktreeForce),
      branch_removed: "true",
      branch_force: String(branchForce),
    },
  });

  appendTaskHistoryEvent({
    repoRoot: controlRoot,
    taskId: state.taskId,
    title: state.title,
    branch: state.branch,
    worktreePath: state.worktreePath,
    createdAt: state.createdAt,
    baseRef: state.baseRef,
    startedSha: state.startedSha,
    eventName: "FINISH",
    eventTimestamp: toIsoDateTime(new Date()),
    fields: {
      qa_attempts: state.qaAttempts.length,
      qa_final_status: state.qaFinalStatus,
      commit_sha: state.commitSha,
      cleanup_status: state.cleanupStatus,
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
  if (currentBranch === "main") {
    throw new Error("Завершение конвейера запрещено на ветке main.");
  }
  if (!currentBranch.startsWith("codex/")) {
    throw new Error(`Текущая ветка не поддерживается: ${currentBranch}. Ожидается codex/*.`);
  }

  const commonDir = resolveGitCommonDir(repoRoot);
  const statePath = resolveStatePath(commonDir, currentBranch);
  const state = loadState(statePath);
  if (!state) {
    console.error(`[worktree-finish-core] State file not found: ${statePath}`);
    process.exit(EXIT_MISSING_STATE);
  }
  ensureStateDefaults(state);
  saveState(statePath, state);

  if (state.pendingCleanupDecision) {
    performCleanup({
      repoRoot,
      state,
      statePath,
      cleanupDecision: args.cleanup,
    });
    console.log("[worktree-finish-core] FINISH completed.");
    return;
  }

  if (state.pendingQaDecision && !args.decision) {
    requestQaDecision(state, statePath);
  }

  if (state.pendingQaDecision && args.decision === "retry") {
    state.pendingQaDecision = false;
    saveState(statePath, state);
    const qaRetryResult = runQaChunk({
      repoRoot,
      state,
      statePath,
      maxAttempts: Math.max(args.maxAttempts, 1),
    });
    if (qaRetryResult !== "pass") {
      requestQaDecision(state, statePath);
    }
  } else if (state.pendingQaDecision && args.decision === "skip") {
    state.pendingQaDecision = false;
    state.qaFinalStatus = "fail";
    saveState(statePath, state);
    appendTaskHistoryEvent({
      repoRoot,
      taskId: state.taskId,
      title: state.title,
      branch: state.branch,
      worktreePath: state.worktreePath,
      createdAt: state.createdAt,
      baseRef: state.baseRef,
      startedSha: state.startedSha,
      eventName: "USER_DECISION",
      eventTimestamp: toIsoDateTime(new Date()),
      fields: {
        decision: "skip",
        reason: "qa_failed_after_retries",
      },
    });
  } else if (!state.pendingQaDecision) {
    const headSha = getHeadSha(repoRoot);
    if (state.qaLastPassSha && state.qaLastPassSha === headSha) {
      state.qaFinalStatus = "pass";
      state.pendingQaDecision = false;
      saveState(statePath, state);
      appendTaskHistoryEvent({
        repoRoot,
        taskId: state.taskId,
        title: state.title,
        branch: state.branch,
        worktreePath: state.worktreePath,
        createdAt: state.createdAt,
        baseRef: state.baseRef,
        startedSha: state.startedSha,
        eventName: "QA_REUSE",
        eventTimestamp: toIsoDateTime(new Date()),
        fields: {
          status: "PASS",
          head_sha: headSha,
          qa_last_pass_at: state.qaLastPassAt ?? "-",
        },
      });
    } else {
      const qaResult = runQaChunk({
        repoRoot,
        state,
        statePath,
        maxAttempts: Math.max(args.maxAttempts, 1),
      });
      if (qaResult !== "pass") {
        requestQaDecision(state, statePath);
      }
    }
  }

  if (!state.commitSha) {
    performCommitAndPush({
      repoRoot,
      state,
      statePath,
      forcedType: args.type,
      forcedDescription: args.description,
    });
  }

  performCleanup({
    repoRoot,
    state,
    statePath,
    cleanupDecision: args.cleanup,
  });

  console.log("[worktree-finish-core] FINISH completed.");
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[worktree-finish-core] ${message}`);
    process.exit(1);
  }
}
