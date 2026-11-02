import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { appendTaskHistoryEvent, resolveGitCommonDir } from "./worktree-history.mjs";
import { createTaskId, encodeBranchName, toIsoDateTime } from "./worktree-task-utils.mjs";
import { acquireLifecycleLock, acquireWorkspaceLock, assertSafeLifecyclePath } from "./workspace-lock.mjs";

const digest = (value) => crypto.createHash("sha256").update(value).digest("hex");
const jsonDigest = (value) => digest(JSON.stringify(value));
const exact = (value) => fs.existsSync(value) ? fs.realpathSync(value) : path.resolve(value);
const pipeline = (commonDir) => path.join(commonDir, "codex-task-pipeline");
export const cycleStatePath = (commonDir, branch) => {
  const file = path.join(pipeline(commonDir), "tasks", `${encodeBranchName(branch)}.json`);
  assertSafeLifecyclePath(commonDir, file);
  return file;
};
export const cycleReceiptPath = (commonDir, taskId) => {
  if (!/^[a-zA-Z0-9_-]+$/.test(taskId)) throw new Error("Invalid cycle task identity.");
  const file = path.join(pipeline(commonDir), "cycles", `${taskId}.json`);
  assertSafeLifecyclePath(commonDir, file);
  return file;
};
const readJson = (file) => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
const git = (root, args, allowFailure = false) => {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.error || (!allowFailure && result.status !== 0)) throw new Error(`git ${args.join(" ")}: ${result.stderr || result.error}`);
  return result;
};
const branch = (root) => git(root, ["branch", "--show-current"]).stdout.trim();
const head = (root) => git(root, ["rev-parse", "HEAD"]).stdout.trim();
const dirty = (root) => Boolean(git(root, ["status", "--porcelain", "--untracked-files=all"]).stdout.trim());
const ancestor = (root, sha, target = "HEAD") => git(root, ["merge-base", "--is-ancestor", sha, target], true).status === 0;
const taskStates = (commonDir) => {
  const dir = path.join(pipeline(commonDir), "tasks");
  assertSafeLifecyclePath(commonDir, dir, "directory");
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith(".json")).map((name) => {
    const file = path.join(dir, name);
    assertSafeLifecyclePath(commonDir, file);
    return readJson(file);
  }) : [];
};
export const loadCycleState = (commonDir, taskId) => {
  const matches = taskStates(commonDir).filter((state) => state.taskId === taskId);
  if (matches.length !== 1) throw new Error(`Expected one exact task state for ${taskId}; found ${matches.length}.`);
  return matches[0];
};
const eventLines = (commonDir, taskId) => {
  const file = path.join(pipeline(commonDir), "history", "events.ndjson");
  assertSafeLifecyclePath(commonDir, file);
  if (!fs.existsSync(file)) return [];
  const bytes = fs.readFileSync(file);
  const records = [];
  let previousTaskId = null;
  for (let start = 0; start < bytes.length;) {
    const newline = bytes.indexOf(10, start);
    const end = newline < 0 ? bytes.length : newline + 1;
    const record = bytes.subarray(start, end);
    const text = record.toString("utf8");
    if (text.trim()) previousTaskId = JSON.parse(text).taskId;
    if (taskId === null || previousTaskId === taskId) records.push(record);
    start = end;
  }
  return records;
};
const taskEvents = (commonDir, taskId) => eventLines(commonDir, taskId).filter((line) => line.toString("utf8").trim()).map((line) => JSON.parse(line.toString("utf8")));

