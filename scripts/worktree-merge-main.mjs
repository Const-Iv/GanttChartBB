#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  COMMIT_MESSAGE_PREFIX,
  inferCommitType,
  nextCommitVersionFromLogLine,
  parseChangedFilesFromPorcelain,
  TASK_HISTORY_PATH,
  toIsoDateTime,
} from "./worktree-task-utils.mjs";
import { appendTaskHistoryEvent, resolveRepoRoot, syncTaskHistorySnapshot } from "./worktree-history.mjs";
import { resolveAutoResolvableDocConflicts } from "./worktree-doc-conflicts.mjs";
import { ensurePreviewDefaults } from "./worktree-preview-utils.mjs";
import {
  assertMainOperationalAutoCommitDiff,
  assertPostCommitReconciliationClean,
  ensureOperationalDocsStateDefaults,
  hasMatchingMainAutoCommitArtifacts,
  hasPendingOperationalArtifacts,
  markOperationalArtifactsSynced,
  reconcilePostCommitOperationalResidue,
  reopenPublishedRecoveryState,
  shouldContinuePublishedRecovery,
  syncOperationalDocs,
} from "./worktree-operational-docs.mjs";
import { detectExistingMainMergeState } from "./worktree-main-merge-state.mjs";

const MAIN_PUBLISH_LOCK_WAIT_MS = 30_000;
const MAIN_PUBLISH_LOCK_POLL_MS = 500;
const MAIN_PUBLISH_LOCK_STALE_MS = 30 * 60 * 1000;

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
  return runCommand("git", ["status", "--porcelain"], { cwd: repoRoot }).stdout;
};

const getTrackedWorkingTreeStatus = (repoRoot) => {
  return runCommand("git", ["status", "--porcelain", "--untracked-files=no"], { cwd: repoRoot }).stdout;
};

const getChangedFiles = (repoRoot) => {
  return parseChangedFilesFromPorcelain(getWorkingTreeStatus(repoRoot));
};

const getTrackedChangedFiles = (repoRoot) => {
  return parseChangedFilesFromPorcelain(getTrackedWorkingTreeStatus(repoRoot));
};

const normalizeLegacyTaskHistoryDirtyState = ({ repoRoot, commonDir }) => {
  const changedFiles = parseChangedFilesFromPorcelain(getWorkingTreeStatus(repoRoot));
  const blockingFiles = changedFiles.filter((filePath) => filePath !== TASK_HISTORY_PATH);
  if (blockingFiles.length > 0) {
    throw new Error(
      `Рабочее дерево не чистое. Блокирующие изменения: ${blockingFiles.join(", ")}. ` +
      "Завершите или отложите их перед merge/publish в main.",
    );
  }

  if (!changedFiles.includes(TASK_HISTORY_PATH)) {
    return;
  }

  const legacyDir = path.join(commonDir, "codex-task-pipeline", "history", "legacy");
  fs.mkdirSync(legacyDir, { recursive: true });
  const fileStamp = toIsoDateTime(new Date()).replace(/[: ]/g, "-");
  const archivePath = path.join(legacyDir, `task-history-${fileStamp}-${process.pid}.md`);
  const taskHistoryPath = path.join(repoRoot, TASK_HISTORY_PATH);
  const taskHistoryContent = fs.existsSync(taskHistoryPath) ? fs.readFileSync(taskHistoryPath, "utf8") : "";
  fs.writeFileSync(archivePath, taskHistoryContent, "utf8");

  let restoreResult = runCommand(
    "git",
    ["restore", "--worktree", "--staged", "--", TASK_HISTORY_PATH],
    { cwd: repoRoot, allowFailure: true, stdio: "inherit" },
  );
  if (restoreResult.status !== 0) {
    restoreResult = runCommand(
      "git",
      ["restore", "--worktree", "--", TASK_HISTORY_PATH],
      { cwd: repoRoot, allowFailure: true, stdio: "inherit" },
    );
  }
  if (restoreResult.status !== 0) {
    throw new Error(
      `Не удалось нормализовать legacy dirty state для ${TASK_HISTORY_PATH}. ` +
      `Архив локальной копии: ${archivePath}.`,
    );
  }

  console.warn(
    `[worktree-merge-main] Обнаружен legacy dirty ${TASK_HISTORY_PATH}; ` +
    `локальная копия сохранена в ${archivePath}, рабочее дерево очищено.`,
  );
};

