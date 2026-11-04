#!/usr/bin/env node

import fs from "node:fs";
import { withWorkspaceMutation } from "./workspace-cycles.mjs";
import { acquireLifecycleLock, assertSafeTaskStatePath, assertSafeTaskStateDirectory } from "./workspace-lock.mjs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  COMMIT_MESSAGE_PREFIX,
  encodeBranchName,
  inferCommitDescription,
  inferCommitType,
  nextCommitVersionFromLogLine,
  parseChangedFilesFromPorcelain,
  pruneEmptyManagedTaskContainers,
  removeTaskWorktreeContainer,
  resolveTaskWorktreeContainerPath,
  TASK_HISTORY_PATH,
  toIsoDateTime,
} from "./worktree-task-utils.mjs";
import { appendTaskHistoryEvent, resolveRepoRoot, syncTaskHistorySnapshot } from "./worktree-history.mjs";
import {
  resolveAutoResolvableDocConflicts,
  splitAutoResolvableConflictFilesForRefs,
} from "./worktree-doc-conflicts.mjs";
import {
  ensurePreviewDefaults,

  parsePreviewRuntimeInfoFromLog,
  stopPreviewServer,
} from "./worktree-preview-utils.mjs";
import {
  appendTrizUsageLog,
  ensureTrizDefaults,
  evaluateTrizTriggers,
  markTrizApplied,
  markTrizRequired,
} from "./triz-trigger.mjs";
import {
  assertMainOperationalAutoCommitDiff,
  appendOperationalLogArtifact,
  assertOperationalArtifactIntegrity,
  assertPostCommitReconciliationClean,
  captureOperationalDocs,
  ensureOperationalDocsStateDefaults,
  hasMatchingMainAutoCommitArtifacts,
  hasPendingOperationalArtifacts,
  markOperationalArtifactsSynced,
  reconcilePostCommitOperationalResidue,
  reopenPublishedRecoveryState,
  SHARED_OPERATIONAL_DOC_PATHS,
  shouldContinuePublishedRecovery,
  syncOperationalDocs,
} from "./worktree-operational-docs.mjs";
import { detectExistingMainMergeState } from "./worktree-main-merge-state.mjs";
import { computeQaInputsDigest, matchesQaCheckpoint, readQaCheckpointInputs, runMainQaWithCheckpoint, runTaskQaWithStableInputs } from "./worktree-qa-checkpoint.mjs";
import { proveSuccessorCleanupLineage } from "./worktree-successor-equivalence.mjs";
import { proveRewrittenSuccessorLineage } from "./worktree-rewritten-successor-lineage.mjs";
import {
  compareDirectTaskBlobs,
  proveComposedCleanMerge,
  proveComposedSuccessorLineage,
  proveHistoricalRecordedTaskMerge,
  readCanonicalRuntimeHistoryEvents,
  resolveComposedProofArtifactPath,
  sha256Bytes,
  validateSealedComposedProof,
} from "./worktree-composed-clean-merge.mjs";
import {
  appendSuccessorLineageProof,
  readApprovedIgnoredManifest,
  resolvePreviousSuccessorProof,
  sha256Json,
} from "./worktree-reconciliation-contracts.mjs";
import {
  prepareLocalOnlyInventory,
  validateDisposableLocalOnlyDeclarations,
  verifyLocalOnlyInventorySnapshot,
  verifyPreservedLocalOnlyInventory,
} from "./worktree-local-only-inventory.mjs";
import {
  assertNoForbiddenGeneratedPaths,
  assertNoForbiddenGeneratedChanges,
  computeWorktreeSnapshotDigest,
} from "./worktree-snapshot.mjs";

const EXIT_MISSING_STATE = 22;
const EXIT_NEEDS_QA_DECISION = 30;
const EXIT_QA_BLOCKED = 32;
const EXIT_NEEDS_CLEANUP_DECISION = 40;
const EXIT_NEEDS_MAIN_PUBLISH_RETRY = 50;



const QA_BASELINE_REGISTRY_PATH = "Docs/qa-baseline.md";
const GENERATED_DEPENDENCY_ARTIFACT_DIRS = ["backend/node_modules"];
const ALLOW_GENERATED_DEPENDENCY_REMOVAL_ENV = "GANTTBB_ALLOW_GENERATED_DEPENDENCY_REMOVAL";
const QA_FAILURE_CLASS = {
  BASELINE_DEBT: "baseline_debt",
  INFRA_BLOCKER: "infra_blocker",
  RETRYABLE_FLAKE: "retryable_flake",
  TASK_REGRESSION: "task_regression",
};
const ALLOWED_ADOPTION_NORMALIZED_PATHS = new Set([
  ...SHARED_OPERATIONAL_DOC_PATHS,
  "tsconfig.json",
]);
const RETRYABLE_FLAKE_PATTERNS = [
  /timed?\s*out/i,
  /timeout/i,
  /worker.+exited unexpectedly/i,
  /resource temporarily unavailable/i,
  /econnreset/i,
  /econnrefused/i,
  /\bkilled\b/i,
  /terminated/i,
  /flake/i,
];
const INFRA_BLOCKER_PATTERNS = [
  /dependency preflight/i,
  /cannot find module/i,
  /module_not_found/i,
  /enoent/i,
  /eacces/i,
  /eaddrinuse/i,
  /address already in use/i,
  /out of memory/i,
  /heap limit/i,
];

