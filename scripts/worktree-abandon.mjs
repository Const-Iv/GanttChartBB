#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs";
import { withWorkspaceMutation } from "./workspace-cycles.mjs";
import { assertSafeTaskStatePath, assertSafeTaskStateDirectory } from "./workspace-lock.mjs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { appendTaskHistoryEvent, resolveGitCommonDir, resolveRepoRoot } from "./worktree-history.mjs";
import { stopPreviewServer } from "./worktree-preview-utils.mjs";
import {
  removeTaskWorktreeContainer,
  resolveTaskWorktreeContainerPath,
  toIsoDateTime,
} from "./worktree-task-utils.mjs";
import { computeWorktreeSnapshotDigest } from "./worktree-snapshot.mjs";

const CONFIRM_PREFIX = "discard:";
const BACKUP_SCHEMA_VERSION = 1;
const canonicalExistingPath = (value) => fs.realpathSync(path.resolve(value));

const parseArgs = (argv) => {
  const parsed = { taskId: null, confirm: null, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--task-id") parsed.taskId = argv[++index] ?? null;
    else if (arg === "--confirm") parsed.confirm = argv[++index] ?? null;
    else if (arg === "--help" || arg === "-h") parsed.help = true;
  }
  return parsed;
};

const run = (command, args, cwd, { allowFailure = false, stdoutPath = null } = {}) => {
  let outputFd = null;
  try {
    if (stdoutPath) {
      fs.mkdirSync(path.dirname(stdoutPath), { recursive: true });
      outputFd = fs.openSync(stdoutPath, "wx");
    }
    const result = spawnSync(command, args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: stdoutPath ? ["ignore", outputFd, "pipe"] : ["ignore", "pipe", "pipe"],
    });
    if (result.error) throw result.error;
    if (!allowFailure && result.status !== 0) {
      throw new Error(`${command} ${args.join(" ")} failed: ${String(result.stderr || result.stdout || "unknown error").trim()}`);
    }
    return result;
  } finally {
    if (outputFd !== null) fs.closeSync(outputFd);
  }
};

const git = (cwd, args, options = {}) => run("git", args, cwd, options);

