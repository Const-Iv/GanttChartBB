#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolveConfig } from "./deploy-agent.mjs";
import { appendTaskHistoryEvent } from "./worktree-history.mjs";
import { toIsoDateTime } from "./worktree-task-utils.mjs";

const COMMANDS = new Set(["status", "backup", "migrate", "restore", "space", "compact"]);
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
    image: null,
    confirm: null,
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
    if (arg === "--image") {
      parsed.image = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--confirm") {
      parsed.confirm = argv[i + 1] ?? null;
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
  console.log("  npm run db:prod:space [-- --image <registry/image:full-git-sha>]");
  console.log("  npm run db:prod:compact -- --label <maintenance-tag> --confirm compact:<maintenance-tag>");
  console.log("Options:");
  console.log("  --image <registry/image:full-git-sha>");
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

const normalizeLabel = (label) =>
  String(label || "manual")
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "") || "manual";

const formatFileTimestamp = (date = new Date()) => date.toISOString().replace(/[:.]/g, "-");

const buildBackupFilePath = (label, date = new Date()) => {
  const stamp = formatFileTimestamp(date);
  const normalizedLabel = normalizeLabel(label);
  return `/data/backups/${normalizedLabel || "manual"}-${stamp}.sqlite`;
};

const buildCompactionPaths = (label, date = new Date()) => {
  const normalizedLabel = normalizeLabel(label);
  const stamp = formatFileTimestamp(date);
  return {
    backupPath: `/data/backups/${normalizedLabel}-${stamp}.sqlite`,
    candidatePath: `/data/maintenance/gantt-bb-compact-${normalizedLabel}-${stamp}.sqlite`,
    rollbackPath: `/data/rollback/gantt-bb-before-compact-${normalizedLabel}-${stamp}.sqlite`,
  };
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

const assertImmutableImageRef = (imageRef) => {
  const normalized = String(imageRef ?? "").trim();
  if (!/^[^\s:@]+(?:\/[^\s:@]+)+:[0-9a-f]{40}$/i.test(normalized)) {
    throw new Error("Production DB command requires an immutable image tagged with a full 40-character Git SHA.");
  }
  return normalized;
};

const assertArtifactOnlyRemoteCommand = (remoteCommand) => {
  const normalized = String(remoteCommand ?? "");
  if (/\bdocker\s+(?:compose\s+)?build\b|--build(?:\s|$)/i.test(normalized)) {
    throw new Error("Production build is forbidden; publish and pull an immutable image instead.");
  }
  return normalized;
};

const buildRemoteDbCliCommand = ({
  backendServicePath,
  composeFile,
  imageRef,
  command,
  commandArgs = [],
}) => {
  const immutableImageRef = assertImmutableImageRef(imageRef);
  const renderedCommandArgs = commandArgs.map((arg) => quoteShellValue(arg));
  const args = [
    "sudo env",
    `GANTT_BB_BACKEND_IMAGE=${quoteShellValue(immutableImageRef)}`,
    "docker compose",
    "-f",
    quoteShellValue(composeFile),
    "run --rm",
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
  return assertArtifactOnlyRemoteCommand(
    `cd ${quoteShellValue(backendServicePath)} && ${args.join(" ")}`,
  );
};

const resolveRuntimeImageRef = ({ runtime }) => {
  if (runtime.imageRef) {
    return runtime.imageRef;
  }
  if (runtime.args.image) {
    runtime.imageRef = assertImmutableImageRef(runtime.args.image);
    return runtime.imageRef;
  }
  const result = runtime.runRemote({
    remoteCommand: "sudo docker inspect --format '{{.Config.Image}}' gantt-bb-backend",
    executeInDryRun: true,
  });
  runtime.imageRef = assertImmutableImageRef(result.stdout.trim());
  return runtime.imageRef;
};

const runRemoteDbCli = ({ runtime, command, commandArgs = [] }) => {
  const remoteCommand = buildRemoteDbCliCommand({
    backendServicePath: getBackendServicePath(runtime.config),
    composeFile: runtime.config.backendComposeFile,
    imageRef: resolveRuntimeImageRef({ runtime }),
    command,
    commandArgs,
  });
  const result = runtime.runRemote({ remoteCommand });
  return tryParseJsonLine(result.stdout);
};

const buildProductionComposeCommand = ({ runtime, action }) => {
  const imageRef = resolveRuntimeImageRef({ runtime });
  return assertArtifactOnlyRemoteCommand(
    `cd ${quoteShellValue(getBackendServicePath(runtime.config))} && ` +
      `sudo env GANTT_BB_BACKEND_IMAGE=${quoteShellValue(imageRef)} ` +
      `docker compose -f ${quoteShellValue(runtime.config.backendComposeFile)} ${action}`,
  );
};

const buildBackendHealthCommand = ({ runtime }) =>
  `curl -fsS --retry 20 --retry-all-errors --retry-delay 1 --max-time 5 ${quoteShellValue(
    runtime.config.backendHealthUrl,
  )}`;

const runStatus = ({ runtime }) => {
  const status = runRemoteDbCli({ runtime, command: "status" }) || {};
  console.log("[db-prod-agent] Статус прод-БД:");
  console.log(JSON.stringify(status, null, 2));
};

const runSpace = ({ runtime }) => {
  const space = runRemoteDbCli({ runtime, command: "space-status" }) || {};
  console.log("[db-prod-agent] Физическое состояние прод-БД:");
  console.log(JSON.stringify(space, null, 2));
  return space;
};

const runBackup = ({ runtime, label }) => {
  if (!label) {
    throw new Error("Для backup требуется --label <release-tag>.");
  }
  const backupPath = buildBackupFilePath(label);
  const payload =
    runRemoteDbCli({
      runtime,
      command: "backup",
      commandArgs: ["--out", backupPath],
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
  runRemoteDbCli({
    runtime,
    command: "restore",
    commandArgs: ["--from", backupPath],
  });
  runRemoteDbCli({
    runtime,
    command: "integrity-check",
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

  const statusBefore = runRemoteDbCli({
    runtime,
    command: "status",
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
  });

  try {
    runRemoteDbCli({
      runtime,
      command: "migrate",
    });
    runRemoteDbCli({
      runtime,
      command: "integrity-check",
    });
    const statusAfter = runRemoteDbCli({
      runtime,
      command: "status",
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
    });
    runRemoteDbCli({
      runtime,
      command: "integrity-check",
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

const runCompact = ({
  runtime,
  label,
  confirm,
  now = new Date(),
  appendEvent = appendProdDbEvent,
  logger = console.log,
}) => {
  if (!label) {
    throw new Error("Для compact требуется --label <maintenance-tag>.");
  }
  const expectedConfirmation = `compact:${label}`;
  if (confirm !== expectedConfirmation) {
    throw new Error(`Для compact требуется точное подтверждение: --confirm ${expectedConfirmation}`);
  }

  const paths = buildCompactionPaths(label, now);
  const imageRef = resolveRuntimeImageRef({ runtime });
  const spaceBefore = runRemoteDbCli({ runtime, command: "space-status" }) || {};
  const backupPayload =
    runRemoteDbCli({
      runtime,
      command: "backup",
      commandArgs: ["--out", paths.backupPath],
    }) || {};
  const backupPath = backupPayload.outPath || paths.backupPath;
  let serviceStopped = false;
  let swapped = false;

  try {
    runtime.runRemote({
      remoteCommand: buildProductionComposeCommand({
        runtime,
        action: "stop gantt-bb-backend",
      }),
    });
    serviceStopped = true;

    const compactPayload =
      runRemoteDbCli({
        runtime,
        command: "compact-into",
        commandArgs: ["--out", paths.candidatePath],
      }) || {};
    if (compactPayload.integrity !== "ok") {
      throw new Error("compact-into did not return integrity=ok.");
    }

    const swapPayload =
      runRemoteDbCli({
        runtime,
        command: "swap-compacted",
        commandArgs: ["--from", paths.candidatePath, "--rollback", paths.rollbackPath],
      }) || {};
    if (swapPayload.integrity !== "ok") {
      throw new Error("swap-compacted did not return integrity=ok.");
    }
    swapped = true;

    runtime.runRemote({
      remoteCommand: buildProductionComposeCommand({
        runtime,
        action: "up -d --no-build gantt-bb-backend",
      }),
    });
    runtime.runRemote({
      remoteCommand: buildBackendHealthCommand({ runtime }),
    });
    serviceStopped = false;

    const integrity = runRemoteDbCli({ runtime, command: "integrity-check" }) || {};
    if (integrity.status !== "ok") {
      throw new Error("Post-swap integrity check failed.");
    }
    const spaceAfter = runRemoteDbCli({ runtime, command: "space-status" }) || {};
    appendEvent({
      repoRoot: runtime.repoRoot,
      eventName: "DB_PROD_COMPACT",
      fields: {
        label,
        image_ref: imageRef,
        backup_path: backupPath,
        rollback_path: paths.rollbackPath,
        source_bytes: spaceBefore.fileSizeBytes ?? null,
        reclaimable_bytes: spaceBefore.reclaimableBytes ?? null,
        compacted_bytes: spaceAfter.fileSizeBytes ?? null,
        status: "done",
      },
    });
    logger(`[db-prod-agent] Compact completed. Rollback retained: ${paths.rollbackPath}`);
    return {
      imageRef,
      backupPath,
      rollbackPath: paths.rollbackPath,
      spaceBefore,
      spaceAfter,
    };
  } catch (error) {
    let rollbackError = null;
    try {
      if (swapped) {
        runtime.runRemote({
          remoteCommand: buildProductionComposeCommand({
            runtime,
            action: "stop gantt-bb-backend",
          }),
        });
        try {
          runRemoteDbCli({
            runtime,
            command: "restore",
            commandArgs: ["--from", paths.rollbackPath],
          });
        } catch {
          runRemoteDbCli({
            runtime,
            command: "restore",
            commandArgs: ["--from", backupPath],
          });
        }
        runRemoteDbCli({ runtime, command: "integrity-check" });
      }
      if (serviceStopped || swapped) {
        runtime.runRemote({
          remoteCommand: buildProductionComposeCommand({
            runtime,
            action: "up -d --no-build gantt-bb-backend",
          }),
        });
        runtime.runRemote({
          remoteCommand: buildBackendHealthCommand({ runtime }),
        });
      }
    } catch (caughtRollbackError) {
      rollbackError = caughtRollbackError;
    }
    appendEvent({
      repoRoot: runtime.repoRoot,
      eventName: "DB_PROD_COMPACT_ROLLBACK",
      fields: {
        label,
        backup_path: backupPath,
        rollback_path: paths.rollbackPath,
        status: rollbackError ? "rollback_failed" : "rolled_back_or_restarted",
        reason: error instanceof Error ? error.message : String(error),
      },
    });
    if (rollbackError) {
      throw new Error(
        `Compaction failed and rollback also failed: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`,
      );
    }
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
  if (args.command === "space") {
    runSpace({ runtime });
    return;
  }
  if (args.command === "restore") {
    runRestore({ runtime, backupPath: args.backup });
    return;
  }
  if (args.command === "migrate") {
    runMigrate({ runtime, label: args.label });
    return;
  }
  if (args.command === "compact") {
    runCompact({ runtime, label: args.label, confirm: args.confirm });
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
  assertArtifactOnlyRemoteCommand,
  buildBackupFilePath,
  buildCompactionPaths,
  buildRemoteDbCliCommand,
  parseArgs,
  runCompact,
  tryParseJsonLine,
};