const parseArgs = (argv) => {
  const parsed = {
    decision: null,
    preview: null,
    publishMain: null,
    cleanup: null,
    branch: null,
    taskId: null,
    successorCommit: null,
    successorLineage: null,
    composedMerge: null,
    composedSuccessors: [],
    cleanupOnly: false,
    continuePublished: false,
    resolveConflicts: null,
    preserveLocalOnly: [],
    maxAttempts: 3,
    type: null,
    description: null,
    trizSummary: null,
    previewMode: null,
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
    if (arg === "--branch") {
      parsed.branch = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--task-id") {
      parsed.taskId = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--successor-commit") {
      parsed.successorCommit = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--successor-lineage") {
      parsed.successorLineage = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--composed-merge") {
      parsed.composedMerge = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--composed-successor") {
      parsed.composedSuccessors.push(argv[i + 1] ?? "");
      i += 1;
      continue;
    }
    if (arg === "--cleanup-only") {
      parsed.cleanupOnly = true;
      continue;
    }
    if (arg === "--continue-published") {
      parsed.continuePublished = true;
      continue;
    }
    if (arg === "--resolve-conflicts") {
      parsed.resolveConflicts = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--preserve-local-only") {
      parsed.preserveLocalOnly.push(argv[i + 1] ?? "");
      i += 1;
      continue;
    }
    if (arg === "--preview") {
      parsed.preview = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--preview-mode") {
      parsed.previewMode = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--publish-main") {
      parsed.publishMain = argv[i + 1] ?? null;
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
    if (arg === "--triz-summary") {
      parsed.trizSummary = argv[i + 1] ?? null;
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
  console.log("  node scripts/worktree-finish-core.mjs --publish-main retry");
  console.log("  node scripts/worktree-finish-core.mjs --resolve-conflicts resume");
  console.log("  node scripts/worktree-finish-core.mjs --resolve-conflicts repair:<reviewed-staged-tree-sha>");
  console.log("  node scripts/worktree-finish-core.mjs --continue-published");
  console.log("  node scripts/worktree-finish-core.mjs --cleanup-only --task-id <id> --cleanup 1|2");
  console.log("  node scripts/worktree-finish-core.mjs --cleanup yes");
  console.log("  node scripts/worktree-finish-core.mjs --cleanup no");
  console.log("  node scripts/worktree-finish-core.mjs --cleanup yes --branch codex/<task-branch>");
  console.log("  node scripts/worktree-finish-core.mjs --task-id <id> --successor-commit <sha> --cleanup 1 --preserve-local-only <path>");
  console.log("  node scripts/worktree-finish-core.mjs --task-id <id> --successor-lineage <ignored-manifest.json> --cleanup 1 --preserve-local-only <path>");
  console.log("  node scripts/worktree-finish-core.mjs --task-id <id> --composed-merge <sha>");
  console.log("  npm run task:cleanup -- --task-id <id> --composed-successor <merge-sha> [--composed-successor <merge-sha> ...] --cleanup 1");
  console.log("  node scripts/worktree-finish-core.mjs --triz-summary \"Применены принципы ...\"");
};

const formatCommandFailureDetails = (result) => {
  const stderr = String(result?.stderr ?? "").trim();
  if (stderr) return stderr;
  return String(result?.stdout ?? "").trim() || "unknown error";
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
    throw new Error(`${command} ${args.join(" ")} failed (${result.status}): ${formatCommandFailureDetails(result)}`);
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

const resolveTaskStatesDir = (commonDir) => {
  return path.join(commonDir, "codex-task-pipeline", "tasks");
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

const getCurrentBranch = (repoRoot) => {
  return runCommand("git", ["branch", "--show-current"], { cwd: repoRoot }).stdout.trim();
};

const getHeadSha = (repoRoot) => {
  return runCommand("git", ["rev-parse", "HEAD"], { cwd: repoRoot }).stdout.trim();
};

const loadTaskStateRecords = (commonDir) => {
  const tasksDir = resolveTaskStatesDir(commonDir);
  assertSafeTaskStateDirectory(tasksDir);
  if (!fs.existsSync(tasksDir)) {
    return [];
  }

  return fs
    .readdirSync(tasksDir)
    .filter((entry) => entry.endsWith(".json"))
    .map((entry) => {
      const statePath = path.join(tasksDir, entry);
      const state = loadState(statePath);
      if (!state || typeof state !== "object" || !state.branch) {
        return null;
      }
      ensureStateDefaults(state);
      return {
        statePath,
        state,
      };
    })
    .filter(Boolean);
};

const normalizeWorktreePath = (worktreePath) => {
  const suffix = [];
  let existingPath = path.resolve(worktreePath);
  while (!fs.existsSync(existingPath)) {
    const parentPath = path.dirname(existingPath);
    if (parentPath === existingPath) {
      return path.resolve(worktreePath);
    }
    suffix.unshift(path.basename(existingPath));
    existingPath = parentPath;
  }
  return path.join(fs.realpathSync(existingPath), ...suffix);
};

const listRegisteredWorktreePaths = (controlRoot) => {
  const result = runCommand("git", ["worktree", "list", "--porcelain"], { cwd: controlRoot });
  return result.stdout
    .split(/\r?\n/)
    .filter((line) => line.startsWith("worktree "))
    .map((line) => normalizeWorktreePath(line.slice("worktree ".length).trim()));
};

const isWorktreeRegistered = ({ controlRoot, worktreePath }) => {
  const normalizedWorktreePath = normalizeWorktreePath(worktreePath);
  return listRegisteredWorktreePaths(controlRoot).includes(normalizedWorktreePath);
};

const assertSupportedTaskBranch = (branch) => {
  if (branch === "main") {
    throw new Error("Для task state ожидается codex/*, а не main.");
  }
  if (!String(branch || "").startsWith("codex/")) {
    throw new Error(`Текущая ветка не поддерживается: ${branch}. Ожидается codex/*.`);
  }
};

const resolveMainResumeCandidates = ({ commonDir, mode }) => {
  const records = loadTaskStateRecords(commonDir);
  if (mode === "cleanup") {
    return records.filter((record) => record.state.pendingCleanupDecision);
  }
  if (mode === "publish") {
    return records.filter((record) => record.state.mainPublishStatus === "fail");
  }
  return [];
};

/**
 * @param {{
 *   commonDir: string,
 *   currentBranch: string,
 *   requestedBranch?: string | null,
 *   requestedTaskId?: string | null,
 *   cleanupDecision?: string | null,
 *   publishMain?: string | null,
 *   composedMerge?: string | null,
 *   cleanupOnly?: boolean,
 * }} input
 */
const resolveFinishTaskState = ({
  commonDir,
  currentBranch,
  requestedBranch = null,
  requestedTaskId = null,
  cleanupDecision = null,
  publishMain = null,
  composedMerge = null,
  cleanupOnly = false,
}) => {
  const resumeMode = cleanupDecision || cleanupOnly
    ? "cleanup"
    : (publishMain === "retry" ? "publish" : (composedMerge ? "composed-proof" : null));
  const normalizedRequestedBranch = typeof requestedBranch === "string" ? requestedBranch.trim() : "";
  const normalizedRequestedTaskId = typeof requestedTaskId === "string" ? requestedTaskId.trim() : "";

  if (currentBranch !== "main") {
    assertSupportedTaskBranch(currentBranch);
    if (normalizedRequestedBranch && normalizedRequestedBranch !== currentBranch) {
      throw new Error(
        `Команда запущена в ${currentBranch}, поэтому --branch должен совпадать с текущей task-веткой.`,
      );
    }
    const statePath = resolveStatePath(commonDir, currentBranch);
    const state = loadState(statePath);
    if (normalizedRequestedTaskId && state?.taskId !== normalizedRequestedTaskId) {
      throw new Error(`--task-id ${normalizedRequestedTaskId} does not match current task ${state?.taskId ?? "unknown"}.`);
    }
    return {
      branch: currentBranch,
      statePath,
      state,
      resumedFromMain: false,
    };
  }

  if (!resumeMode) {
    throw new Error(
      "Завершение конвейера запрещено на ветке main. Для resume используйте --cleanup/--publish-main retry и при необходимости --branch codex/<task-branch>.",
    );
  }

  if (normalizedRequestedBranch || normalizedRequestedTaskId) {
    const records = loadTaskStateRecords(commonDir);
    const matches = records.filter((record) =>
      (!normalizedRequestedBranch || record.state.branch === normalizedRequestedBranch) &&
      (!normalizedRequestedTaskId || record.state.taskId === normalizedRequestedTaskId));
    if (matches.length !== 1) {
      throw new Error(
        `Не найден единственный task state для branch=${normalizedRequestedBranch || "-"}, taskId=${normalizedRequestedTaskId || "-"}.`,
      );
    }
    const selected = matches[0];
    assertSupportedTaskBranch(selected.state.branch);
    return {
      branch: selected.state.branch,
      statePath: selected.statePath,
      state: selected.state,
      resumedFromMain: true,
    };
  }

  const candidates = resolveMainResumeCandidates({
    commonDir,
    mode: resumeMode,
  });

  if (candidates.length === 1) {
    return {
      branch: candidates[0].state.branch,
      statePath: candidates[0].statePath,
      state: candidates[0].state,
      resumedFromMain: true,
    };
  }

  if (candidates.length === 0) {
    throw new Error(
      resumeMode === "cleanup"
        ? "На main не найден task state с ожидающим cleanup. Укажите --branch codex/<task-branch>."
        : "На main не найден task state с ожидающим publish retry. Укажите --branch codex/<task-branch>.",
    );
  }

  throw new Error(
    `${resumeMode === "cleanup" ? "Найдено несколько задач с ожидающим cleanup" : "Найдено несколько задач с ожидающим publish retry"}: ${candidates
      .map((record) => record.state.branch)
      .join(", ")}. Укажите --branch codex/<task-branch>.`,
  );
};

const normalizeCleanupDecision = (value) => {
  if (value === "1") return "yes";
  if (value === "2") return "no";
  return value;
};

const validateSuccessorCleanupArgs = (args) => {
  const cleanup = normalizeCleanupDecision(args.cleanup);
  const composedSuccessors = Array.isArray(args.composedSuccessors) ? args.composedSuccessors : [];
  const cleanupModes = [
    Boolean(args.successorCommit),
    Boolean(args.successorLineage),
    composedSuccessors.length > 0,
  ].filter(Boolean).length;
  const successorMode = cleanupModes > 0;
  if (cleanup && cleanup !== "yes" && cleanup !== "no") {
    throw new Error(`Неподдерживаемое значение --cleanup: ${cleanup}. Ожидается 1, 2, yes или no.`);
  }
  if (cleanupModes > 1) {
    throw new Error(
      "Use exactly one successor cleanup mode: --successor-commit, --successor-lineage, or --composed-successor.",
    );
  }
  if (args.composedMerge && successorMode) {
    throw new Error("--composed-merge cannot be combined with successor cleanup modes.");
  }
  if (args.composedMerge && cleanup) {
    throw new Error("--composed-merge is proof-only; run cleanup as a separate owner-confirmed command.");
  }
  if (args.composedMerge && !args.taskId) {
    throw new Error("Composed merge proof requires exact --task-id.");
  }
  if (args.successorCommit && cleanup !== "yes") {
    throw new Error("--successor-commit is cleanup-only and requires --cleanup 1 (or yes).");
  }
  if (args.successorLineage && cleanup !== "yes") {
    throw new Error("--successor-lineage is cleanup-only and requires --cleanup 1 (or yes).");
  }
  if (composedSuccessors.length > 0 && cleanup !== "yes") {
    throw new Error("--composed-successor is cleanup-only and requires --cleanup 1 (or yes).");
  }
  if (composedSuccessors.length > 0 && !args.cleanupOnly) {
    throw new Error("--composed-successor is available only through the task:cleanup entrypoint.");
  }
  if (successorMode && !args.taskId) {
    throw new Error("Successor cleanup requires exact --task-id.");
  }
  if (args.preserveLocalOnly.length > 0 && !successorMode) {
    throw new Error("--preserve-local-only is supported only with successor cleanup.");
  }
  if (args.preserveLocalOnly.some((entry) => !String(entry).trim())) {
    throw new Error("--preserve-local-only requires one relative path per flag.");
  }
  if (composedSuccessors.some((entry) => !String(entry).trim())) {
    throw new Error("--composed-successor requires one exact merge SHA per flag.");
  }
  return cleanup;
};

const parseLastJsonObject = (output) => {
  const text = String(output ?? "");
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] !== "{") continue;
    try { return JSON.parse(text.slice(index)); } catch { /* Skip log prefixes. */ }
  }
  const lines = String(output ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      const value = JSON.parse(lines[index]);
      if (value && typeof value === "object" && !Array.isArray(value)) return value;
    } catch {
      // Continue until the structured verification result is found.
    }
  }
  return null;
};

const runSuccessorFinishVerification = ({
  controlRoot,
  commonDir,
  state,
  phase,
  mainSha,
  verificationMode = "explicit_successor_ancestry_and_acceptance",
}) => {
  const artifactDir = path.join(commonDir, "codex-task-pipeline", "artifacts", state.taskId);
  fs.mkdirSync(artifactDir, { recursive: true });
  const contextPath = path.join(artifactDir, `successor-cleanup-${phase}-context.json`);
  fs.writeFileSync(contextPath, `${JSON.stringify({
    version: 1,
    phase,
    taskId: state.taskId,
    branch: state.branch,
    commitSha: state.commitSha,
    successorCommitSha: state.successorCommitSha,
    equivalenceMode: verificationMode === "explicit_successor_ancestry_and_acceptance" ? verificationMode : null,
    supersessionMode: verificationMode === "declared_rewritten_successor_lineage" ? verificationMode : null,
    successorLineageManifestPath: state.successorLineageManifestPath ?? null,
    successorLineageManifestSha256: state.successorLineageManifestSha256 ?? null,
    mainSha,
    worktreePath: state.worktreePath,
    mainWorktreePath: controlRoot,
  }, null, 2)}\n`);
  const scriptName = phase === "preCleanup" ? "task:finish:verify:pre" : "task:finish:verify:post";
  const result = runCommand("npm", [
    "run",
    "--silent",
    scriptName,
    "--",
    "--phase",
    phase,
    "--context",
    contextPath,
  ], { cwd: controlRoot, allowFailure: true });
  const structured = parseLastJsonObject(result.stdout);
  const runtimeSourcePaths = Array.isArray(structured?.runtimeSourcePaths)
    ? structured.runtimeSourcePaths.filter((entry) => typeof entry === "string")
    : [];
  const taskRoot = path.resolve(state.worktreePath);
  const mainRoot = path.resolve(controlRoot);
  const invalidSource = runtimeSourcePaths.find((entry) => {
    const sourcePath = path.resolve(entry);
    return sourcePath === taskRoot || sourcePath.startsWith(`${taskRoot}${path.sep}`);
  });
  const includesCanonicalMain = runtimeSourcePaths.some((entry) => path.resolve(entry) === mainRoot);
  if (result.status !== 0 || structured?.status !== "passed" || !includesCanonicalMain || invalidSource) {
    const details = Array.isArray(structured?.blocked) ? structured.blocked.join("; ") : "invalid structured evidence";
    throw new Error(`Successor cleanup ${phase} verification failed: ${details}`);
  }
  return { contextPath, runtimeSourcePaths };
};

const prepareSuccessorCleanup = ({
  repoRoot,
  commonDir,
  state,
  statePath,
  successorCommit,
  preserveLocalOnly,
}) => {
  const controlRoot = resolveControlRoot(repoRoot, state);
  if (getCurrentBranch(controlRoot) !== "main") {
    throw new Error(`Successor cleanup must run from canonical main: ${controlRoot}`);
  }
  if (!state.commitSha || state.mainPublishStatus !== "done" || !state.pendingCleanupDecision) {
    throw new Error("Successor cleanup requires an already published task with pending cleanup.");
  }
  if (!fs.existsSync(state.worktreePath)) {
    throw new Error(`Successor cleanup requires the exact task worktree: ${state.worktreePath}`);
  }
  if (getWorkingTreeStatus(controlRoot).trim()) {
    throw new Error("Successor cleanup requires a clean canonical main worktree.");
  }
  if (getWorkingTreeStatus(state.worktreePath).trim()) {
    throw new Error("Successor cleanup requires a clean task worktree.");
  }
  if (getHeadSha(state.worktreePath) !== state.commitSha) {
    throw new Error("Successor cleanup task worktree is not at recorded commitSha.");
  }

  stopPreviewServer(state);
  runCommand("git", ["fetch", "origin", "main"], { cwd: controlRoot, stdio: "inherit" });
  const mainSha = getHeadSha(controlRoot);
  const originMainSha = runCommand("git", ["rev-parse", "origin/main"], { cwd: controlRoot }).stdout.trim();
  if (mainSha !== originMainSha) {
    throw new Error(`Successor cleanup requires main == origin/main: ${mainSha} != ${originMainSha}`);
  }

  const proof = proveSuccessorCleanupLineage({
    repoRoot: controlRoot,
    taskCommitish: state.commitSha,
    successorCommitish: successorCommit,
    expectedBaseCommitish: state.startedSha,
    mainRef: "HEAD",
  });
  runCommand("npm", ["run", "qa:agent"], { cwd: controlRoot, stdio: "inherit" });
  const acceptanceCommands = ["npm run qa:agent"];
  if (state.previewStatus === "prepared" || state.previewFrontendUrl) {
    runCommand("npm", ["run", "qa:smoke:pr"], { cwd: controlRoot, stdio: "inherit" });
    acceptanceCommands.push("npm run qa:smoke:pr");
  }
  if (getHeadSha(controlRoot) !== mainSha || getWorkingTreeStatus(controlRoot).trim()) {
    throw new Error("Successor cleanup acceptance changed canonical main; rerun against a clean exact SHA.");
  }

  const { inventory } = prepareFinishProfileInventory({
    controlRoot,
    state,
    extraPreservePaths: preserveLocalOnly,
  });
  const artifactDir = path.join(commonDir, "codex-task-pipeline", "artifacts", state.taskId);
  fs.mkdirSync(artifactDir, { recursive: true });
  const inventoryPath = path.join(artifactDir, "successor-cleanup-local-only-inventory.json");
  fs.writeFileSync(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`);

  const recordedAt = toIsoDateTime(new Date());
  state.cleanupRecoveryMode = "successor_commit";
  const previousProof = resolvePreviousSuccessorProof(state);
  if (previousProof && (!Array.isArray(state.successorLineageProofs) || state.successorLineageProofs.length === 0)) {
    state.successorLineageProofs = [previousProof];
  }
  const proofRecord = appendSuccessorLineageProof({
    state,
    proof: { ...proof, acceptanceCommands },
    previousProofSha256: previousProof ? sha256Json(previousProof) : null,
    now: recordedAt,
  });
  state.equivalenceVerifiedAt = recordedAt;
  state.successorAcceptanceStatus = "passed";
  state.localOnlyInventoryStatus = "passed";
  state.localOnlyInventoryPath = inventoryPath;
  state.localOnlyInventoryFingerprint = inventory.fingerprint;
  state.localOnlyBackupRoot = inventory.backupRoot;
  saveState(statePath, state);

  const verification = runSuccessorFinishVerification({
    controlRoot,
    commonDir,
    state,
    phase: "preCleanup",
    mainSha,
  });
  state.mainVerificationStatus = "passed";
  state.mainVerificationSha = mainSha;
  state.mainVerificationAt = toIsoDateTime(new Date());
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
    eventName: "MAIN_EQUIVALENCE",
    eventTimestamp: toIsoDateTime(new Date()),
    fields: {
      mode: proof.proofMethod,
      task_commit: proof.taskCommitSha,
      successor_commit: proof.successorCommitSha,
      main_sha: mainSha,
      task_patch_id: proof.taskPatchId,
      ancestry_digest: proof.ancestryDigest,
      proof_sha256: sha256Json(proofRecord),
      previous_proof_sha256: proofRecord.previousProofSha256 ?? "-",
      acceptance_commands: acceptanceCommands,
      inventory_path: inventoryPath,
      runtime_source_paths: verification.runtimeSourcePaths,
    },
  });
  return { controlRoot, mainSha, inventory };
};

const runExactAcceptance = ({ root, expectedSha, includeSmoke, label }) => {
  runCommand("npm", ["run", "qa:agent"], { cwd: root, stdio: "inherit" });
  const commands = ["npm run qa:agent"];
  if (includeSmoke) {
    runCommand("npm", ["run", "qa:smoke:pr"], { cwd: root, stdio: "inherit" });
    commands.push("npm run qa:smoke:pr");
  }
  if (getHeadSha(root) !== expectedSha || getWorkingTreeStatus(root).trim()) {
    throw new Error(`${label} acceptance changed its exact clean SHA.`);
  }
  return commands;
};

const prepareComposedMergeProof = ({ repoRoot, commonDir, state, statePath, mergeCommit }) => {
  const controlRoot = resolveControlRoot(repoRoot, state);
  if (getCurrentBranch(controlRoot) !== "main") {
    throw new Error(`Composed merge proof must run from canonical main: ${controlRoot}`);
  }
  if (!state.commitSha || state.mainPublishStatus !== "done" || !state.pendingCleanupDecision) {
    throw new Error("Composed merge proof requires a published task with pending owner cleanup decision.");
  }
  if (!fs.existsSync(state.worktreePath)) {
    throw new Error(`Composed merge proof requires the exact task worktree: ${state.worktreePath}`);
  }
  ensureWorkingTreeClean({ repoRoot: controlRoot, contextLabel: "Composed merge proof blocked by dirty canonical main." });
  ensureWorkingTreeClean({ repoRoot: state.worktreePath, contextLabel: "Composed merge proof blocked by dirty task worktree." });
  if (getHeadSha(state.worktreePath) !== state.commitSha || getCurrentBranch(state.worktreePath) !== state.branch) {
    throw new Error("Composed merge proof task worktree does not match recorded branch and commitSha.");
  }

  stopPreviewServer(state);
  runCommand("git", ["fetch", "origin", "main"], { cwd: controlRoot, stdio: "inherit" });
  const mainSha = getHeadSha(controlRoot);
  const originMainSha = runCommand("git", ["rev-parse", "origin/main"], { cwd: controlRoot }).stdout.trim();
  if (mainSha !== originMainSha) {
    throw new Error(`Composed merge proof requires main == origin/main: ${mainSha} != ${originMainSha}`);
  }
  const proof = proveComposedCleanMerge({
    repoRoot: controlRoot,
    state,
    mergeCommitish: mergeCommit,
    currentMainCommitish: mainSha,
  });
  const acceptanceCommands = runExactAcceptance({
    root: controlRoot,
    expectedSha: mainSha,
    includeSmoke: state.previewStatus === "prepared" || Boolean(state.previewFrontendUrl),
    label: "Canonical main",
  });
  const { inventory, preservePaths, profilePath } = prepareFinishProfileInventory({ controlRoot, state });
  const verification = runSuccessorFinishVerification({
    controlRoot,
    commonDir,
    state,
    phase: "preCleanup",
    mainSha,
    verificationMode: proof.proofMethod,
  });

  const artifactPath = resolveComposedProofArtifactPath(commonDir, state.taskId);
  fs.mkdirSync(path.dirname(artifactPath), { recursive: true });
  const artifactRaw = Buffer.from(`${JSON.stringify({
    version: 1,
    taskId: state.taskId,
    branch: state.branch,
    proof,
    acceptanceCommands,
    inventoryFingerprint: inventory.fingerprint,
    runtimeSourcePaths: verification.runtimeSourcePaths,
  }, null, 2)}\n`, "utf8");
  if (fs.existsSync(artifactPath)) {
    const existing = fs.readFileSync(artifactPath);
    if (!existing.equals(artifactRaw)) {
      throw new Error(`Refusing to overwrite a different composed proof artifact: ${artifactPath}`);
    }
  } else {
    fs.writeFileSync(artifactPath, artifactRaw, { flag: "wx" });
  }
  const artifactSha256 = sha256Bytes(artifactRaw);
  const inventoryPath = path.join(path.dirname(artifactPath), "composed-clean-merge-local-only-inventory.json");
  fs.writeFileSync(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`, "utf8");

  const recordedAt = toIsoDateTime(new Date());
  state.composedMergeProofStatus = "passed";
  state.composedMergeProofPath = artifactPath;
  state.composedMergeProofSha256 = artifactSha256;
  state.composedMergeProofDigest = proof.proofDigest;
  state.composedMergeProofMainSha = mainSha;
  state.composedMergeProofMergeSha = proof.mergeCommitSha;
  state.composedMergeProofAt = recordedAt;
  state.mainVerificationStatus = "passed";
  state.mainVerificationSha = mainSha;
  state.mainVerificationAt = recordedAt;
  state.localOnlyInventoryStatus = "passed";
  state.localOnlyInventoryFingerprint = inventory.fingerprint;
  state.localOnlyInventoryPath = inventoryPath;
  state.localOnlyBackupRoot = inventory.backupRoot;
  state.finishProfilePath = profilePath;
  state.preCleanupVerificationStatus = "passed";
  state.preCleanupVerificationAt = recordedAt;
  saveState(statePath, state);

  const historyBase = {
    repoRoot: controlRoot,
    taskId: state.taskId,
    title: state.title,
    branch: state.branch,
    worktreePath: state.worktreePath,
    createdAt: state.createdAt,
    baseRef: state.baseRef,
    startedSha: state.startedSha,
    eventTimestamp: recordedAt,
  };
  appendTaskHistoryEvent({
    ...historyBase,
    eventName: "COMPOSED_MERGE_PROOF",
    fields: {
      status: "passed",
      mode: proof.proofMethod,
      merge_sha: proof.mergeCommitSha,
      main_sha: mainSha,
      proof_digest: proof.proofDigest,
      artifact_sha256: artifactSha256,
      artifact_path: artifactPath,
      acceptance_commands: acceptanceCommands,
      composed_paths: proof.composedPaths,
      inventory_path: inventoryPath,
      preserved_paths: preservePaths,
    },
  });
  appendTaskHistoryEvent({
    ...historyBase,
    eventName: "MAIN_VERIFY",
    fields: {
      status: "passed",
      mode: proof.proofMethod,
      main_sha: mainSha,
      runtime_source_paths: verification.runtimeSourcePaths,
    },
  });
  return { proof, artifactPath, artifactSha256 };
};

const buildComposedSuccessorSafetyState = (state) => ({
  version: 1,
  cleanupRecoveryMode: state.cleanupRecoveryMode,
  taskId: state.taskId,
  branch: state.branch,
  worktreePath: state.worktreePath,
  startedSha: state.startedSha,
  commitSha: state.commitSha,
  localMainMergeStatus: state.localMainMergeStatus,
  localMainMergeCommitSha: state.localMainMergeCommitSha,
  mainPublishStatus: state.mainPublishStatus,
  mainPublishCommitSha: state.mainPublishCommitSha,
  pendingCleanupDecision: state.pendingCleanupDecision,
  cleanupStatus: state.cleanupStatus,
  composedSuccessorLineageStatus: state.composedSuccessorLineageStatus,
  composedSuccessorLineageProofPath: state.composedSuccessorLineageProofPath,
  composedSuccessorLineageProofSha256: state.composedSuccessorLineageProofSha256,
  composedSuccessorLineageProofDigest: state.composedSuccessorLineageProofDigest,
  composedSuccessorLineageMainSha: state.composedSuccessorLineageMainSha,
  composedSuccessorMergeShas: state.composedSuccessorMergeShas,
  composedSuccessorVerificationMode: state.composedSuccessorVerificationMode,
  mainVerificationStatus: state.mainVerificationStatus,
  mainVerificationSha: state.mainVerificationSha,
  localOnlyInventoryStatus: state.localOnlyInventoryStatus,
  localOnlyInventoryPath: state.localOnlyInventoryPath,
  localOnlyInventoryFingerprint: state.localOnlyInventoryFingerprint,
  preCleanupVerificationStatus: state.preCleanupVerificationStatus,
});

const assertComposedSuccessorSafetyState = ({ diskState, evidence, allowRemovedRetry }) => {
  const safetySeal = diskState.composedSuccessorSafetyStateSeal;
  const safetyDigest = diskState.composedSuccessorSafetyStateDigest;
  if (
    !safetySeal ||
    safetyDigest !== evidence.stateSafetyDigest ||
    sha256Json(safetySeal) !== safetyDigest ||
    diskState.cleanupRecoveryMode !== "composed_successor_lineage"
  ) {
    throw new Error("Composed successor cleanup safety-state seal changed after proof; removal is blocked.");
  }
  const currentSafety = buildComposedSuccessorSafetyState(diskState);
  const comparableSafety = allowRemovedRetry
    ? {
        ...currentSafety,
        pendingCleanupDecision: safetySeal.pendingCleanupDecision,
        cleanupStatus: safetySeal.cleanupStatus,
      }
    : currentSafety;
  if (sha256Json(comparableSafety) !== safetyDigest) {
    throw new Error("Composed successor cleanup lifecycle or proof state drifted after sealing.");
  }
  if (allowRemovedRetry) {
    const failedPostCleanup =
      diskState.cleanupStatus === "failed" &&
      diskState.postCleanupVerificationStatus === "failed" &&
      diskState.pendingCleanupDecision === false &&
      diskState.localOnlyInventoryStatus === "passed";
    const interruptedRemoval =
      diskState.cleanupStatus === "removal_in_progress" &&
      diskState.cleanupRemovalStatus === "in_progress" &&
      diskState.pendingCleanupDecision === false &&
      diskState.localOnlyInventoryStatus === "passed";
    const finalizingPostCleanup =
      diskState.cleanupStatus === "finalizing" &&
      diskState.cleanupRemovalStatus === "passed" &&
      diskState.postCleanupVerificationStatus === "finalizing" &&
      diskState.pendingCleanupDecision === false &&
      diskState.localOnlyInventoryStatus === "passed";
    if (!failedPostCleanup && !interruptedRemoval && !finalizingPostCleanup) {
      throw new Error("Composed successor retry requires the exact failed post-cleanup lifecycle state.");
    }
  } else if (diskState.pendingCleanupDecision !== true || diskState.cleanupStatus !== "pending") {
    throw new Error("Composed successor cleanup owner decision changed after proof; removal is blocked.");
  }
  return safetySeal;
};

const assertComposedSuccessorTaskWorktreeExact = ({ controlRoot, state }) => {
  if (
    !fs.existsSync(state.worktreePath) ||
    !isWorktreeRegistered({ controlRoot, worktreePath: state.worktreePath })
  ) {
    throw new Error("Composed successor cleanup exact task worktree disappeared before removal.");
  }
  ensureWorkingTreeClean({
    repoRoot: state.worktreePath,
    contextLabel: "Composed successor cleanup task worktree became dirty after proof; removal is blocked.",
  });
  if (
    getCurrentBranch(state.worktreePath) !== state.branch ||
    getHeadSha(state.worktreePath) !== state.commitSha
  ) {
    throw new Error("Composed successor cleanup task branch or HEAD changed after proof; removal is blocked.");
  }
};

const prepareComposedSuccessorCleanup = ({
  repoRoot,
  commonDir,
  state,
  statePath,
  successorMerges,
  preserveLocalOnly,
}) => {
  const controlRoot = resolveControlRoot(repoRoot, state);
  if (getCurrentBranch(controlRoot) !== "main") {
    throw new Error(`Composed successor cleanup must run from canonical main: ${controlRoot}`);
  }
  if (!state.commitSha || state.mainPublishStatus !== "done" || !state.pendingCleanupDecision) {
    throw new Error("Composed successor cleanup requires a published task with pending owner cleanup decision.");
  }
  if (!fs.existsSync(state.worktreePath)) {
    throw new Error(`Composed successor cleanup requires the exact task worktree: ${state.worktreePath}`);
  }
  ensureWorkingTreeClean({
    repoRoot: controlRoot,
    contextLabel: "Composed successor cleanup blocked by dirty canonical main.",
  });
  ensureWorkingTreeClean({
    repoRoot: state.worktreePath,
    contextLabel: "Composed successor cleanup blocked by dirty task worktree.",
  });
  if (getHeadSha(state.worktreePath) !== state.commitSha || getCurrentBranch(state.worktreePath) !== state.branch) {
    throw new Error("Composed successor cleanup task worktree does not match recorded branch and commitSha.");
  }

  stopPreviewServer(state);
  runCommand("git", ["fetch", "origin", "main"], { cwd: controlRoot, stdio: "inherit" });
  const mainSha = getHeadSha(controlRoot);
  const originMainSha = runCommand("git", ["rev-parse", "origin/main"], { cwd: controlRoot }).stdout.trim();
  if (mainSha !== originMainSha) {
    throw new Error(`Composed successor cleanup requires main == origin/main: ${mainSha} != ${originMainSha}`);
  }

  const rootProof = proveHistoricalRecordedTaskMerge({
    repoRoot: controlRoot,
    commonDir,
    state,
    currentMainCommitish: mainSha,
  });
  const proof = proveComposedSuccessorLineage({
    repoRoot: controlRoot,
    commonDir,
    state,
    rootProof,
    successorMergeCommitishes: successorMerges,
    currentMainCommitish: mainSha,
  });
  const acceptanceCommands = runExactAcceptance({
    root: controlRoot,
    expectedSha: mainSha,
    includeSmoke: state.previewStatus === "prepared" || Boolean(state.previewFrontendUrl),
    label: "Canonical main",
  });
  const { inventory, preservePaths, profilePath } = prepareFinishProfileInventory({
    controlRoot,
    state,
    extraPreservePaths: preserveLocalOnly,
  });
  const verification = runSuccessorFinishVerification({
    controlRoot,
    commonDir,
    state,
    phase: "preCleanup",
    mainSha,
    verificationMode: proof.proofMethod,
  });

  const artifactDir = path.join(commonDir, "codex-task-pipeline", "artifacts", state.taskId);
  fs.mkdirSync(artifactDir, { recursive: true });
  const artifactPath = path.join(
    artifactDir,
    `composed-successor-lineage-${mainSha}-${proof.proofDigest.slice(0, 12)}.json`,
  );
  const artifactRaw = Buffer.from(`${JSON.stringify({
    version: 1,
    taskId: state.taskId,
    branch: state.branch,
    proof,
    acceptanceCommands,
    inventoryFingerprint: inventory.fingerprint,
    runtimeSourcePaths: verification.runtimeSourcePaths,
  }, null, 2)}\n`, "utf8");
  if (fs.existsSync(artifactPath)) {
    const existing = fs.readFileSync(artifactPath);
    if (!existing.equals(artifactRaw)) {
      throw new Error(`Refusing to overwrite a different composed successor artifact: ${artifactPath}`);
    }
  } else {
    fs.writeFileSync(artifactPath, artifactRaw, { flag: "wx" });
  }
  const artifactSha256 = sha256Bytes(artifactRaw);
  const inventoryPath = path.join(artifactDir, "composed-successor-cleanup-local-only-inventory.json");
  fs.writeFileSync(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`, "utf8");

  const recordedAt = toIsoDateTime(new Date());
  state.cleanupRecoveryMode = "composed_successor_lineage";
  state.composedSuccessorLineageStatus = "passed";
  state.composedSuccessorLineageProofPath = artifactPath;
  state.composedSuccessorLineageProofSha256 = artifactSha256;
  state.composedSuccessorLineageProofDigest = proof.proofDigest;
  state.composedSuccessorLineageMainSha = mainSha;
  state.composedSuccessorMergeShas = proof.successors.map((entry) => entry.mergeCommitSha);
  state.composedSuccessorVerificationMode = proof.proofMethod;
  state.mainVerificationStatus = "passed";
  state.mainVerificationSha = mainSha;
  state.mainVerificationAt = recordedAt;
  state.localOnlyInventoryStatus = "passed";
  state.localOnlyInventoryFingerprint = inventory.fingerprint;
  state.localOnlyInventoryPath = inventoryPath;
  state.localOnlyBackupRoot = inventory.backupRoot;
  state.finishProfilePath = profilePath;
  state.preCleanupVerificationStatus = "passed";
  state.preCleanupVerificationAt = recordedAt;
  state.composedSuccessorSafetyStateSeal = buildComposedSuccessorSafetyState(state);
  state.composedSuccessorSafetyStateDigest = sha256Json(state.composedSuccessorSafetyStateSeal);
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
    eventName: "COMPOSED_SUCCESSOR_LINEAGE",
    eventTimestamp: recordedAt,
    fields: {
      status: "passed",
      mode: proof.proofMethod,
      root_proof_digest: proof.rootProofDigest,
      successor_merge_shas: proof.successors.map((entry) => entry.mergeCommitSha),
      successor_task_ids: proof.successors.map((entry) => entry.taskId),
      main_sha: mainSha,
      proof_digest: proof.proofDigest,
      artifact_sha256: artifactSha256,
      artifact_path: artifactPath,
      state_safety_digest: state.composedSuccessorSafetyStateDigest,
      acceptance_commands: acceptanceCommands,
      inventory_path: inventoryPath,
      preserved_paths: preservePaths,
      runtime_source_paths: verification.runtimeSourcePaths,
    },
  });
  return {
    controlRoot,
    mainSha,
    inventory,
    verificationMode: proof.proofMethod,
    proofDigest: proof.proofDigest,
    successorMerges: proof.successors.map((entry) => entry.mergeCommitSha),
    artifactPath,
    artifactSha256,
    statePath,
    stateSafetyDigest: state.composedSuccessorSafetyStateDigest,
  };
};

const assertRemoteTaskBranchExact = ({ controlRoot, state, label }) => {
  const remoteBranch = runCommand(
    "git",
    ["ls-remote", "--heads", "origin", `refs/heads/${state.branch}`],
    { cwd: controlRoot },
  ).stdout.trim();
  const remoteBranchSha = remoteBranch.split(/\s+/)[0] ?? "";
  if (remoteBranchSha !== state.commitSha) {
    throw new Error(`${label} requires the preserved exact remote task branch.`);
  }
  return remoteBranchSha;
};

const revalidateComposedSuccessorCleanup = ({
  controlRoot,
  commonDir,
  state,
  evidence,
  allowRemovedRetry = false,
}) => {
  ensureWorkingTreeClean({
    repoRoot: controlRoot,
    contextLabel: "Composed successor cleanup main became dirty after proof; removal is blocked.",
  });
  runCommand("git", ["fetch", "origin", "main"], { cwd: controlRoot, stdio: "inherit" });
  const mainSha = getHeadSha(controlRoot);
  const originMainSha = runCommand("git", ["rev-parse", "origin/main"], { cwd: controlRoot }).stdout.trim();
  if (mainSha !== evidence.mainSha || originMainSha !== evidence.mainSha) {
    throw new Error("Composed successor cleanup main changed after proof; removal is blocked.");
  }
  const expectedStatePath = path.join(
    commonDir,
    "codex-task-pipeline",
    "tasks",
    `${encodeURIComponent(state.branch)}.json`,
  );
  if (
    !evidence.statePath ||
    path.resolve(evidence.statePath) !== path.resolve(expectedStatePath) ||
    !fs.existsSync(expectedStatePath)
  ) {
    throw new Error("Composed successor cleanup requires the exact canonical task state path.");
  }
  let diskState;
  try {
    diskState = JSON.parse(fs.readFileSync(expectedStatePath, "utf8"));
  } catch (error) {
    throw new Error(`Composed successor cleanup task state is unreadable: ${error instanceof Error ? error.message : String(error)}`);
  }
  assertComposedSuccessorSafetyState({ diskState, evidence, allowRemovedRetry });
  const safetyDigest = diskState.composedSuccessorSafetyStateDigest;
  const rootProof = proveHistoricalRecordedTaskMerge({
    repoRoot: controlRoot,
    commonDir,
    state: diskState,
    currentMainCommitish: mainSha,
  });
  const proof = proveComposedSuccessorLineage({
    repoRoot: controlRoot,
    commonDir,
    state: diskState,
    rootProof,
    successorMergeCommitishes: evidence.successorMerges,
    currentMainCommitish: mainSha,
  });
  if (proof.proofDigest !== evidence.proofDigest) {
    throw new Error("Composed successor cleanup state/history changed after proof; removal is blocked.");
  }
  if (!fs.existsSync(evidence.artifactPath)) {
    throw new Error(`Composed successor cleanup artifact is missing: ${evidence.artifactPath}`);
  }
  const artifactRaw = fs.readFileSync(evidence.artifactPath);
  const artifact = JSON.parse(artifactRaw.toString("utf8"));
  if (
    sha256Bytes(artifactRaw) !== evidence.artifactSha256 ||
    diskState.composedSuccessorLineageProofPath !== evidence.artifactPath ||
    diskState.composedSuccessorLineageProofSha256 !== evidence.artifactSha256 ||
    diskState.composedSuccessorLineageProofDigest !== evidence.proofDigest ||
    artifact?.proof?.proofDigest !== evidence.proofDigest
  ) {
    throw new Error("Composed successor cleanup artifact/state seal changed after proof; removal is blocked.");
  }
  const matchingHistoryEvent = readCanonicalRuntimeHistoryEvents(commonDir, diskState.taskId).find((event) => (
    event.taskId === diskState.taskId &&
    event.branch === diskState.branch &&
    path.resolve(event.worktreePath) === path.resolve(diskState.worktreePath) &&
    event.startedSha === diskState.startedSha &&
    event.eventName === "COMPOSED_SUCCESSOR_LINEAGE" &&
    event.fields?.status === "passed" &&
    event.fields?.mode === diskState.composedSuccessorVerificationMode &&
    event.fields?.main_sha === evidence.mainSha &&
    event.fields?.proof_digest === evidence.proofDigest &&
    event.fields?.artifact_sha256 === evidence.artifactSha256 &&
    event.fields?.artifact_path === evidence.artifactPath &&
    event.fields?.state_safety_digest === safetyDigest &&
    JSON.stringify(event.fields?.successor_merge_shas) === JSON.stringify(evidence.successorMerges)
  ));
  if (!matchingHistoryEvent) {
    throw new Error("Composed successor cleanup lacks the exact sealed runtime-history event.");
  }
  assertRemoteTaskBranchExact({
    controlRoot,
    state: diskState,
    label: "Composed successor pre-removal verification",
  });
  if (!allowRemovedRetry) {
    assertComposedSuccessorTaskWorktreeExact({ controlRoot, state: diskState });
  }
};

const prepareRewrittenSuccessorCleanup = ({
  repoRoot,
  commonDir,
  state,
  statePath,
  manifestPath,
  preserveLocalOnly,
}) => {
  const controlRoot = resolveControlRoot(repoRoot, state);
  if (getCurrentBranch(controlRoot) !== "main") {
    throw new Error(`Rewritten successor cleanup must run from canonical main: ${controlRoot}`);
  }
  if (!fs.existsSync(state.worktreePath)) {
    throw new Error(`Rewritten successor cleanup requires the exact original worktree: ${state.worktreePath}`);
  }
  if (getWorkingTreeStatus(controlRoot).trim()) {
    throw new Error("Rewritten successor cleanup requires a clean canonical main worktree.");
  }
  if (getWorkingTreeStatus(state.worktreePath).trim()) {
    throw new Error("Rewritten successor cleanup requires a clean original task worktree.");
  }

  runCommand("git", ["fetch", "origin", "main"], { cwd: controlRoot, stdio: "inherit" });
  const approval = readApprovedIgnoredManifest({
    repoRoot: controlRoot,
    manifestPath,
    type: "ganttbb-rewritten-successor-lineage",
  });
  const proof = proveRewrittenSuccessorLineage({
    repoRoot: controlRoot,
    commonDir,
    state,
    manifest: approval.manifest,
  });
  const mainSha = proof.currentMainSha;
  const includeSmoke = state.previewStatus === "prepared" || Boolean(state.previewFrontendUrl);

  stopPreviewServer(state);
  const originalAcceptanceCommands = runExactAcceptance({
    root: state.worktreePath,
    expectedSha: proof.taskCommitSha,
    includeSmoke,
    label: "Original task",
  });
  const mainAcceptanceCommands = runExactAcceptance({
    root: controlRoot,
    expectedSha: mainSha,
    includeSmoke,
    label: "Canonical main",
  });

  const { inventory } = prepareFinishProfileInventory({
    controlRoot,
    state,
    extraPreservePaths: preserveLocalOnly,
  });
  const artifactDir = path.join(commonDir, "codex-task-pipeline", "artifacts", state.taskId);
  fs.mkdirSync(artifactDir, { recursive: true });
  const inventoryPath = path.join(artifactDir, "rewritten-successor-cleanup-local-only-inventory.json");
  const proofPath = path.join(artifactDir, "rewritten-successor-lineage-proof.json");
  fs.writeFileSync(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`);
  fs.writeFileSync(proofPath, `${JSON.stringify({
    ...proof,
    manifestPath: approval.manifestPath,
    manifestSha256: approval.manifestSha256,
    originalAcceptanceCommands,
    mainAcceptanceCommands,
  }, null, 2)}\n`);

  const recordedAt = toIsoDateTime(new Date());
  state.cleanupRecoveryMode = "rewritten_successor_lineage";
  state.supersessionMode = proof.proofMethod;
  state.supersessionStatus = proof.result;
  state.supersessionVerifiedAt = recordedAt;
  state.supersessionMainSha = mainSha;
  state.successorLineageManifestPath = approval.manifestPath;
  state.successorLineageManifestSha256 = approval.manifestSha256;
  state.successorLineageProofPath = proofPath;
  state.successorLineageProofDigest = proof.proofDigest;
  state.successorLineageTaskIds = proof.successors.map((entry) => entry.taskId);
  state.originalAcceptanceCommands = originalAcceptanceCommands;
  state.successorAcceptanceCommands = mainAcceptanceCommands;
  state.successorAcceptanceStatus = "passed";
  state.localOnlyInventoryStatus = "passed";
  state.localOnlyInventoryPath = inventoryPath;
  state.localOnlyInventoryFingerprint = inventory.fingerprint;
  state.localOnlyBackupRoot = inventory.backupRoot;
  state.pendingCleanupDecision = true;

  const verification = runSuccessorFinishVerification({
    controlRoot,
    commonDir,
    state,
    phase: "preCleanup",
    mainSha,
    verificationMode: proof.proofMethod,
  });
  state.mainVerificationStatus = "passed";
  state.mainVerificationSha = mainSha;
  state.mainVerificationAt = toIsoDateTime(new Date());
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
    eventName: "SUCCESSOR_LINEAGE_SUPERSESSION",
    eventTimestamp: toIsoDateTime(new Date()),
    fields: {
      mode: proof.proofMethod,
      result: proof.result,
      task_commit: proof.taskCommitSha,
      successor_tasks: proof.successors.map((entry) => entry.taskId),
      successor_commits: proof.successors.map((entry) => entry.commitSha),
      main_sha: mainSha,
      proof_digest: proof.proofDigest,
      proof_path: proofPath,
      manifest_sha256: approval.manifestSha256,
      original_acceptance_commands: originalAcceptanceCommands,
      main_acceptance_commands: mainAcceptanceCommands,
      inventory_path: inventoryPath,
      runtime_source_paths: verification.runtimeSourcePaths,
    },
  });
  return {
    controlRoot,
    mainSha,
    inventory,
    verificationMode: proof.proofMethod,
  };
};

