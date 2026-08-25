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

const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, currentValue]) => `${JSON.stringify(key)}:${stableStringify(currentValue)}`).join(",")}}`;
  }
  return JSON.stringify(value);
};

const assertCanonicalRuntimeEvent = (event, label) => {
  if (
    !event ||
    event.schemaVersion !== 1 ||
    typeof event.taskId !== "string" ||
    !event.taskId.trim() ||
    typeof event.title !== "string" ||
    !event.title.trim() ||
    !(typeof event.branch === "string" || event.branch === null) ||
    !(typeof event.worktreePath === "string" || event.worktreePath === null) ||
    typeof event.createdAt !== "string" ||
    typeof event.baseRef !== "string" ||
    typeof event.startedSha !== "string" ||
    typeof event.eventName !== "string" ||
    !event.eventName.trim() ||
    typeof event.eventTimestamp !== "string" ||
    !event.fields ||
    typeof event.fields !== "object" ||
    Array.isArray(event.fields) ||
    !/^[0-9a-f]{40}$/.test(String(event.eventId ?? ""))
  ) {
    throw new Error(`${label} is not a canonical conveyor record.`);
  }
  const digestSource = [
    event.taskId,
    event.eventName,
    event.eventTimestamp,
    stableStringify(event.fields),
  ].join("|");
  const expectedEventId = crypto.createHash("sha1").update(digestSource).digest("hex");
  if (event.eventId !== expectedEventId) {
    throw new Error(`${label} has a runtime-history integrity mismatch.`);
  }
  return event;
};

const readRuntimeHistoryEvents = (commonDir) => {
  const eventsPath = path.join(commonDir, "codex-task-pipeline", "history", "events.ndjson");
  if (!fs.existsSync(eventsPath)) return [];
  return fs.readFileSync(eventsPath, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line, index) => {
      try {
        const event = JSON.parse(line);
        if (!event || typeof event !== "object" || Array.isArray(event)) {
          throw new Error("event is not an object");
        }
        return event;
      } catch (error) {
        throw new Error(`Unreadable runtime history event at ${eventsPath}:${index + 1}: ${error instanceof Error ? error.message : String(error)}`);
      }
    });
};

const readTaskStateRecords = (commonDir) => {
  const tasksDir = path.join(commonDir, "codex-task-pipeline", "tasks");
  if (!fs.existsSync(tasksDir)) return [];
  return fs.readdirSync(tasksDir)
    .filter((entry) => entry.endsWith(".json"))
    .map((entry) => {
      const statePath = path.join(tasksDir, entry);
      const raw = fs.readFileSync(statePath);
      try {
        return {
          stateFileName: entry,
          statePath,
          stateSha256: sha256Bytes(raw),
          state: JSON.parse(raw.toString("utf8")),
        };
      } catch (error) {
        throw new Error(`Unreadable managed task state ${statePath}: ${error instanceof Error ? error.message : String(error)}`);
      }
    });
};

export const readCanonicalRuntimeHistoryEvents = (commonDir, taskIds) => {
  const selectedTaskIds = new Set(Array.isArray(taskIds) ? taskIds : [taskIds]);
  return readRuntimeHistoryEvents(commonDir)
    .filter((event) => selectedTaskIds.has(event.taskId))
    .map((event, index) => assertCanonicalRuntimeEvent(event, `Runtime history event #${index + 1}`));
};

const normalizeManagedWorktreePath = (worktreePath) => {
  const suffix = [];
  let existingPath = path.resolve(worktreePath);
  while (!fs.existsSync(existingPath)) {
    const parentPath = path.dirname(existingPath);
    if (parentPath === existingPath) return path.resolve(worktreePath);
    suffix.unshift(path.basename(existingPath));
    existingPath = parentPath;
  }
  return path.join(fs.realpathSync(existingPath), ...suffix);
};

