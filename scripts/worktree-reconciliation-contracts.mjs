import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, nested]) => `${JSON.stringify(key)}:${stableStringify(nested)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
};

export const sha256Json = (value) => crypto.createHash("sha256").update(stableStringify(value)).digest("hex");

const runGit = (repoRoot, args, { allowFailure = false } = {}) => {
  const result = spawnSync("git", args, { cwd: repoRoot, encoding: "utf8" });
  if (!allowFailure && result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${(result.stderr || result.stdout || "unknown error").trim()}`);
  }
  return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
};

const assertExactCommit = (repoRoot, value, label) => {
  const normalized = String(value ?? "").trim();
  if (!/^[0-9a-f]{40}$/.test(normalized)) throw new Error(`${label} must be an exact 40-character SHA.`);
  const resolved = runGit(repoRoot, ["rev-parse", "--verify", `${normalized}^{commit}`]).stdout.trim();
  if (resolved !== normalized) throw new Error(`${label} is not the exact resolved commit.`);
  return normalized;
};

const assertAncestor = (repoRoot, ancestorSha, descendantSha, label) => {
  const result = runGit(repoRoot, ["merge-base", "--is-ancestor", ancestorSha, descendantSha], { allowFailure: true });
  if (result.status !== 0) throw new Error(`${label}: ${descendantSha} is not a descendant of ${ancestorSha}.`);
};

export const readApprovedIgnoredManifest = ({ repoRoot, manifestPath, type }) => {
  const root = path.resolve(repoRoot);
  const resolvedPath = path.resolve(root, manifestPath);
  if (resolvedPath === root || !resolvedPath.startsWith(`${root}${path.sep}`)) {
    throw new Error("Approval manifest must stay inside the repository.");
  }
  const stat = fs.lstatSync(resolvedPath);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("Approval manifest must be a regular non-symlink file.");
  const relativePath = path.relative(root, resolvedPath).replaceAll("\\", "/");
  const ignored = runGit(root, ["check-ignore", "--quiet", "--no-index", relativePath], { allowFailure: true });
  if (ignored.status !== 0) throw new Error(`Approval manifest must be ignored: ${relativePath}`);
  const manifest = JSON.parse(fs.readFileSync(resolvedPath, "utf8"));
  if (manifest?.schemaVersion !== 1 || manifest?.type !== type) {
    throw new Error(`Approval manifest must use schemaVersion=1 and type=${type}.`);
  }
  if (manifest?.approval?.ownerConfirmed !== true || !String(manifest?.approval?.confirmedAt ?? "").trim()) {
    throw new Error("Approval manifest lacks explicit owner confirmation metadata.");
  }
  return { manifest, manifestPath: resolvedPath, manifestSha256: sha256Json(manifest) };
};