const finalizeSuccessorCleanup = ({ commonDir, state, statePath, evidence }) => {
  try {
    if (getHeadSha(evidence.controlRoot) !== evidence.mainSha || getWorkingTreeStatus(evidence.controlRoot).trim()) {
      throw new Error("Canonical main changed before post-cleanup verification.");
    }
    const worktreeStillRegistered = runCommand("git", ["worktree", "list", "--porcelain"], {
      cwd: evidence.controlRoot,
    }).stdout.includes(path.resolve(state.worktreePath));
    const branchStillExists = runCommand("git", ["show-ref", "--verify", `refs/heads/${state.branch}`], {
      cwd: evidence.controlRoot,
      allowFailure: true,
    }).status === 0;
    const { containerPath, isManagedContainer } = resolveTaskWorktreeContainerPath({
      worktreePath: state.worktreePath,
      taskId: state.workspaceId ?? state.taskId,
    });
    if (fs.existsSync(state.worktreePath) || worktreeStillRegistered || branchStillExists || (isManagedContainer && fs.existsSync(containerPath))) {
      throw new Error("Exact worktree, local branch or managed task root remains after cleanup.");
    }
    const backupFailures = verifyPreservedLocalOnlyInventory(evidence.inventory);
    if (backupFailures.length > 0) {
      throw new Error(`Preserved local-only verification failed: ${backupFailures.join("; ")}`);
    }
    runCommand("git", ["fetch", "origin", "main"], { cwd: evidence.controlRoot, stdio: "inherit" });
    const postMainSha = getHeadSha(evidence.controlRoot);
    const postOriginMainSha = runCommand("git", ["rev-parse", "origin/main"], { cwd: evidence.controlRoot }).stdout.trim();
    if (postMainSha !== evidence.mainSha || postOriginMainSha !== evidence.mainSha) {
      throw new Error("Canonical main changed during cleanup; post-cleanup parity proof failed.");
    }
    const verification = runSuccessorFinishVerification({
      controlRoot: evidence.controlRoot,
      commonDir,
      state,
      phase: "postCleanup",
      mainSha: evidence.mainSha,
      verificationMode: evidence.verificationMode,
    });
    assertRemoteTaskBranchExact({
      controlRoot: evidence.controlRoot,
      state,
      label: "Post-cleanup verification",
    });
    const crashRecoverableFinalization = [
      "successor_commit",
      "composed_successor_lineage",
    ].includes(state.cleanupRecoveryMode);
    state.cleanupStatus = crashRecoverableFinalization ? "finalizing" : state.cleanupStatus;
    state.cleanupRemovalStatus = "passed";
    state.localOnlyInventoryStatus = "passed";
    state.postCleanupVerificationStatus = crashRecoverableFinalization ? "finalizing" : state.postCleanupVerificationStatus;
    state.postCleanupVerificationAt = toIsoDateTime(new Date());
    if (crashRecoverableFinalization) {
      saveState(statePath, state);
    }
    appendTaskHistoryEvent({
      repoRoot: evidence.controlRoot,
      taskId: state.taskId,
      title: state.title,
      branch: state.branch,
      worktreePath: state.worktreePath,
      createdAt: state.createdAt,
      baseRef: state.baseRef,
      startedSha: state.startedSha,
      eventName: "POST_CLEANUP_VERIFY",
      eventTimestamp: toIsoDateTime(new Date()),
      fields: {
        status: "passed",
        main_sha: evidence.mainSha,
        runtime_source_paths: verification.runtimeSourcePaths,
        local_only_fingerprint: evidence.inventory.fingerprint,
      },
    });
    state.cleanupStatus = "passed";
    state.postCleanupVerificationStatus = "passed";
    saveState(statePath, state);
  } catch (error) {
    state.cleanupStatus = "failed";
    state.postCleanupVerificationStatus = "failed";
    saveState(statePath, state);
    throw error;
  }
};

const isFailedPostCleanupVerificationRetryCandidate = (state) =>
  (
    state?.cleanupStatus === "failed" &&
    state?.postCleanupVerificationStatus === "failed" &&
    state?.pendingCleanupDecision === false &&
    state?.localOnlyInventoryStatus === "passed"
  ) || (
    state?.cleanupRecoveryMode === "composed_successor_lineage" &&
    state?.cleanupStatus === "removal_in_progress" &&
    state?.cleanupRemovalStatus === "in_progress" &&
    state?.pendingCleanupDecision === false &&
    state?.localOnlyInventoryStatus === "passed"
  ) || (
    ["successor_commit", "composed_successor_lineage"].includes(state?.cleanupRecoveryMode) &&
    state?.cleanupStatus === "finalizing" &&
    state?.cleanupRemovalStatus === "passed" &&
    state?.postCleanupVerificationStatus === "finalizing" &&
    state?.pendingCleanupDecision === false &&
    state?.localOnlyInventoryStatus === "passed"
  );

const prepareFailedPostCleanupVerificationRetry = ({
  repoRoot,
  commonDir,
  state,
  statePath,
  successorCommit,
  composedSuccessors = [],
  preserveLocalOnly,
}) => {
  if (!isFailedPostCleanupVerificationRetryCandidate(state)) {
    throw new Error("Post-cleanup verification retry requires an exact failed or interrupted removal state.");
  }
  if (preserveLocalOnly.length > 0) {
    throw new Error("Post-cleanup verification retry cannot change --preserve-local-only after removal.");
  }

  const controlRoot = resolveControlRoot(repoRoot, state);
  if (getCurrentBranch(controlRoot) !== "main") {
    throw new Error(`Post-cleanup verification retry must run from canonical main: ${controlRoot}`);
  }
  if (getWorkingTreeStatus(controlRoot).trim()) {
    throw new Error("Post-cleanup verification retry requires a clean canonical main worktree.");
  }

  runCommand("git", ["fetch", "origin", "main"], { cwd: controlRoot, stdio: "inherit" });
  const mainSha = getHeadSha(controlRoot);
  const originMainSha = runCommand("git", ["rev-parse", "origin/main"], { cwd: controlRoot }).stdout.trim();
  if (mainSha !== originMainSha) {
    throw new Error("Post-cleanup verification retry requires main == origin/main.");
  }

  const composedRetry = composedSuccessors.length > 0;
  if (composedRetry) {
    if (
      !Array.isArray(state.composedSuccessorMergeShas) ||
      composedSuccessors.length !== state.composedSuccessorMergeShas.length ||
      composedSuccessors.some((value, index) => value !== state.composedSuccessorMergeShas[index])
    ) {
      throw new Error("Post-cleanup verification retry requires the exact recorded ordered --composed-successor list.");
    }
    if (mainSha !== state.composedSuccessorLineageMainSha) {
      throw new Error("Post-cleanup verification retry requires the exact composed-successor sealed main.");
    }
    revalidateComposedSuccessorCleanup({
      controlRoot,
      commonDir,
      state,
      evidence: {
        mainSha,
        successorMerges: composedSuccessors,
        proofDigest: state.composedSuccessorLineageProofDigest,
        artifactPath: state.composedSuccessorLineageProofPath,
        artifactSha256: state.composedSuccessorLineageProofSha256,
        statePath,
        stateSafetyDigest: state.composedSuccessorSafetyStateDigest,
      },
      allowRemovedRetry: true,
    });
  } else {
    const requestedSuccessorSha = runCommand("git", ["rev-parse", `${successorCommit}^{commit}`], {
      cwd: controlRoot,
    }).stdout.trim();
    if (requestedSuccessorSha !== mainSha) {
      throw new Error("Post-cleanup verification retry requires --successor-commit == main == origin/main.");
    }
    if (!state.successorCommitSha) {
      throw new Error("Post-cleanup verification retry requires the recorded successor commit.");
    }
    const recordedSuccessorIsAncestor = runCommand(
      "git",
      ["merge-base", "--is-ancestor", state.successorCommitSha, mainSha],
      { cwd: controlRoot, allowFailure: true },
    ).status === 0;
    if (!recordedSuccessorIsAncestor) {
      throw new Error("Recorded successor is not an ancestor of current canonical main.");
    }
  }

  const interruptedRemoval = state.cleanupStatus === "removal_in_progress";
  if (interruptedRemoval && fs.existsSync(state.worktreePath)) {
    try {
      verifyLocalOnlySnapshotBeforeRemoval({ repoRoot: controlRoot, state, statePath });
      assertComposedSuccessorTaskWorktreeExact({ controlRoot, state });
      removeTaskWorktreeForCleanup({
        controlRoot,
        worktreePath: state.worktreePath,
        allowForce: false,
      });
    } catch (error) {
      state.cleanupStatus = "pending";
      state.cleanupRemovalStatus = "blocked";
      state.pendingCleanupDecision = true;
      state.cleanupRemovalBlockedAt = toIsoDateTime(new Date());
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
        eventName: "CLEANUP_REMOVAL_RECOVERY_BLOCKED",
        eventTimestamp: state.cleanupRemovalBlockedAt,
        fields: {
          status: "blocked",
          reason: error instanceof Error ? error.message : String(error),
        },
      });
      throw error;
    }
  }
  let worktreeStillRegistered = isWorktreeRegistered({ controlRoot, worktreePath: state.worktreePath });
  if (interruptedRemoval && !fs.existsSync(state.worktreePath) && worktreeStillRegistered) {
    runCommand("git", ["worktree", "prune", "--expire", "now"], { cwd: controlRoot, stdio: "inherit" });
    worktreeStillRegistered = isWorktreeRegistered({ controlRoot, worktreePath: state.worktreePath });
  }
  let branchStillExists = runCommand("git", ["show-ref", "--verify", `refs/heads/${state.branch}`], {
    cwd: controlRoot,
    allowFailure: true,
  }).status === 0;
  if (interruptedRemoval && !fs.existsSync(state.worktreePath) && !worktreeStillRegistered && branchStillExists) {
    const localBranchSha = runCommand("git", ["rev-parse", `refs/heads/${state.branch}`], {
      cwd: controlRoot,
    }).stdout.trim();
    if (localBranchSha !== state.commitSha) {
      throw new Error("Interrupted cleanup local task branch no longer matches the sealed task commit.");
    }
    runCommand("git", ["branch", "-D", state.branch], { cwd: controlRoot, stdio: "inherit" });
    branchStillExists = false;
  }
  const { containerPath, isManagedContainer } = resolveTaskWorktreeContainerPath({
    worktreePath: state.worktreePath,
    taskId: state.workspaceId ?? state.taskId,
  });
  if (
    interruptedRemoval &&
    !fs.existsSync(state.worktreePath) &&
    !worktreeStillRegistered &&
    !branchStillExists &&
    isManagedContainer &&
    fs.existsSync(containerPath)
  ) {
    removeTaskWorktreeContainer({ worktreePath: state.worktreePath, taskId: state.workspaceId ?? state.taskId });
  }
  if (
    fs.existsSync(state.worktreePath) ||
    worktreeStillRegistered ||
    branchStillExists ||
    (isManagedContainer && fs.existsSync(containerPath))
  ) {
    throw new Error("Post-cleanup verification retry requires completed exact local removal.");
  }

  const expectedInventoryPath = path.join(
    commonDir,
    "codex-task-pipeline",
    "artifacts",
    state.taskId,
    composedRetry
      ? "composed-successor-cleanup-local-only-inventory.json"
      : "successor-cleanup-local-only-inventory.json",
  );
  if (!state.localOnlyInventoryPath || path.resolve(state.localOnlyInventoryPath) !== path.resolve(expectedInventoryPath)) {
    throw new Error("Post-cleanup verification retry requires the exact sealed inventory path.");
  }
  if (!fs.existsSync(expectedInventoryPath)) {
    throw new Error(`Post-cleanup verification inventory is missing: ${expectedInventoryPath}`);
  }
  const inventory = JSON.parse(fs.readFileSync(expectedInventoryPath, "utf8"));
  if (
    inventory.status !== "passed" ||
    inventory.taskId !== state.taskId ||
    path.resolve(inventory.worktreePath) !== path.resolve(state.worktreePath) ||
    inventory.fingerprint !== state.localOnlyInventoryFingerprint
  ) {
    throw new Error("Post-cleanup verification inventory does not match the failed task state.");
  }
  const backupFailures = verifyPreservedLocalOnlyInventory(inventory);
  if (backupFailures.length > 0) {
    throw new Error(`Preserved local-only verification failed: ${backupFailures.join("; ")}`);
  }

  const remoteBranch = runCommand(
    "git",
    ["ls-remote", "--heads", "origin", `refs/heads/${state.branch}`],
    { cwd: controlRoot },
  ).stdout.trim();
  const remoteBranchSha = remoteBranch.split(/\s+/)[0] ?? "";
  if (remoteBranchSha !== state.commitSha) {
    throw new Error("Post-cleanup verification retry requires the preserved exact remote task branch.");
  }

  const retriedAt = toIsoDateTime(new Date());
  if (interruptedRemoval) {
    state.cleanupRemovalStatus = "passed";
    state.cleanupRemovalRecoveredAt = retriedAt;
    appendTaskHistoryEvent({
      repoRoot: controlRoot,
      taskId: state.taskId,
      title: state.title,
      branch: state.branch,
      worktreePath: state.worktreePath,
      createdAt: state.createdAt,
      baseRef: state.baseRef,
      startedSha: state.startedSha,
      eventName: "CLEANUP_REMOVAL_RECOVER",
      eventTimestamp: retriedAt,
      fields: {
        status: "passed",
        main_sha: mainSha,
        remote_branch_sha: remoteBranchSha,
      },
    });
  }
  state.postCleanupVerificationRetryAt = retriedAt;
  state.postCleanupVerificationRetryMainSha = mainSha;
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
    eventName: "POST_CLEANUP_VERIFY_RETRY",
    eventTimestamp: retriedAt,
    fields: {
      previous_successor_commit: composedRetry ? null : state.successorCommitSha,
      composed_successor_merges: composedRetry ? composedSuccessors : [],
      main_sha: mainSha,
      local_only_fingerprint: inventory.fingerprint,
      remote_branch_sha: remoteBranchSha,
    },
  });
  return {
    controlRoot,
    mainSha,
    inventory,
    verificationMode: composedRetry
      ? state.composedSuccessorVerificationMode
      : state.equivalenceMode ?? state.supersessionMode ?? "explicit_successor_ancestry_and_acceptance",
  };
};

