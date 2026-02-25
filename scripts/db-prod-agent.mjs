#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolveConfig } from "./deploy-agent.mjs";
import { appendTaskHistoryEvent } from "./worktree-history.mjs";
import { toIsoDateTime } from "./worktree-task-utils.mjs";

const COMMANDS = new Set(["status", "backup", "migrate", "restore"]);
const PROD_DB_TASK_ID = "prod-db-maintenance";

const quoteShellValue = (value) => {
  return `'${String(value).replace(/'/g, `'"'"'`)}'`;
};

const tryParseJsonLine = (output) => {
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

const formatCommand = (command, args) => {
  return [command, ...(args || []).map((arg) => quoteShellValue(arg))].join(" ");
};

const parseArgs = (argv) => {
  const parsed = {
    command: null,
    label: null,
    backup: null,
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!parsed.command && !arg.startsWith("-")) {
      parsed.command = arg;
      continue;
    }
    if (arg === "--label") {
      parsed.label = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--backup") {
      parsed.backup = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--dry-run") {
      parsed.dryRun = true;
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
  console.log("  npm run db:prod:status");
  console.log("  npm run db:prod:backup -- --label <release-tag>");
  console.log("  npm run db:prod:migrate -- --label <release-tag>");
  console.log("  npm run db:prod:restore -- --backup </data/backups/file.sqlite>");
  console.log("Options:");
  console.log("  --dry-run");
};

const resolveRepoRoot = (cwd = process.cwd()) => {
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) {
    throw new Error("Текущая директория не является git-репозиторием.");
  }
  return result.stdout.trim();
};

const assertMainBranch = (repoRoot) => {
  const result = spawnSync("git", ["branch", "--show-current"], {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) {
    throw new Error("Не удалось определить текущую ветку.");
  }
  const branch = result.stdout.trim();
  if (branch !== "main") {
    throw new Error(`DB prod-команды разрешены только из main. Текущая ветка: ${branch || "(empty)"}.`);
  }
};

const buildBackupFilePath = (label) => {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const normalizedLabel = String(label || "manual")
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return `/data/backups/${normalizedLabel || "manual"}-${stamp}.sqlite`;
};

const createRuntime = ({ args, repoRoot, config }) => {
  const runLocal = ({ command, commandArgs, executeInDryRun = false }) => {
    const shouldSkip = args.dryRun && !executeInDryRun;
    console.log(`[db-prod-agent] ${shouldSkip ? "[DRY-RUN] " : ""}${formatCommand(command, commandArgs)}`);
    if (shouldSkip) {
      return {
        status: 0,
        stdout: "",
        stderr: "",
      };
    }

    const result = spawnSync(command, commandArgs, {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });
    if (result.error) {
      throw new Error(`${command} failed: ${result.error.message}`);
    }
    if (result.status !== 0) {
      throw new Error(
        `${formatCommand(command, commandArgs)} failed (${result.status}): ${(result.stderr || "").trim()}`
      );
    }
    return {
      status: result.status ?? 1,
      stdout: result.stdout || "",
      stderr: result.stderr || "",
    };
  };

  const runRemote = ({ remoteCommand, executeInDryRun = false }) => {
    return runLocal({
      command: "ssh",
      commandArgs: ["-i", config.sshKey, `${config.sshUser}@${config.sshHost}`, remoteCommand],
      executeInDryRun,
    });
  };

  return {
    args,
    repoRoot,
    config,
    runLocal,
    runRemote,
  };
};

const getBackendServicePath = (config) => path.posix.join(config.backendRoot, config.backendSubdir);

const appendProdDbEvent = ({ repoRoot, eventName, fields }) => {
  appendTaskHistoryEvent({
    repoRoot,
    taskId: PROD_DB_TASK_ID,
    title: "Prod DB manual operations",
    branch: "main",
    worktreePath: "prod-maintenance",
    createdAt: toIsoDateTime(new Date()),
    baseRef: "origin/main",
    startedSha: "-",
    eventName,
    eventTimestamp: toIsoDateTime(new Date()),
    fields,
    sink: "runtime",
  });
};

const ensureSshKey = ({ runtime }) => {
  if (runtime.args.dryRun) {
    return;
  }
  if (!fs.existsSync(runtime.config.sshKey)) {
    throw new Error(`SSH-ключ не найден: ${runtime.config.sshKey}`);
  }
  runtime.runLocal({
    command: "chmod",
    commandArgs: ["400", runtime.config.sshKey],
  });
};

const pullRemoteBackendRepo = ({ runtime }) => {
  runtime.runRemote({
    remoteCommand:
      `cd ${quoteShellValue(runtime.config.backendRoot)} && ` +
      `GIT_SSH_COMMAND=${quoteShellValue(runtime.config.serverGitSshCommand)} git pull`,
  });
};

const runRemoteDbCli = ({ runtime, command, commandArgs = [], useBuild = false }) => {
  const backendServicePath = getBackendServicePath(runtime.config);
  const renderedCommandArgs = commandArgs.map((arg) => quoteShellValue(arg));
  const args = [
    "sudo docker compose run --rm",
    useBuild ? "--build" : "",
    "-T",
    "-e NODE_ENV=production",
    "-e DB_STRICT_SCHEMA=1",
    "-e DB_AUTO_MIGRATE=0",
    "gantt-bb-backend",
    "node src/db-cli.js",
    command,
    ...renderedCommandArgs,
    "--json",
  ].filter(Boolean);
  const remoteCommand = `cd ${quoteShellValue(backendServicePath)} && ${args.join(" ")}`;
  const result = runtime.runRemote({ remoteCommand });
  return tryParseJsonLine(result.stdout);
};

const runStatus = ({ runtime }) => {
  pullRemoteBackendRepo({ runtime });
  const status = runRemoteDbCli({ runtime, command: "status", useBuild: true }) || {};
  console.log("[db-prod-agent] Статус прод-БД:");
  console.log(JSON.stringify(status, null, 2));
};

const runBackup = ({ runtime, label }) => {
  if (!label) {
    throw new Error("Для backup требуется --label <release-tag>.");
  }
  pullRemoteBackendRepo({ runtime });
  const backupPath = buildBackupFilePath(label);
  const payload =
    runRemoteDbCli({
      runtime,
      command: "backup",
      commandArgs: ["--out", backupPath],
      useBuild: true,
    }) || {};
  const resolvedOutPath = payload.outPath || backupPath;
  appendProdDbEvent({
    repoRoot: runtime.repoRoot,
    eventName: "DB_PROD_BACKUP",
    fields: {
      label,
      backup_path: resolvedOutPath,
      status: "done",
    },
  });
  console.log(`[db-prod-agent] Backup completed: ${resolvedOutPath}`);
  return resolvedOutPath;
};

const runRestore = ({ runtime, backupPath }) => {
  if (!backupPath) {
    throw new Error("Для restore требуется --backup <path>.");
  }
  pullRemoteBackendRepo({ runtime });
  runRemoteDbCli({
    runtime,
    command: "restore",
    commandArgs: ["--from", backupPath],
    useBuild: true,
  });
  runRemoteDbCli({
    runtime,
    command: "integrity-check",
    useBuild: true,
  });
  appendProdDbEvent({
    repoRoot: runtime.repoRoot,
    eventName: "DB_PROD_RESTORE",
    fields: {
      backup_path: backupPath,
      status: "done",
    },
  });
  console.log(`[db-prod-agent] Restore completed: ${backupPath}`);
};

const runMigrate = ({ runtime, label }) => {
  if (!label) {
    throw new Error("Для migrate требуется --label <release-tag>.");
  }

  pullRemoteBackendRepo({ runtime });
  const statusBefore = runRemoteDbCli({
    runtime,
    command: "status",
    useBuild: true,
  }) || {};
  const pendingCount = Number(statusBefore.pendingCount || 0);
  if (pendingCount === 0) {
    console.log("[db-prod-agent] Pending migrations: 0. Nothing to migrate.");
    return;
  }

  const backupPath = buildBackupFilePath(label);
  runRemoteDbCli({
    runtime,
    command: "backup",
    commandArgs: ["--out", backupPath],
    useBuild: true,
  });

  try {
    runRemoteDbCli({
      runtime,
      command: "migrate",
      useBuild: true,
    });
    runRemoteDbCli({
      runtime,
      command: "integrity-check",
      useBuild: true,
    });
    const statusAfter = runRemoteDbCli({
      runtime,
      command: "status",
      useBuild: true,
    }) || {};
    if (Number(statusAfter.pendingCount || 0) > 0) {
      throw new Error("После migrate остались непримененные миграции.");
    }
    appendProdDbEvent({
      repoRoot: runtime.repoRoot,
      eventName: "DB_PROD_MIGRATE",
      fields: {
        label,
        backup_path: backupPath,
        status: "done",
        pending_before: pendingCount,
        pending_after: Number(statusAfter.pendingCount || 0),
      },
    });
    console.log(`[db-prod-agent] Migrate completed. Backup: ${backupPath}`);
  } catch (error) {
    console.error(`[db-prod-agent] migrate failed, rolling back from backup: ${backupPath}`);
    runRemoteDbCli({
      runtime,
      command: "restore",
      commandArgs: ["--from", backupPath],
      useBuild: true,
    });
    runRemoteDbCli({
      runtime,
      command: "integrity-check",
      useBuild: true,
    });
    appendProdDbEvent({
      repoRoot: runtime.repoRoot,
      eventName: "DB_PROD_RESTORE",
      fields: {
        backup_path: backupPath,
        status: "rollback_after_migrate_fail",
        reason: error instanceof Error ? error.message : String(error),
      },
    });
    throw error;
  }
};

const run = () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.command) {
    printUsage();
    return;
  }
  if (!COMMANDS.has(args.command)) {
    throw new Error(`Unsupported command: ${args.command}`);
  }

  const repoRoot = resolveRepoRoot();
  assertMainBranch(repoRoot);
  const config = resolveConfig(process.env);
  const runtime = createRuntime({ args, repoRoot, config });
  ensureSshKey({ runtime });

  console.log(
    `[db-prod-agent] Command: ${args.command}${args.dryRun ? " (DRY-RUN)" : ""}`
  );

  if (args.command === "status") {
    runStatus({ runtime });
    return;
  }
  if (args.command === "backup") {
    runBackup({ runtime, label: args.label });
    return;
  }
  if (args.command === "restore") {
    runRestore({ runtime, backupPath: args.backup });
    return;
  }
  if (args.command === "migrate") {
    runMigrate({ runtime, label: args.label });
  }
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[db-prod-agent] ${message}`);
    process.exit(1);
  }
}

export {
  buildBackupFilePath,
  parseArgs,
  tryParseJsonLine,
};