const pullMainWithTaskHistoryNormalization = ({ repoRoot, commonDir }) => {
  normalizeLegacyTaskHistoryDirtyState({
    repoRoot,
    commonDir,
  });
  runCommand("git", ["pull", "--ff-only", "origin", "main"], { cwd: repoRoot, stdio: "inherit" });
};

const sleepSync = (ms) => {
  const buffer = new SharedArrayBuffer(4);
  const view = new Int32Array(buffer);
  Atomics.wait(view, 0, 0, ms);
};

const resolveMainPublishLockPath = (commonDir) => {
  return path.join(commonDir, "codex-task-pipeline", "locks", "main-publish.lock");
};

const readMainPublishLockMeta = (lockPath) => {
  try {
    const raw = fs.readFileSync(lockPath, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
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

const cleanupStaleMainPublishLock = (lockPath) => {
  if (!fs.existsSync(lockPath)) {
    return true;
  }

  let stat = null;
  try {
    stat = fs.statSync(lockPath);
  } catch {
    return true;
  }

  const meta = readMainPublishLockMeta(lockPath);
  const lockPid = Number.isInteger(meta?.pid) ? meta.pid : null;
  const ageMs = Date.now() - stat.mtimeMs;

  let shouldDelete = false;
  if (lockPid !== null) {
    shouldDelete = !isProcessRunning(lockPid);
  } else {
    shouldDelete = ageMs >= MAIN_PUBLISH_LOCK_STALE_MS;
  }

  if (!shouldDelete) {
    return false;
  }

  try {
    fs.unlinkSync(lockPath);
    return true;
  } catch {
    return false;
  }
};

const acquireMainPublishLock = ({ commonDir, state }) => {
  const lockPath = resolveMainPublishLockPath(commonDir);
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });

  const startedAt = Date.now();
  while (true) {
    try {
      const fd = fs.openSync(lockPath, "wx");
      const payload = {
        pid: process.pid,
        taskId: state.taskId,
        branch: state.branch,
        acquiredAt: toIsoDateTime(new Date()),
      };
      fs.writeFileSync(fd, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
      fs.closeSync(fd);
      return lockPath;
    } catch (error) {
      if (error?.code !== "EEXIST") {
        throw error;
      }

      const staleLockRemoved = cleanupStaleMainPublishLock(lockPath);
      if (staleLockRemoved) {
        continue;
      }

      if (Date.now() - startedAt >= MAIN_PUBLISH_LOCK_WAIT_MS) {
        const lockMeta = readMainPublishLockMeta(lockPath);
        const ownerTask = lockMeta?.taskId ? `${lockMeta.taskId}` : "unknown";
        throw new Error(
          `Не удалось получить lock публикации main (owner: ${ownerTask}). Повторите команду merge позже.`,
        );
      }

      sleepSync(MAIN_PUBLISH_LOCK_POLL_MS);
    }
  }
};

const releaseMainPublishLock = (lockPath) => {
  if (!lockPath) {
    return;
  }
  try {
    fs.unlinkSync(lockPath);
  } catch {
    // Ignore lock release failures.
  }
};

const withMainPublishLock = ({ commonDir, state }, callback) => {
  const lockPath = acquireMainPublishLock({ commonDir, state });
  try {
    return callback();
  } finally {
    releaseMainPublishLock(lockPath);
  }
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
  if (!Object.hasOwn(next, "mainPublishStatus")) {
    next.mainPublishStatus = null;
  }
  if (!Object.hasOwn(next, "mainPublishCommitSha")) {
    next.mainPublishCommitSha = null;
  }
  if (!Object.hasOwn(next, "mainPublishedAt")) {
    next.mainPublishedAt = null;
  }
  if (!Object.hasOwn(next, "mainPublishQaStatus")) {
    next.mainPublishQaStatus = null;
  }
  if (!Object.hasOwn(next, "mainAutoCommitSha")) {
    next.mainAutoCommitSha = null;
  }
  if (!Object.hasOwn(next, "mainAutoCommitAt")) {
    next.mainAutoCommitAt = null;
  }
  if (!Object.hasOwn(next, "dbPromoteStatus")) {
    next.dbPromoteStatus = null;
  }
  if (!Object.hasOwn(next, "dbPromoteAt")) {
    next.dbPromoteAt = null;
  }
  if (!Object.hasOwn(next, "dbPromoteSource")) {
    next.dbPromoteSource = null;
  }
  if (!Object.hasOwn(next, "dbPromoteBackup")) {
    next.dbPromoteBackup = null;
  }
  ensureOperationalDocsStateDefaults(next);
  ensurePreviewDefaults(next);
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
        && (
          state.mainPublishStatus !== "done"
          || hasPendingOperationalArtifacts(state)
        );
    })
    .sort((a, b) => {
      const aTs = a.state.mainPublishedAt ?? a.state.localMainMergedAt ?? a.state.finishedAt ?? a.state.createdAt ?? "";
      const bTs = b.state.mainPublishedAt ?? b.state.localMainMergedAt ?? b.state.finishedAt ?? b.state.createdAt ?? "";
      return bTs.localeCompare(aTs);
    });

  if (candidates.length === 0) {
    throw new Error("Не найдена codex-задача для merge/publish. Укажите --task-id или --branch.");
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

const getNextVersion = (repoRoot) => {
  const latest = runCommand(
    "git",
    ["log", "--oneline", "--grep", "^\\(Ver\\.\\|MVP\\) [0-9]\\+\\.[0-9]\\+", "-n", "1"],
    { cwd: repoRoot, allowFailure: true },
  );
  const line = latest.status === 0 ? latest.stdout.trim() : "";
  return nextCommitVersionFromLogLine(line);
};

const getCommitChangedFiles = (repoRoot, sha) => {
  return runCommand("git", ["show", "--name-only", "--pretty=format:", sha], {
    cwd: repoRoot,
  }).stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
};

const maybeAutoCommitMainTrackedChanges = ({
  repoRoot,
  state,
  statePath,
  operationalRecovery = false,
}) => {
  const trackedDirtyFiles = getTrackedChangedFiles(repoRoot);
  if (trackedDirtyFiles.length === 0) {
    state.mainAutoCommitSha = null;
    state.mainAutoCommitAt = null;
    saveState(statePath, state);
    return {
      applied: false,
      commitSha: null,
      changedFiles: [],
      commitMessage: null,
    };
  }
  if (operationalRecovery) {
    assertMainOperationalAutoCommitDiff({
      repoRoot,
      filePaths: trackedDirtyFiles,
    });
  }

  const commitType = inferCommitType({
    title: `${state.title} main autocommit`,
    changedFiles: trackedDirtyFiles,
  });
  const version = getNextVersion(repoRoot);
  const commitMessage = `${COMMIT_MESSAGE_PREFIX} ${version} ${commitType}: auto commit main tracked updates | билд прошел`;

  runCommand("git", ["add", "-u"], { cwd: repoRoot, stdio: "inherit" });
  const stagedCheck = runCommand("git", ["diff", "--cached", "--quiet"], {
    cwd: repoRoot,
    allowFailure: true,
  });
  if (stagedCheck.status === 0) {
    state.mainAutoCommitSha = null;
    state.mainAutoCommitAt = null;
    saveState(statePath, state);
    return {
      applied: false,
      commitSha: null,
      changedFiles: trackedDirtyFiles,
      commitMessage: null,
    };
  }

  runCommand("git", ["commit", "-m", commitMessage], { cwd: repoRoot, stdio: "inherit" });
  const commitSha = getHeadSha(repoRoot);
  state.mainAutoCommitSha = commitSha;
  state.mainAutoCommitAt = toIsoDateTime(new Date());
  state.mainAutoCommitArtifactHashes = { ...state.operationalArtifactHashes };
  saveState(statePath, state);

  return {
    applied: true,
    commitSha,
    changedFiles: getCommitChangedFiles(repoRoot, commitSha),
    commitMessage,
  };
};

const ensureWorkingTreeClean = ({ repoRoot, contextLabel }) => {
  const changedFiles = getChangedFiles(repoRoot);
  if (changedFiles.length > 0) {
    throw new Error(`${contextLabel} Рабочее дерево осталось грязным: ${changedFiles.join(", ")}.`);
  }
};

const appendMergeEvent = ({ repoRoot, state, status, mergeCommitSha, reason, resumeCommand, at, sourceRef }) => {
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
      mode: "manual-publish",
      status,
      source_branch: state.branch,
      source_ref: sourceRef ?? state.branch,
      merge_commit_sha: mergeCommitSha ?? "-",
      reason: reason ?? "-",
      resume_command: resumeCommand ?? "-",
    },
  });
};