const hashFile = (filePath) => {
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(filePath, "r");
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  try {
    let bytesRead = 0;
    do {
      bytesRead = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (bytesRead > 0) hash.update(buffer.subarray(0, bytesRead));
    } while (bytesRead > 0);
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
};

const describeFile = (backupRoot, filePath) => {
  const relativePath = path.relative(backupRoot, filePath).replaceAll("\\", "/");
  const stat = fs.statSync(filePath);
  return { path: relativePath, size: stat.size, sha256: hashFile(filePath) };
};

const assertSafeRelativePath = (relativePath) => {
  const normalized = path.posix.normalize(String(relativePath).replaceAll("\\", "/"));
  if (!normalized || normalized === "." || path.posix.isAbsolute(normalized) || normalized.split("/").includes("..")) {
    throw new Error(`Unsafe worktree-relative path: ${relativePath}`);
  }
  return normalized;
};

const copyExactFile = ({ sourceRoot, relativePath, backupRoot, backupPrefix }) => {
  const normalized = assertSafeRelativePath(relativePath);
  const sourcePath = path.resolve(sourceRoot, normalized);
  if (!sourcePath.startsWith(`${path.resolve(sourceRoot)}${path.sep}`)) {
    throw new Error(`Backup source escapes worktree: ${relativePath}`);
  }
  const sourceStat = fs.lstatSync(sourcePath);
  if (!sourceStat.isFile() || sourceStat.isSymbolicLink()) {
    throw new Error(`Unsupported backup artifact: ${relativePath}`);
  }
  const destinationPath = path.join(backupRoot, backupPrefix, ...normalized.split("/"));
  fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
  fs.copyFileSync(sourcePath, destinationPath, fs.constants.COPYFILE_EXCL);
  fs.chmodSync(destinationPath, sourceStat.mode & 0o777);
  return describeFile(backupRoot, destinationPath);
};

const listUntrackedFiles = (worktreePath) => git(worktreePath, [
  "ls-files",
  "--others",
  "--exclude-standard",
  "-z",
]).stdout.split("\0").filter(Boolean).sort();

const readFinishProfilePreservePaths = (controlRoot, worktreePath) => {
  const profilePath = path.join(controlRoot, ".memory-bank", "finish-profile.json");
  const profile = JSON.parse(fs.readFileSync(profilePath, "utf8"));
  if (!Array.isArray(profile.localOnlyPaths)) throw new Error("Finish profile must declare localOnlyPaths.");
  const paths = [];
  for (const entry of profile.localOnlyPaths) {
    if (!entry || typeof entry.path !== "string" || entry.exact !== true) {
      throw new Error("Every preserved local-only path must declare path and exact=true.");
    }
    const relativePath = assertSafeRelativePath(entry.path);
    const sourcePath = path.join(worktreePath, relativePath);
    if (fs.existsSync(sourcePath)) paths.push(relativePath);
    else if (entry.required) throw new Error(`Required local-only path is missing: ${relativePath}`);
    for (const suffix of ["-wal", "-shm"]) {
      if (fs.existsSync(`${sourcePath}${suffix}`)) paths.push(`${relativePath}${suffix}`);
    }
  }
  return [...new Set(paths)].sort();
};

const loadExactTaskState = ({ commonDir, taskId }) => {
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

const saveState = (statePath, state) => {
  assertSafeTaskStatePath(statePath);
  const temporaryPath = `${statePath}.tmp-${process.pid}`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  fs.renameSync(temporaryPath, statePath);
};

const listRegisteredWorktrees = (controlRoot) => git(controlRoot, ["worktree", "list", "--porcelain"])
  .stdout.split(/\r?\n/)
  .filter((line) => line.startsWith("worktree "))
  .map((line) => canonicalExistingPath(line.slice("worktree ".length).trim()));

const verifyBackup = ({ backupRoot, manifest, expected }) => {
  if (
    manifest.version !== BACKUP_SCHEMA_VERSION
    || manifest.taskId !== expected.taskId
    || manifest.branch !== expected.branch
    || manifest.headSha !== expected.headSha
    || manifest.snapshotDigest !== expected.snapshotDigest
  ) {
    throw new Error(`Existing abandon backup does not match the exact task snapshot: ${backupRoot}`);
  }
  for (const entry of manifest.files ?? []) {
    const filePath = path.resolve(backupRoot, assertSafeRelativePath(entry.path));
    if (!filePath.startsWith(`${path.resolve(backupRoot)}${path.sep}`) || !fs.existsSync(filePath)) {
      throw new Error(`Abandon backup file is missing: ${entry.path}`);
    }
    const stat = fs.statSync(filePath);
    if (stat.size !== entry.size || hashFile(filePath) !== entry.sha256) {
      throw new Error(`Abandon backup digest mismatch: ${entry.path}`);
    }
  }
  return manifest;
};

const createRollbackBackup = ({ controlRoot, commonDir, state, statePath, headSha, snapshotDigest }) => {
  const abandonedRoot = path.join(commonDir, "codex-task-pipeline", "abandoned");
  const backupRoot = path.join(abandonedRoot, state.taskId);
  const expected = { taskId: state.taskId, branch: state.branch, headSha, snapshotDigest };
  if (fs.existsSync(backupRoot)) {
    const manifestPath = path.join(backupRoot, "manifest.json");
    if (!fs.existsSync(manifestPath)) throw new Error(`Incomplete existing abandon backup blocks cleanup: ${backupRoot}`);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    return { backupRoot, manifest: verifyBackup({ backupRoot, manifest, expected }), reused: true };
  }

  fs.mkdirSync(abandonedRoot, { recursive: true });
  const temporaryRoot = path.join(abandonedRoot, `.${state.taskId}.tmp-${process.pid}`);
  fs.mkdirSync(temporaryRoot, { recursive: false });
  try {
    const files = [];
    const stateBeforePath = path.join(temporaryRoot, "state-before.json");
    fs.copyFileSync(statePath, stateBeforePath, fs.constants.COPYFILE_EXCL);
    files.push(describeFile(temporaryRoot, stateBeforePath));

    const bundlePath = path.join(temporaryRoot, "task.bundle");
    git(controlRoot, ["bundle", "create", bundlePath, state.branch]);
    files.push(describeFile(temporaryRoot, bundlePath));

    const patchPath = path.join(temporaryRoot, "working-tree.patch");
    git(state.worktreePath, ["diff", "--binary", "HEAD"], { stdoutPath: patchPath });
    files.push(describeFile(temporaryRoot, patchPath));

    for (const relativePath of listUntrackedFiles(state.worktreePath)) {
      files.push(copyExactFile({
        sourceRoot: state.worktreePath,
        relativePath,
        backupRoot: temporaryRoot,
        backupPrefix: "untracked",
      }));
    }

    for (const relativePath of readFinishProfilePreservePaths(controlRoot, state.worktreePath)) {
      files.push(copyExactFile({
        sourceRoot: state.worktreePath,
        relativePath,
        backupRoot: temporaryRoot,
        backupPrefix: "local-only",
      }));
    }

    const remoteRef = `refs/remotes/origin/${state.branch}`;
    const remoteRefResult = git(controlRoot, ["rev-parse", "--verify", remoteRef], { allowFailure: true });
    const manifest = {
      version: BACKUP_SCHEMA_VERSION,
      status: "sealed",
      createdAt: toIsoDateTime(new Date()),
      taskId: state.taskId,
      title: state.title,
      branch: state.branch,
      worktreePath: path.resolve(state.worktreePath),
      headSha,
      startedSha: state.startedSha ?? null,
      commitSha: state.commitSha ?? null,
      snapshotDigest,
      remoteRef,
      remoteRefSha: remoteRefResult.status === 0 ? remoteRefResult.stdout.trim() : null,
      restore: {
        commits: `git bundle verify task.bundle && git fetch task.bundle ${state.branch}:${state.branch}`,
        trackedChanges: "git apply --index working-tree.patch (or git apply working-tree.patch)",
        untrackedFiles: "copy files from untracked/ back to the recreated worktree",
        localOnlyFiles: "copy files from local-only/ back only after verifying the destination data",
      },
      files: files.sort((left, right) => left.path.localeCompare(right.path)),
    };
    fs.writeFileSync(path.join(temporaryRoot, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
    verifyBackup({ backupRoot: temporaryRoot, manifest, expected });
    fs.renameSync(temporaryRoot, backupRoot);
    return { backupRoot, manifest, reused: false };
  } catch (error) {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
    throw error;
  }
};

const removeExactTask = ({ controlRoot, state, managedWorktreesRoot }) => {
  git(controlRoot, ["worktree", "remove", "--force", path.resolve(state.worktreePath)]);
  git(controlRoot, ["branch", "-D", state.branch]);
  const containerCleanup = removeTaskWorktreeContainer({
    worktreePath: state.worktreePath,
    taskId: state.workspaceId ?? state.taskId,
    worktreesRoot: managedWorktreesRoot,
  });
  return { containerCleanup };
};

/**
 * @param {{
 *   args: { taskId?: string | null; confirm?: string | null };
 *   repoRoot?: string;
 *   managedWorktreesRoot?: string;
 * }} input
 */
export const executeAbandon = ({ args, repoRoot = resolveRepoRoot(), managedWorktreesRoot = undefined }) => {
  const taskId = String(args.taskId ?? "").trim();
  if (!taskId || args.confirm !== `${CONFIRM_PREFIX}${taskId}`) {
    throw new Error("Abandon requires exact --task-id and --confirm discard:<task-id>.");
  }
  const controlRoot = canonicalExistingPath(repoRoot);
  const currentBranch = git(controlRoot, ["branch", "--show-current"]).stdout.trim();
  if (currentBranch !== "main") throw new Error("task:abandon must run from canonical main.");
  if (git(controlRoot, ["status", "--porcelain"]).stdout.trim()) {
    throw new Error("task:abandon requires a clean canonical main worktree.");
  }
  const mainSha = git(controlRoot, ["rev-parse", "HEAD"]).stdout.trim();
  const commonDir = resolveGitCommonDir(controlRoot);
  const { statePath, state } = loadExactTaskState({ commonDir, taskId });
  return withWorkspaceMutation(commonDir, state, () => {
  if (state.originRepoRoot && canonicalExistingPath(state.originRepoRoot) !== controlRoot) {
    throw new Error(`Task ${taskId} belongs to another canonical repository: ${state.originRepoRoot}`);
  }
  if (!String(state.branch ?? "").startsWith("codex/") || state.branch === "main") {
    throw new Error(`Unsupported task branch: ${state.branch}`);
  }
  const worktreePath = canonicalExistingPath(state.worktreePath ?? "");
  const canonicalManagedRoot = managedWorktreesRoot ? canonicalExistingPath(managedWorktreesRoot) : undefined;
  state.worktreePath = worktreePath;
  const managed = resolveTaskWorktreeContainerPath({ worktreePath, taskId: state.workspaceId ?? taskId, worktreesRoot: canonicalManagedRoot });
  if (!managed.isManagedContainer) throw new Error(`Task worktree is outside the exact managed container: ${worktreePath}`);
  if (!fs.existsSync(worktreePath) || !listRegisteredWorktrees(controlRoot).includes(worktreePath)) {
    throw new Error(`Exact managed worktree is missing or unregistered: ${worktreePath}`);
  }
  if (git(worktreePath, ["branch", "--show-current"]).stdout.trim() !== state.branch) {
    throw new Error("Exact worktree branch does not match task state.");
  }
  const headSha = git(worktreePath, ["rev-parse", "HEAD"]).stdout.trim();
  const localBranchSha = git(controlRoot, ["rev-parse", `refs/heads/${state.branch}`]).stdout.trim();
  if (headSha !== localBranchSha) throw new Error("Task worktree HEAD does not match its local branch.");

  stopPreviewServer(state);
  const snapshotDigest = computeWorktreeSnapshotDigest(worktreePath);
  const backup = createRollbackBackup({ controlRoot, commonDir, state, statePath, headSha, snapshotDigest });
  if (computeWorktreeSnapshotDigest(worktreePath) !== snapshotDigest) {
    throw new Error("Task snapshot changed after backup; abandon blocked before removal.");
  }

  const remoteRef = backup.manifest.remoteRef;
  const remoteBefore = backup.manifest.remoteRefSha;
  state.abandonStatus = "prepared";
  state.cleanupStatus = "prepared";
  state.cleanupRemovalStatus = "pending";
  state.abandonBackupRoot = backup.backupRoot;
  state.abandonSnapshotDigest = snapshotDigest;
  state.abandonHeadSha = headSha;
  state.abandonBackupReused = backup.reused;
  saveState(statePath, state);

  try {
    const cleanup = removeExactTask({ controlRoot, state, managedWorktreesRoot: canonicalManagedRoot });
    const remoteAfterResult = git(controlRoot, ["rev-parse", "--verify", remoteRef], { allowFailure: true });
    const remoteAfter = remoteAfterResult.status === 0 ? remoteAfterResult.stdout.trim() : null;
    if (remoteAfter !== remoteBefore) throw new Error("Remote-tracking task ref changed during local abandon cleanup.");
    if (fs.existsSync(worktreePath) || listRegisteredWorktrees(controlRoot).includes(worktreePath)) {
      throw new Error("Exact task worktree remains after abandon cleanup.");
    }
    if (git(controlRoot, ["show-ref", "--verify", "--quiet", `refs/heads/${state.branch}`], { allowFailure: true }).status === 0) {
      throw new Error("Local task branch remains after abandon cleanup.");
    }
    if (fs.existsSync(managed.containerPath)) throw new Error("Managed task container remains after abandon cleanup.");
    if (git(controlRoot, ["rev-parse", "HEAD"]).stdout.trim() !== mainSha || git(controlRoot, ["status", "--porcelain"]).stdout.trim()) {
      throw new Error("Canonical main changed during abandon cleanup.");
    }
    verifyBackup({ backupRoot: backup.backupRoot, manifest: backup.manifest, expected: { taskId, branch: state.branch, headSha, snapshotDigest } });

    const finishedAt = toIsoDateTime(new Date());
    state.abandonStatus = "passed";
    state.cleanupStatus = "passed";
    state.cleanupRemovalStatus = "passed";
    state.postCleanupVerificationStatus = "passed";
    state.postCleanupVerificationAt = finishedAt;
    state.pendingCleanupDecision = false;
    state.finishedAt = finishedAt;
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
      eventName: "ABANDON",
      eventTimestamp: finishedAt,
      fields: {
        status: "passed",
        owner_confirmation: args.confirm,
        head_sha: headSha,
        snapshot_digest: snapshotDigest,
        backup_root: backup.backupRoot,
        backup_reused: backup.reused,
        remote_ref: remoteRef,
        remote_ref_sha: remoteAfter ?? "-",
        worktree_removed: true,
        local_branch_removed: true,
        task_container_removed: cleanup.containerCleanup.removed,
        main_sha: mainSha,
      },
    });
    return { status: "passed", taskId, branch: state.branch, backupRoot: backup.backupRoot, remoteRefSha: remoteAfter, mainSha };
  } catch (error) {
    state.abandonStatus = "failed";
    state.cleanupStatus = "failed";
    state.postCleanupVerificationStatus = "failed";
    saveState(statePath, state);
    throw error;
  }
  }, { fresh: true });
};

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write("Usage: npm run task:abandon -- --task-id <id> --confirm discard:<id>\n");
  } else {
    try {
      process.stdout.write(`${JSON.stringify(executeAbandon({ args }), null, 2)}\n`);
    } catch (error) {
      process.stderr.write(`${error instanceof Error ? error.message : "Task abandon failed."}\n`);
      process.exitCode = 1;
    }
  }
}

export { parseArgs };
