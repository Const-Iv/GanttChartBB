#!/usr/bin/env node

import fs from "node:fs";
import { withWorkspaceMutation } from "./workspace-cycles.mjs";
import { assertSafeTaskStatePath } from "./workspace-lock.mjs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { encodeBranchName, parseChangedFilesFromPorcelain, toIsoDateTime } from "./worktree-task-utils.mjs";
import { appendTaskHistoryEvent, resolveRepoRoot } from "./worktree-history.mjs";
import {
  ensurePreviewDefaults,
  ensurePreviewServerSession,
  normalizePreviewMode,
} from "./worktree-preview-utils.mjs";
import {
  appendTrizUsageLog,
  ensureTrizDefaults,
  evaluateTrizTriggers,
  markTrizRequired,
} from "./triz-trigger.mjs";
import {
  appendOperationalLogArtifact,
  assertPostCommitReconciliationClean,
  ensureOperationalDocsStateDefaults,
  reconcilePostCommitOperationalResidue,
} from "./worktree-operational-docs.mjs";
import { computeWorktreeSnapshotDigest } from "./worktree-snapshot.mjs";
import { computeQaInputEvidence, runTaskQaWithStableInputs } from "./worktree-qa-checkpoint.mjs";

const EXIT_MISSING_STATE = 22;
const UI_SMOKE_RELEVANT_PATTERNS = [
  /^public\//,
  /^(?:next\.config\.|middleware\.)/,
  /^(?:backend\/)?package(?:-lock)?\.json$/,
  /^backend\/migrations\//,
  /^scripts\/(?:local-full-runtime|qa-dev-server|qa-e2e-isolated|patch-next-network-host)\./,
  /^src\/app\//,
  /^src\/lib\/api\.ts$/,
  /^src\/lib\/types\.ts$/,
  /^backend\/src\/(index|db)\.js$/,
  /^backend\/src\/routes\/(projects|state)\.js$/,
];

const parseArgs = (argv) => {
  const parsed = {
    help: false,
    previewMode: null,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--preview-mode") {
      parsed.previewMode = argv[index + 1] ?? null;
      index += 1;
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
  console.log("  node scripts/worktree-qa-agent.mjs");
  console.log("  node scripts/worktree-qa-agent.mjs --preview-mode auto|restart");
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
  assertSafeTaskStatePath(statePath);
  if (!fs.existsSync(statePath)) {
    return null;
  }
  const raw = fs.readFileSync(statePath, "utf8");
  return JSON.parse(raw);
};

const saveState = (statePath, state) => {
  assertSafeTaskStatePath(statePath);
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

export const shouldRunUiSmokeForChangedFiles = (changedFiles) => {
  if (!Array.isArray(changedFiles) || changedFiles.length === 0) {
    return false;
  }
  return changedFiles.some((filePath) => UI_SMOKE_RELEVANT_PATTERNS.some((pattern) => pattern.test(filePath)));
};

export const shouldPreparePreviewForChangedFiles = (changedFiles) => changedFiles.some((file) =>
  shouldRunUiSmokeForChangedFiles([file])
  || !/^(?:scripts\/|plans\/|Docs\/|research\/|\.memory-bank\/|\.agents\/|_bmad\/|tests\/|backend\/tests\/|(?:AGENTS|CODEX_MEMORY|CLAUDE|README)\.md$|\.cursorrules$)/.test(file));

const runUiSmoke = (repoRoot) => {
  const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
  return spawnSync(npmCommand, ["run", "qa:smoke:pr"], {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env,
  });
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
  if (!Object.hasOwn(next, "qaLastPassSnapshotDigest")) {
    next.qaLastPassSnapshotDigest = null;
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
  ensureTrizDefaults(next);
  return next;
};

export const applyQaCheckpoint = (state, headSha, timestamp, snapshotDigest) => {
  state.qaLastPassSha = headSha;
  state.qaLastPassAt = timestamp;
  state.qaLastPassSnapshotDigest = snapshotDigest;
  state.qaFinalStatus = "pass";
  state.pendingQaDecision = false;
  return state;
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
      source: "qa_cycle",
      status: "RUNNING",
      pid: state.previewPid ?? "-",
      frontend_url: state.previewFrontendUrl,
      backend_url: state.previewBackendUrl ?? "-",
      backend_issue: state.previewBackendIssue ?? "-",
      log_path: state.previewLogPath ?? "-",
      prepared_sha: state.previewPreparedSha ?? "-",
    },
  });
};

