import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { sha256Json } from "./worktree-reconciliation-contracts.mjs";

const runGit = (repoRoot, args, { allowFailure = false } = {}) => {
  const result = spawnSync("git", args, { cwd: repoRoot, encoding: "utf8" });
  if (!allowFailure && result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${(result.stderr || result.stdout || "unknown error").trim()}`);
  }
  return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
};

const assertExactCommit = (repoRoot, value, label) => {
  const normalized = String(value ?? "").trim();
  if (!/^[0-9a-f]{40}$/.test(normalized)) {
    throw new Error(`${label} must be an exact 40-character SHA.`);
  }
  const resolved = runGit(repoRoot, ["rev-parse", "--verify", `${normalized}^{commit}`]).stdout.trim();
  if (resolved !== normalized) throw new Error(`${label} is not the exact resolved commit.`);
  return normalized;
};

const parentsOf = (repoRoot, commitSha) => runGit(repoRoot, ["rev-list", "--parents", "-n", "1", commitSha])
  .stdout.trim().split(/\s+/).slice(1);

const assertFirstParentAncestor = (repoRoot, ancestorSha, descendantSha, label) => {
  const commits = runGit(repoRoot, ["rev-list", "--first-parent", descendantSha]).stdout.split("\n").filter(Boolean);
  if (!commits.includes(ancestorSha)) {
    throw new Error(`${label}: ${ancestorSha} is not on the first-parent history of ${descendantSha}.`);
  }
};

const assertTaskRange = (repoRoot, startedSha, taskCommitSha) => {
  const commits = runGit(repoRoot, ["rev-list", "--reverse", "--ancestry-path", `${startedSha}..${taskCommitSha}`])
    .stdout.split("\n").filter(Boolean);
  if (commits.length === 0 || commits.at(-1) !== taskCommitSha) {
    throw new Error("Composed clean merge proof requires a non-empty task range ending at commitSha.");
  }
  let expectedParent = startedSha;
  for (const commitSha of commits) {
    const parents = parentsOf(repoRoot, commitSha);
    if (parents.length !== 1 || parents[0] !== expectedParent) {
      throw new Error("Composed clean merge proof requires a strict linear single-parent task range from startedSha.");
    }
    expectedParent = commitSha;
  }
  return commits;
};

const objectAt = (repoRoot, commitSha, filePath) => {
  const result = runGit(repoRoot, ["rev-parse", "--verify", `${commitSha}:${filePath}`], { allowFailure: true });
  if (result.status !== 0) return null;
  const objectSha = result.stdout.trim();
  const objectType = runGit(repoRoot, ["cat-file", "-t", objectSha]).stdout.trim();
  if (objectType !== "blob") {
    throw new Error(`Composed clean merge proof requires ${filePath} at ${commitSha} to resolve to a Git blob, found ${objectType}.`);
  }
  return objectSha;
};

const treeEntryAt = (repoRoot, commitSha, filePath) => {
  const result = runGit(repoRoot, ["--literal-pathspecs", "ls-tree", "-z", commitSha, "--", filePath]);
  if (!result.stdout) return null;
  const rawEntry = result.stdout.split("\0")[0] ?? "";
  const tabIndex = rawEntry.indexOf("\t");
  if (tabIndex < 0 || rawEntry.slice(tabIndex + 1) !== filePath) {
    throw new Error(`Direct task comparison could not parse the exact Git tree entry for ${JSON.stringify(filePath)}.`);
  }
  const [mode, objectType, objectSha] = rawEntry.slice(0, tabIndex).split(" ");
  const resolvedObjectType = runGit(repoRoot, ["cat-file", "-t", objectSha]).stdout.trim();
  if (objectType !== "blob" || resolvedObjectType !== "blob") {
    throw new Error(`Direct task comparison requires ${filePath} at ${commitSha} to resolve to a Git blob, found ${objectType}.`);
  }
  return `${mode} ${objectSha}`;
};

const requireBlobAt = (repoRoot, commitSha, filePath, label) => {
  const blobSha = objectAt(repoRoot, commitSha, filePath);
  if (!blobSha) {
    throw new Error(`Composed clean merge proof requires ${label} path ${filePath} to resolve to a Git blob; deleted paths are not accepted.`);
  }
  return blobSha;
};

const changedPaths = (repoRoot, baseSha, commitSha) => runGit(repoRoot, [
  "--literal-pathspecs",
  "diff",
  "--no-renames",
  "--name-only",
  "-z",
  baseSha,
  commitSha,
]).stdout.split("\0").filter(Boolean).sort();

const assertUnmodifiedGitObjectGraph = (repoRoot) => {
  if (runGit(repoRoot, ["replace", "-l"]).stdout.trim()) {
    throw new Error("Composed clean merge proof refuses active Git replacement refs.");
  }
  const graftsPathRaw = runGit(repoRoot, ["rev-parse", "--git-path", "info/grafts"]).stdout.trim();
  const graftsPath = path.isAbsolute(graftsPathRaw) ? graftsPathRaw : path.resolve(repoRoot, graftsPathRaw);
  if (fs.existsSync(graftsPath) && fs.readFileSync(graftsPath, "utf8").trim()) {
    throw new Error("Composed clean merge proof refuses active Git grafts.");
  }
};

export const sha256Bytes = (value) => crypto.createHash("sha256").update(value).digest("hex");

export const resolveComposedProofArtifactPath = (commonDir, taskId) => path.join(
  commonDir,
  "codex-task-pipeline",
  "artifacts",
  taskId,
  "composed-clean-merge-proof.json",
);

const readRuntimeHistoryEvents = (commonDir) => {
  const eventsPath = path.join(commonDir, "codex-task-pipeline", "history", "events.ndjson");
  if (!fs.existsSync(eventsPath)) return [];
  return fs.readFileSync(eventsPath, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
};

export const proveComposedCleanMerge = ({ repoRoot, state, mergeCommitish, currentMainCommitish }) => {
  assertUnmodifiedGitObjectGraph(repoRoot);
  if (!state?.startedSha || !state?.commitSha || !state?.mainPublishCommitSha) {
    throw new Error("Composed clean merge proof requires recorded startedSha, commitSha, and mainPublishCommitSha.");
  }
  if (state.localMainMergeStatus !== "done" || state.mainPublishStatus !== "done") {
    throw new Error("Composed clean merge proof requires completed local merge and main publication state.");
  }

  const startedSha = assertExactCommit(repoRoot, state.startedSha, "startedSha");
  const taskCommitSha = assertExactCommit(repoRoot, state.commitSha, "task commit");
  const mergeCommitSha = assertExactCommit(repoRoot, mergeCommitish, "merge commit");
  const acceptedMainSha = assertExactCommit(repoRoot, state.mainPublishCommitSha, "accepted main");
  const currentMainSha = assertExactCommit(repoRoot, currentMainCommitish, "current main");
  if (state.localMainMergeCommitSha !== mergeCommitSha) {
    throw new Error("Recorded localMainMergeCommitSha does not match the composed merge commit.");
  }

  const taskRangeCommitShas = assertTaskRange(repoRoot, startedSha, taskCommitSha);
  const mergeParents = parentsOf(repoRoot, mergeCommitSha);
  if (mergeParents.length !== 2 || mergeParents[1] !== taskCommitSha) {
    throw new Error("Composed clean merge proof requires pre-merge main first and the exact task tip second.");
  }
  const preMergeMainSha = mergeParents[0];
  const preMergeAncestry = runGit(repoRoot, ["merge-base", "--is-ancestor", startedSha, preMergeMainSha], {
    allowFailure: true,
  });
  if (preMergeAncestry.status !== 0) throw new Error("Pre-merge main does not descend from startedSha.");
  if (runGit(repoRoot, ["merge-base", "--is-ancestor", taskCommitSha, preMergeMainSha], { allowFailure: true }).status === 0) {
    throw new Error("Pre-merge main already contains the task tip.");
  }
  assertFirstParentAncestor(repoRoot, mergeCommitSha, acceptedMainSha, "Accepted-main merge ancestry gap");
  assertFirstParentAncestor(repoRoot, acceptedMainSha, currentMainSha, "Current-main accepted lineage gap");

  const generated = runGit(repoRoot, ["merge-tree", "--write-tree", preMergeMainSha, taskCommitSha], {
    allowFailure: true,
  });
  if (generated.status !== 0) throw new Error("Composed merge is not a conflict-free Git merge.");
  const generatedTreeSha = generated.stdout.trim().split("\n")[0] ?? "";
  const mergeTreeSha = runGit(repoRoot, ["rev-parse", `${mergeCommitSha}^{tree}`]).stdout.trim();
  if (generatedTreeSha !== mergeTreeSha) {
    throw new Error("Composed clean merge proof requires the exact Git-generated merge tree.");
  }

  const taskPaths = changedPaths(repoRoot, startedSha, taskCommitSha);
  if (taskPaths.length === 0) throw new Error("Composed clean merge proof requires a non-empty task change set.");
  const composedPaths = [];
  for (const filePath of taskPaths) {
    const baseBlob = objectAt(repoRoot, startedSha, filePath);
    const preMergeBlob = objectAt(repoRoot, preMergeMainSha, filePath);
    const taskBlob = requireBlobAt(repoRoot, taskCommitSha, filePath, "task tip");
    const mergeBlob = requireBlobAt(repoRoot, mergeCommitSha, filePath, "merge");
    const mergeEntry = treeEntryAt(repoRoot, mergeCommitSha, filePath);
    const acceptedEntry = treeEntryAt(repoRoot, acceptedMainSha, filePath);
    const currentEntry = treeEntryAt(repoRoot, currentMainSha, filePath);
    if (!mergeEntry || acceptedEntry !== mergeEntry || currentEntry !== mergeEntry) {
      throw new Error(`Current main does not preserve the composed merge tree entry for ${filePath}.`);
    }
    if (preMergeBlob !== baseBlob && mergeBlob !== taskBlob) composedPaths.push(filePath);
  }
  if (composedPaths.length === 0) {
    throw new Error("Composed clean merge proof requires at least one genuinely composed task path.");
  }

  const proof = {
    version: 1,
    status: "composed_clean_merge_verified",
    proofMethod: "historical_composed_clean_merge",
    startedSha,
    taskCommitSha,
    taskRangeCommitShas,
    mergeCommitSha,
    preMergeMainSha,
    generatedTreeSha,
    mergeTreeSha,
    acceptedMainSha,
    currentMainSha,
    taskPaths,
    composedPaths,
  };
  return { ...proof, proofDigest: sha256Json(proof) };
};

export const compareDirectTaskBlobs = ({ repoRoot, state, currentMainCommitish }) => {
  assertUnmodifiedGitObjectGraph(repoRoot);
  const startedSha = assertExactCommit(repoRoot, state.startedSha, "startedSha");
  const taskCommitSha = assertExactCommit(repoRoot, state.commitSha, "task commit");
  const acceptedMainSha = assertExactCommit(repoRoot, state.mainPublishCommitSha, "accepted main");
  const currentMainSha = assertExactCommit(repoRoot, currentMainCommitish, "current main");
  assertFirstParentAncestor(repoRoot, acceptedMainSha, currentMainSha, "Current-main accepted lineage gap");
  const taskPaths = changedPaths(repoRoot, startedSha, taskCommitSha);
  const mismatchedPaths = taskPaths.filter((filePath) => {
    const taskEntry = treeEntryAt(repoRoot, taskCommitSha, filePath);
    return taskEntry !== treeEntryAt(repoRoot, acceptedMainSha, filePath) ||
      taskEntry !== treeEntryAt(repoRoot, currentMainSha, filePath);
  });
  return { startedSha, taskCommitSha, currentMainSha, taskPaths, mismatchedPaths };
};

export const validateSealedComposedProof = ({ repoRoot, commonDir, state, currentMainCommitish }) => {
  const currentMainSha = assertExactCommit(repoRoot, currentMainCommitish, "current main");
  const expectedPath = resolveComposedProofArtifactPath(commonDir, state.taskId);
  if (state.composedMergeProofStatus !== "passed" || state.composedMergeProofPath !== expectedPath) {
    throw new Error("Cleanup requires a recorded composed-clean-merge proof for the exact task.");
  }
  if (!fs.existsSync(expectedPath)) {
    throw new Error(`Composed-clean-merge proof artifact is missing: ${expectedPath}`);
  }
  const rawArtifact = fs.readFileSync(expectedPath);
  const artifactSha256 = sha256Bytes(rawArtifact);
  if (artifactSha256 !== state.composedMergeProofSha256) {
    throw new Error("Composed-clean-merge proof artifact SHA256 does not match task state.");
  }
  const artifact = JSON.parse(rawArtifact.toString("utf8"));
  const proof = artifact?.proof;
  if (!proof || proof.currentMainSha !== currentMainSha || proof.proofDigest !== state.composedMergeProofDigest) {
    throw new Error("Composed-clean-merge proof artifact does not seal the current canonical main.");
  }
  const currentProof = proveComposedCleanMerge({
    repoRoot,
    state,
    mergeCommitish: proof.mergeCommitSha,
    currentMainCommitish: currentMainSha,
  });
  if (currentProof.proofDigest !== proof.proofDigest) {
    throw new Error("Composed-clean-merge proof no longer reproduces from the current Git object graph.");
  }
  const events = readRuntimeHistoryEvents(commonDir).filter((event) => event.taskId === state.taskId);
  const proofEvent = events.find((event) => (
    event.eventName === "COMPOSED_MERGE_PROOF" &&
    event.fields?.merge_sha === proof.mergeCommitSha &&
    event.fields?.main_sha === proof.currentMainSha &&
    event.fields?.proof_digest === proof.proofDigest &&
    event.fields?.artifact_sha256 === artifactSha256
  ));
  const mainVerifyEvent = events.find((event) => (
    event.eventName === "MAIN_VERIFY" &&
    event.fields?.status === "passed" &&
    event.fields?.main_sha === proof.currentMainSha &&
    event.fields?.mode === proof.proofMethod
  ));
  if (!proofEvent || !mainVerifyEvent) {
    throw new Error("Composed-clean-merge proof is not sealed by matching runtime-history events.");
  }
  return proof;
};