// Complete records are exposed atomically; a retry never overwrites evidence.
const writeNewRecord = (commonDir, target, value) => {
  assertSafeLifecyclePath(commonDir, target);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temp = `${target}.${crypto.randomUUID()}.pending`;
  assertSafeLifecyclePath(commonDir, temp);
  const fd = fs.openSync(temp, "wx", 0o600);
  try {
    try { fs.writeFileSync(fd, `${JSON.stringify(value, null, 2)}\n`); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    assertSafeLifecyclePath(commonDir, target);
    fs.linkSync(temp, target);
  } finally { assertSafeLifecyclePath(commonDir, temp); fs.unlinkSync(temp); }
};
const sealArtifacts = (commonDir, root) => {
  assertSafeLifecyclePath(commonDir, root, "directory");
  const entries = [];
  let bytes = 0;
  const visit = (relative) => {
    const absolute = path.join(root, relative);
    const stat = fs.lstatSync(absolute);
    if (stat.isSymbolicLink()) throw new Error("Cycle evidence contains a symlink.");
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(absolute).sort()) visit(path.join(relative, name));
    } else if (stat.isFile()) {
      bytes += stat.size;
      if (bytes > 64 * 1024 * 1024 || entries.length >= 10000) throw new Error("Cycle evidence exceeds bounded sealing limits.");
      entries.push({ path: relative, sha256: digest(fs.readFileSync(absolute)), mode: stat.mode & 0o777 });
    } else throw new Error("Unsupported cycle evidence file type.");
  };
  if (fs.existsSync(root)) visit("");
  return entries;
};
const artifacts = (commonDir, taskId) => sealArtifacts(commonDir, path.join(pipeline(commonDir), "artifacts", taskId));
export const isClosedCycle = (state) => state.mainPublishStatus === "done" || Boolean(state.finishedAt || state.abandonStatus);
export const assertWritableCycle = (state) => {
  if (isClosedCycle(state)) throw new Error("This publication cycle is closed. Use task:continue before related edits or task QA.");
};
const cycleNumber = (state) => state.cycleNumber === undefined ? 1 : state.cycleNumber;
const validCycleCoordinates = (state, legacy = false) => Boolean(state &&
  typeof state.startedSha === "string" && /^[a-f0-9]{40}$/.test(state.startedSha) &&
  (legacy || state.cycleNumber !== undefined) && Number.isSafeInteger(cycleNumber(state)) && cycleNumber(state) > 0);
const newCycleState = (parent, taskId, baseSha, title, createdAt) => {
  if (!validCycleCoordinates(parent, true) || !validCycleCoordinates({ startedSha: baseSha, cycleNumber: cycleNumber(parent) + 1 })) {
    throw new Error("Invalid cycle coordinates; preserve the workspace.");
  }
  return {
    taskId, workspaceId: parent.workspaceId ?? parent.taskId,
    cycleNumber: cycleNumber(parent) + 1, previousTaskId: parent.taskId,
    title, slug: parent.slug || "task", branch: `codex/${taskId}-${parent.slug || "task"}`,
    baseRef: "main", startedSha: baseSha, originRepoRoot: parent.originRepoRoot,
    commonDir: parent.commonDir, worktreePath: parent.worktreePath, createdAt,
    seedMessage: title, qaAttempts: [], qaFinalStatus: null, qaLastPassSha: null,
    qaLastPassSnapshotDigest: null, qaLastPassAt: null, pendingQaDecision: false,
    pendingCleanupDecision: false, cleanupStatus: "pending", commitSha: null,
    commitMessage: null, pushStatus: "pending", mainMergeStatus: null,
    localMainMergeStatus: null, mainPublishStatus: null, mainPublishCommitSha: null,
    mainPublishQaStatus: null, previewStatus: null, previewPreparedSha: null,
    previewPid: null, previewManagedByTask: false, operationalSyncStatus: "none",
    operationalArtifactHashes: {}, finishedAt: null,
  };
};
const sameIdentity = (state, expected) => ["taskId", "workspaceId", "previousTaskId", "cycleNumber", "branch", "startedSha", "worktreePath", "originRepoRoot"].every((key) => state[key] === expected[key]);
const readReceipt = (commonDir, taskId) => {
  const receipt = readJson(cycleReceiptPath(commonDir, taskId));
  if (!receipt) return null;
  const next = receipt.nextState;
  if (receipt.version !== 1 || receipt.parentState?.taskId !== taskId || !next?.taskId || next.taskId === taskId ||
    !validCycleCoordinates(receipt.parentState, true) || !validCycleCoordinates(next) ||
    !/^[a-zA-Z0-9_-]+$/.test(next.taskId) || !next.title?.trim() ||
    JSON.stringify(next) !== JSON.stringify(newCycleState(receipt.parentState, next.taskId, next.startedSha, next.title, next.createdAt))) {
    throw new Error("Malformed continuation receipt; preserve the workspace.");
  }
  return receipt;
};
const verifyReceipt = (commonDir, receipt) => {
  const parent = receipt.parentState;
  if (digest(fs.readFileSync(cycleStatePath(commonDir, parent.branch))) !== receipt.parentStateDigest ||
    jsonDigest(loadCycleState(commonDir, parent.taskId)) !== jsonDigest(parent) ||
    jsonDigest(eventLines(commonDir, parent.taskId)) !== receipt.historyDigest ||
    jsonDigest(artifacts(commonDir, parent.taskId)) !== jsonDigest(receipt.artifacts)) {
    throw new Error("Historical cycle evidence changed; preserve the workspace.");
  }
};
const hasStartEvent = (commonDir, receipt) => {
  const next = receipt.nextState;
  const receiptDigest = jsonDigest(receipt);
  const recorded = taskEvents(commonDir, null);
  const all = recorded.filter((event) => event.taskId === next.taskId);
  const events = recorded.filter((event) => (event.taskId === next.taskId && event.eventName === "CYCLE_START") || event.fields?.receipt_digest === receiptDigest);
  const expectedFields = { workspace_id: next.workspaceId, previous_task_id: receipt.parentState.taskId,
    cycle_number: next.cycleNumber, receipt_digest: receiptDigest, base_sha: next.startedSha };
  const exactEvent = (event) => event === all[0] && event.eventName === "CYCLE_START" && event.schemaVersion === 1 &&
    ["taskId", "title", "branch", "worktreePath", "createdAt", "baseRef", "startedSha"].every((key) => event[key] === next[key]) &&
    event.eventTimestamp === next.createdAt && JSON.stringify(event.fields) === JSON.stringify(expectedFields);
  if (events.length > 1 || events.some((event) => !exactEvent(event))) throw new Error("Cycle start does not match immutable receipt.");
  return events.length === 1;
};

