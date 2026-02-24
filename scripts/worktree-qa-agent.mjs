#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { encodeBranchName, parseChangedFilesFromPorcelain, toIsoDateTime } from "./worktree-task-utils.mjs";
import { appendTaskHistoryEvent, resolveRepoRoot } from "./worktree-history.mjs";
import {
  appendTrizUsageLog,
  ensureTrizDefaults,
  evaluateTrizTriggers,
  markTrizRequired,
} from "./triz-trigger.mjs";

const EXIT_MISSING_STATE = 22;

const parseArgs = (argv) => {
  const parsed = {
    help: false,
  };

  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
    }
  }

  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  node scripts/worktree-qa-agent.mjs");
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

const getHeadSha = (repoRoot) => {
  return runCommand("git", ["rev-parse", "HEAD"], { cwd: repoRoot }).stdout.trim();
};

const getChangedFiles = (repoRoot) => {
  const status = runCommand("git", ["status", "--porcelain"], { cwd: repoRoot }).stdout;
  return parseChangedFilesFromPorcelain(status);
};

const readQaMachineSummary = (summaryPath) => {
  if (!fs.existsSync(summaryPath)) {
    return null;
  }

  try {
    const raw = fs.readFileSync(summaryPath, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  } finally {
    fs.rmSync(summaryPath, { force: true });
  }
};

const runQaAgent = (repoRoot) => {
  const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
  const summaryPath = path.join(
    os.tmpdir(),
    `qa-agent-summary-${Date.now()}-${process.pid}.json`,
  );
  const qaRun = spawnSync(npmCommand, ["run", "qa:agent"], {
    cwd: repoRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      QA_AGENT_SUMMARY_PATH: summaryPath,
    },
  });
  return {
    qaRun,
    qaSummary: readQaMachineSummary(summaryPath),
  };
};

export const ensureStateDefaults = (state) => {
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
  ensureTrizDefaults(next);
  return next;
};

export const applyQaCheckpoint = (state, headSha, timestamp) => {
  state.qaLastPassSha = headSha;
  state.qaLastPassAt = timestamp;
  state.qaFinalStatus = "pass";
  state.pendingQaDecision = false;
  return state;
};

const run = () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const repoRoot = resolveRepoRoot();
  const branch = getCurrentBranch(repoRoot);

  if (!branch.startsWith("codex/")) {
    throw new Error(`task:qa:agent должен запускаться в codex/* ветке. Текущая ветка: ${branch || "(empty)"}`);
  }

  const commonDir = resolveGitCommonDir(repoRoot);
  const statePath = resolveStatePath(commonDir, branch);
  const state = loadState(statePath);
  if (!state) {
    console.error(`[worktree-qa-agent] State file not found: ${statePath}`);
    process.exit(EXIT_MISSING_STATE);
  }
  ensureStateDefaults(state);

  const startedAt = toIsoDateTime(new Date());
  const { qaRun, qaSummary } = runQaAgent(repoRoot);
  const qaExitCode = typeof qaRun.status === "number" ? qaRun.status : 1;
  const qaPassed = !qaRun.error && qaExitCode === 0;
  const finishedAt = toIsoDateTime(new Date());
  const attemptNumber = state.qaAttempts.length + 1;
  const failedStages = Array.isArray(qaSummary?.failedStageKeys) ? qaSummary.failedStageKeys : [];

  const attemptRecord = {
    attemptNumber,
    startedAt,
    finishedAt,
    exitCode: qaExitCode,
    status: qaPassed ? "PASS" : "FAIL",
    firstFailedStage: qaSummary?.firstFailedStage ?? null,
    failedStages,
    qaSummaryStatus: qaSummary?.status ?? null,
  };
  state.qaAttempts.push(attemptRecord);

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
    eventTimestamp: finishedAt,
    fields: {
      status: attemptRecord.status,
      exit_code: qaExitCode,
      first_failed_stage: attemptRecord.firstFailedStage ?? "-",
      failed_stages: failedStages,
    },
  });

  const changedFiles = getChangedFiles(repoRoot);
  const trizEvaluation = evaluateTrizTriggers({
    repoRoot,
    title: state.title,
    changedFiles,
    qaAttempts: state.qaAttempts,
    chunkAttempts: [attemptRecord],
    qaPassed,
  });

  if (trizEvaluation.reasons.length > 0) {
    const trizTimestamp = toIsoDateTime(new Date());
    const trizStateUpdate = markTrizRequired({
      state,
      reasons: trizEvaluation.reasons,
      timestamp: trizTimestamp,
      summary: `TRIZ trigger in task:qa:agent (attempt #${attemptNumber})`,
    });

    if (trizStateUpdate.newReasons.length > 0) {
      appendTaskHistoryEvent({
        repoRoot,
        taskId: state.taskId,
        title: state.title,
        branch: state.branch,
        worktreePath: state.worktreePath,
        createdAt: state.createdAt,
        baseRef: state.baseRef,
        startedSha: state.startedSha,
        eventName: "TRIZ_TRIGGER",
        eventTimestamp: trizTimestamp,
        fields: {
          status: state.trizStatus,
          reasons: trizStateUpdate.newReasons,
          changed_files: changedFiles,
          details: trizEvaluation.details,
        },
      });

      appendTrizUsageLog({
        repoRoot,
        timestamp: trizTimestamp,
        taskId: state.taskId,
        branch: state.branch,
        title: state.title,
        eventName: "TRIZ_TRIGGER",
        status: state.trizStatus,
        reasons: trizStateUpdate.newReasons,
        summary: "Auto-trigger from task:qa:agent",
        details: trizEvaluation.details,
      });
    }
  }

  if (qaPassed) {
    const now = toIsoDateTime(new Date());
    const headSha = getHeadSha(repoRoot);
    applyQaCheckpoint(state, headSha, now);

    appendTaskHistoryEvent({
      repoRoot,
      taskId: state.taskId,
      title: state.title,
      branch: state.branch,
      worktreePath: state.worktreePath,
      createdAt: state.createdAt,
      baseRef: state.baseRef,
      startedSha: state.startedSha,
      eventName: "QA_CHECKPOINT",
      eventTimestamp: now,
      fields: {
        status: "PASS",
        head_sha: headSha,
        qa_last_pass_at: now,
      },
    });
  }

  saveState(statePath, state);

  if (!qaPassed) {
    process.exit(qaExitCode);
  }

  console.log("[worktree-qa-agent] QA checkpoint saved.");
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[worktree-qa-agent] ${message}`);
    process.exit(1);
  }
}

export {
  parseArgs,
  run,
};