export const readTaskRuntimeEvents = ({ commonDir, taskId }) => {
  const eventsPath = path.join(commonDir, "codex-task-pipeline", "history", "events.ndjson");
  if (!fs.existsSync(eventsPath)) return [];
  return fs.readFileSync(eventsPath, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((event) => event?.taskId === taskId);
};

const requirePublishedHistory = ({ events, taskCommitSha, publishedMainSha, verifiedMainSha }) => {
  const committed = events.some((event) => event.eventName === "COMMIT_PUSH" && event.fields?.commit_sha === taskCommitSha);
  const merged = events.some((event) => event.eventName === "MERGE_MAIN" && String(event.fields?.status ?? "").startsWith("SUCCESS"));
  const pushed = events.some((event) => event.eventName === "PUSH_MAIN"
    && String(event.fields?.status ?? "").startsWith("SUCCESS")
    && event.fields?.commit_sha === publishedMainSha);
  const verified = events.some((event) => ["MAIN_EQUIVALENCE", "MAIN_VERIFY"].includes(event.eventName)
    && event.fields?.main_sha === verifiedMainSha);
  if (!committed || !merged || !pushed || !verified) {
    throw new Error("Runtime history must contain exact COMMIT_PUSH, MERGE_MAIN, PUSH_MAIN and MAIN_VERIFY/MAIN_EQUIVALENCE evidence.");
  }
};

export const validateLegacyStateReconciliation = ({ repoRoot, state, manifest, events }) => {
  if (manifest.taskId !== state.taskId || manifest.branch !== state.branch) throw new Error("Manifest task identity mismatch.");
  if (manifest.expectedStateSha256 !== sha256Json(state)) throw new Error("Task state changed after manifest approval.");
  const taskCommitSha = assertExactCommit(repoRoot, manifest.taskCommitSha, "taskCommitSha");
  const currentMainSha = assertExactCommit(repoRoot, manifest.currentMainSha, "currentMainSha");
  const baseSha = assertExactCommit(repoRoot, manifest.baseSha, "baseSha");
  const headSha = runGit(repoRoot, ["rev-parse", "HEAD"]).stdout.trim();
  const originMainSha = runGit(repoRoot, ["rev-parse", "origin/main"]).stdout.trim();
  if (headSha !== currentMainSha || originMainSha !== currentMainSha) throw new Error("Canonical main/origin/main changed after manifest approval.");
  if (state.commitSha !== taskCommitSha || state.mainPublishStatus !== "done") throw new Error("Task is not the exact published task from the manifest.");
  if (!state.worktreePath || !fs.existsSync(state.worktreePath)) throw new Error("Exact task worktree is required for reconciliation.");
  if (runGit(state.worktreePath, ["status", "--porcelain"]).stdout.trim()) throw new Error("Task worktree must be clean.");
  if (runGit(state.worktreePath, ["rev-parse", "HEAD"]).stdout.trim() !== taskCommitSha) throw new Error("Task worktree is not at taskCommitSha.");
  const parents = runGit(repoRoot, ["rev-list", "--parents", "-n", "1", taskCommitSha]).stdout.trim().split(/\s+/).slice(1);
  if (parents.length !== 1 || parents[0] !== baseSha) throw new Error("Task commit must have exactly one parent equal to baseSha.");
  if (state.startedSha && state.startedSha !== baseSha) throw new Error("Existing startedSha conflicts with approved baseSha.");
  if (state.baseSha && state.baseSha !== baseSha) throw new Error("Existing baseSha conflicts with approved baseSha.");
  if (state.qaFinalStatus !== "pass" || !state.qaLastPassSha) throw new Error("Exact task QA evidence is missing.");
  if (state.previewStatus === "prepared" && state.previewPreparedSha !== state.qaLastPassSha) {
    throw new Error("Prepared preview is not tied to the exact QA checkpoint.");
  }
  requirePublishedHistory({
    events,
    taskCommitSha,
    publishedMainSha: state.mainPublishCommitSha,
    verifiedMainSha: currentMainSha,
  });
  return { taskCommitSha, currentMainSha, baseSha };
};

export const applyLegacyStateReconciliation = ({ state, proof, manifestSha256, manifestPath, now }) => {
  const previousStateSha256 = sha256Json(state);
  state.startedSha = proof.baseSha;
  state.baseSha = proof.baseSha;
  if (state.status === "merged") state.status = "finished";
  state.cleanupStatus = "failed";
  state.pendingCleanupDecision = true;
  const record = {
    version: 1,
    reconciledAt: now,
    manifestPath,
    manifestSha256,
    previousStateSha256,
    taskCommitSha: proof.taskCommitSha,
    currentMainSha: proof.currentMainSha,
    baseSha: proof.baseSha,
    result: "legacy_state_reconciled_cleanup_still_pending",
  };
  state.legacyStateReconciliations = [...(state.legacyStateReconciliations ?? []), record];
  return record;
};

const compatibilityProofFromState = (state) => {
  if (!state.equivalenceMainSha || !state.successorCommitSha || !state.successorAncestryDigest) return null;
  return {
    version: 1,
    proofMethod: state.equivalenceMode,
    taskCommitSha: state.commitSha,
    successorCommitSha: state.successorCommitSha,
    mainSha: state.equivalenceMainSha,
    taskBaseSha: state.successorTaskBaseSha,
    taskPatchId: state.successorTaskPatchId,
    ancestryDigest: state.successorAncestryDigest,
    changedFiles: state.successorChangedFiles,
    acceptanceCommands: state.successorAcceptanceCommands,
  };
};

export const resolvePreviousSuccessorProof = (state) => {
  const chain = Array.isArray(state.successorLineageProofs) ? state.successorLineageProofs : [];
  return chain.at(-1) ?? compatibilityProofFromState(state);
};

export const validateSuccessorLineageRefresh = ({ repoRoot, state, manifest, events }) => {
  if (manifest.taskId !== state.taskId || manifest.branch !== state.branch) throw new Error("Manifest task identity mismatch.");
  if (manifest.expectedStateSha256 !== sha256Json(state)) throw new Error("Task state changed after refresh approval.");
  const previousProof = resolvePreviousSuccessorProof(state);
  if (!previousProof) throw new Error("A sealed previous successor proof is required before refresh.");
  const previousProofSha256 = sha256Json(previousProof);
  if (manifest.previousProofSha256 !== previousProofSha256) throw new Error("Previous successor proof changed after approval.");
  const previousMainSha = assertExactCommit(repoRoot, manifest.previousMainSha, "previousMainSha");
  const newMainSha = assertExactCommit(repoRoot, manifest.newMainSha, "newMainSha");
  if (previousProof.mainSha !== previousMainSha) throw new Error("Previous proof main does not match the manifest.");
  const headSha = runGit(repoRoot, ["rev-parse", "HEAD"]).stdout.trim();
  const originMainSha = runGit(repoRoot, ["rev-parse", "origin/main"]).stdout.trim();
  if (headSha !== newMainSha || originMainSha !== newMainSha) throw new Error("Canonical main/origin/main changed after refresh approval.");
  assertAncestor(repoRoot, previousMainSha, newMainSha, "Successor refresh ancestry gap");
  const previousHistory = events.some((event) => event.eventName === "MAIN_EQUIVALENCE"
    && event.fields?.main_sha === previousMainSha
    && event.fields?.successor_commit === previousProof.successorCommitSha
    && event.fields?.ancestry_digest === previousProof.ancestryDigest);
  if (!previousHistory) throw new Error("Previous sealed proof is missing from append-only runtime history.");
  return { previousProof, previousProofSha256, previousMainSha, newMainSha };
};

/**
 * @param {{
 *   state: Record<string, any>;
 *   proof: Record<string, any>;
 *   previousProofSha256?: string | null;
 *   manifest?: {manifestSha256?: string | null; manifestPath?: string | null} | null;
 *   now: string;
 * }} input
 */
export const appendSuccessorLineageProof = ({ state, proof, previousProofSha256 = null, manifest = null, now }) => {
  const record = {
    version: 1,
    recordedAt: now,
    proofMethod: proof.proofMethod,
    taskCommitSha: proof.taskCommitSha,
    successorCommitSha: proof.successorCommitSha,
    mainSha: proof.mainSha,
    taskBaseSha: proof.taskBaseSha,
    taskPatchId: proof.taskPatchId,
    ancestryDigest: proof.ancestryDigest,
    changedFiles: [...proof.changedFiles],
    acceptanceCommands: [...(proof.acceptanceCommands ?? [])],
    previousProofSha256,
    manifestSha256: manifest?.manifestSha256 ?? null,
    manifestPath: manifest?.manifestPath ?? null,
  };
  const prior = Array.isArray(state.successorLineageProofs) ? state.successorLineageProofs : [];
  state.successorLineageProofs = [...prior, record];
  state.equivalenceMode = record.proofMethod;
  state.equivalenceMainSha = record.mainSha;
  state.successorCommitSha = record.successorCommitSha;
  state.successorTaskBaseSha = record.taskBaseSha;
  state.successorTaskPatchId = record.taskPatchId;
  state.successorAncestryDigest = record.ancestryDigest;
  state.successorChangedFiles = record.changedFiles;
  state.successorAcceptanceCommands = record.acceptanceCommands;
  return record;
};