const readFinishProfile = (repoRoot) => {
  const profilePath = path.join(repoRoot, ".memory-bank", "finish-profile.json");
  if (!fs.existsSync(profilePath)) {
    throw new Error(`Finish profile is missing: ${profilePath}`);
  }
  const profile = JSON.parse(fs.readFileSync(profilePath, "utf8"));
  if (!Array.isArray(profile.localOnlyPaths)) {
    throw new Error("Finish profile must declare localOnlyPaths.");
  }
  const declaredPreservePaths = profile.localOnlyPaths.map((entry, index) => {
    if (!entry || typeof entry.path !== "string") {
      throw new Error(`Finish profile localOnlyPaths[${index}] must declare path.`);
    }
    return entry.path;
  });
  const disposableDeclarations = validateDisposableLocalOnlyDeclarations(
    profile.disposableLocalOnlyPaths ?? [],
    declaredPreservePaths,
  );
  return {
    profile,
    profilePath,
    profileSha256: sha256Json(profile),
    disposableDeclarations,
  };
};

const prepareFinishProfileInventory = ({ controlRoot, state, extraPreservePaths = [], preview = false }) => {
  const profileEvidence = readFinishProfile(controlRoot);
  const profilePreservePaths = profileEvidence.profile.localOnlyPaths
    .filter((entry) => entry.required || fs.existsSync(path.join(state.worktreePath, entry.path)))
    .map((entry) => entry.path);
  const preservePaths = [...new Set([...profilePreservePaths, ...extraPreservePaths])].sort();
  const inventory = prepareLocalOnlyInventory({
    taskId: state.taskId,
    worktreePath: state.worktreePath,
    mainWorktreePath: controlRoot,
    preservePaths,
    preview,
    disposableDeclarations: profileEvidence.disposableDeclarations,
    disposablePolicySource: {
      path: path.relative(controlRoot, profileEvidence.profilePath).replaceAll("\\", "/"),
      sha256: profileEvidence.profileSha256,
    },
  });
  return { ...profileEvidence, inventory, preservePaths };
};