const assertCanonicalManagedTaskRegistry = (records) => {
  const uniqueKeys = [
    ["taskId", (state) => state.taskId],
    ["branch", (state) => state.branch],
    ["worktreePath", (state) => normalizeManagedWorktreePath(state.worktreePath)],
    ["localMainMergeCommitSha", (state) => state.localMainMergeCommitSha || null],
  ];
  for (const record of records) {
    const state = record.state;
    if (
      typeof state?.taskId !== "string" ||
      !state.taskId.trim() ||
      typeof state?.branch !== "string" ||
      !state.branch.startsWith("codex/") ||
      typeof state?.worktreePath !== "string" ||
      !path.isAbsolute(state.worktreePath) ||
      record.stateFileName !== `${encodeURIComponent(state.branch)}.json`
    ) {
      throw new Error(`Managed task state ${record.statePath} does not have a canonical task/branch/worktree identity.`);
    }
  }
  for (const [label, select] of uniqueKeys) {
    const seen = new Map();
    for (const record of records) {
      const value = select(record.state);
      if (!value) continue;
      const previous = seen.get(value);
      if (previous) {
        throw new Error(`Managed task registry ${label} is not unique: ${value}.`);
      }
      seen.set(value, record.statePath);
    }
  }
};

const assertExactGeneratedMerge = ({ repoRoot, mergeCommitSha, firstParentSha, secondParentSha, label }) => {
  const generated = runGit(repoRoot, ["merge-tree", "--write-tree", firstParentSha, secondParentSha], {
    allowFailure: true,
  });
  if (generated.status !== 0) throw new Error(`${label} is not a conflict-free Git merge.`);
  const generatedTreeSha = generated.stdout.trim().split("\n")[0] ?? "";
  const mergeTreeSha = runGit(repoRoot, ["rev-parse", `${mergeCommitSha}^{tree}`]).stdout.trim();
  if (generatedTreeSha !== mergeTreeSha) {
    throw new Error(`${label} requires the exact Git-generated merge tree.`);
  }
  return { generatedTreeSha, mergeTreeSha };
};

const commitsAfterOnFirstParent = (repoRoot, ancestorSha, descendantSha) => {
  assertFirstParentAncestor(repoRoot, ancestorSha, descendantSha, "Composed successor lineage gap");
  return runGit(repoRoot, ["rev-list", "--first-parent", "--reverse", `${ancestorSha}..${descendantSha}`])
    .stdout.split("\n").filter(Boolean);
};

const loadSealedComposedProof = ({ repoRoot, commonDir, state }) => {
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
  if (!proof || proof.proofDigest !== state.composedMergeProofDigest) {
    throw new Error("Composed-clean-merge proof artifact does not match task state.");
  }
  const currentProof = proveComposedCleanMerge({
    repoRoot,
    state,
    mergeCommitish: proof.mergeCommitSha,
    currentMainCommitish: proof.currentMainSha,
  });
  if (currentProof.proofDigest !== proof.proofDigest) {
    throw new Error("Composed-clean-merge proof no longer reproduces from the Git object graph.");
  }
  const events = readCanonicalRuntimeHistoryEvents(commonDir, state.taskId);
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
  const proof = loadSealedComposedProof({ repoRoot, commonDir, state });
  if (proof.currentMainSha !== currentMainSha) {
    throw new Error("Composed-clean-merge proof artifact does not seal the current canonical main.");
  }
  return proof;
};

export const validateHistoricalSealedComposedProof = ({
  repoRoot,
  commonDir,
  state,
  currentMainCommitish,
}) => {
  const currentMainSha = assertExactCommit(repoRoot, currentMainCommitish, "current main");
  const proof = loadSealedComposedProof({ repoRoot, commonDir, state });
  assertFirstParentAncestor(
    repoRoot,
    proof.currentMainSha,
    currentMainSha,
    "Historical composed proof current-main lineage gap",
  );
  return proof;
};

