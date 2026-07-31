import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { encodeBranchName } from "./worktree-task-utils.mjs";
import { readTaskRuntimeEvents, sha256Json } from "./worktree-reconciliation-contracts.mjs";

const OPERATIONAL_PATHS = [
  "CODEX_MEMORY.md",
  "Docs/qa-implementation-log.md",
  "Docs/task-history.md",
  "Docs/triz-usage-log.md",
];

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

const getParents = (repoRoot, commitSha) => runGit(repoRoot, ["rev-list", "--parents", "-n", "1", commitSha])
  .stdout.trim().split(/\s+/).slice(1);

const normalizePathList = (value, label) => {
  if (!Array.isArray(value) || value.length === 0) throw new Error(`${label} must be a non-empty path array.`);
  const normalized = value.map((entry) => String(entry ?? "").trim().replaceAll("\\", "/").replace(/^\.\//, ""));
  for (const entry of normalized) {
    if (!entry || path.posix.isAbsolute(entry) || entry.split("/").includes("..")) {
      throw new Error(`${label} contains an unsafe path: ${entry || "<empty>"}.`);
    }
  }
  const unique = [...new Set(normalized)].sort();
  if (unique.length !== normalized.length || normalized.some((entry, index) => entry !== unique[index])) {
    throw new Error(`${label} must be sorted and contain unique paths.`);
  }
  return unique;
};

const functionalChangedPaths = (repoRoot, baseSha, commitSha) => {
  const pathspecs = [".", ...OPERATIONAL_PATHS.map((entry) => `:(exclude)${entry}`)];
  return runGit(repoRoot, ["diff", "--name-only", "-z", `${baseSha}..${commitSha}`, "--", ...pathspecs])
    .stdout.split("\0").filter(Boolean).sort();
};

const assertSamePaths = (actual, expected, label) => {
  if (actual.length !== expected.length || actual.some((entry, index) => entry !== expected[index])) {
    throw new Error(`${label} mismatch. Expected: ${expected.join(", ")}. Actual: ${actual.join(", ")}.`);
  }
};

const assertLinearRange = (repoRoot, baseSha, commitSha, label) => {
  assertAncestor(repoRoot, baseSha, commitSha, `${label} ancestry gap`);
  const commits = runGit(repoRoot, ["rev-list", "--reverse", "--ancestry-path", `${baseSha}..${commitSha}`])
    .stdout.trim().split("\n").filter(Boolean);
  let expectedParent = baseSha;
  for (const commit of commits) {
    const parents = getParents(repoRoot, commit);
    if (parents.length !== 1 || parents[0] !== expectedParent) {
      throw new Error(`${label} must be a linear, merge-free range rooted at ${baseSha}.`);
    }
    expectedParent = commit;
  }
  if (commits.length === 0 || commits.at(-1) !== commitSha) {
    throw new Error(`${label} does not terminate at its declared commit.`);
  }
  return commits;
};

const blobAt = (repoRoot, commitSha, filePath) => {
  const result = runGit(repoRoot, ["rev-parse", "--verify", `${commitSha}:${filePath}`], { allowFailure: true });
  return result.status === 0 ? result.stdout.trim() : null;
};

const loadTaskState = (commonDir, branch) => {
  const statePath = path.join(commonDir, "codex-task-pipeline", "tasks", `${encodeBranchName(branch)}.json`);
  if (!fs.existsSync(statePath)) throw new Error(`Successor task state is missing: ${branch}.`);
  return { statePath, state: JSON.parse(fs.readFileSync(statePath, "utf8")) };
};

const requireSuccessorHistory = ({ commonDir, state }) => {
  const events = readTaskRuntimeEvents({ commonDir, taskId: state.taskId });
  const committed = events.some((event) => event.eventName === "COMMIT_PUSH"
    && event.fields?.commit_sha === state.commitSha
    && event.fields?.push_status === "ok");
  const merged = events.some((event) => event.eventName === "MERGE_MAIN"
    && String(event.fields?.status ?? "").startsWith("SUCCESS"));
  const pushed = events.some((event) => event.eventName === "PUSH_MAIN"
    && String(event.fields?.status ?? "").startsWith("SUCCESS")
    && event.fields?.commit_sha === state.mainPublishCommitSha);
  const finished = events.some((event) => event.eventName === "FINISH"
    && event.fields?.commit_sha === state.commitSha);
  if (!committed || !merged || !pushed || !finished) {
    throw new Error(`Successor ${state.taskId} lacks exact COMMIT_PUSH, MERGE_MAIN, PUSH_MAIN or FINISH history.`);
  }
};

const assertSuccessorState = ({ repoRoot, commonDir, entry, state, baseSha, commitSha, currentMainSha }) => {
  if (entry.expectedStateSha256 !== sha256Json(state)) {
    throw new Error(`Successor ${entry.taskId} state changed after manifest approval.`);
  }
  if (state.taskId !== entry.taskId || state.branch !== entry.branch) {
    throw new Error(`Successor ${entry.taskId} task identity mismatch.`);
  }
  if (state.startedSha !== baseSha || state.commitSha !== commitSha) {
    throw new Error(`Successor ${entry.taskId} base/commit state mismatch.`);
  }
  if (state.mainPublishStatus !== "done" || !state.mainPublishCommitSha) {
    throw new Error(`Successor ${entry.taskId} is not published.`);
  }
  const publishedMainSha = assertExactCommit(repoRoot, state.mainPublishCommitSha, `successors.${entry.taskId}.mainPublishCommitSha`);
  assertAncestor(repoRoot, commitSha, publishedMainSha, `Successor ${entry.taskId} publish ancestry gap`);
  assertAncestor(repoRoot, publishedMainSha, currentMainSha, `Successor ${entry.taskId} current-main ancestry gap`);
  if (state.qaFinalStatus !== "pass" || !state.qaLastPassSha) {
    throw new Error(`Successor ${entry.taskId} lacks passing QA provenance.`);
  }
  const qaSha = assertExactCommit(repoRoot, state.qaLastPassSha, `successors.${entry.taskId}.qaLastPassSha`);
  assertAncestor(repoRoot, qaSha, commitSha, `Successor ${entry.taskId} QA ancestry gap`);
  if (functionalChangedPaths(repoRoot, qaSha, commitSha).length > 0) {
    throw new Error(`Successor ${entry.taskId} has functional changes after its QA checkpoint.`);
  }
  if (!["done", "passed", "skipped"].includes(state.cleanupStatus)) {
    throw new Error(`Successor ${entry.taskId} is not in a terminal finish state.`);
  }
  requireSuccessorHistory({ commonDir, state });
};

const assertNoUndeclaredPathMutations = ({ repoRoot, firstBaseSha, currentMainSha, originalPaths, allowedCommits }) => {
  const commits = runGit(repoRoot, ["rev-list", "--reverse", "--topo-order", `${firstBaseSha}..${currentMainSha}`])
    .stdout.trim().split("\n").filter(Boolean);
  for (const commitSha of commits) {
    if (allowedCommits.has(commitSha)) continue;
    const parents = getParents(repoRoot, commitSha);
    if (parents.length === 1) {
      const changed = runGit(repoRoot, ["diff", "--name-only", "-z", parents[0], commitSha, "--", ...originalPaths])
        .stdout.split("\0").filter(Boolean);
      if (changed.length > 0) {
        throw new Error(`Undeclared commit ${commitSha} changed superseded paths: ${changed.join(", ")}.`);
      }
      continue;
    }
    if (parents.length < 2) throw new Error(`Unexpected root commit in successor audit: ${commitSha}.`);
    const customResolved = originalPaths.filter((filePath) => {
      const resultBlob = blobAt(repoRoot, commitSha, filePath);
      return !parents.map((parentSha) => blobAt(repoRoot, parentSha, filePath)).includes(resultBlob);
    });
    if (customResolved.length > 0) {
      throw new Error(`Undeclared merge ${commitSha} custom-resolved superseded paths: ${customResolved.join(", ")}.`);
    }
  }
};

/**
 * Proves an explicit owner-approved supersession. This is not Git commit equivalence:
 * the original commit is allowed to be absent from current main.
 */
export const proveRewrittenSuccessorLineage = ({ repoRoot, commonDir, state, manifest }) => {
  if (manifest.taskId !== state.taskId || manifest.branch !== state.branch) {
    throw new Error("Manifest task identity mismatch.");
  }
  if (manifest.expectedStateSha256 !== sha256Json(state)) {
    throw new Error("Original task state changed after manifest approval.");
  }
  const taskCommitSha = assertExactCommit(repoRoot, manifest.taskCommitSha, "taskCommitSha");
  const taskBaseSha = assertExactCommit(repoRoot, manifest.taskBaseSha, "taskBaseSha");
  const currentMainSha = assertExactCommit(repoRoot, manifest.currentMainSha, "currentMainSha");
  const headSha = runGit(repoRoot, ["rev-parse", "HEAD"]).stdout.trim();
  const originMainSha = runGit(repoRoot, ["rev-parse", "origin/main"]).stdout.trim();
  if (headSha !== currentMainSha || originMainSha !== currentMainSha) {
    throw new Error("Canonical main/origin/main changed after manifest approval.");
  }
  if (state.commitSha !== taskCommitSha || state.startedSha !== taskBaseSha) {
    throw new Error("Original task base/commit state mismatch.");
  }
  if (!state.worktreePath || !fs.existsSync(state.worktreePath)) {
    throw new Error("Exact original task worktree is required.");
  }
  if (runGit(state.worktreePath, ["status", "--porcelain"]).stdout.trim()) {
    throw new Error("Original task worktree must be clean.");
  }
  if (runGit(state.worktreePath, ["rev-parse", "HEAD"]).stdout.trim() !== taskCommitSha) {
    throw new Error("Original task worktree is not at taskCommitSha.");
  }
  const taskParents = getParents(repoRoot, taskCommitSha);
  if (taskParents.length !== 1 || taskParents[0] !== taskBaseSha) {
    throw new Error("Original task commit must have exactly one parent equal to taskBaseSha.");
  }
  const originalPaths = functionalChangedPaths(repoRoot, taskBaseSha, taskCommitSha);
  if (originalPaths.length === 0) throw new Error("Original task has no functional tracked paths to supersede.");

  if (!Array.isArray(manifest.successors) || manifest.successors.length === 0) {
    throw new Error("Manifest must declare at least one successor task range.");
  }
  const allowedCommits = new Set();
  const declaredUnion = new Set();
  const lastCommitByPath = new Map();
  const successorProofs = [];
  let previousCommitSha = null;
  let firstBaseSha = null;

  for (const [index, entry] of manifest.successors.entries()) {
    if (!entry?.taskId || !entry?.branch || !entry?.expectedStateSha256) {
      throw new Error(`successors[${index}] lacks exact task identity or state hash.`);
    }
    const baseSha = assertExactCommit(repoRoot, entry.baseSha, `successors[${index}].baseSha`);
    const commitSha = assertExactCommit(repoRoot, entry.commitSha, `successors[${index}].commitSha`);
    const declaredPaths = normalizePathList(entry.paths, `successors[${index}].paths`);
    const { state: successorState } = loadTaskState(commonDir, entry.branch);
    assertSuccessorState({ repoRoot, commonDir, entry, state: successorState, baseSha, commitSha, currentMainSha });
    if (index === 0) {
      assertAncestor(repoRoot, taskBaseSha, baseSha, "First successor base ancestry gap");
      firstBaseSha = baseSha;
    } else {
      assertAncestor(repoRoot, previousCommitSha, baseSha, `Successor ${entry.taskId} order gap`);
    }
    const rangeCommits = assertLinearRange(repoRoot, baseSha, commitSha, `Successor ${entry.taskId}`);
    rangeCommits.forEach((sha) => allowedCommits.add(sha));
    assertAncestor(repoRoot, commitSha, currentMainSha, `Successor ${entry.taskId} is not published in current main`);
    const actualPaths = functionalChangedPaths(repoRoot, baseSha, commitSha);
    assertSamePaths(actualPaths, declaredPaths, `Successor ${entry.taskId} declared paths`);
    const coveredOriginalPaths = declaredPaths.filter((filePath) => originalPaths.includes(filePath));
    if (coveredOriginalPaths.length === 0) {
      throw new Error(`Successor ${entry.taskId} does not change any original task path.`);
    }
    for (const filePath of coveredOriginalPaths) {
      declaredUnion.add(filePath);
      lastCommitByPath.set(filePath, commitSha);
    }
    successorProofs.push({
      taskId: entry.taskId,
      branch: entry.branch,
      baseSha,
      commitSha,
      paths: declaredPaths,
      coveredOriginalPaths,
      rangeCommits,
    });
    previousCommitSha = commitSha;
  }

  assertSamePaths([...declaredUnion].sort(), originalPaths, "Declared successor coverage");
  assertNoUndeclaredPathMutations({ repoRoot, firstBaseSha, currentMainSha, originalPaths, allowedCommits });
  for (const filePath of originalPaths) {
    const successorBlob = blobAt(repoRoot, lastCommitByPath.get(filePath), filePath);
    const mainBlob = blobAt(repoRoot, currentMainSha, filePath);
    if (successorBlob !== mainBlob) {
      throw new Error(`Current main does not preserve the last declared successor blob for ${filePath}.`);
    }
  }

  const proof = {
    version: 1,
    proofMethod: "declared_rewritten_successor_lineage",
    result: "superseded_verified",
    taskCommitSha,
    taskBaseSha,
    currentMainSha,
    originalPaths,
    successors: successorProofs,
  };
  return { ...proof, proofDigest: crypto.createHash("sha256").update(JSON.stringify(proof)).digest("hex") };
};
