#!/usr/bin/env node

import fs from "node:fs";
import { withWorkspaceMutation } from "./workspace-cycles.mjs";
import { assertSafeTaskStatePath, assertSafeTaskStateDirectory } from "./workspace-lock.mjs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { appendTaskHistoryEvent, resolveGitCommonDir, resolveRepoRoot } from "./worktree-history.mjs";
import { toIsoDateTime } from "./worktree-task-utils.mjs";
import { proveSuccessorCleanupLineage } from "./worktree-successor-equivalence.mjs";
import {
  appendSuccessorLineageProof,
  applyLegacyStateReconciliation,
  readApprovedIgnoredManifest,
  readTaskRuntimeEvents,
  sha256Json,
  validateLegacyStateReconciliation,
  validateSuccessorLineageRefresh,
} from "./worktree-reconciliation-contracts.mjs";

const run = (command, args, cwd, { allowFailure = false, inherit = false } = {}) => {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: inherit ? "inherit" : ["ignore", "pipe", "pipe"],
  });
  if (!allowFailure && result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed.`);
  return result;
};

const parseArgs = (argv) => {
  const parsed = { mode: null, taskId: null, manifest: null, cleanup: null, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "legacy" || arg === "successor-refresh") parsed.mode = arg;
    else if (arg === "--task-id") parsed.taskId = argv[++index] ?? null;
    else if (arg === "--manifest") parsed.manifest = argv[++index] ?? null;
    else if (arg === "--cleanup") parsed.cleanup = argv[++index] ?? null;
    else if (arg === "--help" || arg === "-h") parsed.help = true;
  }
  return parsed;
};

const loadExactState = ({ commonDir, taskId }) => {
  const tasksDir = path.join(commonDir, "codex-task-pipeline", "tasks");
  assertSafeTaskStateDirectory(tasksDir);
  const matches = fs.readdirSync(tasksDir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => {
      const statePath = path.join(tasksDir, name);
      assertSafeTaskStatePath(statePath);
      return { statePath, state: JSON.parse(fs.readFileSync(statePath, "utf8")) };
    })
    .filter(({ state }) => state.taskId === taskId);
  if (matches.length !== 1) throw new Error(`Expected one exact task state for ${taskId}; found ${matches.length}.`);
  return matches[0];
};

const writeState = (statePath, state) => {
  assertSafeTaskStatePath(statePath);
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
};

const parseLastJsonObject = (output) => {
  const lines = String(output ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      const parsed = JSON.parse(lines[index]);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch {
      // Continue to the structured verification result.
    }
  }
  return null;
};

export const executeReconciliation = ({ args, repoRoot = resolveRepoRoot() }) => {
  if (!args.mode || !args.taskId || !args.manifest || !["1", "yes"].includes(args.cleanup)) {
    throw new Error("Reconciliation is cleanup-only and requires mode, exact --task-id, --manifest and --cleanup 1.");
  }
  const branch = run("git", ["branch", "--show-current"], repoRoot).stdout.trim();
  if (branch !== "main") throw new Error("Reconciliation must run from canonical main.");
  if (run("git", ["status", "--porcelain"], repoRoot).stdout.trim()) {
    throw new Error("Reconciliation requires a clean canonical main worktree.");
  }

  const commonDir = resolveGitCommonDir(repoRoot);
  const { statePath, state } = loadExactState({ commonDir, taskId: args.taskId });
  return withWorkspaceMutation(commonDir, state, () => {
  run("git", ["fetch", "origin", "main"], repoRoot, { inherit: true });
  const events = readTaskRuntimeEvents({ commonDir, taskId: args.taskId });
  const now = toIsoDateTime(new Date());

  if (args.mode === "legacy") {
    const approval = readApprovedIgnoredManifest({
      repoRoot,
      manifestPath: args.manifest,
      type: "ganttbb-legacy-state-reconciliation",
    });
    const proof = validateLegacyStateReconciliation({ repoRoot, state, manifest: approval.manifest, events });
    const record = applyLegacyStateReconciliation({ state, proof, ...approval, now });
    writeState(statePath, state);
    appendTaskHistoryEvent({
      repoRoot,
      taskId: state.taskId,
      title: state.title,
      branch: state.branch,
      worktreePath: state.worktreePath,
      createdAt: state.createdAt,
      baseRef: state.baseRef,
      startedSha: state.startedSha,
      eventName: "LEGACY_STATE_RECONCILIATION",
      eventTimestamp: now,
      fields: { status: "passed", ...record },
    });
    return { mode: args.mode, status: "passed", proof: record };
  }

  const approval = readApprovedIgnoredManifest({
    repoRoot,
    manifestPath: args.manifest,
    type: "ganttbb-successor-lineage-refresh",
  });
  const validated = validateSuccessorLineageRefresh({ repoRoot, state, manifest: approval.manifest, events });
  const successorCommitSha = approval.manifest.successorCommitSha;
  if (successorCommitSha !== validated.previousProof.successorCommitSha) {
    throw new Error("Successor refresh cannot replace the previously approved successor commit.");
  }
  run("npm", ["run", "qa:agent"], repoRoot, { inherit: true });
  const acceptanceCommands = ["npm run qa:agent"];
  if (state.previewStatus === "prepared" || state.previewFrontendUrl) {
    run("npm", ["run", "qa:smoke:pr"], repoRoot, { inherit: true });
    acceptanceCommands.push("npm run qa:smoke:pr");
  }
  const proof = proveSuccessorCleanupLineage({
    repoRoot,
    taskCommitish: state.commitSha,
    successorCommitish: successorCommitSha,
    expectedBaseCommitish: state.startedSha,
    mainRef: approval.manifest.newMainSha,
  });
  const artifactDir = path.join(commonDir, "codex-task-pipeline", "artifacts", state.taskId);
  fs.mkdirSync(artifactDir, { recursive: true });
  const contextPath = path.join(artifactDir, `successor-refresh-${now.replace(/[: ]/g, "-")}-context.json`);
  fs.writeFileSync(contextPath, `${JSON.stringify({
    version: 1,
    phase: "preCleanup",
    taskId: state.taskId,
    branch: state.branch,
    commitSha: state.commitSha,
    successorCommitSha,
    mainSha: approval.manifest.newMainSha,
    worktreePath: state.worktreePath,
    mainWorktreePath: repoRoot,
  }, null, 2)}\n`, "utf8");
  const runtimeVerification = run("npm", [
    "run",
    "--silent",
    "task:finish:verify:pre",
    "--",
    "--phase",
    "preCleanup",
    "--context",
    contextPath,
  ], repoRoot, { allowFailure: true });
  const runtimeEvidence = parseLastJsonObject(runtimeVerification.stdout);
  if (runtimeVerification.status !== 0 || runtimeEvidence?.status !== "passed") {
    throw new Error("Successor refresh runtime/read-back verification failed.");
  }
  const record = appendSuccessorLineageProof({
    state,
    proof: { ...proof, acceptanceCommands },
    previousProofSha256: validated.previousProofSha256,
    manifest: approval,
    now,
  });
  state.equivalenceVerifiedAt = now;
  writeState(statePath, state);
  appendTaskHistoryEvent({
    repoRoot,
    taskId: state.taskId,
    title: state.title,
    branch: state.branch,
    worktreePath: state.worktreePath,
    createdAt: state.createdAt,
    baseRef: state.baseRef,
    startedSha: state.startedSha,
    eventName: "SUCCESSOR_LINEAGE_REFRESH",
    eventTimestamp: now,
    fields: {
      status: "passed",
      previous_proof_sha256: validated.previousProofSha256,
      previous_main_sha: validated.previousMainSha,
      main_sha: record.mainSha,
      successor_commit: record.successorCommitSha,
      ancestry_digest: record.ancestryDigest,
      manifest_sha256: approval.manifestSha256,
      proof_sha256: sha256Json(record),
      runtime_source_paths: runtimeEvidence.runtimeSourcePaths ?? [],
    },
  });
  return { mode: args.mode, status: "passed", proof: record };
  }, { fresh: true });
};

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write("Usage: node scripts/worktree-reconcile.mjs <legacy|successor-refresh> --task-id <id> --manifest <ignored.json> --cleanup 1\n");
  } else {
    try {
      process.stdout.write(`${JSON.stringify(executeReconciliation({ args }), null, 2)}\n`);
    } catch (error) {
      process.stderr.write(`${error instanceof Error ? error.message : "Reconciliation failed."}\n`);
      process.exitCode = 1;
    }
  }
}

export { parseArgs };