const selectRecordedTaskProvenance = ({ commonDir, state, taskCommitSha, mergeCommitSha, acceptedMainSha }) => {
  const taskId = state.taskId;
  const taskEvents = readCanonicalRuntimeHistoryEvents(commonDir, taskId);
  if (taskEvents.some((event) => (
    event.branch !== state.branch ||
    event.worktreePath !== state.worktreePath ||
    event.startedSha !== state.startedSha
  ))) {
    throw new Error(`Recorded task ${taskId} runtime provenance does not match its canonical task identity.`);
  }
  const commitEvent = taskEvents.find((event) => (
    event.eventName === "COMMIT_PUSH" &&
    event.fields?.commit_sha === taskCommitSha &&
    String(event.fields?.qa_status ?? "").toUpperCase() === "PASS"
  ));
  const mergeEvent = taskEvents.find((event) => (
    event.eventName === "MERGE_MAIN" &&
    event.fields?.merge_commit_sha === mergeCommitSha &&
    String(event.fields?.status ?? "").toUpperCase() === "SUCCESS"
  ));
  const publishEvent = taskEvents.find((event) => (
    event.eventName === "PUSH_MAIN" &&
    event.fields?.commit_sha === acceptedMainSha &&
    String(event.fields?.status ?? "").toUpperCase() === "SUCCESS" &&
    String(event.fields?.qa_status ?? "").toUpperCase() === "PASS"
  ));
  if (!commitEvent || !mergeEvent || !publishEvent) {
    throw new Error(`Recorded task ${taskId} lacks exact PASS commit/merge/publish runtime provenance.`);
  }
  return {
    commit: {
      eventId: commitEvent.eventId ?? null,
      commitSha: commitEvent.fields.commit_sha,
      qaStatus: commitEvent.fields.qa_status,
    },
    merge: {
      eventId: mergeEvent.eventId ?? null,
      mergeCommitSha: mergeEvent.fields.merge_commit_sha,
      status: mergeEvent.fields.status,
    },
    publish: {
      eventId: publishEvent.eventId ?? null,
      acceptedMainSha: publishEvent.fields.commit_sha,
      qaStatus: publishEvent.fields.qa_status,
      status: publishEvent.fields.status,
    },
  };
};

