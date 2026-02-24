#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  normalizePorcelainStatusOutput,
  splitDirtyFilesByAllowlist,
  TASK_HISTORY_PATH,
  toIsoDateTime,
} from "./worktree-task-utils.mjs";
import { appendTaskHistoryEvent, resolveRepoRoot } from "./worktree-history.mjs";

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
  return normalizePorcelainStatusOutput(runCommand("git", ["status", "--porcelain"], { cwd: repoRoot }).stdout);
};

const findTaskHistoryStashRef = (repoRoot, marker) => {
  const output = runCommand("git", ["stash", "list", "--format=%gd%x09%s"], { cwd: repoRoot }).stdout
    .trim();
  if (output.length === 0) {
    return null;
  }

  const line = output
    .split("\n")
    .find((entry) => entry.includes(marker));
  if (!line) {
    return null;
  }

  return line.split("\t")[0]?.trim() || null;
};

const stashTaskHistoryBeforePull = ({ repoRoot }) => {
  const marker = `codex-task-history-autostash-${Date.now()}-${process.pid}`;
  const stashResult = runCommand(
    "git",
    ["stash", "push", "-m", marker, "--", TASK_HISTORY_PATH],
    { cwd: repoRoot, allowFailure: true, stdio: "inherit" },
  );
  if (stashResult.status !== 0) {
    throw new Error(`Не удалось временно убрать ${TASK_HISTORY_PATH} в stash перед pull.`);
  }

  const stashRef = findTaskHistoryStashRef(repoRoot, marker);
  if (!stashRef) {
    throw new Error(
      `Не удалось определить stash для ${TASK_HISTORY_PATH} перед pull. Повторите после проверки git stash list.`,
    );
  }

  console.warn(`[worktree-merge-main] Временный stash ${stashRef} для ${TASK_HISTORY_PATH} перед pull.`);
  return stashRef;
};

const restoreTaskHistoryAfterPull = ({ repoRoot, stashRef }) => {
  if (!stashRef) {
    return;
  }

  const popResult = runCommand("git", ["stash", "pop", stashRef], {
    cwd: repoRoot,
    allowFailure: true,
    stdio: "inherit",
  });
  if (popResult.status !== 0) {
    throw new Error(
      `Не удалось автоматически восстановить ${TASK_HISTORY_PATH} из ${stashRef}. ` +
      `Выполните вручную: git stash pop ${stashRef}`,
    );
  }

  console.warn(`[worktree-merge-main] Восстановлен ${TASK_HISTORY_PATH} из ${stashRef} после pull.`);
};

const pullMainWithTaskHistoryAutostash = ({ repoRoot }) => {
  const dirtyStatus = getWorkingTreeStatus(repoRoot);
  const dirtyFiles = splitDirtyFilesByAllowlist({
    statusOutput: dirtyStatus,
    allowedFiles: [TASK_HISTORY_PATH],
  });
  if (dirtyFiles.blockingFiles.length > 0) {
    throw new Error(
      `Рабочее дерево не чистое. Блокирующие изменения: ${dirtyFiles.blockingFiles.join(", ")}. ` +
      "Завершите или отложите их перед merge/publish в main.",
    );
  }

  let stashRef = null;
  const hasOnlyTaskHistoryDirty = dirtyFiles.allowedDirtyFiles.includes(TASK_HISTORY_PATH);
  if (hasOnlyTaskHistoryDirty) {
    stashRef = stashTaskHistoryBeforePull({ repoRoot });
  }

  try {
    runCommand("git", ["pull", "--ff-only", "origin", "main"], { cwd: repoRoot, stdio: "inherit" });
  } catch (pullError) {
    if (stashRef) {
      try {
        restoreTaskHistoryAfterPull({ repoRoot, stashRef });
      } catch (restoreError) {
        throw new Error(
          `${pullError instanceof Error ? pullError.message : String(pullError)} ` +
          `Дополнительно: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`,
        );
      }
    }
    throw pullError;
  }

  if (stashRef) {
    restoreTaskHistoryAfterPull({ repoRoot, stashRef });
  }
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
  if (!Object.hasOwn(next, "previewBackendIssue")) {
    next.previewBackendIssue = null;
  }
  if (!Object.hasOwn(next, "previewResolvedAt")) {
    next.previewResolvedAt = null;
  }
  if (!Object.hasOwn(next, "previewLogPath")) {
    next.previewLogPath = null;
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
        && state.mainPublishStatus !== "done";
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
      runCommand("git", ["fetch", "origin"], { cwd: repoRoot, stdio: "inherit" });
      pullMainWithTaskHistoryAutostash({ repoRoot });

      if (!state.commitSha) {
        throw new Error(`В state задачи ${state.taskId} отсутствует commitSha, merge/publish невозможен.`);
      }

      const alreadyPublished = runCommand(
        "git",
        ["merge-base", "--is-ancestor", state.commitSha, "origin/main"],
        { cwd: repoRoot, allowFailure: true },
      );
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
        markMainPublishDone({
          repoRoot,
          state,
          statePath,
          status: "SUCCESS_ALREADY",
          qaStatus: "pass",
          reason: "origin/main already contains task commit",
        });

        console.log(`[worktree-merge-main] Already published in origin/main: ${state.branch}`);
        return;
      }

      const mergeSourceRef = resolveMergeSourceRef({ repoRoot, state });

      if (state.mainMergeStatus !== "done") {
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
            throw new Error(`merge ${mergeSourceRef} -> main завершился с ошибкой. Разрешите конфликт и повторите.`);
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
};
