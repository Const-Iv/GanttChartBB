#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  toIsoDateTime,
} from "./worktree-task-utils.mjs";
import { appendTaskHistoryEvent, resolveRepoRoot } from "./worktree-history.mjs";
import { parseWorktreePorcelain } from "./worktree-start.mjs";

const DEFAULT_DB_RELATIVE_PATH = path.join("backend", "data", "gantt-bb.sqlite");
const EXIT_CONFIRM_REQUIRED = 41;

const parseArgs = (argv) => {
  const parsed = {
    taskId: null,
    fromPath: null,
    yes: false,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--task-id") {
      parsed.taskId = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--from-path") {
      parsed.fromPath = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--yes") {
      parsed.yes = true;
      continue;
    }
    if (arg === "--dry-run") {
      parsed.dryRun = true;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
  }

  return parsed;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  npm run task:db:promote-local -- --task-id <id> [--dry-run] [--yes]");
  console.log("  npm run task:db:promote-local -- --from-path <worktree|sqlite-file> [--dry-run] [--yes]");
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
  if (!options.allowFailure && result.status !== 0) {
    const stderr = (result.stderr || "").trim();
    throw new Error(`${command} ${args.join(" ")} failed (${result.status}): ${stderr}`);
  }
  return result;
};

const resolveGitCommonDir = (repoRoot) => {
  const common = runCommand("git", ["rev-parse", "--git-common-dir"], { cwd: repoRoot }).stdout.trim();
  return path.isAbsolute(common) ? common : path.resolve(repoRoot, common);
};

const parseJsonLine = (output) => {
  const lines = String(output ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      return JSON.parse(lines[i]);
    } catch {
      continue;
    }
  }
  return null;
};

const resolveTaskStateById = ({ commonDir, taskId }) => {
  const taskDir = path.join(commonDir, "codex-task-pipeline", "tasks");
  if (!fs.existsSync(taskDir)) {
    return null;
  }

  const files = fs.readdirSync(taskDir).filter((name) => name.endsWith(".json"));
  for (const fileName of files) {
    const fullPath = path.join(taskDir, fileName);
    try {
      const parsed = JSON.parse(fs.readFileSync(fullPath, "utf8"));
      if (parsed.taskId === taskId) {
        return {
          statePath: fullPath,
          state: parsed,
        };
      }
    } catch {
      continue;
    }
  }

  return null;
};

const resolveMainWorktreePath = ({ repoRoot }) => {
  const listOutput = runCommand("git", ["worktree", "list", "--porcelain"], { cwd: repoRoot }).stdout;
  const parsed = parseWorktreePorcelain(listOutput);
  return parsed.find((entry) => entry.branch === "main")?.path ?? null;
};

const resolveSourceDbContext = ({ commonDir, taskId, fromPath }) => {
  if (taskId) {
    const stateInfo = resolveTaskStateById({ commonDir, taskId });
    if (!stateInfo) {
      throw new Error(`Task state not found by task-id: ${taskId}`);
    }
    const sourceDbPath = path.join(stateInfo.state.worktreePath, DEFAULT_DB_RELATIVE_PATH);
    return {
      sourceDbPath,
      sourceWorktreePath: stateInfo.state.worktreePath,
      stateInfo,
    };
  }

  if (!fromPath) {
    throw new Error("Specify either --task-id or --from-path.");
  }

  const resolved = path.resolve(fromPath);
  const stat = fs.existsSync(resolved) ? fs.statSync(resolved) : null;
  if (!stat) {
    throw new Error(`Source path does not exist: ${resolved}`);
  }

  if (stat.isDirectory()) {
    return {
      sourceDbPath: path.join(resolved, DEFAULT_DB_RELATIVE_PATH),
      sourceWorktreePath: resolved,
      stateInfo: null,
    };
  }

  return {
    sourceDbPath: resolved,
    sourceWorktreePath: path.dirname(path.dirname(resolved)),
    stateInfo: null,
  };
};