export const proveHistoricalRecordedTaskMerge = ({
  repoRoot,
  commonDir,
  state,
  currentMainCommitish,
}) => {
  assertUnmodifiedGitObjectGraph(repoRoot);
  if (
    typeof state?.taskId !== "string" ||
    !state.taskId.trim() ||
    typeof state?.branch !== "string" ||
    !state.branch.startsWith("codex/") ||
    !state.startedSha ||
    !state.commitSha ||
    !state.localMainMergeCommitSha ||
    !state.mainPublishCommitSha
  ) {
    throw new Error("Historical recorded merge proof requires one exact managed task identity and recorded merge fields.");
  }
  if (state.localMainMergeStatus !== "done" || state.mainPublishStatus !== "done") {
    throw new Error("Historical recorded merge proof requires completed local merge and main publication state.");
  }

  const stateRecords = readTaskStateRecords(commonDir);
  assertCanonicalManagedTaskRegistry(stateRecords);
  const exactStateRecords = stateRecords.filter((record) => (
    record.state?.taskId === state.taskId && record.state?.branch === state.branch
  ));
  const collidingTaskIds = stateRecords.filter((record) => record.state?.taskId === state.taskId);
  const expectedStateFileName = `${encodeURIComponent(state.branch)}.json`;
  if (
    exactStateRecords.length !== 1 ||
    collidingTaskIds.length !== 1 ||
    exactStateRecords[0].stateFileName !== expectedStateFileName
  ) {
    throw new Error("Historical recorded merge proof requires one canonical managed task state record.");
  }
  const recordedState = exactStateRecords[0].state;
  const immutableState = {
    taskId: state.taskId,
    branch: state.branch,
    startedSha: state.startedSha,
    taskCommitSha: state.commitSha,
    mergeCommitSha: state.localMainMergeCommitSha,
    acceptedMainSha: state.mainPublishCommitSha,
  };
  if (
    recordedState.startedSha !== immutableState.startedSha ||
    recordedState.commitSha !== immutableState.taskCommitSha ||
    recordedState.localMainMergeCommitSha !== immutableState.mergeCommitSha ||
    recordedState.mainPublishCommitSha !== immutableState.acceptedMainSha
  ) {
    throw new Error("Historical recorded merge proof task state changed during identity resolution.");
  }

  const startedSha = assertExactCommit(repoRoot, immutableState.startedSha, "startedSha");
  const taskCommitSha = assertExactCommit(repoRoot, immutableState.taskCommitSha, "task commit");
  const mergeCommitSha = assertExactCommit(repoRoot, immutableState.mergeCommitSha, "recorded merge commit");
  const acceptedMainSha = assertExactCommit(repoRoot, immutableState.acceptedMainSha, "recorded accepted main");
  const currentMainSha = assertExactCommit(repoRoot, currentMainCommitish, "current main");
  const taskRangeCommitShas = assertTaskRange(repoRoot, startedSha, taskCommitSha);
  const mergeParents = parentsOf(repoRoot, mergeCommitSha);
  if (mergeParents.length !== 2 || mergeParents[1] !== taskCommitSha) {
    throw new Error("Historical recorded merge proof requires pre-merge main first and the exact task tip second.");
  }
  const preMergeMainSha = mergeParents[0];
  if (runGit(repoRoot, ["merge-base", "--is-ancestor", startedSha, preMergeMainSha], { allowFailure: true }).status !== 0) {
    throw new Error("Historical recorded merge pre-main does not descend from startedSha.");
  }
  if (runGit(repoRoot, ["merge-base", "--is-ancestor", taskCommitSha, preMergeMainSha], { allowFailure: true }).status === 0) {
    throw new Error("Historical recorded merge pre-main already contains the task tip.");
  }
  const trees = assertExactGeneratedMerge({
    repoRoot,
    mergeCommitSha,
    firstParentSha: preMergeMainSha,
    secondParentSha: taskCommitSha,
    label: `Historical recorded merge ${mergeCommitSha}`,
  });
  assertFirstParentAncestor(repoRoot, mergeCommitSha, acceptedMainSha, "Recorded accepted-main merge ancestry gap");
  assertFirstParentAncestor(repoRoot, acceptedMainSha, currentMainSha, "Recorded current-main lineage gap");

  const taskPaths = changedPaths(repoRoot, startedSha, taskCommitSha);
  if (taskPaths.length === 0) {
    throw new Error("Historical recorded merge proof requires a non-empty task change set.");
  }
  for (const filePath of taskPaths) {
    const mergeBlob = requireBlobAt(repoRoot, mergeCommitSha, filePath, "recorded merge");
    const acceptedBlob = requireBlobAt(repoRoot, acceptedMainSha, filePath, "recorded accepted main");
    if (acceptedBlob !== mergeBlob) {
      throw new Error(`Recorded accepted main does not preserve the exact merge blob for ${filePath}.`);
    }
  }

  const runtimeProvenance = selectRecordedTaskProvenance({
    commonDir,
    state,
    taskCommitSha,
    mergeCommitSha,
    acceptedMainSha,
  });
  const proof = {
    version: 1,
    status: "historical_recorded_task_merge_verified",
    proofMethod: "historical_recorded_task_merge",
    taskId: state.taskId,
    branch: state.branch,
    startedSha,
    taskCommitSha,
    taskRangeCommitShas,
    mergeCommitSha,
    preMergeMainSha,
    acceptedMainSha,
    currentMainSha,
    taskPaths,
    immutableStateDigest: sha256Json(immutableState),
    runtimeProvenance,
    runtimeProvenanceDigest: sha256Json(runtimeProvenance),
    ...trees,
  };
  return { ...proof, proofDigest: sha256Json(proof) };
};