const appendPushMainEvent = ({ repoRoot, state, status, qaStatus, commitSha, reason, resumeCommand, at }) => {
  appendTaskHistoryEvent({
    repoRoot,
    taskId: state.taskId,
    title: state.title,
    branch: state.branch,
    worktreePath: state.worktreePath,
    createdAt: state.createdAt,
    baseRef: state.baseRef,
    startedSha: state.startedSha,
    eventName: "PUSH_MAIN",
    eventTimestamp: at,
    fields: {
      status,
      qa_status: qaStatus ?? "-",
      commit_sha: commitSha ?? "-",
      autocommit_applied: state.mainAutoCommitSha ? "true" : "false",
      autocommit_sha: state.mainAutoCommitSha ?? "-",
      reason: reason ?? "-",
      resume_command: resumeCommand ?? "-",
    },
  });
};

const markMergeDone = ({ repoRoot, state, statePath, status, sourceRef }) => {
  const mergedAt = toIsoDateTime(new Date());
  const headSha = getHeadSha(repoRoot);
  state.mainMergeStatus = "done";
  state.mainMergeCommitSha = headSha;
  state.mainMergedAt = mergedAt;
  state.localMainMergeStatus = "done";
  state.localMainMergeCommitSha = headSha;
  state.localMainMergedAt = mergedAt;
  saveState(statePath, state);

  appendMergeEvent({
    repoRoot,
    state,
    status,
    mergeCommitSha: headSha,
    at: mergedAt,
    sourceRef,
  });
};