// Called before lifecycle mutations, including historical --task-id selectors.
export const assertWorkspaceOwner = (commonDir, state, { checkCheckout = true } = {}) => {
  if (readReceipt(commonDir, state.taskId)) throw new Error(`Task ${state.taskId} is a historical cycle or pending continuation. Resume task:continue; do not mutate or clean it.`);
  let cursor = state;
  const seen = new Set([state.taskId]);
  while (cursor.previousTaskId) {
    if (seen.has(cursor.previousTaskId)) throw new Error("Cycle lineage contains a loop.");
    seen.add(cursor.previousTaskId);
    const receipt = readReceipt(commonDir, cursor.previousTaskId);
    if (!receipt || !sameIdentity(cursor, receipt.nextState) || !hasStartEvent(commonDir, receipt)) throw new Error("Incomplete cycle transition; resume task:continue.");
    verifyReceipt(commonDir, receipt);
    cursor = receipt.parentState;
  }
  if (state.workspaceId && state.workspaceId !== cursor.taskId) throw new Error("Cycle workspace identity mismatch.");
  if (state.worktreePath && taskStates(commonDir).some((other) => other.worktreePath && exact(other.worktreePath) === exact(state.worktreePath) && !seen.has(other.taskId))) {
    throw new Error("Another cycle owns this workspace; historical selectors cannot mutate it.");
  }
  if (checkCheckout && state.worktreePath && fs.existsSync(path.join(state.worktreePath, ".git")) &&
    (branch(state.worktreePath) !== state.branch || exact(resolveGitCommonDir(state.worktreePath)) !== exact(commonDir))) {
    throw new Error("Task branch/workspace identity mismatch.");
  }
};
export const withWorkspaceMutation = (commonDir, state, callback, { writable = false, fresh = false, checkCheckout = true } = {}) => {
  const release = acquireWorkspaceLock(commonDir, state);
  try {
    if (fresh && (!state.worktreePath || jsonDigest(loadCycleState(commonDir, state.taskId)) !== jsonDigest(state))) throw new Error("Task state changed before lock acquisition; retry with fresh state.");
    assertWorkspaceOwner(commonDir, state, { checkCheckout });
    if (writable) assertWritableCycle(state);
    return callback();
  } finally { release(); }
};