export const proveComposedSuccessorLineage = ({
  repoRoot,
  commonDir,
  state,
  rootProof,
  successorMergeCommitishes,
  currentMainCommitish,
}) => {
  assertUnmodifiedGitObjectGraph(repoRoot);
  const currentMainSha = assertExactCommit(repoRoot, currentMainCommitish, "current main");
  if (!rootProof || ![
    "composed_clean_merge_verified",
    "historical_recorded_task_merge_verified",
  ].includes(rootProof.status)) {
    throw new Error("Composed successor lineage requires a verified historical task-merge proof.");
  }
  if (rootProof.taskCommitSha !== state.commitSha || rootProof.startedSha !== state.startedSha) {
    throw new Error("Historical task-merge proof does not belong to the exact cleanup task state.");
  }
  const declaredMerges = successorMergeCommitishes.map((value, index) => (
    assertExactCommit(repoRoot, value, `successor merge #${index + 1}`)
  ));
  if (declaredMerges.length === 0 || new Set(declaredMerges).size !== declaredMerges.length) {
    throw new Error("Composed successor lineage requires a non-empty ordered list of unique successor merges.");
  }

  const rootAcceptedMainSha = rootProof.acceptedMainSha ?? rootProof.currentMainSha;
  const firstParentCommits = commitsAfterOnFirstParent(repoRoot, rootAcceptedMainSha, currentMainSha);
  const firstParentPositions = new Map(firstParentCommits.map((commitSha, index) => [commitSha, index]));
  let previousPosition = -1;
  for (const mergeCommitSha of declaredMerges) {
    const position = firstParentPositions.get(mergeCommitSha);
    if (position === undefined || position <= previousPosition) {
      throw new Error("Declared successor merges must appear once in current main first-parent order.");
    }
    previousPosition = position;
  }

  const originalPaths = [...rootProof.taskPaths].sort();
  const originalPathSet = new Set(originalPaths);
  const declaredSet = new Set(declaredMerges);
  const pathChangesByCommit = new Map();
  for (const commitSha of firstParentCommits) {
    const [firstParentSha] = parentsOf(repoRoot, commitSha);
    const changedOriginalPaths = changedPaths(repoRoot, firstParentSha, commitSha)
      .filter((filePath) => originalPathSet.has(filePath));
    if (changedOriginalPaths.length > 0) {
      pathChangesByCommit.set(commitSha, changedOriginalPaths);
      if (!declaredSet.has(commitSha)) {
        throw new Error(
          `Composed successor lineage found undeclared original task-path mutation at ${commitSha}: ${changedOriginalPaths.join(", ")}.`,
        );
      }
    }
  }

  const taskRecords = readTaskStateRecords(commonDir);
  assertCanonicalManagedTaskRegistry(taskRecords);
  const successors = declaredMerges.map((mergeCommitSha) => {
    const changedOriginalPaths = pathChangesByCommit.get(mergeCommitSha) ?? [];
    if (changedOriginalPaths.length === 0) {
      throw new Error(`Declared successor merge ${mergeCommitSha} does not change an original task path.`);
    }
    const matches = taskRecords.filter((record) => record.state?.localMainMergeCommitSha === mergeCommitSha);
    if (matches.length !== 1) {
      throw new Error(`Successor merge ${mergeCommitSha} must match exactly one recorded managed task state.`);
    }
    const record = matches[0];
    const successorState = record.state;
    if (
      typeof successorState.taskId !== "string" ||
      !successorState.taskId.trim() ||
      typeof successorState.branch !== "string" ||
      !successorState.branch.startsWith("codex/") ||
      record.stateFileName !== `${encodeURIComponent(successorState.branch)}.json`
    ) {
      throw new Error(`Successor merge ${mergeCommitSha} does not match a canonical managed task identity.`);
    }
    const collidingTaskIds = taskRecords.filter((candidate) => candidate.state?.taskId === successorState.taskId);
    if (collidingTaskIds.length !== 1) {
      throw new Error(`Successor task id ${successorState.taskId} is not unique in the managed task registry.`);
    }
    if (
      successorState.localMainMergeStatus !== "done" ||
      successorState.mainPublishStatus !== "done" ||
      !successorState.startedSha ||
      !successorState.commitSha ||
      !successorState.mainPublishCommitSha
    ) {
      throw new Error(`Successor task ${successorState.taskId ?? "unknown"} lacks completed merge/publication state.`);
    }
    const taskCommitSha = assertExactCommit(repoRoot, successorState.commitSha, "successor task commit");
    const startedSha = assertExactCommit(repoRoot, successorState.startedSha, "successor startedSha");
    const acceptedMainSha = assertExactCommit(repoRoot, successorState.mainPublishCommitSha, "successor accepted main");
    const taskRangeCommitShas = assertTaskRange(repoRoot, startedSha, taskCommitSha);
    const mergeParents = parentsOf(repoRoot, mergeCommitSha);
    if (mergeParents.length !== 2 || mergeParents[1] !== taskCommitSha) {
      throw new Error(`Successor merge ${mergeCommitSha} requires pre-merge main first and exact task tip second.`);
    }
    const preMergeMainSha = mergeParents[0];
    if (runGit(repoRoot, ["merge-base", "--is-ancestor", startedSha, preMergeMainSha], { allowFailure: true }).status !== 0) {
      throw new Error(`Successor task ${successorState.taskId} startedSha is not an ancestor of its pre-merge main.`);
    }
    const trees = assertExactGeneratedMerge({
      repoRoot,
      mergeCommitSha,
      firstParentSha: preMergeMainSha,
      secondParentSha: taskCommitSha,
      label: `Successor merge ${mergeCommitSha}`,
    });
    assertFirstParentAncestor(repoRoot, mergeCommitSha, acceptedMainSha, "Successor accepted-main lineage gap");
    assertFirstParentAncestor(repoRoot, acceptedMainSha, currentMainSha, "Successor current-main lineage gap");
    const taskPaths = changedPaths(repoRoot, startedSha, taskCommitSha);
    if (!taskPaths.some((filePath) => originalPathSet.has(filePath))) {
      throw new Error(`Successor task ${successorState.taskId} does not change an original task path.`);
    }
    const taskEvents = readCanonicalRuntimeHistoryEvents(commonDir, successorState.taskId);
    if (taskEvents.some((event) => (
      event.branch !== successorState.branch ||
      event.worktreePath !== successorState.worktreePath ||
      event.startedSha !== successorState.startedSha
    ))) {
      throw new Error(`Successor task ${successorState.taskId} runtime provenance identity does not match state.`);
    }
    const hasCommit = taskEvents.some((event) => (
      event.eventName === "COMMIT_PUSH" &&
      event.fields?.commit_sha === taskCommitSha &&
      String(event.fields?.qa_status ?? "").toUpperCase() === "PASS"
    ));
    const hasMerge = taskEvents.some((event) => (
      event.eventName === "MERGE_MAIN" &&
      event.fields?.merge_commit_sha === mergeCommitSha &&
      String(event.fields?.status ?? "").toUpperCase() === "SUCCESS"
    ));
    const hasPublish = taskEvents.some((event) => (
      event.eventName === "PUSH_MAIN" &&
      event.fields?.commit_sha === acceptedMainSha &&
      String(event.fields?.status ?? "").toUpperCase() === "SUCCESS" &&
      String(event.fields?.qa_status ?? "").toUpperCase() === "PASS"
    ));
    if (!hasCommit || !hasMerge || !hasPublish) {
      throw new Error(`Successor task ${successorState.taskId} lacks matching managed runtime provenance.`);
    }
    return {
      taskId: successorState.taskId,
      branch: successorState.branch,
      statePath: record.statePath,
      stateSha256: record.stateSha256,
      startedSha,
      taskCommitSha,
      taskRangeCommitShas,
      mergeCommitSha,
      preMergeMainSha,
      acceptedMainSha,
      taskPaths,
      changedOriginalPaths,
      ...trees,
    };
  });

  for (const filePath of originalPaths) {
    requireBlobAt(repoRoot, currentMainSha, filePath, "current main");
  }
  const proof = {
    version: 1,
    status: "composed_successor_lineage_verified",
    proofMethod: "historical_recorded_merge_with_managed_successors",
    taskId: state.taskId,
    taskCommitSha: state.commitSha,
    rootProofDigest: rootProof.proofDigest,
    rootProofMainSha: rootAcceptedMainSha,
    currentMainSha,
    originalPaths,
    successors,
  };
  return { ...proof, proofDigest: sha256Json(proof) };
};