const markMergeFailed = ({ repoRoot, state, statePath, reason, resumeCommand, sourceRef }) => {
  const failedAt = toIsoDateTime(new Date());
  state.mainMergeStatus = "fail";
  state.localMainMergeStatus = "fail";
  saveState(statePath, state);

  appendMergeEvent({
    repoRoot,
    state,
    status: "FAIL",
    reason,
    resumeCommand,
    at: failedAt,
    sourceRef,
  });
};

const markMainPublishDone = ({ repoRoot, state, statePath, status, qaStatus, reason }) => {
  const publishedAt = toIsoDateTime(new Date());
  const headSha = getHeadSha(repoRoot);
  state.mainPublishStatus = "done";
  state.mainPublishCommitSha = headSha;
  state.mainPublishedAt = publishedAt;
  state.mainPublishQaStatus = qaStatus ?? state.mainPublishQaStatus ?? "pass";
  saveState(statePath, state);

  appendPushMainEvent({
    repoRoot,
    state,
    status,
    qaStatus: state.mainPublishQaStatus?.toUpperCase() ?? "PASS",
    commitSha: headSha,
    reason,
    at: publishedAt,
  });
};

const markMainPublishFailed = ({ repoRoot, state, statePath, reason, resumeCommand, qaStatus }) => {
  const failedAt = toIsoDateTime(new Date());
  state.mainPublishStatus = "fail";
  state.mainPublishQaStatus = qaStatus ?? state.mainPublishQaStatus ?? null;
  saveState(statePath, state);

  appendPushMainEvent({
    repoRoot,
    state,
    status: "FAIL",
    qaStatus: (state.mainPublishQaStatus || "-").toUpperCase(),
    reason,
    resumeCommand,
    at: failedAt,
  });
};

const resolveMergeSourceRef = ({ repoRoot, state }) => {
  const localRef = state.branch;
  const localExists = runCommand(
    "git",
    ["show-ref", "--verify", "--quiet", `refs/heads/${localRef}`],
    { cwd: repoRoot, allowFailure: true },
  );

  const remoteRef = `origin/${state.branch}`;
  const remoteExists = runCommand(
    "git",
    ["show-ref", "--verify", "--quiet", `refs/remotes/${remoteRef}`],
    { cwd: repoRoot, allowFailure: true },
  );

  if (localExists.status === 0) {
    return localRef;
  }
  if (remoteExists.status === 0) {
    return remoteRef;
  }

  throw new Error(
    `Не найдена ни локальная ветка ${localRef}, ни удаленная ветка ${remoteRef}. Сначала завершите задачу и выполните push.`,
  );
};