const prepareStandardCleanup = ({ repoRoot, commonDir, state, statePath, fetchRemote = true }) => {
  const controlRoot = resolveControlRoot(repoRoot, state);
  if (getCurrentBranch(controlRoot) !== "main") {
    throw new Error(`Cleanup must use canonical main worktree: ${controlRoot}`);
  }
  if (!state.commitSha || state.mainPublishStatus !== "done" || !state.pendingCleanupDecision) {
    throw new Error("Cleanup requires a published task with pending owner decision.");
  }
  if (!fs.existsSync(state.worktreePath)) {
    throw new Error(`Cleanup requires the exact task worktree: ${state.worktreePath}`);
  }
  ensureWorkingTreeClean({ repoRoot: controlRoot, contextLabel: "Cleanup blocked by dirty canonical main." });
  ensureWorkingTreeClean({ repoRoot: state.worktreePath, contextLabel: "Cleanup blocked by dirty task worktree." });
  if (getHeadSha(state.worktreePath) !== state.commitSha || getCurrentBranch(state.worktreePath) !== state.branch) {
    throw new Error("Cleanup task worktree does not match recorded branch and commitSha.");
  }
  if (fetchRemote) runCommand("git", ["fetch", "origin", "main"], { cwd: controlRoot, stdio: "inherit" });
  const mainSha = getHeadSha(controlRoot);
  const originMainSha = runCommand("git", ["rev-parse", "origin/main"], { cwd: controlRoot }).stdout.trim();
  if (mainSha !== originMainSha) {
    throw new Error("Cleanup requires proven local main == origin/main.");
  }
  const directComparison = compareDirectTaskBlobs({
    repoRoot: controlRoot,
    state,
    currentMainCommitish: mainSha,
  });
  let verificationMode = "standard_finish_profile_cleanup";
  if (directComparison.mismatchedPaths.length > 0) {
    validateSealedComposedProof({
      repoRoot: controlRoot,
      commonDir,
      state,
      currentMainCommitish: mainSha,
    });
    verificationMode = "historical_composed_clean_merge";
  }

  const { inventory, preservePaths, profilePath } = prepareFinishProfileInventory({
    controlRoot,
    state,
  });
  const artifactDir = path.join(commonDir, "codex-task-pipeline", "artifacts", state.taskId);
  fs.mkdirSync(artifactDir, { recursive: true });
  const inventoryPath = path.join(artifactDir, "standard-cleanup-local-only-inventory.json");
  fs.writeFileSync(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`, "utf8");
  const verification = runSuccessorFinishVerification({
    controlRoot,
    commonDir,
    state,
    phase: "preCleanup",
    mainSha,
    verificationMode,
  });
  state.cleanupStatus = "prepared";
  state.cleanupRemovalStatus = "pending";
  state.localOnlyInventoryStatus = "passed";
  state.localOnlyInventoryFingerprint = inventory.fingerprint;
  state.localOnlyInventoryPath = inventoryPath;
  state.finishProfilePath = profilePath;
  state.preCleanupVerificationStatus = "passed";
  state.preCleanupVerificationAt = toIsoDateTime(new Date());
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
    eventName: "PRE_CLEANUP_VERIFY",
    eventTimestamp: toIsoDateTime(new Date()),
    fields: {
      status: "passed",
      main_sha: mainSha,
      local_only_fingerprint: inventory.fingerprint,
      preserved_paths: preservePaths,
      runtime_source_paths: verification.runtimeSourcePaths,
    },
  });
  return { controlRoot, mainSha, inventory, verificationMode, fetchRemote };
};

const finalizeStandardCleanup = ({ commonDir, state, statePath, evidence }) => {
  try {
    if (fs.existsSync(state.worktreePath)) {
      throw new Error(`Task worktree path still exists after cleanup: ${state.worktreePath}`);
    }
    if (isWorktreeRegistered({ controlRoot: evidence.controlRoot, worktreePath: state.worktreePath })) {
      throw new Error("Task worktree remains registered after cleanup.");
    }
    const branchExists = runCommand("git", ["show-ref", "--verify", "--quiet", `refs/heads/${state.branch}`], {
      cwd: evidence.controlRoot,
      allowFailure: true,
    });
    if (branchExists.status === 0) {
      throw new Error(`Local task branch still exists after cleanup: ${state.branch}`);
    }
    const { containerPath, isManagedContainer } = resolveTaskWorktreeContainerPath({
      worktreePath: state.worktreePath,
      taskId: state.workspaceId ?? state.taskId,
    });
    if (isManagedContainer && fs.existsSync(containerPath)) {
      throw new Error(`Managed task container still exists after cleanup: ${containerPath}`);
    }
    const backupFailures = verifyPreservedLocalOnlyInventory(evidence.inventory);
    if (backupFailures.length > 0) {
      throw new Error(`Preserved local-only verification failed: ${backupFailures.join("; ")}`);
    }
    if (evidence.fetchRemote !== false) runCommand("git", ["fetch", "origin", "main"], { cwd: evidence.controlRoot, stdio: "inherit" });
    const postMainSha = getHeadSha(evidence.controlRoot);
    const postOriginMainSha = runCommand("git", ["rev-parse", "origin/main"], { cwd: evidence.controlRoot }).stdout.trim();
    if (postMainSha !== evidence.mainSha || postOriginMainSha !== evidence.mainSha) {
      throw new Error("Canonical main changed during cleanup; post-cleanup parity proof failed.");
    }
    const verification = runSuccessorFinishVerification({
      controlRoot: evidence.controlRoot,
      commonDir,
      state,
      phase: "postCleanup",
      mainSha: evidence.mainSha,
      verificationMode: evidence.verificationMode,
    });
    if (evidence.postVerificationGuard) evidence.postVerificationGuard();
    state.cleanupStatus = "passed";
    state.cleanupRemovalStatus = "passed";
    state.postCleanupVerificationStatus = "passed";
    state.postCleanupVerificationAt = toIsoDateTime(new Date());
    saveState(statePath, state);
    appendTaskHistoryEvent({
      repoRoot: evidence.controlRoot,
      taskId: state.taskId,
      title: state.title,
      branch: state.branch,
      worktreePath: state.worktreePath,
      createdAt: state.createdAt,
      baseRef: state.baseRef,
      startedSha: state.startedSha,
      eventName: "POST_CLEANUP_VERIFY",
      eventTimestamp: toIsoDateTime(new Date()),
      fields: {
        status: "passed",
        main_sha: evidence.mainSha,
        local_only_fingerprint: evidence.inventory.fingerprint,
        runtime_source_paths: verification.runtimeSourcePaths,
      },
    });
  } catch (error) {
    state.cleanupStatus = "failed";
    state.postCleanupVerificationStatus = "failed";
    saveState(statePath, state);
    throw error;
  }
};

const reopenKeptCleanupDecision = ({ repoRoot, state, statePath }) => {
  if (state.cleanupStatus !== "kept" || state.pendingCleanupDecision) {
    return false;
  }

  const reopenedAt = toIsoDateTime(new Date());
  state.cleanupStatus = "pending";
  state.pendingCleanupDecision = true;
  state.cleanupReopenedAt = reopenedAt;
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
    eventName: "CLEANUP_REOPEN",
    eventTimestamp: reopenedAt,
    fields: {
      previous_cleanup_status: "kept",
      cleanup_status: "pending",
      source: "explicit_owner_cleanup",
    },
  });
  return true;
};

const buildCleanupLifecycleSnapshot = (state) => ({
  taskId: state.taskId ?? null,
  branch: state.branch ?? null,
  worktreePath: state.worktreePath ?? null,
  commitSha: state.commitSha ?? null,
  mainPublishStatus: state.mainPublishStatus ?? null,
  mainPublishCommitSha: state.mainPublishCommitSha ?? null,
  pendingCleanupDecision: state.pendingCleanupDecision ?? null,
  cleanupStatus: state.cleanupStatus ?? null,
  cleanupRemovalStatus: state.cleanupRemovalStatus ?? null,
  cleanupRecoveryMode: state.cleanupRecoveryMode ?? null,
  postCleanupVerificationStatus: state.postCleanupVerificationStatus ?? null,
  localOnlyInventoryStatus: state.localOnlyInventoryStatus ?? null,
  localOnlyInventoryPath: state.localOnlyInventoryPath ?? null,
  localOnlyInventoryFingerprint: state.localOnlyInventoryFingerprint ?? null,
  successorCommitSha: state.successorCommitSha ?? null,
  composedSuccessorLineageStatus: state.composedSuccessorLineageStatus ?? null,
  composedSuccessorLineageProofDigest: state.composedSuccessorLineageProofDigest ?? null,
  composedSuccessorLineageProofSha256: state.composedSuccessorLineageProofSha256 ?? null,
  composedSuccessorLineageMainSha: state.composedSuccessorLineageMainSha ?? null,
  composedSuccessorMergeShas: state.composedSuccessorMergeShas ?? null,
  composedSuccessorSafetyStateDigest: state.composedSuccessorSafetyStateDigest ?? null,
});

const refreshCleanupStateAfterLock = ({ state, statePath, expectedLifecycleDigest }) => {
  const diskState = loadState(statePath);
  if (!diskState || sha256Json(buildCleanupLifecycleSnapshot(diskState)) !== expectedLifecycleDigest) {
    throw new Error("Task cleanup lifecycle changed while waiting for the pipeline lock; rerun the exact command.");
  }
  for (const key of Object.keys(state)) {
    delete state[key];
  }
  Object.assign(state, diskState);
  ensureStateDefaults(state);
  return state;
};

const runCleanupOnly = ({ repoRoot, commonDir, state, statePath, args }) => {
  const controlRoot = resolveControlRoot(repoRoot, state);
  if (!args.taskId || args.taskId !== state.taskId) {
    throw new Error("task:cleanup requires the exact --task-id.");
  }
  if (fs.realpathSync(repoRoot) !== fs.realpathSync(controlRoot)) {
    throw new Error(`task:cleanup must be invoked from canonical main: ${controlRoot}`);
  }
  if (getCurrentBranch(controlRoot) !== "main") {
    throw new Error(`task:cleanup must run from canonical main: ${controlRoot}`);
  }
  if (!state.commitSha || state.mainPublishStatus !== "done") {
    throw new Error("task:cleanup requires an already published task.");
  }
  const failedPostCleanupRetry = isFailedPostCleanupVerificationRetryCandidate(state);
  if (!state.pendingCleanupDecision && state.cleanupStatus !== "kept" && !failedPostCleanupRetry) {
    throw new Error(
      `task:cleanup cannot resume cleanupStatus=${state.cleanupStatus ?? "missing"}; expected pending or kept.`,
    );
  }
  if (!args.cleanup) {
    const route = readFinishProfile(controlRoot).profile.processCleanup;
    if (route?.version === 1 && JSON.stringify(route.command) === JSON.stringify(["node", "scripts/worktree-process-cleanup.mjs"])) {
      const result = runCommand(process.execPath, [path.join(controlRoot, route.command[1]),
        "--source-worktree", state.worktreePath, "--preflight-json"], { cwd: controlRoot, allowFailure: true });
      const packet = parseLastJsonObject(result.stdout);
      if (!packet) throw new Error("Native cleanup readiness returned no structured result.");
      console.log(JSON.stringify(packet));
    } else {
      console.log(JSON.stringify({ schemaVersion: 1, disposition: "blocked", deleteEligible: false,
        repository: { status: "blocked" }, blockers: [{ code: "process_cleanup_capability_missing",
          reason: "Cleanup readiness is NOT VERIFIED: publish the GanttBB processCleanup adapter before offering deletion." }] }));
    }
    return;
  }
  if (args.cleanup === "yes" && !args.successorCommit && args.composedSuccessors.length === 0 &&
      readFinishProfile(controlRoot).profile.processCleanup) {
    throw new Error("Configured processCleanup requires external runner preview/confirm/status before ordinary cleanup.");
  }
  const expectedLifecycleDigest = sha256Json(buildCleanupLifecycleSnapshot(state));
  if (failedPostCleanupRetry) {
    const retryModeCount = [Boolean(args.successorCommit), args.composedSuccessors.length > 0].filter(Boolean).length;
    const sealedRecoveryMode = state.cleanupRecoveryMode ?? (
      state.composedSuccessorLineageStatus === "passed"
        ? "composed_successor_lineage"
        : state.successorCommitSha
          ? "successor_commit"
          : null
    );
    const requestedRecoveryMode = args.composedSuccessors.length > 0
      ? "composed_successor_lineage"
      : args.successorCommit
        ? "successor_commit"
        : null;
    if (
      args.cleanup !== "yes" ||
      retryModeCount !== 1 ||
      !sealedRecoveryMode ||
      requestedRecoveryMode !== sealedRecoveryMode
    ) {
      throw new Error(
        "Failed post-cleanup verification retry requires --cleanup 1 and the exact sealed recovery mode.",
      );
    }
    withComposedSuccessorCleanupBoundary({ commonDir, state }, () => {
      refreshCleanupStateAfterLock({ state, statePath, expectedLifecycleDigest });
      if (!isFailedPostCleanupVerificationRetryCandidate(state)) {
        throw new Error("Post-cleanup retry lifecycle changed while waiting for the pipeline lock.");
      }
      const retryEvidence = prepareFailedPostCleanupVerificationRetry({
        repoRoot,
        commonDir,
        state,
        statePath,
        successorCommit: args.successorCommit,
        composedSuccessors: args.composedSuccessors,
        preserveLocalOnly: args.preserveLocalOnly,
      });
      finalizeSuccessorCleanup({ commonDir, state, statePath, evidence: retryEvidence });
    });
    console.log("[worktree-finish-core] POST_CLEANUP_VERIFY retry completed.");
    return;
  }
  if (args.cleanup === "no" && state.cleanupStatus === "kept") {
    console.log(`[worktree-finish-core] Task ${state.taskId} is already kept.`);
    return;
  }
  const cleanupAndFinalize = () => {
    refreshCleanupStateAfterLock({ state, statePath, expectedLifecycleDigest });
    if (!state.pendingCleanupDecision && state.cleanupStatus !== "kept") {
      throw new Error("Task cleanup decision changed while waiting for the pipeline lock; rerun the exact command.");
    }
    if (args.cleanup === "yes") {
      reopenKeptCleanupDecision({ repoRoot: controlRoot, state, statePath });
    }
    const composedSuccessorEvidence = args.composedSuccessors.length > 0
      ? prepareComposedSuccessorCleanup({
          repoRoot,
          commonDir,
          state,
          statePath,
          successorMerges: args.composedSuccessors,
          preserveLocalOnly: args.preserveLocalOnly,
        })
      : null;
    const successorEvidence = !composedSuccessorEvidence && args.successorCommit
      ? prepareSuccessorCleanup({
          repoRoot,
          commonDir,
          state,
          statePath,
          successorCommit: args.successorCommit,
          preserveLocalOnly: args.preserveLocalOnly,
        })
      : null;
    const standardCleanupEvidence = !composedSuccessorEvidence && !successorEvidence && args.cleanup === "yes"
      ? prepareStandardCleanup({ repoRoot, commonDir, state, statePath })
      : null;
    const lineageEvidence = composedSuccessorEvidence ?? successorEvidence;
    performCleanup({
      repoRoot,
      state,
      statePath,
      cleanupDecision: args.cleanup,
      preRemovalGuard: composedSuccessorEvidence
        ? () => revalidateComposedSuccessorCleanup({
            controlRoot,
            commonDir,
            state,
            evidence: composedSuccessorEvidence,
          })
        : null,
    });
    if (lineageEvidence && args.cleanup === "yes") {
      finalizeSuccessorCleanup({ commonDir, state, statePath, evidence: lineageEvidence });
    }
    if (standardCleanupEvidence) {
      finalizeStandardCleanup({ commonDir, state, statePath, evidence: standardCleanupEvidence });
    }
  };
  withComposedSuccessorCleanupBoundary({ commonDir, state }, cleanupAndFinalize);
  console.log("[worktree-finish-core] CLEANUP completed.");
};

const getWorkingTreeStatus = (repoRoot) => {
  return runCommand("git", ["status", "--porcelain"], { cwd: repoRoot }).stdout;
};

const normalizeLegacyTaskHistoryDirtyState = ({ repoRoot, commonDir, blockingMessagePrefix }) => {
  const changedFiles = parseChangedFilesFromPorcelain(getWorkingTreeStatus(repoRoot));
  const blockingFiles = changedFiles.filter((filePath) => filePath !== TASK_HISTORY_PATH);
  if (blockingFiles.length > 0) {
    throw new Error(
      `${blockingMessagePrefix} Блокирующие изменения: ${blockingFiles.join(", ")}.`,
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
    `[worktree-finish-core] Обнаружен legacy dirty ${TASK_HISTORY_PATH}; ` +
    `локальная копия сохранена в ${archivePath}, рабочее дерево очищено.`,
  );
};

const pullMainWithTaskHistoryNormalization = ({ repoRoot, commonDir, blockingMessagePrefix }) => {
  normalizeLegacyTaskHistoryDirtyState({
    repoRoot,
    commonDir,
    blockingMessagePrefix,
  });
  runCommand("git", ["pull", "--ff-only", "origin", "main"], { cwd: repoRoot, stdio: "inherit" });
};

const parseMergeTreeNameOnlyOutput = (stdout) => {
  const lines = String(stdout ?? "")
    .replaceAll("\0", "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return {
      treeSha: null,
      filePaths: [],
    };
  }

  const [firstLine, ...rest] = lines;
  if (/^[0-9a-f]{40}$/i.test(firstLine)) {
    return {
      treeSha: firstLine,
      filePaths: rest,
    };
  }

  return {
    treeSha: null,
    filePaths: lines,
  };
};

const forecastMergeConflicts = ({ repoRoot, targetRef, sourceRef }) => {
  const mergeTree = runCommand(
    "git",
    ["merge-tree", "--write-tree", "--name-only", "--no-messages", targetRef, sourceRef],
    { cwd: repoRoot, allowFailure: true },
  );
  const parsed = parseMergeTreeNameOnlyOutput(mergeTree.stdout);

  if (mergeTree.status === 0) {
    return {
      hasConflicts: false,
      treeSha: parsed.treeSha,
      conflictFiles: [],
      autoResolvableConflictFiles: [],
      blockingConflictFiles: [],
    };
  }

  if (mergeTree.status === 1 && parsed.filePaths.length > 0) {
    const {
      autoResolvableFiles: autoResolvableConflictFiles,
      blockingFiles: blockingConflictFiles,
    } = splitAutoResolvableConflictFilesForRefs({
      repoRoot,
      targetRef,
      sourceRef,
      filePaths: parsed.filePaths,
    });

    return {
      hasConflicts: true,
      treeSha: parsed.treeSha,
      conflictFiles: parsed.filePaths,
      autoResolvableConflictFiles,
      blockingConflictFiles,
    };
  }

  const stderr = mergeTree.stderr?.trim();
  throw new Error(
    `Не удалось выполнить merge preflight ${targetRef} <- ${sourceRef}: ${stderr || `exit ${String(mergeTree.status)}`}.`,
  );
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
  if (!Object.hasOwn(next, "qaLastPassSnapshotDigest")) {
    next.qaLastPassSnapshotDigest = null;
  }
  if (!Array.isArray(next.publishedContinuations)) {
    next.publishedContinuations = [];
  }
  if (!Object.hasOwn(next, "conflictResolutionStatus")) {
    next.conflictResolutionStatus = null;
  }
  if (!Object.hasOwn(next, "conflictResolutionMainSha")) {
    next.conflictResolutionMainSha = null;
  }
  if (!Object.hasOwn(next, "conflictResolutionOriginalTaskSha")) {
    next.conflictResolutionOriginalTaskSha = null;
  }
  if (!Object.hasOwn(next, "conflictResolutionHeadSha")) {
    next.conflictResolutionHeadSha = null;
  }
  if (!Array.isArray(next.conflictResolutionFiles)) {
    next.conflictResolutionFiles = [];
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
  if (!Object.hasOwn(next, "qaFailureClass")) {
    next.qaFailureClass = null;
  }
  if (!Object.hasOwn(next, "qaFailureFingerprint")) {
    next.qaFailureFingerprint = null;
  }
  if (!Object.hasOwn(next, "qaFailureScopeRelation")) {
    next.qaFailureScopeRelation = null;
  }
  if (!Object.hasOwn(next, "qaFailureRecommendedAction")) {
    next.qaFailureRecommendedAction = null;
  }
  if (!Object.hasOwn(next, "qaFailureBaselineId")) {
    next.qaFailureBaselineId = null;
  }
  if (!Object.hasOwn(next, "qaFailureDetectedAt")) {
    next.qaFailureDetectedAt = null;
  }
  if (!Object.hasOwn(next, "qaFailureFirstStage")) {
    next.qaFailureFirstStage = null;
  }
  ensureOperationalDocsStateDefaults(next);
  ensurePreviewDefaults(next);
  ensureTrizDefaults(next);
  return next;
};

const getChangedFiles = (repoRoot) => {
  const status = runCommand("git", ["status", "--porcelain"], { cwd: repoRoot }).stdout;
  return parseChangedFilesFromPorcelain(status);
};

const getTrackedChangedFiles = (repoRoot) => {
  const status = runCommand(
    "git",
    ["status", "--porcelain", "--untracked-files=no"],
    { cwd: repoRoot },
  ).stdout;
  return parseChangedFilesFromPorcelain(status);
};

const isGeneratedDependencyArtifactPath = (filePath) => {
  const normalized = String(filePath ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  return GENERATED_DEPENDENCY_ARTIFACT_DIRS.some(
    (artifactDir) => normalized === artifactDir || normalized.startsWith(`${artifactDir}/`),
  );
};

const isGeneratedDependencyRemovalAllowed = () =>
  /^(1|true|yes)$/i.test(String(process.env[ALLOW_GENERATED_DEPENDENCY_REMOVAL_ENV] ?? ""));

const parseNameStatusOutput = (output) =>
  String(output ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const [status, ...paths] = line.split("\t");
      return {
        status,
        filePath: paths[paths.length - 1] ?? "",
      };
    });

const getGeneratedDependencyDiffEntries = (repoRoot, diffArgs = []) => {
  const output = runCommand(
    "git",
    ["diff", "--name-status", ...diffArgs, "--", ...GENERATED_DEPENDENCY_ARTIFACT_DIRS],
    { cwd: repoRoot },
  ).stdout;
  return parseNameStatusOutput(output);
};

const shouldPreserveStagedGeneratedDependencyRemoval = (repoRoot, generatedChanges) => {
  if (!isGeneratedDependencyRemovalAllowed() || generatedChanges.length === 0) {
    return false;
  }

  const stagedEntries = getGeneratedDependencyDiffEntries(repoRoot, ["--cached"]);
  const unstagedEntries = getGeneratedDependencyDiffEntries(repoRoot);
  if (unstagedEntries.length > 0 || stagedEntries.length !== generatedChanges.length) {
    return false;
  }

  return stagedEntries.every(
    (entry) => entry.status === "D" && isGeneratedDependencyArtifactPath(entry.filePath),
  );
};

const restoreGeneratedDependencyArtifacts = (repoRoot) => {
  const generatedChanges = getTrackedChangedFiles(repoRoot).filter(isGeneratedDependencyArtifactPath);
  if (generatedChanges.length === 0) {
    return [];
  }

  if (shouldPreserveStagedGeneratedDependencyRemoval(repoRoot, generatedChanges)) {
    console.warn(
      `[worktree-finish-core] preserving owner-approved staged generated dependency removal: ${generatedChanges.join(", ")}`,
    );
    return generatedChanges;
  }

  runCommand(
    "git",
    ["restore", "--worktree", "--staged", "--", ...GENERATED_DEPENDENCY_ARTIFACT_DIRS],
    { cwd: repoRoot, stdio: "inherit" },
  );

  const remainingChanges = getTrackedChangedFiles(repoRoot).filter(isGeneratedDependencyArtifactPath);
  if (remainingChanges.length > 0) {
    throw new Error(
      `Не удалось восстановить generated dependency artifacts перед commit: ${remainingChanges.join(", ")}.`,
    );
  }

  console.warn(
    `[worktree-finish-core] restored generated dependency artifacts before commit: ${generatedChanges.join(", ")}`,
  );
  return generatedChanges;
};

const ensureWorkingTreeClean = ({ repoRoot, contextLabel }) => {
  const changedFiles = getChangedFiles(repoRoot);
  if (changedFiles.length > 0) {
    throw new Error(
      `${contextLabel} Рабочее дерево осталось грязным: ${changedFiles.join(", ")}.`,
    );
  }
};

const qaResultLabel = (status) => (status === "pass" ? "билд прошел" : "билд не прошел");

const normalizePathForScopeMatch = (value) => String(value ?? "").replace(/\\/g, "/");

const globToRegExp = (pattern) => {
  const escaped = normalizePathForScopeMatch(pattern)
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, ":::DOUBLE_WILDCARD:::")
    .replace(/\*/g, "[^/]*")
    .replace(/:::DOUBLE_WILDCARD:::/g, ".*");
  return new RegExp(`^${escaped}$`);
};

const splitTableRow = (line) => {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
};

const parseBaselineRegistry = (content) => {
  const lines = String(content ?? "").split(/\r?\n/);
  const tableStart = lines.findIndex((line) => line.trim().startsWith("| ID |"));
  if (tableStart < 0 || tableStart + 2 >= lines.length) {
    return [];
  }

  const headers = splitTableRow(lines[tableStart]).map((header) => header.toLowerCase());
  const entries = [];
  for (let index = tableStart + 2; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line.startsWith("|")) {
      break;
    }
    const cells = splitTableRow(line);
    if (cells.length !== headers.length) {
      continue;
    }
    const entry = {};
    headers.forEach((header, cellIndex) => {
      entry[header] = cells[cellIndex] ?? "";
    });
    if (entry.id) {
      entries.push(entry);
    }
  }
  return entries;
};

const loadQaBaselineRegistry = (repoRoot) => {
  const baselinePath = path.join(repoRoot, QA_BASELINE_REGISTRY_PATH);
  if (!fs.existsSync(baselinePath)) {
    return [];
  }
  return parseBaselineRegistry(fs.readFileSync(baselinePath, "utf8"));
};

const findBaselineEntryForSummary = ({ repoRoot, qaSummary }) => {
  const combinedText = [
    qaSummary?.firstFailedStageTitle,
    qaSummary?.firstFailedStageOutputExcerpt,
    ...(Array.isArray(qaSummary?.failureAudit) ? qaSummary.failureAudit : []),
  ]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
  if (!combinedText) {
    return null;
  }

  const registry = loadQaBaselineRegistry(repoRoot);
  return registry.find((entry) => {
    const matchPattern = String(entry["match pattern"] ?? "").trim().toLowerCase();
    return matchPattern.length > 0 && combinedText.includes(matchPattern);
  }) ?? null;
};

const determineScopeRelation = ({ changedFiles, scope }) => {
  const patterns = String(scope ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  if (patterns.length === 0) {
    return "unknown";
  }

  const matchers = patterns.map((pattern) => globToRegExp(pattern));
  const overlap = changedFiles.some((filePath) => {
    const normalized = normalizePathForScopeMatch(filePath);
    return matchers.some((matcher) => matcher.test(normalized));
  });
  return overlap ? "overlaps_changed_scope" : "outside_changed_scope";
};

const clearQaFailureState = (state) => {
  state.qaFailureClass = null;
  state.qaFailureFingerprint = null;
  state.qaFailureScopeRelation = null;
  state.qaFailureRecommendedAction = null;
  state.qaFailureBaselineId = null;
  state.qaFailureDetectedAt = null;
  state.qaFailureFirstStage = null;
};

const applyQaFailureState = ({ state, classification, timestamp }) => {
  state.qaFailureClass = classification.failureClass;
  state.qaFailureFingerprint = classification.failureFingerprint;
  state.qaFailureScopeRelation = classification.scopeRelation;
  state.qaFailureRecommendedAction = classification.recommendedNextStep;
  state.qaFailureBaselineId = classification.baselineEntryId;
  state.qaFailureDetectedAt = timestamp;
  state.qaFailureFirstStage = classification.firstFailedStage;
};

const classifyQaFailure = ({ repoRoot, qaSummary, changedFiles }) => {
  const firstFailedStage = qaSummary?.firstFailedStage ?? "unknown";
  const failureText = [
    qaSummary?.firstFailedStageOutputExcerpt,
    ...(Array.isArray(qaSummary?.failureAudit) ? qaSummary.failureAudit : []),
  ]
    .filter(Boolean)
    .join("\n");
  const failureDigest = qaSummary?.firstFailedStageOutputDigest ?? null;
  const matchedBaseline = findBaselineEntryForSummary({ repoRoot, qaSummary });

  if (matchedBaseline) {
    const baselineId = String(matchedBaseline.id ?? "").trim() || null;
    const failureFingerprint = String(matchedBaseline.fingerprint ?? "").trim()
      || failureDigest
      || `baseline:${firstFailedStage}`;
    return {
      failureClass: QA_FAILURE_CLASS.BASELINE_DEBT,
      retryStrategy: "single_stop",
      firstFailedStage,
      failureFingerprint,
      scopeRelation: determineScopeRelation({
        changedFiles,
        scope: matchedBaseline.scope,
      }),
      recommendedNextStep: String(matchedBaseline["recommended action"] ?? "").trim()
        || "Устранить baseline debt системно и только потом повторять finish.",
      baselineEntryId: baselineId,
      baselineArea: String(matchedBaseline.area ?? "").trim() || null,
      resumeCommand: "npm run task:finish:core",
    };
  }

  if (RETRYABLE_FLAKE_PATTERNS.some((pattern) => pattern.test(failureText))) {
    return {
      failureClass: QA_FAILURE_CLASS.RETRYABLE_FLAKE,
      retryStrategy: "chunked_retry",
      firstFailedStage,
      failureFingerprint: failureDigest || `flake:${firstFailedStage}`,
      scopeRelation: "unknown",
      recommendedNextStep: "Повторить QA-чанк; если паттерн повторяется, устранять flake/окружение перед новым finish.",
      baselineEntryId: null,
      baselineArea: null,
      resumeCommand: "npm run task:finish:core -- --decision retry",
    };
  }

  if (INFRA_BLOCKER_PATTERNS.some((pattern) => pattern.test(failureText))) {
    return {
      failureClass: QA_FAILURE_CLASS.INFRA_BLOCKER,
      retryStrategy: "single_stop",
      firstFailedStage,
      failureFingerprint: failureDigest || `infra:${firstFailedStage}`,
      scopeRelation: "unknown",
      recommendedNextStep: "Исправить инфраструктурный блокер/окружение и только потом повторять finish.",
      baselineEntryId: null,
      baselineArea: null,
      resumeCommand: "npm run task:finish:core",
    };
  }

  return {
    failureClass: QA_FAILURE_CLASS.TASK_REGRESSION,
    retryStrategy: "single_stop",
    firstFailedStage,
    failureFingerprint: failureDigest || `task:${firstFailedStage}`,
    scopeRelation: "overlaps_changed_scope",
    recommendedNextStep: "Исправить регрессию в текущем diff и повторить task QA перед finish.",
    baselineEntryId: null,
    baselineArea: null,
    resumeCommand: "npm run task:finish:core",
  };
};

const determineQaAttemptBudget = (classification, maxAttempts) => {
  if (classification?.retryStrategy === "chunked_retry") {
    return Math.max(maxAttempts, 3);
  }
  return 1;
};

const shouldRunTaskQaPhase = (state) => !state.commitSha;

/** @param {{state: Record<string, unknown>; headSha: string; snapshotDigest: string; inputsDigest?: string | null}} input */
const canReuseQaCheckpoint = ({ state, headSha, snapshotDigest, inputsDigest }) => Boolean(
  state.qaFinalStatus === "pass"
  && inputsDigest
  && state.qaLastPassInputsDigest === inputsDigest
  && state.qaLastPassSha
  && state.qaLastPassSha === headSha
  && state.qaLastPassSnapshotDigest
  && state.qaLastPassSnapshotDigest === snapshotDigest,
);

const printQaFailureReport = ({ classification, qaSummary }) => {
  console.log("");
  console.log("[worktree-finish-core] Commit blocked by task QA:");
  console.log(`- class: ${classification.failureClass}`);
  console.log(`- firstFailedStage: ${classification.firstFailedStage ?? "-"}`);
  console.log(`- failure fingerprint: ${classification.failureFingerprint ?? "-"}`);
  console.log(`- scope relation: ${classification.scopeRelation ?? "-"}`);
  console.log(`- baseline entry: ${classification.baselineEntryId ?? "-"}`);
  console.log(`- recommended next step: ${classification.recommendedNextStep}`);
  console.log(`- resume command: ${classification.resumeCommand}`);
  const excerpt = qaSummary?.firstFailedStageOutputExcerpt;
  if (excerpt) {
    console.log("- failure excerpt:");
    console.log(excerpt);
  }
};

const requestQaDecision = (state, statePath) => {
  state.pendingQaDecision = true;
  saveState(statePath, state);
  console.log("");
  console.log("[worktree-finish-core] Требуется решение пользователя:");
  console.log("- qa:agent попал в retryable/flake-класс и исчерпал текущий QA-чанк.");
  console.log("- Повторить:   npm run task:finish:core -- --decision retry");
  console.log("- Остановиться, исправить причину и затем повторить finish: npm run task:finish:core");
  process.exit(EXIT_NEEDS_QA_DECISION);
};

const normalizePreviewStateForFinish = (state) => {
  state.pendingPreviewDecision = false;
  if (state.previewStatus === "approved" || state.previewStatus === "skipped") {
    state.previewStatus = state.previewPreparedSha ? "prepared" : null;
  }
  return state;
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

const appendTrizTriggerArtifacts = ({
  repoRoot,
  state,
  timestamp,
  reasons,
  changedFiles,
  details,
  summary,
}) => {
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
    eventTimestamp: timestamp,
    fields: {
      status: state.trizStatus,
      reasons,
      changed_files: changedFiles,
      details,
    },
  });

  appendTrizUsageLog({
    repoRoot,
    writeEntry: (content) => appendOperationalLogArtifact({ repoRoot, commonDir: resolveGitCommonDir(repoRoot), state,
      statePath: resolveStatePath(resolveGitCommonDir(repoRoot), state.branch), kind: "triz", content }),
    timestamp,
    taskId: state.taskId,
    branch: state.branch,
    title: state.title,
    eventName: "TRIZ_TRIGGER",
    status: state.trizStatus,
    reasons,
    summary,
    details,
  });
};

const appendTrizAppliedArtifacts = ({
  repoRoot,
  state,
  timestamp,
  summary,
}) => {
  appendTaskHistoryEvent({
    repoRoot,
    taskId: state.taskId,
    title: state.title,
    branch: state.branch,
    worktreePath: state.worktreePath,
    createdAt: state.createdAt,
    baseRef: state.baseRef,
    startedSha: state.startedSha,
    eventName: "TRIZ_APPLIED",
    eventTimestamp: timestamp,
    fields: {
      status: state.trizStatus,
      reasons: state.trizTriggerReasons,
      summary,
    },
  });

  appendTrizUsageLog({
    repoRoot,
    writeEntry: (content) => appendOperationalLogArtifact({ repoRoot, commonDir: resolveGitCommonDir(repoRoot), state,
      statePath: resolveStatePath(resolveGitCommonDir(repoRoot), state.branch), kind: "triz", content }),
    timestamp,
    taskId: state.taskId,
    branch: state.branch,
    title: state.title,
    eventName: "TRIZ_APPLIED",
    status: state.trizStatus,
    reasons: state.trizTriggerReasons,
    summary,
    details: {
      applied_at: state.trizLastAppliedAt,
    },
  });
};

const applyTrizTriggers = ({
  repoRoot,
  state,
  statePath,
  changedFiles,
  qaPassed,
  chunkAttempts,
  summary,
}) => {
  const triggerEvaluation = evaluateTrizTriggers({
    repoRoot,
    title: state.title,
    changedFiles,
    qaAttempts: state.qaAttempts,
    chunkAttempts,
    qaPassed,
  });

  if (triggerEvaluation.reasons.length === 0) {
    return;
  }

  const timestamp = toIsoDateTime(new Date());
  const trizUpdate = markTrizRequired({
    state,
    reasons: triggerEvaluation.reasons,
    timestamp,
    summary,
  });
  if (trizUpdate.newReasons.length === 0) {
    return;
  }

  saveState(statePath, state);
  appendTrizTriggerArtifacts({
    repoRoot,
    state,
    timestamp,
    reasons: trizUpdate.newReasons,
    changedFiles,
    details: triggerEvaluation.details,
    summary,
  });
};

const runQaChunk = ({ repoRoot, state, statePath, maxAttempts }) => {
  ensureStateDefaults(state);
  const changedFiles = getChangedFiles(repoRoot);
  const chunkAttempts = [];
  let attemptBudget = Math.max(maxAttempts, 1);
  let lastClassification = null;

  for (let i = 0; i < attemptBudget; i += 1) {
    const attemptNumber = state.qaAttempts.length + 1;
    const startedAt = toIsoDateTime(new Date());
    state.qaLastPassInputsDigest = null;
    saveState(statePath, state);
    const { qaRun, qaSummary, inputsDigest } = runTaskQaWithStableInputs({ repoRoot, runQa: () => runQaAgent(repoRoot) });
    const exitCode = typeof qaRun.status === "number" ? qaRun.status : 1;
    const passed = !qaRun.error && exitCode === 0;
    const failedStages = Array.isArray(qaSummary?.failedStageKeys) ? qaSummary.failedStageKeys : [];
    const classification = passed
      ? null
      : classifyQaFailure({
        repoRoot,
        qaSummary,
        changedFiles,
      });
    lastClassification = classification;
    if (!passed) {
      attemptBudget = determineQaAttemptBudget(classification, maxAttempts);
    }

    const record = {
      attemptNumber,
      startedAt,
      finishedAt: toIsoDateTime(new Date()),
      exitCode,
      status: passed ? "PASS" : "FAIL",
      firstFailedStage: qaSummary?.firstFailedStage ?? null,
      failedStages,
      qaSummaryStatus: qaSummary?.status ?? null,
      failureClass: classification?.failureClass ?? null,
      failureFingerprint: classification?.failureFingerprint ?? null,
      scopeRelation: classification?.scopeRelation ?? null,
      baselineEntryId: classification?.baselineEntryId ?? null,
    };
    state.qaAttempts.push(record);
    chunkAttempts.push(record);

    applyTrizTriggers({
      repoRoot,
      state,
      statePath,
      changedFiles,
      qaPassed: passed,
      chunkAttempts,
      summary: `Auto-trigger from qa chunk attempt #${attemptNumber}`,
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
      eventName: `QA_ATTEMPT #${attemptNumber}`,
      eventTimestamp: record.finishedAt,
      fields: {
        status: record.status,
        exit_code: exitCode,
        first_failed_stage: record.firstFailedStage ?? "-",
        failed_stages: failedStages,
        failure_class: record.failureClass ?? "-",
        failure_fingerprint: record.failureFingerprint ?? "-",
        scope_relation: record.scopeRelation ?? "-",
        baseline_entry_id: record.baselineEntryId ?? "-",
      },
    });

    saveState(statePath, state);

    if (passed) {
      state.qaFinalStatus = "pass";
      state.pendingQaDecision = false;
      state.qaLastPassSha = getHeadSha(repoRoot);
      state.qaLastPassAt = toIsoDateTime(new Date());
      state.qaLastPassSnapshotDigest = computeWorktreeSnapshotDigest(repoRoot);
      state.qaLastPassInputsDigest = inputsDigest;
      clearQaFailureState(state);
      saveState(statePath, state);
      return {
        status: "pass",
        qaSummary,
        classification: null,
      };
    }

    if (classification?.retryStrategy !== "chunked_retry") {
      state.qaFinalStatus = "fail";
      state.pendingQaDecision = false;
      applyQaFailureState({
        state,
        classification,
        timestamp: record.finishedAt,
      });
      saveState(statePath, state);
      return {
        status: "blocked",
        qaSummary,
        classification,
      };
    }
  }

  state.qaFinalStatus = "fail";
  state.pendingQaDecision = true;
  if (lastClassification) {
    applyQaFailureState({
      state,
      classification: lastClassification,
      timestamp: toIsoDateTime(new Date()),
    });
  }
  saveState(statePath, state);
  return {
    status: "needs_retry_decision",
    qaSummary: null,
    classification: lastClassification,
  };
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