const preparePreviewAfterQaPass = ({
  repoRoot,
  commonDir,
  state,
  statePath,
  headSha,
  timestamp,
  previewMode,
}) => {
  const session = ensurePreviewServerSession({
    repoRoot,
    commonDir,
    state,
    previewMode,
  });

  state.previewStatus = "prepared";
  state.pendingPreviewDecision = false;
  state.previewPid = session.pid;
  state.previewManagedByTask = session.managedByTask;
  state.previewStartedAt = session.startedAt;
  state.previewFrontendUrl = session.frontendUrl;
  state.previewBackendUrl = session.backendUrl;
  state.previewBackendIssue = session.backendIssue;
  state.previewResolvedAt = session.resolvedAt;
  state.previewLogPath = session.logPath;
  state.previewPreparedSha = headSha;
  state.previewPreparedAt = timestamp;
  state.previewPreparedBy = "task:qa:agent";
  state.previewFrontendPort = session.frontendPort ?? null;
  state.previewBackendPort = session.backendPort ?? null;
  state.previewDistDir = session.distDir ?? null;
  saveState(statePath, state);

  appendPreviewReadyEvent({
    repoRoot,
    state,
  });

  console.log("[worktree-qa-agent] Local preview prepared:");
  console.log(`- Frontend: ${state.previewFrontendUrl}`);
  if (state.previewBackendUrl) {
    console.log(`- Backend health: ${state.previewBackendUrl}`);
  } else {
    console.log(`- Backend health: не поднят (${state.previewBackendIssue ?? "backend_url_not_detected"})`);
  }
  console.log(`- Dev log: ${state.previewLogPath}`);
};