const resumeExistingMergeIfNeeded = ({ repoRoot, state, statePath, mergeSourceRef, resumeCommand }) => {
  const existingMerge = detectExistingMainMergeState({
    repoRoot,
    expectedSourceRefs: [state.commitSha, state.branch, mergeSourceRef],
  });
  if (existingMerge.status === "none") {
    return false;
  }

  if (existingMerge.status === "foreign_merge") {
    throw new Error(
      `В local main уже есть незавершенный merge из другого source (${existingMerge.mergeHeadSha}). ` +
      `Blocking files: ${existingMerge.unresolvedFiles.join(", ") || "-"}. Повторите после ручного завершения/abort.`,
    );
  }

  if (existingMerge.status === "blocking_conflicts") {
    throw new Error(
      `merge ${mergeSourceRef} -> main уже находится в progress и требует ручного разрешения: ` +
      `${existingMerge.blockingFiles.join(", ")}. Resume: ${resumeCommand}.`,
    );
  }

  if (existingMerge.status === "docs_only_conflicts") {
    const conflictResolution = resolveAutoResolvableDocConflicts({
      repoRoot,
      regenerateTaskHistory: () => {
        syncTaskHistorySnapshot({
          repoRoot,
          dryRun: false,
        });
      },
    });
    if (!conflictResolution.resolved) {
      throw new Error(
        `Не удалось автоматически завершить docs-only merge для ${mergeSourceRef}: ` +
        `${conflictResolution.unresolvedFiles.join(", ") || "-"}.`,
      );
    }
  }

  runCommand("git", ["commit", "--no-edit"], {
    cwd: repoRoot,
    stdio: "inherit",
  });
  markMergeDone({
    repoRoot,
    state,
    statePath,
    status: "SUCCESS_RESUMED",
    sourceRef: mergeSourceRef,
  });
  return true;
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

  try {
    withMainPublishLock({ commonDir, state }, () => {
      try {
        if (!state.commitSha) {
          throw new Error(`В state задачи ${state.taskId} отсутствует commitSha, merge/publish невозможен.`);
        }

        if (typeof state.worktreePath === "string" && fs.existsSync(state.worktreePath)) {
          const reconciliation = reconcilePostCommitOperationalResidue({
            repoRoot: state.worktreePath,
            commonDir,
            state,
            statePath,
          });
          assertPostCommitReconciliationClean(reconciliation);
        }

        const mergeSourceRef = resolveMergeSourceRef({ repoRoot, state });
        const resumedExistingMerge = state.mainMergeStatus !== "done" && resumeExistingMergeIfNeeded({
          repoRoot,
          state,
          statePath,
          mergeSourceRef,
          resumeCommand,
        });

        runCommand("git", ["fetch", "origin"], { cwd: repoRoot, stdio: "inherit" });
        if (
          hasPendingOperationalArtifacts(state)
          && state.mainAutoCommitSha
          && hasMatchingMainAutoCommitArtifacts(state)
        ) {
          const recoveryCommitPublished = runCommand(
            "git",
            ["merge-base", "--is-ancestor", state.mainAutoCommitSha, "origin/main"],
            { cwd: repoRoot, allowFailure: true },
          );
          if (recoveryCommitPublished.status === 0) {
            markOperationalArtifactsSynced({ state, statePath });
          }
        }
        if (!resumedExistingMerge) {
          pullMainWithTaskHistoryNormalization({ repoRoot, commonDir });
        }

        let operationalRecovery = false;
        const alreadyPublished = runCommand(
          "git",
          ["merge-base", "--is-ancestor", state.commitSha, "origin/main"],
          { cwd: repoRoot, allowFailure: true },
        );
        if (alreadyPublished.status === 0 && !shouldContinuePublishedRecovery({
          alreadyPublished: true,
          state,
        })) {
          if (state.mainMergeStatus !== "done") {
            markMergeDone({
              repoRoot,
              state,
              statePath,
              status: "SUCCESS_ALREADY",
              sourceRef: "origin/main",
            });
          }
          markMainPublishDone({
            repoRoot,
            state,
            statePath,
            status: "SUCCESS_ALREADY",
            qaStatus: "pass",
            reason: "origin/main already contains task commit",
          });
          ensureWorkingTreeClean({
            repoRoot,
            contextLabel: "После синхронизации опубликованного main",
          });

          console.log(`[worktree-merge-main] Already published in origin/main: ${state.branch}`);
          return;
        }

        if (alreadyPublished.status === 0) {
          if (state.mainMergeStatus !== "done") {
            markMergeDone({
              repoRoot,
              state,
              statePath,
              status: "SUCCESS_ALREADY",
              sourceRef: "origin/main",
            });
          }
          reopenPublishedRecoveryState(state);
          saveState(statePath, state);
          operationalRecovery = true;
          console.log("[worktree-merge-main] Published task has pending operational artifacts; continuing recovery publish.");
        }

        if (state.mainMergeStatus !== "done") {
          if (resumedExistingMerge) {
            // merge was resumed and committed
          } else {
            const alreadyMergedLocal = runCommand(
              "git",
              ["merge-base", "--is-ancestor", state.commitSha, "main"],
              { cwd: repoRoot, allowFailure: true },
            );

            if (alreadyMergedLocal.status === 0) {
              markMergeDone({
                repoRoot,
                state,
                statePath,
                status: "SUCCESS_ALREADY",
                sourceRef: mergeSourceRef,
              });
            } else {
              const mergeResult = runCommand(
                "git",
                ["merge", "--no-ff", mergeSourceRef],
                { cwd: repoRoot, allowFailure: true, stdio: "inherit" },
              );

              if (mergeResult.status !== 0) {
                const conflictResolution = resolveAutoResolvableDocConflicts({
                  repoRoot,
                  regenerateTaskHistory: () => {
                    syncTaskHistorySnapshot({
                      repoRoot,
                      dryRun: false,
                    });
                  },
                });
                if (conflictResolution.resolved) {
                  runCommand("git", ["commit", "--no-edit"], {
                    cwd: repoRoot,
                    stdio: "inherit",
                  });
                } else {
                  const blockingFiles = conflictResolution.blockingFiles.length > 0
                    ? conflictResolution.blockingFiles
                    : conflictResolution.unresolvedFiles;
                  if (blockingFiles.length > 0) {
                    throw new Error(
                      `merge ${mergeSourceRef} -> main требует ручного разрешения конфликтов: ${blockingFiles.join(", ")}.`,
                    );
                  }
                  throw new Error(`merge ${mergeSourceRef} -> main завершился с ошибкой вне auto-resolve docs flow.`);
                }
              }

              markMergeDone({
                repoRoot,
                state,
                statePath,
                status: "SUCCESS",
                sourceRef: mergeSourceRef,
              });
            }
          }
        }

        const qaRun = runQaAgent(repoRoot);
        const qaExitCode = typeof qaRun.status === "number" ? qaRun.status : 1;
        const qaPassed = !qaRun.error && qaExitCode === 0;
        if (!qaPassed) {
          const reason = "qa:agent не прошел на merged-состоянии main перед push origin/main.";
          markMainPublishFailed({
            repoRoot,
            state,
            statePath,
            reason,
            resumeCommand,
            qaStatus: "fail",
          });
          throw new Error(reason);
        }

        state.mainPublishQaStatus = "pass";
        saveState(statePath, state);

        syncOperationalDocs({
          repoRoot,
          commonDir,
          state,
          statePath,
        });

        syncTaskHistorySnapshot({
          repoRoot,
          dryRun: false,
        });

        maybeAutoCommitMainTrackedChanges({
          repoRoot,
          state,
          statePath,
          operationalRecovery,
        });
        ensureWorkingTreeClean({
          repoRoot,
          contextLabel: "Перед push в origin/main",
        });

        const pushResult = runCommand("git", ["push", "origin", "main"], {
          cwd: repoRoot,
          allowFailure: true,
          stdio: "inherit",
        });
        if (pushResult.status !== 0) {
          const reason = "git push origin main завершился с ошибкой.";
          markMainPublishFailed({
            repoRoot,
            state,
            statePath,
            reason,
            resumeCommand,
            qaStatus: "pass",
          });
          throw new Error(reason);
        }

        markOperationalArtifactsSynced({ state, statePath });

        ensureWorkingTreeClean({
          repoRoot,
          contextLabel: "После push в origin/main",
        });

        markMainPublishDone({
          repoRoot,
          state,
          statePath,
          status: "SUCCESS",
          qaStatus: "pass",
        });

        console.log(`[worktree-merge-main] Merge+publish completed: ${state.branch} -> origin/main`);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        if (state.mainMergeStatus !== "done") {
          markMergeFailed({
            repoRoot,
            state,
            statePath,
            reason,
            resumeCommand,
            sourceRef: state.branch,
          });
        }

        const failure = new Error(`Merge/publish failed: ${reason}`);
        failure.resumeCommand = resumeCommand;
        throw failure;
      }
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const retry = error && typeof error === "object" && "resumeCommand" in error
      ? error.resumeCommand
      : resumeCommand;
    console.error(`[worktree-merge-main] ${reason}`);
    console.error(`[worktree-merge-main] Retry command: ${String(retry)}`);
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
  shouldContinuePublishedRecovery,
};
