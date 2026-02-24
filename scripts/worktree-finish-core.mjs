#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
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
const EXIT_NEEDS_PREVIEW_DECISION = 35;
const EXIT_NEEDS_CLEANUP_DECISION = 40;

const parseArgs = (argv) => {
  const parsed = {
    decision: null,
    preview: null,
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
    if (arg === "--preview") {
      parsed.preview = argv[i + 1] ?? null;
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
  console.log("  node scripts/worktree-finish-core.mjs --preview ok");
  console.log("  node scripts/worktree-finish-core.mjs --preview skip");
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
  if (!Object.hasOwn(next, "localMainMergeStatus")) {
    next.localMainMergeStatus = null;
  }
  if (!Object.hasOwn(next, "localMainMergeCommitSha")) {
    next.localMainMergeCommitSha = null;
  }
  if (!Object.hasOwn(next, "localMainMergedAt")) {
    next.localMainMergedAt = null;
  }
  if (!Object.hasOwn(next, "previewStatus")) {
    next.previewStatus = null;
  }
  if (!Object.hasOwn(next, "pendingPreviewDecision")) {
    next.pendingPreviewDecision = false;
  }
  if (!Object.hasOwn(next, "previewPid")) {
    next.previewPid = null;
  }
  if (!Object.hasOwn(next, "previewStartedAt")) {
    next.previewStartedAt = null;
  }
  if (!Object.hasOwn(next, "previewFrontendUrl")) {
    next.previewFrontendUrl = "http://localhost:3000/gant";
  }
  if (!Object.hasOwn(next, "previewBackendUrl")) {
    next.previewBackendUrl = "http://localhost:4000/api/health";
  }
  if (!Object.hasOwn(next, "previewLogPath")) {
    next.previewLogPath = null;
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

const isProcessRunning = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const stopPreviewServer = (state) => {
  const pid = state.previewPid;
  if (!Number.isInteger(pid) || pid <= 0) {
    state.previewPid = null;
    return;
  }

  try {
    if (process.platform === "win32") {
      process.kill(pid, "SIGTERM");
    } else {
      process.kill(-pid, "SIGTERM");
    }
  } catch {
    // Ignore stop errors; process may already be terminated.
  }

  state.previewPid = null;
};

const requestPreviewDecision = ({ state, statePath }) => {
  state.pendingPreviewDecision = true;
  saveState(statePath, state);

  console.log("");
  console.log("[worktree-finish-core] Локальный предпросмотр запущен. Проверьте результат перед завершением:");
  console.log(`- Frontend: ${state.previewFrontendUrl}`);
  console.log(`- Backend health: ${state.previewBackendUrl}`);
  if (state.previewLogPath) {
    console.log(`- Лог dev-сервера: ${state.previewLogPath}`);
  }
  console.log("- Продолжить finish: npm run task:finish:core -- --preview ok");
  console.log("- Пропустить проверку: npm run task:finish:core -- --preview skip");
  process.exit(EXIT_NEEDS_PREVIEW_DECISION);
};

const appendPreviewReadyEvent = ({ repoRoot, state }) => {
  appendTaskHistoryEvent({
    repoRoot,
    taskId: state.taskId,
    title: state.title,
    branch: state.branch,
    worktreePath: state.worktreePath,
    createdAt: state.createdAt,
    baseRef: state.baseRef,
    startedSha: state.startedSha,
    eventName: "PREVIEW_READY",
    eventTimestamp: toIsoDateTime(new Date()),
    fields: {
      status: "RUNNING",
      pid: state.previewPid ?? "-",
      frontend_url: state.previewFrontendUrl,
      backend_url: state.previewBackendUrl,
      log_path: state.previewLogPath ?? "-",
    },
  });
};

const ensurePreviewServer = ({ repoRoot, commonDir, state, statePath }) => {
  if (state.previewStatus === "running" && isProcessRunning(state.previewPid)) {
    return;
  }

  stopPreviewServer(state);

  const previewDir = path.join(commonDir, "codex-task-pipeline", "preview");
  fs.mkdirSync(previewDir, { recursive: true });

  const logPath = path.join(previewDir, `${encodeBranchName(state.branch)}-dev-all.log`);
  const logFd = fs.openSync(logPath, "a");
  const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
  const child = spawn(npmCommand, ["run", "dev:all"], {
    cwd: repoRoot,
    detached: true,
    stdio: ["ignore", logFd, logFd],
    env: process.env,
  });
  fs.closeSync(logFd);

  if (!Number.isInteger(child.pid) || child.pid <= 0) {
    throw new Error("Не удалось запустить предпросмотр через npm run dev:all.");
  }

  child.unref();

  state.previewStatus = "running";
  state.pendingPreviewDecision = true;
  state.previewPid = child.pid;
  state.previewStartedAt = toIsoDateTime(new Date());
  state.previewFrontendUrl = state.previewFrontendUrl || "http://localhost:3000/gant";
  state.previewBackendUrl = state.previewBackendUrl || "http://localhost:4000/api/health";
  state.previewLogPath = logPath;
  saveState(statePath, state);

  appendPreviewReadyEvent({
    repoRoot,
    state,
  });
};

const applyPreviewDecision = ({ repoRoot, state, statePath, decision }) => {
  if (decision !== "ok" && decision !== "skip") {
    requestPreviewDecision({ state, statePath });
  }

  state.pendingPreviewDecision = false;
  state.previewStatus = decision === "ok" ? "approved" : "skipped";
  stopPreviewServer(state);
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
      decision: decision === "ok" ? "preview_ok" : "preview_skip",
      reason: "local_preview_gate",
    },
  });
};

const ensurePreviewGate = ({ repoRoot, commonDir, state, statePath, previewDecision }) => {
  if (state.commitSha) {
    return;
  }

  if (state.pendingPreviewDecision) {
    if (previewDecision === "ok" || previewDecision === "skip") {
      applyPreviewDecision({
        repoRoot,
        state,
        statePath,
        decision: previewDecision,
      });
      return;
    }
    requestPreviewDecision({ state, statePath });
  }

  if (state.previewStatus === "approved" || state.previewStatus === "skipped") {
    return;
  }

  ensurePreviewServer({
    repoRoot,
    commonDir,
    state,
    statePath,
  });
  requestPreviewDecision({ state, statePath });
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
  state.pendingCleanupDecision = false;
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

const resolveControlRoot = (repoRoot, state) => {
  if (state.originRepoRoot && fs.existsSync(state.originRepoRoot)) {
    return state.originRepoRoot;
  }
  return repoRoot;
};

const buildLocalMergeResumeCommand = (state) => {
  if (state.pendingCleanupDecision) {
    return "npm run task:finish:core -- --cleanup yes";
  }
  return "npm run task:finish:core";
};

const appendLocalMergeEvent = ({ controlRoot, state, status, mergeCommitSha, reason, resumeCommand, at }) => {
  appendTaskHistoryEvent({
    repoRoot: controlRoot,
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
      mode: "auto-local",
      status,
      source_branch: state.branch,
      merge_commit_sha: mergeCommitSha ?? "-",
      reason: reason ?? "-",
      resume_command: resumeCommand ?? "-",
    },
  });
};

const markLocalMainMergeDone = ({ controlRoot, state, statePath, status }) => {
  const mergedAt = toIsoDateTime(new Date());
  const mergeCommitSha = getHeadSha(controlRoot);
  state.localMainMergeStatus = "done";
  state.localMainMergeCommitSha = mergeCommitSha;
  state.localMainMergedAt = mergedAt;
  saveState(statePath, state);

  appendLocalMergeEvent({
    controlRoot,
    state,
    status,
    mergeCommitSha,
    at: mergedAt,
  });
};

const performLocalMainMerge = ({ repoRoot, state, statePath }) => {
  if (state.localMainMergeStatus === "done") {
    return;
  }

  const controlRoot = resolveControlRoot(repoRoot, state);
  const resumeCommand = buildLocalMergeResumeCommand(state);

  const mainBranch = getCurrentBranch(controlRoot);
  if (mainBranch !== "main") {
    throw new Error(
      `Авто-merge в локальный main требует ветку main в основном worktree. Сейчас: ${mainBranch || "(empty)"}.`,
    );
  }

  const dirtyStatus = getWorkingTreeStatus(controlRoot);
  if (dirtyStatus.length > 0) {
    throw new Error("Основной локальный worktree не чистый. Завершите изменения перед авто-merge в main.");
  }

  if (!state.commitSha) {
    throw new Error("Невозможно выполнить auto-merge в main: отсутствует commitSha задачи.");
  }

  const alreadyMerged = runCommand("git", ["merge-base", "--is-ancestor", state.commitSha, "main"], {
    cwd: controlRoot,
    allowFailure: true,
  });
  if (alreadyMerged.status === 0) {
    markLocalMainMergeDone({
      controlRoot,
      state,
      statePath,
      status: "SUCCESS_ALREADY",
    });
    return;
  }

  const branchExists = runCommand("git", ["show-ref", "--verify", "--quiet", `refs/heads/${state.branch}`], {
    cwd: controlRoot,
    allowFailure: true,
  });
  if (branchExists.status !== 0) {
    const reason = `Локальная ветка ${state.branch} не найдена для авто-merge в main.`;
    state.localMainMergeStatus = "fail";
    saveState(statePath, state);
    appendLocalMergeEvent({
      controlRoot,
      state,
      status: "FAIL",
      reason,
      resumeCommand,
      at: toIsoDateTime(new Date()),
    });
    throw new Error(reason);
  }

  const mergeResult = runCommand("git", ["merge", "--no-ff", state.branch], {
    cwd: controlRoot,
    allowFailure: true,
    stdio: "inherit",
  });

  if (mergeResult.status !== 0) {
    const reason = `Авто-merge ${state.branch} -> main завершился с ошибкой. Разрешите конфликт и повторите.`;
    state.localMainMergeStatus = "fail";
    saveState(statePath, state);
    appendLocalMergeEvent({
      controlRoot,
      state,
      status: "FAIL",
      reason,
      resumeCommand,
      at: toIsoDateTime(new Date()),
    });
    throw new Error(reason);
  }

  markLocalMainMergeDone({
    controlRoot,
    state,
    statePath,
    status: "SUCCESS",
  });
};

const performCleanup = ({ repoRoot, state, statePath, cleanupDecision }) => {
  if (cleanupDecision !== "yes" && cleanupDecision !== "no") {
    requestCleanupDecision(state, statePath);
  }

  stopPreviewServer(state);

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

  const controlRoot = resolveControlRoot(repoRoot, state);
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

  ensurePreviewGate({
    repoRoot,
    commonDir,
    state,
    statePath,
    previewDecision: args.preview,
  });

  if (state.pendingCleanupDecision && state.localMainMergeStatus !== "done") {
    performLocalMainMerge({
      repoRoot,
      state,
      statePath,
    });
  }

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

  if (state.localMainMergeStatus !== "done") {
    performLocalMainMerge({
      repoRoot,
      state,
      statePath,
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

export {
  buildLocalMergeResumeCommand,
  ensureStateDefaults,
  parseArgs,
  resolveControlRoot,
  run,
};