const run = () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }
  const previewMode = normalizePreviewMode(args.previewMode, "ask");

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
  return withWorkspaceMutation(commonDir, state, () => {
  ensureStateDefaults(state);
  const changedFiles = getChangedFiles(repoRoot);
  const taskFiles = state.startedSha
    ? runCommand("git", ["diff", "--name-only", "--no-renames", state.startedSha, "HEAD"], { cwd: repoRoot }).stdout.split(/\r?\n/).filter(Boolean)
    : [];
  const dirtyFiles = runCommand("git", ["diff", "--name-only", "--no-renames", "HEAD"], { cwd: repoRoot }).stdout.split(/\r?\n/).filter(Boolean);
  const effectiveChangedFiles = [...new Set([...changedFiles, ...taskFiles, ...dirtyFiles])];

  const startedAt = toIsoDateTime(new Date());
  state.qaLastPassInputsDigest = null;
  saveState(statePath, state);
  const taskQa = runTaskQaWithStableInputs({ repoRoot, runQa: () => runQaAgent(repoRoot) });
  const { qaRun, qaSummary } = taskQa;
  let qaExitCode = typeof qaRun.status === "number" ? qaRun.status : 1;
  let qaPassed = !qaRun.error && qaExitCode === 0;
  const finishedAt = toIsoDateTime(new Date());
  const attemptNumber = state.qaAttempts.length + 1;
  const failedStages = Array.isArray(qaSummary?.failedStageKeys) ? [...qaSummary.failedStageKeys] : [];
  let firstFailedStage = qaSummary?.firstFailedStage ?? null;
  const shouldRunUiSmoke = qaPassed && shouldRunUiSmokeForChangedFiles(effectiveChangedFiles);
  const uiSmokeResult = {
    status: "SKIP",
    exitCode: null,
    reason: qaPassed ? "irrelevant_changes" : "qa_agent_failed",
  };

  if (shouldRunUiSmoke) {
    console.log("[worktree-qa-agent] Relevant UI/API changes detected, running qa:smoke:pr...");
    const smokeRun = runUiSmoke(repoRoot);
    const smokeExitCode = typeof smokeRun.status === "number" ? smokeRun.status : 1;
    const smokePassed = !smokeRun.error && smokeExitCode === 0;
    uiSmokeResult.status = smokePassed ? "PASS" : "FAIL";
    uiSmokeResult.exitCode = smokeExitCode;
    uiSmokeResult.reason = "relevant_changes";

    if (!smokePassed) {
      qaPassed = false;
      qaExitCode = smokeExitCode;
      if (!failedStages.includes("qaSmokePr")) {
        failedStages.push("qaSmokePr");
      }
      if (!firstFailedStage) {
        firstFailedStage = "qaSmokePr";
      }
    }
  }

  const afterSmokeInputs = qaPassed && shouldRunUiSmoke ? computeQaInputEvidence(repoRoot) : null;
  if (qaPassed && shouldRunUiSmoke && (taskQa.snapshotDigest !== computeWorktreeSnapshotDigest(repoRoot)
    || taskQa.executionDigest !== afterSmokeInputs?.executionDigest || taskQa.inputsDigest !== afterSmokeInputs?.inputsDigest)) {
    qaPassed = false;
    qaExitCode = 1;
    firstFailedStage = "qaInputDrift";
    failedStages.push("qaInputDrift");
  }

  const attemptRecord = {
    attemptNumber,
    startedAt,
    finishedAt,
    exitCode: qaExitCode,
    status: qaPassed ? "PASS" : "FAIL",
    firstFailedStage,
    failedStages,
    qaSummaryStatus: qaSummary?.status ?? null,
    uiSmokeStatus: uiSmokeResult.status,
    uiSmokeExitCode: uiSmokeResult.exitCode,
    uiSmokeReason: uiSmokeResult.reason,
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
      ui_smoke_status: uiSmokeResult.status,
      ui_smoke_exit_code: uiSmokeResult.exitCode ?? "-",
      ui_smoke_reason: uiSmokeResult.reason,
    },
  });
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
        writeEntry: (content) => appendOperationalLogArtifact({ repoRoot, commonDir, state, statePath, kind: "triz", content }),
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

  saveState(statePath, state);
  if (state.commitSha) {
    const reconciliation = reconcilePostCommitOperationalResidue({
      repoRoot,
      commonDir,
      state,
      statePath,
    });
    assertPostCommitReconciliationClean(reconciliation);
  }

  if (qaPassed) {
    const now = toIsoDateTime(new Date());
    const headSha = getHeadSha(repoRoot);
    applyQaCheckpoint(state, headSha, now, computeWorktreeSnapshotDigest(repoRoot));
    state.qaLastPassInputsDigest = taskQa.inputsDigest;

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

    if (shouldPreparePreviewForChangedFiles(effectiveChangedFiles)) preparePreviewAfterQaPass({
      repoRoot,
      commonDir,
      state,
      statePath,
      headSha,
      timestamp: now,
      previewMode,
    });
    if (state.commitSha) {
      const postPreviewReconciliation = reconcilePostCommitOperationalResidue({
        repoRoot,
        commonDir,
        state,
        statePath,
      });
      assertPostCommitReconciliationClean(postPreviewReconciliation);
    }
  }

  saveState(statePath, state);

  if (!qaPassed) {
    process.exit(qaExitCode);
  }

  console.log("[worktree-qa-agent] QA checkpoint saved.");
  }, { writable: true, fresh: true });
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