const getCommitRangeChangedFiles = (repoRoot, fromSha, toSha) => {
  if (fromSha === toSha) return [];
  return runCommand("git", ["diff", "--name-only", "-z", `${fromSha}..${toSha}`], {
    cwd: repoRoot,
  }).stdout
    .split("\0")
    .filter(Boolean);
};

const getCommitRangeHistoryFiles = (repoRoot, fromSha, toSha) => {
  if (fromSha.toLowerCase() === toSha.toLowerCase()) return [];
  const commits = runCommand("git", ["rev-list", "--reverse", `${fromSha}..${toSha}`], {
    cwd: repoRoot,
  }).stdout
    .split("\n")
    .filter(Boolean);
  return [...new Set(commits.flatMap((commitSha) => runCommand(
    "git",
    ["diff-tree", "-m", "--root", "--no-commit-id", "--name-only", "-r", "-z", commitSha],
    { cwd: repoRoot },
  ).stdout.split("\0").filter(Boolean)))];
};

const resetFailedPublishForNewHead = ({ state, headSha, commitMessage }) => {
  const previousCommitSha = state.commitSha;
  state.commitSha = headSha;
  state.commitMessage = commitMessage;
  state.commitSource = "existing_retry_head";
  state.pushStatus = "ok";
  state.pendingCleanupDecision = false;
  state.mainMergeStatus = null;
  state.mainMergeCommitSha = null;
  state.mainMergedAt = null;
  state.localMainMergeStatus = null;
  state.localMainMergeCommitSha = null;
  state.localMainMergedAt = null;
  state.mainPublishStatus = null;
  state.mainPublishCommitSha = null;
  state.mainPublishedAt = null;
  state.mainPublishQaStatus = null;
  return previousCommitSha;
};

const beginPublishedContinuation = ({ requested }) => {
  if (!requested) return false;
  throw new Error("--continue-published no longer resets published evidence. Use task:continue -- --title <request> before edits; preserve existing dirty changes.");
};


const startTaskConflictResolution = ({ state, statePath, mainSha, conflictFiles }) => {
  const taskRoot = path.resolve(state.worktreePath);
  if (!fs.existsSync(taskRoot)) {
    throw new Error(`Conflict resolution requires exact task worktree: ${taskRoot}`);
  }
  if (getCurrentBranch(taskRoot) !== state.branch || getHeadSha(taskRoot) !== state.commitSha) {
    throw new Error("Conflict resolution requires the recorded task branch at recorded commitSha.");
  }
  ensureWorkingTreeClean({ repoRoot: taskRoot, contextLabel: "Conflict resolution start blocked." });
  const mergeResult = runCommand("git", ["merge", "--no-ff", "--no-commit", mainSha], {
    cwd: taskRoot,
    allowFailure: true,
    stdio: "inherit",
  });
  const mergeHead = runCommand("git", ["rev-parse", "-q", "--verify", "MERGE_HEAD"], {
    cwd: taskRoot,
    allowFailure: true,
  });
  if (mergeHead.status !== 0) {
    throw new Error(`Не удалось подготовить conflict resolution в task worktree (exit ${String(mergeResult.status)}).`);
  }
  state.conflictResolutionStatus = "pending";
  state.conflictResolutionMainSha = mainSha;
  state.conflictResolutionOriginalTaskSha = state.commitSha;
  state.conflictResolutionHeadSha = null;
  state.conflictResolutionFiles = [...conflictFiles];
  state.localMainMergeStatus = "conflict_pending";
  saveState(statePath, state);
  appendTaskHistoryEvent({
    repoRoot: taskRoot,
    taskId: state.taskId,
    title: state.title,
    branch: state.branch,
    worktreePath: state.worktreePath,
    createdAt: state.createdAt,
    baseRef: state.baseRef,
    startedSha: state.startedSha,
    eventName: "TASK_CONFLICT_PREPARED",
    eventTimestamp: toIsoDateTime(new Date()),
    fields: {
      main_sha: mainSha,
      task_sha: state.commitSha,
      conflict_files: conflictFiles,
      resume_command: "npm run task:finish:core -- --resolve-conflicts resume",
    },
  });
};

// Seal an exact staged tree before creating a separate, recoverable QA repair commit.
const commitConflictQaRepair = ({ repoRoot, state, statePath, treeSha }) => {
  const taskRoot = fs.realpathSync(state.worktreePath);
  const git = (...args) => runCommand("git", args, { cwd: taskRoot }).stdout.trim();
  if (fs.realpathSync(repoRoot) !== taskRoot || getCurrentBranch(taskRoot) !== state.branch
    || state.conflictResolutionStatus !== "qa_pending" || !/^[a-f0-9]{40}$/.test(treeSha)) {
    throw new Error("Conflict QA repair requires exact task branch/worktree, qa_pending and staged tree SHA.");
  }
  const mainRoot = fs.realpathSync(state.originRepoRoot);
  ensureWorkingTreeClean({ repoRoot: mainRoot, contextLabel: "Conflict QA repair main guard." });
  if (getCurrentBranch(mainRoot) !== "main" || getHeadSha(mainRoot) !== state.conflictResolutionMainSha) {
    throw new Error("Conflict QA repair blocked: recorded main changed.");
  }
  if (runCommand("git", ["rev-parse", "-q", "--verify", "MERGE_HEAD"], { cwd: mainRoot, allowFailure: true }).status === 0) {
    throw new Error("Conflict QA repair blocked: main has an active merge.");
  }
  if (git("diff", "--name-only") || git("ls-files", "--others", "--exclude-standard")
    || git("diff", "--name-only", "--diff-filter=U")) {
    throw new Error("Conflict QA repair requires all intended changes staged; unstaged/untracked paths are blocked.");
  }
  const mergeHead = runCommand("git", ["rev-parse", "-q", "--verify", "MERGE_HEAD"], {
    cwd: taskRoot, allowFailure: true,
  });
  if (mergeHead.status === 0 || git("write-tree") !== treeSha) {
    throw new Error("Conflict QA repair staged tree mismatch or active merge.");
  }
  assertNoForbiddenGeneratedChanges(taskRoot);
  let repair = state.conflictResolutionRepair;
  const headSha = getHeadSha(taskRoot);
  if (!repair || repair.treeSha !== treeSha) {
    if (repair && !repair.commitSha) throw new Error("Finish the sealed conflict QA repair before preparing another.");
    if (headSha !== state.conflictResolutionHeadSha || state.qaFinalStatus !== "fail") {
      throw new Error("Conflict QA repair requires the recorded failed QA HEAD.");
    }
    if ((!repair && git("show", "-s", "--format=%P", headSha)
      !== `${state.conflictResolutionOriginalTaskSha} ${state.conflictResolutionMainSha}`)
      || (repair && repair.commitSha !== headSha)) {
      throw new Error("Conflict QA repair requires exact resolution parents or the preceding sealed repair.");
    }
    if (git("rev-parse", "HEAD^{tree}") === treeSha) throw new Error("Conflict QA repair cannot create an empty commit.");
    for (const ancestor of [state.conflictResolutionOriginalTaskSha, state.conflictResolutionMainSha]) {
      if (!ancestor) throw new Error("Conflict QA repair missing recorded ancestry.");
      git("merge-base", "--is-ancestor", ancestor, headSha);
    }
    repair = {
      schemaVersion: 1, taskId: state.taskId, branch: state.branch, worktreePath: taskRoot,
      createdAt: toIsoDateTime(new Date()),
      parentSha: headSha, mainSha: state.conflictResolutionMainSha, treeSha,
      message: `fix: repair conflict QA (${treeSha})`,
      paths: git("diff", "--cached", "--name-only", "-z").split("\0").filter(Boolean),
    };
    const artifactDir = path.join(path.dirname(statePath), "conflict-qa-repairs");
    fs.mkdirSync(artifactDir, { recursive: true });
    const artifactPath = path.join(artifactDir, `${encodeBranchName(state.branch)}-${headSha}-${treeSha}.json`);
    // An interrupted seal before state save reuses the original artifact timestamp.
    if (fs.existsSync(artifactPath)) repair.createdAt = JSON.parse(fs.readFileSync(artifactPath, "utf8")).createdAt;
    const bytes = `${JSON.stringify(repair, null, 2)}\n`;
    if (fs.existsSync(artifactPath)) {
      if (fs.readFileSync(artifactPath, "utf8") !== bytes) throw new Error("Conflict QA repair artifact mismatch.");
    } else {
      fs.writeFileSync(artifactPath, bytes, { flag: "wx" });
    }
    repair = { ...repair, artifactPath, artifactSha256: sha256Bytes(bytes), commitSha: null };
    state.conflictResolutionRepair = repair;
    saveState(statePath, state);
  }
  const sealed = fs.readFileSync(repair.artifactPath);
  const identity = Object.fromEntries(Object.entries(repair).filter(([key]) => !["artifactPath", "artifactSha256", "commitSha"].includes(key)));
  if (sha256Bytes(sealed) !== repair.artifactSha256
    || JSON.stringify(JSON.parse(sealed.toString())) !== JSON.stringify(identity)
    || repair.mainSha !== state.conflictResolutionMainSha || repair.branch !== state.branch
    || repair.taskId !== state.taskId || repair.worktreePath !== taskRoot) {
    throw new Error("Conflict QA repair sealed evidence mismatch.");
  }
  if (![repair.parentSha, repair.commitSha].includes(state.conflictResolutionHeadSha)) {
    throw new Error("Conflict QA repair recorded HEAD mismatch.");
  }
  if (headSha === repair.parentSha) {
    if (repair.commitSha) throw new Error("Conflict QA repair HEAD moved backwards.");
    runCommand("git", ["commit", "-m", repair.message], { cwd: taskRoot, stdio: "inherit" });
  }
  const repairedHead = getHeadSha(taskRoot);
  if (git("show", "-s", "--format=%P", repairedHead) !== repair.parentSha
    || git("rev-parse", `${repairedHead}^{tree}`) !== treeSha
    || git("show", "-s", "--format=%B", repairedHead) !== repair.message
    || (repair.commitSha && repair.commitSha !== repairedHead)) {
    throw new Error("Conflict QA repair HEAD is not the exact sealed correction commit.");
  }
  ensureWorkingTreeClean({ repoRoot: taskRoot, contextLabel: "Conflict QA repair commit guard." });
  if (!repair.commitSha) {
    repair.commitSha = repairedHead;
    state.conflictResolutionHeadSha = repairedHead;
    state.qaFinalStatus = null;
    state.pendingQaDecision = false;
    state.qaLastPassSha = null;
    state.qaLastPassAt = null;
    state.qaLastPassSnapshotDigest = null;
    saveState(statePath, state);
  }
  appendTaskHistoryEvent({
    repoRoot: taskRoot, taskId: state.taskId, title: state.title, branch: state.branch,
    worktreePath: state.worktreePath, createdAt: state.createdAt, baseRef: state.baseRef,
    startedSha: state.startedSha, eventName: "TASK_CONFLICT_QA_REPAIR",
    eventTimestamp: repair.createdAt,
    fields: { parent_sha: repair.parentSha, repaired_sha: repairedHead, tree_sha: treeSha,
      artifact_sha256: repair.artifactSha256, main_sha: repair.mainSha },
  });
  return repairedHead;
};

const resumeTaskConflictResolution = ({ repoRoot, state, statePath, requested }) => {
  const active = state.conflictResolutionStatus === "pending" || state.conflictResolutionStatus === "qa_pending";
  if (!active) {
    if (state.conflictResolutionStatus === "resolved" && state.conflictResolutionRepair
      && requested === `repair:${state.conflictResolutionRepair.treeSha}`
      && fs.realpathSync(repoRoot) === fs.realpathSync(state.worktreePath)
      && getCurrentBranch(repoRoot) === state.branch
      && getHeadSha(repoRoot) === state.conflictResolutionRepair.commitSha
      && state.commitSha === state.conflictResolutionRepair.commitSha) {
      ensureWorkingTreeClean({ repoRoot, contextLabel: "Completed conflict QA repair replay." });
      return false;
    }
    if (requested) throw new Error("Нет подготовленного task conflict resolution для resume.");
    return false;
  }
  const repairTree = /^repair:([a-f0-9]{40})$/.exec(requested || "")?.[1];
  if (requested !== "resume" && !repairTree) {
    throw new Error("Конфликты подготовлены в task worktree. Разрешите их и выполните: npm run task:finish:core -- --resolve-conflicts resume");
  }
  const taskRoot = path.resolve(state.worktreePath);
  if (path.resolve(repoRoot) !== taskRoot || getCurrentBranch(taskRoot) !== state.branch) {
    throw new Error("Conflict resume должен запускаться из exact task worktree и recorded task branch.");
  }

  if (repairTree) commitConflictQaRepair({ repoRoot, state, statePath, treeSha: repairTree });

  if (state.conflictResolutionStatus === "pending") {
    const mergeHead = runCommand("git", ["rev-parse", "-q", "--verify", "MERGE_HEAD"], {
      cwd: taskRoot,
      allowFailure: true,
    });
    if (mergeHead.status !== 0 || mergeHead.stdout.trim() !== state.conflictResolutionMainSha) {
      throw new Error("Conflict resume не подтверждает ожидаемый MERGE_HEAD из recorded main.");
    }
    const unresolved = runCommand("git", ["diff", "--name-only", "--diff-filter=U"], { cwd: taskRoot }).stdout
      .split("\n").map((entry) => entry.trim()).filter(Boolean);
    if (unresolved.length > 0) {
      throw new Error(`Сначала разрешите все конфликты в task worktree: ${unresolved.join(", ")}`);
    }
    assertNoForbiddenGeneratedChanges(taskRoot);
    runCommand("git", ["commit", "--no-edit"], { cwd: taskRoot, stdio: "inherit" });
    state.conflictResolutionStatus = "qa_pending";
    state.conflictResolutionHeadSha = getHeadSha(taskRoot);
    state.qaFinalStatus = null;
    state.pendingQaDecision = false;
    state.qaLastPassSha = null;
    state.qaLastPassAt = null;
    state.qaLastPassSnapshotDigest = null;
    saveState(statePath, state);
  }

  ensureWorkingTreeClean({ repoRoot: taskRoot, contextLabel: "Conflict resolution QA blocked." });
  if (getHeadSha(taskRoot) !== state.conflictResolutionHeadSha) {
    throw new Error("Conflict resolution HEAD изменился после recorded resolution commit.");
  }
  const qaResult = runQaChunk({ repoRoot: taskRoot, state, statePath, maxAttempts: 1 });
  if (qaResult.status !== "pass") {
    throw new Error("Conflict resolution не прошёл task QA; исправьте причину и повторите resume.");
  }
  const resolvedHeadSha = getHeadSha(taskRoot);
  ensureWorkingTreeClean({ repoRoot: taskRoot, contextLabel: "Conflict resolution post-QA guard." });
  if (getCurrentBranch(taskRoot) !== state.branch || resolvedHeadSha !== state.conflictResolutionHeadSha
    || state.qaLastPassSha !== resolvedHeadSha
    || state.qaLastPassSnapshotDigest !== computeWorktreeSnapshotDigest(taskRoot)) {
    throw new Error("Conflict resolution changed after QA; publication blocked.");
  }
  runCommand("git", ["push", "-u", "origin", `${resolvedHeadSha}:refs/heads/${state.branch}`], { cwd: taskRoot, stdio: "inherit" });
  const remoteSha = runCommand("git", ["ls-remote", "origin", `refs/heads/${state.branch}`], { cwd: taskRoot }).stdout.trim().split(/\s+/)[0];
  if (remoteSha !== resolvedHeadSha) throw new Error("Conflict resolution remote read-back mismatch.");
  const commitMessage = runCommand("git", ["log", "-1", "--pretty=%B", resolvedHeadSha], { cwd: taskRoot }).stdout.trim();
  resetFailedPublishForNewHead({ state, headSha: resolvedHeadSha, commitMessage });
  state.conflictResolutionStatus = "resolved";
  state.conflictResolutionHeadSha = resolvedHeadSha;
  saveState(statePath, state);
  appendTaskHistoryEvent({
    repoRoot: taskRoot,
    taskId: state.taskId,
    title: state.title,
    branch: state.branch,
    worktreePath: state.worktreePath,
    createdAt: state.createdAt,
    baseRef: state.baseRef,
    startedSha: state.startedSha,
    eventName: "TASK_CONFLICT_RESOLVED",
    eventTimestamp: toIsoDateTime(new Date()),
    fields: {
      original_task_sha: state.conflictResolutionOriginalTaskSha,
      resolved_task_sha: resolvedHeadSha,
      merged_main_sha: state.conflictResolutionMainSha,
      qa_status: "PASS",
    },
  });
  return true;
};

const adoptFailedPublishRetryHead = ({ repoRoot, state, statePath, publishMain }) => {
  if (
    publishMain !== "retry"
    || state.mainPublishStatus !== "fail"
    || state.mainPublishQaStatus !== "fail"
    || !state.commitSha
  ) {
    return false;
  }
  const taskRoot = typeof state.worktreePath === "string" && fs.existsSync(state.worktreePath)
    ? state.worktreePath
    : repoRoot;
  const headSha = getHeadSha(taskRoot);
  if (headSha === state.commitSha) return false;

  ensureWorkingTreeClean({
    repoRoot: taskRoot,
    contextLabel: "Publish retry с новым task HEAD запрещён.",
  });
  if (getCurrentBranch(taskRoot) !== state.branch) {
    throw new Error("Publish retry с новым task HEAD требует exact recorded task branch.");
  }
  const linearContinuation = runCommand("git", ["merge-base", "--is-ancestor", state.commitSha, headSha], {
    cwd: taskRoot,
    allowFailure: true,
  });
  if (linearContinuation.status !== 0) {
    throw new Error("Publish retry не принимает rewritten или non-linear task HEAD.");
  }

  runCommand("git", ["fetch", "origin", state.branch], { cwd: taskRoot, stdio: "inherit" });
  const remoteHeadSha = runCommand("git", ["rev-parse", `origin/${state.branch}`], { cwd: taskRoot }).stdout.trim();
  if (remoteHeadSha !== headSha) {
    throw new Error("Publish retry не принимает task HEAD, который не совпадает с origin task branch.");
  }

  const qaResult = runQaChunk({ repoRoot: taskRoot, state, statePath, maxAttempts: 1 });
  if (qaResult.status !== "pass") {
    throw new Error("Publish retry не принимает новый task HEAD без passing qa:agent.");
  }

  const commitMessage = runCommand("git", ["log", "-1", "--pretty=%B", headSha], { cwd: taskRoot }).stdout.trim();
  const previousCommitSha = resetFailedPublishForNewHead({ state, headSha, commitMessage });
  saveState(statePath, state);
  appendTaskHistoryEvent({
    repoRoot: taskRoot,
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
      qa_status: "PASS",
      commit_sha: headSha,
      previous_commit_sha: previousCommitSha,
      commit_message: commitMessage,
      changed_files: getCommitChangedFiles(taskRoot, headSha),
      push_status: "ok",
      resume_reason: "linear task head after failed local-main QA",
    },
  });
  console.log(`[worktree-finish-core] Adopted QA-verified linear retry HEAD ${headSha}.`);
  return true;
};

const maybeAutoCommitMainTrackedChanges = ({
  controlRoot,
  state,
  statePath,
}) => {
  restoreGeneratedDependencyArtifacts(controlRoot);
  const trackedDirtyFiles = getTrackedChangedFiles(controlRoot);
  if (trackedDirtyFiles.length === 0) {
    state.mainAutoCommitSha = null;
    state.mainAutoCommitAt = null;
    saveState(statePath, state);
    return {
      applied: false,
      commitSha: null,
      commitMessage: null,
      changedFiles: [],
    };
  }
  assertMainOperationalAutoCommitDiff({
    repoRoot: controlRoot,
    filePaths: trackedDirtyFiles,
  });

  const commitType = inferCommitType({
    title: `${state.title} main autocommit`,
    changedFiles: trackedDirtyFiles,
  });
  const version = getNextVersion(controlRoot);
  const commitMessage = `${COMMIT_MESSAGE_PREFIX} ${version} ${commitType}: auto commit main tracked updates | QA ожидается`;

  runCommand("git", ["add", "-u"], { cwd: controlRoot, stdio: "inherit" });

  const stagedCheck = runCommand("git", ["diff", "--cached", "--quiet"], {
    cwd: controlRoot,
    allowFailure: true,
  });
  if (stagedCheck.status === 0) {
    state.mainAutoCommitSha = null;
    state.mainAutoCommitAt = null;
    saveState(statePath, state);
    return {
      applied: false,
      commitSha: null,
      commitMessage: null,
      changedFiles: trackedDirtyFiles,
    };
  }

  runCommand("git", ["commit", "-m", commitMessage], { cwd: controlRoot, stdio: "inherit" });

  const commitSha = getLatestCommitSha(controlRoot);
  const committedFiles = getCommitChangedFiles(controlRoot, commitSha);
  state.mainAutoCommitSha = commitSha;
  state.mainAutoCommitAt = toIsoDateTime(new Date());
  state.mainAutoCommitArtifactHashes = { ...state.operationalArtifactHashes };
  saveState(statePath, state);

  return {
    applied: true,
    commitSha,
    commitMessage,
    changedFiles: committedFiles,
  };
};