export const assertPublishedEvidence = (commonDir, state, mainRoot) => {
  if (state.mainPublishStatus !== "done" || state.mainPublishQaStatus !== "pass" || state.qaFinalStatus !== "pass" ||
    state.pushStatus !== "ok" || state.localMainMergeStatus !== "done" || !state.commitSha || !state.mainPublishCommitSha ||
    !state.qaLastPassSha || !/^[a-f0-9]{64}$/.test(state.qaLastPassSnapshotDigest ?? "") ||
    state.abandonStatus || state.legacyStateReconciliations?.length || state.successorLineageProofs?.length || state.publishedContinuations?.length ||
    ["captured", "applied"].includes(state.operationalSyncStatus) ||
    ![null, undefined, "pending", "kept"].includes(state.cleanupStatus)) throw new Error("task:continue requires a normally published cycle with native task/main QA evidence.");
  const events = taskEvents(commonDir, state.taskId);
  const qa = events.findIndex((event) => event.fields.status === "PASS" && (
    (event.eventName === "QA_REUSE" && event.fields.head_sha === state.qaLastPassSha && event.fields.snapshot_digest === state.qaLastPassSnapshotDigest) ||
    (event.eventName === "QA_CHECKPOINT" && event.fields.head_sha === state.qaLastPassSha) ||
    (/^QA_ATTEMPT #/.test(event.eventName) && event.fields.exit_code === 0 && state.qaAttempts?.some((attempt) =>
      event.eventName === `QA_ATTEMPT #${attempt.attemptNumber}` && attempt.status === "PASS" && attempt.exitCode === 0 && attempt.finishedAt === event.eventTimestamp))));
  let commit = events.findIndex((event, index) => index > qa && event.eventName === "COMMIT_PUSH" && event.fields.commit_sha === state.commitSha && event.fields.qa_status === "PASS" && event.fields.push_status === "ok");
  // Conflict publication has its own native push/read-back event. Preserve the
  // original COMMIT_PUSH and validate the entire subsequent resolution chain.
  if (commit < 0 && state.conflictResolutionStatus === "resolved" &&
    state.conflictResolutionHeadSha === state.commitSha && state.qaLastPassSha === state.commitSha) {
    const original = events.findIndex((event) => event.eventName === "COMMIT_PUSH" &&
      event.fields.commit_sha === state.conflictResolutionOriginalTaskSha &&
      event.fields.qa_status === "PASS" && event.fields.push_status === "ok");
    const prepared = events.findIndex((event, index) => index > original && original >= 0 &&
      event.eventName === "TASK_CONFLICT_PREPARED" &&
      event.fields.task_sha === state.conflictResolutionOriginalTaskSha &&
      event.fields.main_sha === state.conflictResolutionMainSha);
    const resolutionQa = events.findIndex((event, index) => index > prepared && prepared >= 0 &&
      event.fields.status === "PASS" && (
        (event.eventName === "QA_REUSE" && event.fields.head_sha === state.qaLastPassSha && event.fields.snapshot_digest === state.qaLastPassSnapshotDigest) ||
        (event.eventName === "QA_CHECKPOINT" && event.fields.head_sha === state.qaLastPassSha) ||
        (/^QA_ATTEMPT #/.test(event.eventName) && event.fields.exit_code === 0 && state.qaAttempts?.some((attempt) =>
          event.eventName === `QA_ATTEMPT #${attempt.attemptNumber}` && attempt.status === "PASS" && attempt.exitCode === 0 && attempt.finishedAt === event.eventTimestamp))));
    if (resolutionQa >= 0 &&
      ancestor(mainRoot, state.conflictResolutionOriginalTaskSha, state.commitSha) &&
      ancestor(mainRoot, state.conflictResolutionMainSha, state.commitSha)) {
      commit = events.findIndex((event, index) => index > resolutionQa && event.eventName === "TASK_CONFLICT_RESOLVED" &&
        event.fields.original_task_sha === state.conflictResolutionOriginalTaskSha &&
        event.fields.resolved_task_sha === state.commitSha &&
        event.fields.merged_main_sha === state.conflictResolutionMainSha && event.fields.qa_status === "PASS");
    }
  }
  const merge = events.findIndex((event, index) => index > commit && event.eventName === "MERGE_MAIN" && /^SUCCESS/.test(event.fields.status) && event.fields.merge_commit_sha === state.localMainMergeCommitSha);
  const push = events.findIndex((event, index) => index > merge && event.eventName === "PUSH_MAIN" && /^SUCCESS/.test(event.fields.status) && event.fields.qa_status === "PASS" && event.fields.commit_sha === state.mainPublishCommitSha);
  if (qa < 0 || commit < 0 || merge < 0 || push < 0) throw new Error("Recorded native publication history is incomplete; ancestry alone is insufficient.");
  for (const sha of [state.qaLastPassSha, state.commitSha, state.localMainMergeCommitSha, state.mainPublishCommitSha]) {
    if (!ancestor(mainRoot, sha)) throw new Error("Canonical main no longer contains the verified previous cycle.");
  }
  if (!ancestor(mainRoot, state.qaLastPassSha, state.commitSha) || !ancestor(mainRoot, state.commitSha, state.localMainMergeCommitSha)) throw new Error("Native task QA/merge ancestry mismatch.");
  if (!state.startedSha || !git(mainRoot, ["diff", "--name-only", state.startedSha, state.commitSha]).stdout.trim()) throw new Error("No-change or artifact-only cycles cannot start a continuation.");
  const seals = artifacts(commonDir, state.taskId);
  const operationalNames = ["qa-log.md", "triz.md", "memory-learned.md", "memory-notes.md"];
  const recorded = state.operationalArtifactHashes ?? {};
  const existing = seals.filter((entry) => operationalNames.includes(entry.path));
  if (existing.length !== Object.keys(recorded).length || existing.some((entry) => recorded[entry.path] !==
    crypto.createHash("sha1").update(fs.readFileSync(path.join(pipeline(commonDir), "artifacts", state.taskId, entry.path), "utf8")).digest("hex"))) {
    throw new Error("Published operational artifact hashes do not match; preserve the workspace.");
  }
};
const assertNoIgnoredCollision = (root, target) => {
  const ignored = git(root, ["ls-files", "--others", "--ignored", "--exclude-standard", "-z"]).stdout.split("\0").filter(Boolean);
  const tracked = git(root, ["ls-tree", "-rz", "--name-only", target]).stdout.split("\0").filter(Boolean);
  if (ignored.some((local) => tracked.some((file) => local === file || local.startsWith(`${file}/`) || file.startsWith(`${local}/`)))) throw new Error("Canonical main would overwrite ignored local data; preserve the workspace.");
};