const ensureDbPromoteDefaults = (state) => {
  if (!Object.hasOwn(state, "dbPromoteStatus")) {
    state.dbPromoteStatus = null;
  }
  if (!Object.hasOwn(state, "dbPromoteAt")) {
    state.dbPromoteAt = null;
  }
  if (!Object.hasOwn(state, "dbPromoteSource")) {
    state.dbPromoteSource = null;
  }
  if (!Object.hasOwn(state, "dbPromoteBackup")) {
    state.dbPromoteBackup = null;
  }
  return state;
};

const writeState = ({ statePath, state }) => {
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
};

const runIntegrityCheck = ({ repoRoot, dbPath }) => {
  const result = runCommand(
    "node",
    ["backend/src/db-cli.js", "integrity-check", "--db-path", dbPath, "--json"],
    { cwd: repoRoot }
  );
  const parsed = parseJsonLine(result.stdout);
  if (!parsed || parsed.status !== "ok") {
    throw new Error(`Integrity check did not return ok for ${dbPath}.`);
  }
};

const copyWithSidecars = ({ fromPath, toPath }) => {
  fs.mkdirSync(path.dirname(toPath), { recursive: true });
  fs.copyFileSync(fromPath, toPath);
  const copiedSidecars = [];
  for (const suffix of ["-wal", "-shm"]) {
    const sourceSidecar = `${fromPath}${suffix}`;
    const targetSidecar = `${toPath}${suffix}`;
    if (fs.existsSync(sourceSidecar)) {
      fs.copyFileSync(sourceSidecar, targetSidecar);
      copiedSidecars.push(suffix);
    } else if (fs.existsSync(targetSidecar)) {
      fs.rmSync(targetSidecar, { force: true });
    }
  }
  return copiedSidecars;
};

const acquireLockFile = ({ lockPath }) => {
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  const lockFd = fs.openSync(lockPath, "wx");
  fs.writeFileSync(lockFd, JSON.stringify({ pid: process.pid, createdAt: toIsoDateTime(new Date()) }), "utf8");
  return lockFd;
};

const appendPromoteEvent = ({ repoRoot, stateInfo, eventName, fields }) => {
  if (!stateInfo?.state) {
    return;
  }
  const state = stateInfo.state;
  appendTaskHistoryEvent({
    repoRoot,
    taskId: state.taskId,
    title: state.title,
    branch: state.branch,
    worktreePath: state.worktreePath,
    createdAt: state.createdAt,
    baseRef: state.baseRef,
    startedSha: state.startedSha,
    eventName,
    eventTimestamp: toIsoDateTime(new Date()),
    fields,
  });
};