/**
 * @param {{
 *   repoRoot: string;
 *   state: Record<string, any>;
 *   statePath: string;
 *   verifiedQaCheckpoint?: { headSha: string; snapshotDigest: string; normalizedFiles?: string[]; preNormalizationChangedFiles?: string[] } | null;
 * }} params
 */
const adoptExistingTaskHead = ({ repoRoot, state, statePath, verifiedQaCheckpoint = null }) => {
  if (state.commitSha !== null) {
    throw new Error("Принятие существующего task HEAD заблокировано: commitSha уже записан в task state.");
  }
  if (state.qaFinalStatus !== "pass") {
    throw new Error("Принятие существующего task HEAD заблокировано: task QA не завершен статусом PASS.");
  }
  if (getChangedFiles(repoRoot).length > 0) {
    throw new Error("Принятие существующего task HEAD заблокировано: worktree содержит незакоммиченные изменения.");
  }

  assertSupportedTaskBranch(state.branch);
  if (!state.worktreePath || path.resolve(repoRoot) !== path.resolve(state.worktreePath)) {
    throw new Error("Принятие существующего task HEAD заблокировано: repoRoot не совпадает с exact worktreePath из task state.");
  }

  const currentBranch = getCurrentBranch(repoRoot);
  if (currentBranch !== state.branch) {
    throw new Error(`Принятие существующего task HEAD заблокировано: текущая ветка ${currentBranch}, ожидается ${state.branch}.`);
  }

  const headSha = getHeadSha(repoRoot);
  const snapshotDigest = computeWorktreeSnapshotDigest(repoRoot);
  const currentSnapshotMatchesQa = state.qaLastPassSha === headSha
    && state.qaLastPassSnapshotDigest === snapshotDigest;
  const normalizedFiles = verifiedQaCheckpoint?.normalizedFiles;
  const preNormalizationChangedFiles = verifiedQaCheckpoint?.preNormalizationChangedFiles;
  const normalizedFileSetMatches = Array.isArray(normalizedFiles)
    && Array.isArray(preNormalizationChangedFiles)
    && JSON.stringify([...new Set(normalizedFiles)].sort())
      === JSON.stringify([...new Set(preNormalizationChangedFiles)].sort());
  const hasAllowedNormalizationProof = Array.isArray(normalizedFiles)
    && normalizedFiles.length > 0
    && normalizedFileSetMatches
    && normalizedFiles.every(
      (filePath) => ALLOWED_ADOPTION_NORMALIZED_PATHS.has(filePath)
        || isGeneratedDependencyArtifactPath(filePath),
    );
  const normalizedSnapshotMatchesQa = verifiedQaCheckpoint?.headSha === headSha
    && state.qaLastPassSha === headSha
    && verifiedQaCheckpoint?.snapshotDigest === state.qaLastPassSnapshotDigest
    && hasAllowedNormalizationProof;
  if (!currentSnapshotMatchesQa && !normalizedSnapshotMatchesQa) {
    throw new Error("Принятие существующего task HEAD заблокировано: отсутствует актуальный QA checkpoint для exact HEAD и snapshot.");
  }
  if (!/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/i.test(String(state.startedSha ?? ""))) {
    throw new Error("Принятие существующего task HEAD заблокировано: startedSha должен быть immutable full commit SHA.");
  }
  const resolvedStartedSha = runCommand("git", ["rev-parse", "--verify", `${state.startedSha}^{commit}`], {
    cwd: repoRoot,
    allowFailure: true,
  });
  if (resolvedStartedSha.status !== 0 || resolvedStartedSha.stdout.trim().toLowerCase() !== state.startedSha.toLowerCase()) {
    throw new Error("Принятие существующего task HEAD заблокировано: startedSha не разрешается в exact commit.");
  }

  const ancestry = runCommand("git", ["merge-base", "--is-ancestor", state.startedSha, headSha], {
    cwd: repoRoot,
    allowFailure: true,
  });
  if (ancestry.status !== 0) {
    throw new Error(`Принятие существующего task HEAD заблокировано: HEAD ${headSha} не является потомком startedSha ${state.startedSha}.`);
  }

  const advancedHead = headSha.toLowerCase() !== state.startedSha.toLowerCase();
  const committedFiles = getCommitRangeChangedFiles(repoRoot, state.startedSha, headSha);
  const commitHistoryFiles = getCommitRangeHistoryFiles(repoRoot, state.startedSha, headSha);
  if (advancedHead && committedFiles.length === 0) {
    throw new Error("Принятие существующего task HEAD заблокировано: startedSha..HEAD не содержит итоговых изменений; empty/net-zero commit range запрещён.");
  }
  if (!advancedHead && !hasPendingOperationalArtifacts(state)) {
    return false;
  }
  assertNoForbiddenGeneratedPaths(commitHistoryFiles);
  assertOperationalArtifactIntegrity({
    commonDir: resolveGitCommonDir(repoRoot),
    state,
  });

  const commitMessage = runCommand("git", ["log", "-1", "--format=%B", headSha], {
    cwd: repoRoot,
  }).stdout.trim();
  const commitCount = Number.parseInt(runCommand("git", ["rev-list", "--count", `${state.startedSha}..${headSha}`], {
    cwd: repoRoot,
  }).stdout.trim(), 10);

  if (
    getCurrentBranch(repoRoot) !== state.branch
    || getHeadSha(repoRoot) !== headSha
    || computeWorktreeSnapshotDigest(repoRoot) !== snapshotDigest
  ) {
    throw new Error("Принятие существующего task HEAD заблокировано: branch, HEAD или snapshot изменились перед push.");
  }

  runCommand("git", ["push", "origin", `${headSha}:refs/heads/${state.branch}`], { cwd: repoRoot, stdio: "inherit" });
  const remoteBranch = runCommand("git", ["ls-remote", "--heads", "origin", `refs/heads/${state.branch}`], {
    cwd: repoRoot,
  }).stdout.trim();
  const remoteBranchSha = remoteBranch.split(/\s+/)[0] ?? "";
  if (remoteBranchSha !== headSha) {
    throw new Error("Принятие существующего task HEAD заблокировано: remote read-back не совпадает с exact проверенным SHA.");
  }
  runCommand("git", ["fetch", "--no-tags", "origin", `refs/heads/${state.branch}:refs/remotes/origin/${state.branch}`], {
    cwd: repoRoot,
  });
  const fetchedRemoteSha = runCommand("git", ["rev-parse", `refs/remotes/origin/${state.branch}`], {
    cwd: repoRoot,
  }).stdout.trim();
  if (fetchedRemoteSha !== headSha) {
    throw new Error("Принятие существующего task HEAD заблокировано: remote branch изменился после первого read-back.");
  }
  runCommand("git", ["branch", "--set-upstream-to", `origin/${state.branch}`, state.branch], { cwd: repoRoot });
  assertOperationalArtifactIntegrity({
    commonDir: resolveGitCommonDir(repoRoot),
    state,
  });

  if (
    getCurrentBranch(repoRoot) !== state.branch
    || getHeadSha(repoRoot) !== headSha
    || computeWorktreeSnapshotDigest(repoRoot) !== snapshotDigest
  ) {
    throw new Error("Принятие существующего task HEAD заблокировано: branch, HEAD или snapshot изменились после push до записи state.");
  }

  state.commitSha = headSha;
  state.commitMessage = commitMessage;
  state.commitSource = advancedHead ? "existing_task_head" : "existing_artifact_base";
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
      commit_sha: headSha,
      commit_message: commitMessage,
      changed_files: committedFiles,
      commit_range: `${state.startedSha}..${headSha}`,
      commit_count: commitCount,
      commit_source: advancedHead ? "existing_task_head" : "existing_artifact_base",
      push_status: state.pushStatus,
    },
  });
  console.log(`[worktree-finish-core] Adopted existing task HEAD ${headSha} without creating a commit.`);
  return true;
};