/** @param {{repoRoot: string, taskId?: string | null, title: string, preview?: boolean, managedWorktreesRoot?: string | null}} input */
export const continueWorkspace = ({ repoRoot, taskId, title, preview = false, managedWorktreesRoot = null }) => {
  if (!title?.trim()) throw new Error("task:continue requires --title with the related owner request.");
  const commonDir = resolveGitCommonDir(repoRoot);
  const parent = taskId ? loadCycleState(commonDir, taskId) : readJson(cycleStatePath(commonDir, branch(repoRoot)));
  if (!parent || exact(repoRoot) !== exact(parent.worktreePath)) throw new Error("Run task:continue only from the exact existing task worktree.");
  if (!validCycleCoordinates(parent, true) || !Number.isSafeInteger(cycleNumber(parent) + 1)) throw new Error("Invalid cycle coordinates; preserve the workspace.");
  const release = acquireWorkspaceLock(commonDir, parent);
  try {
    const releaseMain = acquireLifecycleLock(commonDir, "main-publish");
    try {
      let receipt = readReceipt(commonDir, parent.taskId);
      if (receipt) {
        verifyReceipt(commonDir, receipt);
        const existing = readJson(cycleStatePath(commonDir, receipt.nextState.branch));
        if (existing && !sameIdentity(existing, receipt.nextState)) throw new Error("Continued task identity changed.");
        const started = hasStartEvent(commonDir, receipt);
        if (started && !existing) throw new Error("Started cycle state is missing; preserve the workspace.");
        if (existing && started) {
          assertWorkspaceOwner(commonDir, existing);
          return { status: "already_continued", taskId: existing.taskId, branch: existing.branch, worktreePath: existing.worktreePath };
        }
        if ((existing && JSON.stringify(existing) !== JSON.stringify(receipt.nextState)) ||
          taskEvents(commonDir, receipt.nextState.taskId).length || artifacts(commonDir, receipt.nextState.taskId).length) {
          throw new Error("Pending cycle evidence changed before its start; preserve the workspace.");
        }
      } else {
        if (jsonDigest(loadCycleState(commonDir, parent.taskId)) !== jsonDigest(parent)) throw new Error("Parent state changed before lock acquisition.");
        assertWorkspaceOwner(commonDir, parent);
      }
      const mainRoot = parent.originRepoRoot;
      if (!mainRoot || exact(mainRoot) === exact(repoRoot) || branch(mainRoot) !== "main" || dirty(mainRoot) || exact(resolveGitCommonDir(mainRoot)) !== exact(commonDir)) throw new Error("task:continue requires clean canonical main in the same repository.");
      const verifiedMainSha = head(mainRoot);
      if (verifiedMainSha !== git(mainRoot, ["rev-parse", "origin/main"]).stdout.trim()) throw new Error("Canonical main and origin/main must match before continuation.");
      assertPublishedEvidence(commonDir, parent, mainRoot);
      const base = receipt?.nextState.startedSha ?? verifiedMainSha;
      if (!ancestor(mainRoot, base)) throw new Error("Continuation base no longer belongs to canonical main.");
      const currentBranch = branch(repoRoot);
      if (dirty(repoRoot) || ![parent.branch, receipt?.nextState.branch].includes(currentBranch) ||
        head(repoRoot) !== (currentBranch === parent.branch ? parent.commitSha : base)) throw new Error("task:continue requires the exact clean published task or recorded pending checkout; preserve new edits.");
      const containerRoot = managedWorktreesRoot ?? path.join(process.env.HOME, ".codex", "worktrees");
      if (exact(path.dirname(repoRoot)) !== exact(path.join(containerRoot, parent.workspaceId ?? parent.taskId))) throw new Error("Task is outside its exact managed workspace container.");
      const registrations = git(repoRoot, ["worktree", "list", "--porcelain"]).stdout.split("\n").filter((line) => line.startsWith("worktree ") && exact(line.slice(9)) === exact(repoRoot));
      if (registrations.length !== 1) throw new Error("Exact managed workspace registration is missing.");
      assertNoIgnoredCollision(repoRoot, base);
      if (preview) return { status: "ready", taskId: parent.taskId, baseSha: base, workspaceReused: true };
      if (!receipt) {
        receipt = { version: 1, parentState: parent,
          parentStateDigest: digest(fs.readFileSync(cycleStatePath(commonDir, parent.branch))),
          historyDigest: jsonDigest(eventLines(commonDir, parent.taskId)), artifacts: artifacts(commonDir, parent.taskId),
          nextState: newCycleState(parent, createTaskId(), base, title.trim(), toIsoDateTime(new Date())) };
        if (git(repoRoot, ["show-ref", "--verify", `refs/heads/${receipt.nextState.branch}`], true).status === 0 ||
          fs.existsSync(cycleStatePath(commonDir, receipt.nextState.branch)) || taskStates(commonDir).some((other) => other.taskId === receipt.nextState.taskId) ||
          taskEvents(commonDir, receipt.nextState.taskId).length || artifacts(commonDir, receipt.nextState.taskId).length) throw new Error("New cycle identity already exists.");
        writeNewRecord(commonDir, cycleReceiptPath(commonDir, parent.taskId), receipt);
      }
      const next = receipt.nextState;
      if (branch(repoRoot) !== next.branch) git(repoRoot, ["switch", "--no-overwrite-ignore", "-c", next.branch, base]);
      const existing = readJson(cycleStatePath(commonDir, next.branch));
      if (!existing) writeNewRecord(commonDir, cycleStatePath(commonDir, next.branch), next);
      else if (JSON.stringify(existing) !== JSON.stringify(next)) throw new Error("Pending cycle changed before its start was recorded.");
      if (!hasStartEvent(commonDir, receipt)) appendTaskHistoryEvent({ repoRoot, ...next, eventName: "CYCLE_START", eventTimestamp: next.createdAt,
        fields: { workspace_id: next.workspaceId, previous_task_id: parent.taskId, cycle_number: next.cycleNumber, receipt_digest: jsonDigest(receipt), base_sha: base } });
      assertWorkspaceOwner(commonDir, next);
      return { status: "continued", taskId: next.taskId, branch: next.branch, workspaceId: next.workspaceId, cycleNumber: next.cycleNumber,
        worktreePath: next.worktreePath, workspaceReused: true, chatAction: "unchanged" };
    } finally { releaseMain(); }
  } finally { release(); }
};