const run = () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }
  if (args.taskId && args.fromPath) {
    throw new Error("Use either --task-id or --from-path, not both.");
  }
  if (!args.taskId && !args.fromPath) {
    throw new Error("Specify --task-id or --from-path.");
  }
  if (!args.dryRun && !args.yes) {
    console.error("[task:db:promote-local] Confirmation required. Rerun with --yes.");
    process.exit(EXIT_CONFIRM_REQUIRED);
  }

  const repoRoot = resolveRepoRoot();
  const commonDir = resolveGitCommonDir(repoRoot);
  const sourceContext = resolveSourceDbContext({
    commonDir,
    taskId: args.taskId,
    fromPath: args.fromPath,
  });
  const sourceDbPath = sourceContext.sourceDbPath;
  if (!fs.existsSync(sourceDbPath)) {
    throw new Error(`Source DB not found: ${sourceDbPath}`);
  }

  const mainWorktreePath = resolveMainWorktreePath({ repoRoot });
  if (!mainWorktreePath) {
    throw new Error("Cannot resolve local main worktree path.");
  }
  const targetDbPath = path.join(mainWorktreePath, DEFAULT_DB_RELATIVE_PATH);
  if (path.resolve(sourceDbPath) === path.resolve(targetDbPath)) {
    throw new Error("Source and target DB paths are the same. Promote skipped.");
  }

  const dbRoot = path.join(commonDir, "codex-task-pipeline", "db");
  const lockPath = path.join(dbRoot, "locks", "local-main-db-promote.lock");
  const stamp = toIsoDateTime(new Date()).replace(/[: ]/g, "-");
  const backupPath = path.join(dbRoot, "backups", "local-main", `gantt-bb-${stamp}.sqlite`);
  const summary = {
    sourceDbPath,
    targetDbPath,
    backupPath,
    dryRun: args.dryRun,
  };

  console.log("[task:db:promote-local] Planned promote:");
  console.log(`- Source: ${sourceDbPath}`);
  console.log(`- Target: ${targetDbPath}`);
  console.log(`- Backup: ${backupPath}`);

  if (args.dryRun) {
    return;
  }

  let lockFd = null;
  let backupCreated = false;
  let copiedSidecars = [];

  try {
    lockFd = acquireLockFile({ lockPath });

    runIntegrityCheck({ repoRoot, dbPath: sourceDbPath });
    if (fs.existsSync(targetDbPath)) {
      runIntegrityCheck({ repoRoot, dbPath: targetDbPath });
      copyWithSidecars({
        fromPath: targetDbPath,
        toPath: backupPath,
      });
      backupCreated = true;
      runIntegrityCheck({ repoRoot, dbPath: backupPath });
    }

    copiedSidecars = copyWithSidecars({
      fromPath: sourceDbPath,
      toPath: targetDbPath,
    });
    runIntegrityCheck({ repoRoot, dbPath: targetDbPath });

    appendPromoteEvent({
      repoRoot,
      stateInfo: sourceContext.stateInfo,
      eventName: "DB_PROMOTE_LOCAL",
      fields: {
        source_db: sourceDbPath,
        target_db: targetDbPath,
        backup_db: backupCreated ? backupPath : "-",
        sidecars: copiedSidecars,
      },
    });

    if (sourceContext.stateInfo?.statePath) {
      const { state, statePath } = sourceContext.stateInfo;
      ensureDbPromoteDefaults(state);
      state.dbPromoteStatus = "done";
      state.dbPromoteAt = toIsoDateTime(new Date());
      state.dbPromoteSource = sourceDbPath;
      state.dbPromoteBackup = backupCreated ? backupPath : null;
      writeState({ statePath, state });
    }

    console.log("[task:db:promote-local] Promote completed.");
    console.log(JSON.stringify({ ...summary, copiedSidecars }, null, 2));
  } catch (error) {
    if (backupCreated && fs.existsSync(backupPath)) {
      try {
        copyWithSidecars({
          fromPath: backupPath,
          toPath: targetDbPath,
        });
        runIntegrityCheck({ repoRoot, dbPath: targetDbPath });
        appendPromoteEvent({
          repoRoot,
          stateInfo: sourceContext.stateInfo,
          eventName: "DB_PROMOTE_LOCAL_ROLLBACK",
          fields: {
            target_db: targetDbPath,
            backup_db: backupPath,
            reason: error instanceof Error ? error.message : String(error),
          },
        });
      } catch {
        // ignore rollback errors; original error will be reported below
      }
    }
    if (sourceContext.stateInfo?.statePath) {
      const { state, statePath } = sourceContext.stateInfo;
      ensureDbPromoteDefaults(state);
      state.dbPromoteStatus = "failed";
      state.dbPromoteAt = toIsoDateTime(new Date());
      state.dbPromoteSource = sourceDbPath;
      state.dbPromoteBackup = backupCreated ? backupPath : null;
      writeState({ statePath, state });
    }
    throw error;
  } finally {
    if (lockFd !== null) {
      fs.closeSync(lockFd);
    }
    if (fs.existsSync(lockPath)) {
      fs.rmSync(lockPath, { force: true });
    }
  }
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[task:db:promote-local] ${message}`);
    process.exit(1);
  }
}

export {
  parseArgs,
  resolveSourceDbContext,
  ensureDbPromoteDefaults,
};