const performCommitAndPush = ({ repoRoot, state, statePath, forcedType, forcedDescription }) => {
  if (state.qaFinalStatus !== "pass") {
    throw new Error("Коммит задачи заблокирован: task QA не завершен статусом PASS.");
  }
  const verifiedQaCheckpoint = {
    headSha: getHeadSha(repoRoot),
    snapshotDigest: computeWorktreeSnapshotDigest(repoRoot),
    preNormalizationChangedFiles: getChangedFiles(repoRoot),
  };
  const assertQaSnapshotUnchanged = () => {
    if (
      getHeadSha(repoRoot) !== verifiedQaCheckpoint.headSha
      || computeWorktreeSnapshotDigest(repoRoot) !== verifiedQaCheckpoint.snapshotDigest
    ) {
      throw new Error("Operational capture заблокирован: HEAD или snapshot изменились после QA checkpoint.");
    }
  };
  const operationalCapture = captureOperationalDocs({
    repoRoot,
    commonDir: resolveGitCommonDir(repoRoot),
    state,
    statePath,
    assertInputSnapshot: assertQaSnapshotUnchanged,
  });
  const restoredGeneratedDependencyFiles = restoreGeneratedDependencyArtifacts(repoRoot);
  verifiedQaCheckpoint.normalizedFiles = [
    ...operationalCapture.normalizedFiles,
    ...restoredGeneratedDependencyFiles,
  ];
  assertNoForbiddenGeneratedChanges(repoRoot);
  const changedFiles = getChangedFiles(repoRoot);
  if (changedFiles.length === 0) {
    if (adoptExistingTaskHead({ repoRoot, state, statePath, verifiedQaCheckpoint })) {
      return;
    }
    throw new Error("Нет изменений для commit. Завершение задачи невозможно.");
  }

  const commitType = forcedType || inferCommitType({ title: state.title, changedFiles });
  const commitDescription = forcedDescription || inferCommitDescription({ type: commitType, title: state.title });
  const version = getNextVersion(repoRoot);
  const commitMessage = `${COMMIT_MESSAGE_PREFIX} ${version} ${commitType}: ${commitDescription} | ${qaResultLabel(state.qaFinalStatus)}`;

  runCommand("git", ["add", "-A"], { cwd: repoRoot, stdio: "inherit" });

  const stagedCheck = runCommand("git", ["diff", "--cached", "--quiet"], {
    cwd: repoRoot,
    allowFailure: true,
  });
  if (stagedCheck.status === 0) {
    throw new Error("После git add нет изменений в staged.");
  }

  runCommand("git", ["commit", "-m", commitMessage], {
    cwd: repoRoot,
    stdio: "inherit",
  });
  runCommand("git", ["push", "-u", "origin", state.branch], { cwd: repoRoot, stdio: "inherit" });

  const commitSha = getLatestCommitSha(repoRoot);
  const committedFiles = getCommitChangedFiles(repoRoot, commitSha);

  state.commitSha = commitSha;
  state.commitMessage = commitMessage;
  state.commitSource = "conveyor_commit";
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

const buildMainPublishResumeCommand = () => {
  return "npm run task:finish:core -- --publish-main retry";
};

const buildLocalMergeResumeCommand = () => {
  return buildMainPublishResumeCommand();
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

const appendPushMainEvent = ({ controlRoot, state, status, qaStatus, commitSha, reason, resumeCommand, at }) => {
  appendTaskHistoryEvent({
    repoRoot: controlRoot,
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

const markMainPublishDone = ({ controlRoot, state, statePath, status, qaStatus, reason, verifiedSha = null }) => {
  const publishedAt = toIsoDateTime(new Date());
  const commitSha = verifiedSha ?? getHeadSha(controlRoot);
  state.mainPublishStatus = "done";
  state.mainPublishCommitSha = commitSha;
  state.mainPublishedAt = publishedAt;
  state.mainPublishQaStatus = qaStatus ?? state.mainPublishQaStatus ?? "pass";
  saveState(statePath, state);

  appendPushMainEvent({
    controlRoot,
    state,
    status,
    qaStatus: state.mainPublishQaStatus?.toUpperCase() ?? "PASS",
    commitSha,
    reason,
    at: publishedAt,
  });
};

const markMainPublishFailed = ({ controlRoot, state, statePath, reason, qaStatus }) => {
  const failedAt = toIsoDateTime(new Date());
  state.mainPublishStatus = "fail";
  state.mainPublishQaStatus = qaStatus ?? state.mainPublishQaStatus ?? null;
  saveState(statePath, state);

  appendPushMainEvent({
    controlRoot,
    state,
    status: "FAIL",
    qaStatus: (state.mainPublishQaStatus || "-").toUpperCase(),
    reason,
    resumeCommand: buildMainPublishResumeCommand(),
    at: failedAt,
  });
};

const requestMainPublishRetry = ({ state, statePath }) => {
  state.pendingCleanupDecision = false;
  saveState(statePath, state);

  console.log("");
  console.log("[worktree-finish-core] Публикация в origin/main не завершена:");
  console.log("- Повторить publish: npm run task:finish:core -- --publish-main retry");
  console.log("- После успешного publish повторно запустить finish для cleanup.");
  process.exit(EXIT_NEEDS_MAIN_PUBLISH_RETRY);
};

const withMainPublishLock = ({ commonDir }, callback) => {
  const release = acquireLifecycleLock(commonDir, "main-publish");
  try { return callback(); } finally { release(); }
};

const withComposedSuccessorCleanupBoundary = ({ commonDir, state }, callback) => {
  return withMainPublishLock({ commonDir, state }, callback);
};

const performLocalMainMerge = ({ repoRoot, commonDir, state, statePath }) => {
  if (state.localMainMergeStatus === "done") {
    return;
  }

  const controlRoot = resolveControlRoot(repoRoot, state);
  const resumeCommand = buildLocalMergeResumeCommand();

  const mainBranch = getCurrentBranch(controlRoot);
  if (mainBranch !== "main") {
    throw new Error(
      `Авто-merge в локальный main требует ветку main в основном worktree. Сейчас: ${mainBranch || "(empty)"}.`,
    );
  }

  const existingMerge = detectExistingMainMergeState({
    repoRoot: controlRoot,
    expectedSourceRefs: [state.commitSha, state.branch, `origin/${state.branch}`],
  });
  if (existingMerge.status === "foreign_merge") {
    const reason =
      `Локальный main уже находится в незавершенном merge из другого source (${existingMerge.mergeHeadSha}). ` +
      `Blocking files: ${existingMerge.unresolvedFiles.join(", ") || "-"}.`;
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
  if (existingMerge.status === "blocking_conflicts") {
    const reason =
      `Авто-merge ${state.branch} -> main уже начат и требует ручного разрешения конфликтов: ` +
      `${existingMerge.blockingFiles.join(", ")}.`;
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
  if (existingMerge.status === "docs_only_conflicts" || existingMerge.status === "ready_to_commit") {
    if (existingMerge.status === "docs_only_conflicts") {
      const conflictResolution = resolveAutoResolvableDocConflicts({
        repoRoot: controlRoot,
        regenerateTaskHistory: () => {
          syncTaskHistorySnapshot({
            repoRoot: controlRoot,
            dryRun: false,
          });
        },
      });
      if (!conflictResolution.resolved) {
        throw new Error(
          `Не удалось завершить docs-only merge для ${state.branch}: ${conflictResolution.unresolvedFiles.join(", ") || "-"}.`,
        );
      }
    }
    runCommand("git", ["commit", "--no-edit"], {
      cwd: controlRoot,
      stdio: "inherit",
    });
    markLocalMainMergeDone({
      controlRoot,
      state,
      statePath,
      status: "SUCCESS_RESUMED",
    });
    return;
  }

  runCommand("git", ["fetch", "origin"], { cwd: controlRoot, stdio: "inherit" });
  pullMainWithTaskHistoryNormalization({
    repoRoot: controlRoot,
    commonDir,
    blockingMessagePrefix: "Основной локальный worktree не чистый.",
  });

  if (shouldRunTaskQaPhase(state)) {
    throw new Error("Невозможно выполнить auto-merge в main: отсутствует commitSha задачи.");
  }

  const localRef = state.branch;
  const localExists = runCommand("git", ["show-ref", "--verify", "--quiet", `refs/heads/${localRef}`], {
    cwd: controlRoot,
    allowFailure: true,
  });

  const remoteRef = `origin/${state.branch}`;
  const remoteExists = runCommand("git", ["show-ref", "--verify", "--quiet", `refs/remotes/${remoteRef}`], {
    cwd: controlRoot,
    allowFailure: true,
  });

  if (localExists.status !== 0 && remoteExists.status !== 0) {
    const reason = `Не найдена ни локальная ветка ${state.branch}, ни удаленная ${remoteRef} для авто-merge в main.`;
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
  const mismatchedRefs = [
    ...(localExists.status === 0
      ? [[localRef, runCommand("git", ["rev-parse", localRef], { cwd: controlRoot }).stdout.trim()]]
      : []),
    ...(remoteExists.status === 0
      ? [[remoteRef, runCommand("git", ["rev-parse", remoteRef], { cwd: controlRoot }).stdout.trim()]]
      : []),
  ].filter(([, refSha]) => refSha !== state.commitSha);
  if (mismatchedRefs.length > 0) {
    throw new Error(
      `Авто-merge заблокирован: task refs не совпадают с exact commitSha ${state.commitSha}: ` +
      mismatchedRefs.map(([refName, refSha]) => `${refName}=${refSha}`).join(", "),
    );
  }

  const alreadyMerged = runCommand("git", ["merge-base", "--is-ancestor", state.commitSha, "main"], {
    cwd: controlRoot,
    allowFailure: true,
  });
  if (alreadyMerged.status === 0) {
    if (
      state.commitSource === "existing_artifact_base"
      && state.commitSha.toLowerCase() === state.startedSha.toLowerCase()
      && hasPendingOperationalArtifacts(state)
    ) {
      markLocalMainMergeDone({
        controlRoot,
        state,
        statePath,
        status: "SUCCESS_ARTIFACT_BASE",
      });
      return;
    }
    throw new Error(
      "Task commit уже является предком main, но conveyor не записал точный merge result. " +
      "Автоматическое SUCCESS_ALREADY запрещено: требуется доказанный conveyor merge или отдельное восстановление.",
    );
  }
  const mergeSourceRef = state.commitSha;

  const mergePreflight = forecastMergeConflicts({
    repoRoot: controlRoot,
    targetRef: "main",
    sourceRef: mergeSourceRef,
  });
  if (mergePreflight.blockingConflictFiles.length > 0) {
    const mainSha = getHeadSha(controlRoot);
    startTaskConflictResolution({
      state,
      statePath,
      mainSha,
      conflictFiles: mergePreflight.blockingConflictFiles,
    });
    const reason =
      `Конфликты ${mergePreflight.blockingConflictFiles.join(", ")} подготовлены в task worktree; main остался чистым. ` +
      "Разрешите их и выполните npm run task:finish:core -- --resolve-conflicts resume.";
    appendLocalMergeEvent({
      controlRoot,
      state,
      status: "TASK_CONFLICT_PREPARED",
      reason,
      resumeCommand: "npm run task:finish:core -- --resolve-conflicts resume",
      at: toIsoDateTime(new Date()),
    });
    throw new Error(reason);
  }

  const mergeResult = runCommand("git", ["merge", "--no-ff", mergeSourceRef], {
    cwd: controlRoot,
    allowFailure: true,
    stdio: "inherit",
  });

  if (mergeResult.status !== 0) {
    const conflictResolution = resolveAutoResolvableDocConflicts({
      repoRoot: controlRoot,
      regenerateTaskHistory: () => {
        syncTaskHistorySnapshot({
          repoRoot: controlRoot,
          dryRun: false,
        });
      },
    });
    if (conflictResolution.resolved) {
      runCommand("git", ["commit", "--no-edit"], {
        cwd: controlRoot,
        stdio: "inherit",
      });
    } else {
      const blockingFiles = conflictResolution.blockingFiles.length > 0
        ? conflictResolution.blockingFiles
        : conflictResolution.unresolvedFiles;
      const reason = blockingFiles.length > 0
        ? `Авто-merge ${state.branch} -> main требует ручного разрешения конфликтов: ${blockingFiles.join(", ")}.`
        : `Авто-merge ${state.branch} -> main завершился с ошибкой вне auto-resolve docs flow.`;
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
  }

  const mergeHeadExists = runCommand("git", ["rev-parse", "-q", "--verify", "MERGE_HEAD"], {
    cwd: controlRoot,
    allowFailure: true,
  });
  if (mergeHeadExists.status === 0) {
    const reason = `Авто-merge ${state.branch} -> main оставил незавершенный merge state. Завершите merge вручную и повторите.`;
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

const performMainPublish = ({ repoRoot, commonDir, state, statePath }) => {
  if (state.mainPublishStatus === "done") {
    return;
  }

  const controlRoot = resolveControlRoot(repoRoot, state);
  if (!state.commitSha) {
    throw new Error("Невозможно опубликовать main: отсутствует commitSha задачи.");
  }

  runCommand("git", ["fetch", "origin"], { cwd: controlRoot, stdio: "inherit" });

  if (
    hasPendingOperationalArtifacts(state)
    && state.mainAutoCommitSha
    && hasMatchingMainAutoCommitArtifacts(state)
  ) {
    const recoveryCommitPublished = runCommand(
      "git",
      ["merge-base", "--is-ancestor", state.mainAutoCommitSha, "origin/main"],
      { cwd: controlRoot, allowFailure: true },
    );
    if (recoveryCommitPublished.status === 0) {
      markOperationalArtifactsSynced({ state, statePath });
    }
  }

  let operationalRecovery = false;
  const publishedAlready = runCommand("git", ["merge-base", "--is-ancestor", state.commitSha, "origin/main"], {
    cwd: controlRoot,
    allowFailure: true,
  });
  if (publishedAlready.status === 0) {
    pullMainWithTaskHistoryNormalization({
      repoRoot: controlRoot,
      commonDir,
      blockingMessagePrefix: "Основной локальный worktree не чистый.",
    });
    if (state.localMainMergeStatus !== "done" || !state.localMainMergeCommitSha) {
      throw new Error("Published task has no recorded native merge; ancestry alone is not acceptance evidence.");
    }
    assertOperationalArtifactIntegrity({ commonDir, state });
    if (!shouldContinuePublishedRecovery({ alreadyPublished: true, state })
      && matchesQaCheckpoint(state.mainQaCheckpoint, readQaCheckpointInputs(controlRoot, state))
      && state.mainQaCheckpoint.headSha === runCommand("git", ["rev-parse", "origin/main"], { cwd: controlRoot }).stdout.trim()) {
      ensureWorkingTreeClean({
        repoRoot: controlRoot,
        contextLabel: "После синхронизации опубликованного main",
      });
      markMainPublishDone({
        controlRoot,
        state,
        statePath,
        status: "SUCCESS_ALREADY",
        qaStatus: "pass",
        reason: "origin/main already contains task commit",
        verifiedSha: state.mainQaCheckpoint.headSha,
      });
      return;
    }
    state.mainPublishStatus = null;
    state.mainPublishedAt = null;
    saveState(statePath, state);
    operationalRecovery = true;
    console.log("[worktree-finish-core] Published task has pending operational artifacts; continuing recovery publish.");
  }

  const mergedToLocalMain = runCommand("git", ["merge-base", "--is-ancestor", state.commitSha, "main"], {
    cwd: controlRoot,
    allowFailure: true,
  });
  if (mergedToLocalMain.status !== 0) {
    throw new Error("Невозможно опубликовать main: commit задачи еще не в локальном main.");
  }

  assertOperationalArtifactIntegrity({ commonDir, state });
  const mainQa = runMainQaWithCheckpoint({
    repoRoot: controlRoot,
    state,
    persist: () => saveState(statePath, state),
    prepare: () => {
      syncOperationalDocs({ repoRoot: controlRoot, commonDir, state, statePath });
      syncTaskHistorySnapshot({ repoRoot: controlRoot, dryRun: false });
      maybeAutoCommitMainTrackedChanges({ controlRoot, state, statePath, operationalRecovery });
    },
    runQa: () => runQaAgent(controlRoot).qaRun,
    assertClean: () => ensureWorkingTreeClean({ repoRoot: controlRoot, contextLabel: "Main QA boundary" }),
  });
  if (!mainQa.passed) {
    const reason = "qa:agent не прошел на локальном main перед push в origin/main.";
    markMainPublishFailed({
      controlRoot,
      state,
      statePath,
      reason,
      qaStatus: "fail",
    });
    throw new Error(reason);
  }

  console.log(`[worktree-finish-core] Main QA ${mainQa.reused ? "REUSE" : "PASS"}: ${mainQa.headSha}`);
  ensureWorkingTreeClean({
    repoRoot: controlRoot,
    contextLabel: "Перед push в origin/main",
  });

  const pushResult = runCommand("git", ["push", "origin", `${mainQa.headSha}:refs/heads/main`], {
    cwd: controlRoot,
    allowFailure: true,
    stdio: "inherit",
  });
  if (pushResult.status !== 0) {
    const reason = "git push origin main завершился с ошибкой.";
    markMainPublishFailed({
      controlRoot,
      state,
      statePath,
      reason,
      qaStatus: "pass",
    });
    throw new Error(reason);
  }

  const remoteMain = runCommand("git", ["ls-remote", "origin", "refs/heads/main"], { cwd: controlRoot }).stdout.split(/\s+/)[0];
  if (remoteMain !== mainQa.headSha || getHeadSha(controlRoot) !== mainQa.headSha) {
    markMainPublishFailed({ controlRoot, state, statePath, reason: "Exact published main SHA is not confirmed.", qaStatus: "pass" });
    throw new Error("Exact published main SHA is not confirmed; reconcile before retry.");
  }

  assertOperationalArtifactIntegrity({ commonDir, state });
  markOperationalArtifactsSynced({ state, statePath });

  ensureWorkingTreeClean({
    repoRoot: controlRoot,
    contextLabel: "После push в origin/main",
  });

  markMainPublishDone({
    controlRoot,
    state,
    statePath,
    status: "SUCCESS",
    qaStatus: "pass",
    verifiedSha: mainQa.headSha,
  });
};

const performMainMergeAndPublish = ({ repoRoot, commonDir, state, statePath }) => {
  withMainPublishLock({ commonDir, state }, () => {
    performLocalMainMerge({
      repoRoot,
      commonDir,
      state,
      statePath,
    });

    performMainPublish({
      repoRoot,
      commonDir,
      state,
      statePath,
    });
  });
};

const removeTaskWorktreeForCleanup = ({ controlRoot, worktreePath, allowForce = true, exactOnly = false, preRemovalGuard = null }) => {
  const normalizedWorktreePath = path.resolve(worktreePath);
  const worktreeExists = fs.existsSync(normalizedWorktreePath);
  let forced = false;
  let prunedMissingPath = false;
  let directPathRemoval = false;
  let registrationMissing = false;

  if (!worktreeExists) {
    if (exactOnly) throw new Error("Exact cleanup source disappeared; inspect the existing receipt without replay.");
    runCommand("git", ["worktree", "prune", "--expire", "now"], {
      cwd: controlRoot,
      stdio: "inherit",
    });
    prunedMissingPath = true;
    return {
      forced,
      prunedMissingPath,
      worktreeExisted: false,
      directPathRemoval,
      registrationMissing,
    };
  }

  const removeResult = runCommand(
    "git",
    ["worktree", "remove", normalizedWorktreePath],
    { cwd: controlRoot, allowFailure: true, stdio: "inherit" },
  );
  if (removeResult.status === 0) {
    return {
      forced,
      prunedMissingPath,
      worktreeExisted: true,
      directPathRemoval,
      registrationMissing,
    };
  }

  if (!allowForce) {
    throw new Error(`Refusing forced worktree cleanup for guarded removal: ${normalizedWorktreePath}`);
  }

  if (
    isWorktreeRegistered({ controlRoot, worktreePath: normalizedWorktreePath }) &&
    getWorkingTreeStatus(normalizedWorktreePath).trim()
  ) {
    throw new Error(
      `Refusing forced worktree cleanup because the task worktree became dirty: ${normalizedWorktreePath}`,
    );
  }

  if (exactOnly && !isWorktreeRegistered({ controlRoot, worktreePath: normalizedWorktreePath })) {
    throw new Error("Exact cleanup registration disappeared; no manual removal or global prune is allowed.");
  }
  if (preRemovalGuard) preRemovalGuard();
  const forceRemoveResult = runCommand(
    "git",
    ["worktree", "remove", "--force", normalizedWorktreePath],
    { cwd: controlRoot, allowFailure: true, stdio: "inherit" },
  );
  if (forceRemoveResult.status === 0) {
    forced = true;
    return {
      forced,
      prunedMissingPath,
      worktreeExisted: true,
      directPathRemoval,
      registrationMissing,
    };
  }

  if (exactOnly) throw new Error("Exact Git worktree removal failed; inspect its outcome without fallback deletion.");

  if (!fs.existsSync(normalizedWorktreePath)) {
    runCommand("git", ["worktree", "prune", "--expire", "now"], {
      cwd: controlRoot,
      stdio: "inherit",
    });
    forced = true;
    prunedMissingPath = true;
    return {
      forced,
      prunedMissingPath,
      worktreeExisted: false,
      directPathRemoval,
      registrationMissing,
    };
  }

  if (!isWorktreeRegistered({ controlRoot, worktreePath: normalizedWorktreePath })) {
    fs.rmSync(normalizedWorktreePath, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 100,
    });

    if (!fs.existsSync(normalizedWorktreePath)) {
      runCommand("git", ["worktree", "prune", "--expire", "now"], {
        cwd: controlRoot,
        stdio: "inherit",
      });
      forced = true;
      prunedMissingPath = true;
      directPathRemoval = true;
      registrationMissing = true;
      return {
        forced,
        prunedMissingPath,
        worktreeExisted: true,
        directPathRemoval,
        registrationMissing,
      };
    }
  }

  const stderr = (forceRemoveResult.stderr || removeResult.stderr || "").trim();
  throw new Error(
    `git worktree cleanup failed for ${normalizedWorktreePath}: ${stderr || "unknown error"}`,
  );
};

const verifyLocalOnlySnapshotBeforeRemoval = ({ repoRoot, state, statePath }) => {
  if (!state.localOnlyInventoryPath || !fs.existsSync(state.localOnlyInventoryPath)) {
    throw new Error("Cleanup requires the recorded local-only inventory before worktree removal.");
  }
  const inventory = JSON.parse(fs.readFileSync(state.localOnlyInventoryPath, "utf8"));
  if (inventory.fingerprint !== state.localOnlyInventoryFingerprint) {
    throw new Error("Recorded local-only inventory fingerprint does not match task state.");
  }
  const failures = verifyLocalOnlyInventorySnapshot(inventory);
  if (failures.length > 0) {
    throw new Error(`Local-only snapshot changed before worktree removal: ${failures.join("; ")}`);
  }
  state.localOnlyPreRemovalVerificationStatus = "passed";
  state.localOnlyPreRemovalVerificationAt = toIsoDateTime(new Date());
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
    eventName: "LOCAL_ONLY_PRE_REMOVAL_VERIFY",
    eventTimestamp: state.localOnlyPreRemovalVerificationAt,
    fields: {
      status: "passed",
      inventory_path: state.localOnlyInventoryPath,
      local_only_fingerprint: inventory.fingerprint,
    },
  });
};

const performCleanup = ({ repoRoot, state, statePath, cleanupDecision, preRemovalGuard = null, processReleased = false }) => {
  if (cleanupDecision !== "yes" && cleanupDecision !== "no") {
    requestCleanupDecision(state, statePath);
  }

  if (!processReleased) stopPreviewServer(state);

  if (cleanupDecision === "no") {
    state.cleanupStatus = "kept";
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
        cleanup_status: "kept",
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
  verifyLocalOnlySnapshotBeforeRemoval({ repoRoot: controlRoot, state, statePath });
  if (preRemovalGuard) preRemovalGuard();
  if (preRemovalGuard) {
    state.cleanupStatus = "removal_in_progress";
    state.cleanupRemovalStatus = "in_progress";
    state.pendingCleanupDecision = false;
    state.cleanupRemovalStartedAt = toIsoDateTime(new Date());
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
      eventName: "CLEANUP_REMOVAL_BEGIN",
      eventTimestamp: state.cleanupRemovalStartedAt,
      fields: {
        status: "in_progress",
        main_sha: getHeadSha(controlRoot),
        proof_digest: state.composedSuccessorLineageProofDigest,
      },
    });
  }
  if (process.cwd().startsWith(state.worktreePath) && fs.existsSync(controlRoot)) {
    process.chdir(controlRoot);
  }

  const worktreeCleanup = removeTaskWorktreeForCleanup({
    controlRoot,
    worktreePath: state.worktreePath,
    allowForce: processReleased || !preRemovalGuard,
    exactOnly: processReleased,
    preRemovalGuard: processReleased ? preRemovalGuard : null,
  });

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

  const containerCleanup = removeTaskWorktreeContainer({
    worktreePath: state.worktreePath,
    taskId: state.workspaceId ?? state.taskId,
  });
  const orphanContainerCleanup = processReleased ? { removedTaskIds: [] } : pruneEmptyManagedTaskContainers();

  state.cleanupStatus = preRemovalGuard ? "removal_in_progress" : "done";
  state.cleanupRemovalStatus = preRemovalGuard ? "in_progress" : state.cleanupRemovalStatus;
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
      worktree_force: String(worktreeCleanup.forced),
      worktree_pruned_missing_path: String(worktreeCleanup.prunedMissingPath),
      worktree_direct_path_removal: String(worktreeCleanup.directPathRemoval),
      worktree_registration_missing: String(worktreeCleanup.registrationMissing),
      branch_removed: "true",
      branch_force: String(branchForce),
      task_dir_removed: String(containerCleanup.removed),
      task_dir_cleanup_reason: containerCleanup.reason || "-",
      pruned_empty_task_dirs: orphanContainerCleanup.removedTaskIds,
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
  if (args.publishMain && args.publishMain !== "retry") {
    throw new Error(`Неподдерживаемое значение --publish-main: ${args.publishMain}. Ожидается retry.`);
  }
  if (args.resolveConflicts && args.resolveConflicts !== "resume" && !/^repair:[a-f0-9]{40}$/.test(args.resolveConflicts)) {
    throw new Error(`Неподдерживаемое значение --resolve-conflicts: ${args.resolveConflicts}. Ожидается resume или repair:<staged-tree-sha>.`);
  }
  beginPublishedContinuation({ requested: args.continuePublished });
  args.cleanup = validateSuccessorCleanupArgs(args);
  if (args.cleanupOnly && (
    args.decision ||
    args.publishMain ||
    args.resolveConflicts ||
    args.continuePublished ||
    args.composedMerge ||
    args.successorLineage
  )) {
    throw new Error("task:cleanup does not accept QA, publication, continuation, or proof-preparation flags.");
  }
  void args.preview;
  void args.previewMode;

  const repoRoot = resolveRepoRoot();
  const commonDir = resolveGitCommonDir(repoRoot);
  const currentBranch = getCurrentBranch(repoRoot);
  const resolvedTask = resolveFinishTaskState({
    commonDir,
    currentBranch,
    requestedBranch: args.branch,
    requestedTaskId: args.taskId,
    cleanupDecision: args.cleanup,
    publishMain: args.publishMain,
    composedMerge: args.composedMerge,
    cleanupOnly: args.cleanupOnly,
  });
  const { statePath } = resolvedTask;
  const state = loadState(statePath);
  if (!state) {
    console.error(`[worktree-finish-core] State file not found: ${statePath}`);
    process.exit(EXIT_MISSING_STATE);
  }
  return withWorkspaceMutation(commonDir, state, () => {
  if (args.cleanupOnly) {
    ensureStateDefaults(state);
    runCleanupOnly({ repoRoot, commonDir, state, statePath, args });
    return;
  }
  if (args.composedMerge) {
    ensureStateDefaults(state);
    const evidence = prepareComposedMergeProof({
      repoRoot,
      commonDir,
      state,
      statePath,
      mergeCommit: args.composedMerge,
    });
    console.log(`[worktree-finish-core] Composed merge proof sealed: ${evidence.artifactPath}`);
    console.log(`[worktree-finish-core] Artifact SHA256: ${evidence.artifactSha256}`);
    requestCleanupDecision(state, statePath);
  }
  if (args.successorLineage) {
    const successorEvidence = prepareRewrittenSuccessorCleanup({
      repoRoot,
      commonDir,
      state,
      statePath,
      manifestPath: args.successorLineage,
      preserveLocalOnly: args.preserveLocalOnly,
    });
    ensureStateDefaults(state);
    performCleanup({ repoRoot, state, statePath, cleanupDecision: args.cleanup });
    finalizeSuccessorCleanup({ commonDir, state, statePath, evidence: successorEvidence });
    console.log("[worktree-finish-core] FINISH completed with rewritten successor supersession.");
    return;
  }

  ensureStateDefaults(state);
  beginPublishedContinuation({
    repoRoot,
    state,
    statePath,
    requested: args.continuePublished,
  });
  resumeTaskConflictResolution({
    repoRoot,
    state,
    statePath,
    requested: args.resolveConflicts,
  });
  adoptFailedPublishRetryHead({
    repoRoot,
    state,
    statePath,
    publishMain: args.publishMain,
  });
  normalizePreviewStateForFinish(state);
  const trizSummary = typeof args.trizSummary === "string" ? args.trizSummary.trim() : "";
  if (trizSummary.length > 0) {
    const appliedAt = toIsoDateTime(new Date());
    markTrizApplied({
      state,
      timestamp: appliedAt,
      summary: trizSummary,
    });
    appendTrizAppliedArtifacts({
      repoRoot,
      state,
      timestamp: appliedAt,
      summary: trizSummary,
    });
  }
  saveState(statePath, state);

  if (state.commitSha) {
    const reconciliationRoot = typeof state.worktreePath === "string" && fs.existsSync(state.worktreePath)
      ? state.worktreePath
      : currentBranch === state.branch
        ? repoRoot
        : null;
    if (reconciliationRoot) {
      const reconciliation = reconcilePostCommitOperationalResidue({
        repoRoot: reconciliationRoot,
        commonDir,
        state,
        statePath,
      });
      assertPostCommitReconciliationClean(reconciliation);
    }
  }
  if (reopenPublishedRecoveryState(state)) {
    saveState(statePath, state);
  }

  if (state.mainPublishStatus === "fail" && args.publishMain !== "retry") {
    requestMainPublishRetry({ state, statePath });
  }

  if (state.pendingCleanupDecision) {
    if (state.mainPublishStatus !== "done") {
      performMainMergeAndPublish({
        repoRoot,
        commonDir,
        state,
        statePath,
      });
    }
    if (state.mainPublishStatus !== "done") {
      requestMainPublishRetry({ state, statePath });
    }
    const successorEvidence = args.successorCommit
      ? prepareSuccessorCleanup({
          repoRoot,
          commonDir,
          state,
          statePath,
          successorCommit: args.successorCommit,
          preserveLocalOnly: args.preserveLocalOnly,
        })
      : null;
    const standardCleanupEvidence = !successorEvidence && args.cleanup === "yes"
      ? prepareStandardCleanup({ repoRoot, commonDir, state, statePath })
      : null;
    performCleanup({
      repoRoot,
      state,
      statePath,
      cleanupDecision: args.cleanup,
    });
    if (successorEvidence && args.cleanup === "yes") {
      finalizeSuccessorCleanup({
        commonDir,
        state,
        statePath,
        evidence: successorEvidence,
      });
    }
    if (standardCleanupEvidence) {
      finalizeStandardCleanup({
        commonDir,
        state,
        statePath,
        evidence: standardCleanupEvidence,
      });
    }
    console.log("[worktree-finish-core] FINISH completed.");
    return;
  }

  if (!state.commitSha) {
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
      if (qaRetryResult.status === "needs_retry_decision") {
        requestQaDecision(state, statePath);
      }
      if (qaRetryResult.status === "blocked") {
        printQaFailureReport({
          classification: qaRetryResult.classification,
          qaSummary: qaRetryResult.qaSummary,
        });
        process.exit(EXIT_QA_BLOCKED);
      }
    } else if (state.pendingQaDecision && args.decision === "skip") {
      throw new Error("Режим --decision skip больше не поддерживается: finish не коммитит task-ветку при failed task QA.");
    } else if (!state.pendingQaDecision) {
      const headSha = getHeadSha(repoRoot);
      const snapshotDigest = computeWorktreeSnapshotDigest(repoRoot);
      const inputsDigest = computeQaInputsDigest(repoRoot);
      if (canReuseQaCheckpoint({ state, headSha, snapshotDigest, inputsDigest })) {
        state.qaFinalStatus = "pass";
        state.pendingQaDecision = false;
        clearQaFailureState(state);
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
            snapshot_digest: snapshotDigest,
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
        if (qaResult.status === "needs_retry_decision") {
          requestQaDecision(state, statePath);
        }
        if (qaResult.status === "blocked") {
          printQaFailureReport({
            classification: qaResult.classification,
            qaSummary: qaResult.qaSummary,
          });
          process.exit(EXIT_QA_BLOCKED);
        }
      }
    }

    performCommitAndPush({
      repoRoot,
      state,
      statePath,
      forcedType: args.type,
      forcedDescription: args.description,
    });
  }

  if (state.mainPublishStatus === "fail" && args.publishMain !== "retry") {
    requestMainPublishRetry({ state, statePath });
  }

  if (state.localMainMergeStatus !== "done" || state.mainPublishStatus !== "done") {
    performMainMergeAndPublish({
      repoRoot,
      commonDir,
      state,
      statePath,
    });
  }

  if (state.mainPublishStatus !== "done") {
    requestMainPublishRetry({ state, statePath });
  }

  const standardCleanupEvidence = args.cleanup === "yes"
    ? prepareStandardCleanup({ repoRoot, commonDir, state, statePath })
    : null;
  performCleanup({
    repoRoot,
    state,
    statePath,
    cleanupDecision: args.cleanup,
  });
  if (standardCleanupEvidence) {
    finalizeStandardCleanup({
      commonDir,
      state,
      statePath,
      evidence: standardCleanupEvidence,
    });
  }

  console.log("[worktree-finish-core] FINISH completed.");
  }, { fresh: true });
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
  parseLastJsonObject,
  prepareFinishProfileInventory,
  prepareStandardCleanup,
  finalizeStandardCleanup,
  performCleanup,
  assertComposedSuccessorSafetyState,
  assertComposedSuccessorTaskWorktreeExact,
  buildCleanupLifecycleSnapshot,
  buildComposedSuccessorSafetyState,
  buildLocalMergeResumeCommand,
  canReuseQaCheckpoint,
  classifyQaFailure,
  determineQaAttemptBudget,
  ensureStateDefaults,
  formatCommandFailureDetails,
  forecastMergeConflicts,
  beginPublishedContinuation,
  adoptExistingTaskHead,
  normalizePreviewStateForFinish,
  normalizeLegacyTaskHistoryDirtyState,
  parsePreviewRuntimeInfoFromLog,
  parseArgs,
  performLocalMainMerge,
  pullMainWithTaskHistoryNormalization,
  readFinishProfile,
  refreshCleanupStateAfterLock,
  isFailedPostCleanupVerificationRetryCandidate,
  reopenKeptCleanupDecision,
  removeTaskWorktreeForCleanup,
  resetFailedPublishForNewHead,
  resumeTaskConflictResolution,
  commitConflictQaRepair,
  startTaskConflictResolution,
  resolveControlRoot,
  resolveFinishTaskState,
  restoreGeneratedDependencyArtifacts,
  shouldRunTaskQaPhase,
  validateSuccessorCleanupArgs,
  withComposedSuccessorCleanupBoundary,
  run,
};
