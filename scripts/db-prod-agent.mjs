#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolveConfig } from "./deploy-agent.mjs";
import { createProductionReleaseAdapter } from "./release-production-adapter.mjs";
import { redactSensitiveText } from "./release-bundle.mjs";
import { appendTaskHistoryEvent } from "./worktree-history.mjs";
import { toIsoDateTime } from "./worktree-task-utils.mjs";
import { buildRemoteShellCommand } from "./remote-shell.mjs";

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
    releaseId: null,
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
    if (arg === "--release-id") {
      parsed.releaseId = argv[i + 1] ?? null;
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
  console.log("  npm run db:prod:migrate -- --release-id <release-id> --label <release-tag>");
  console.log("  npm run db:prod:restore  # blocked; use deploy:rollback full preview + confirmation");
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
  const runLocal = ({ command, commandArgs, input = undefined, executeInDryRun = false }) => {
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
      stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      input,
      env: process.env,
    });
    if (result.error) {
      throw new Error(`${command} failed: ${result.error.message}`);
    }
    if (result.status !== 0) {
      throw new Error(
        `${formatCommand(command, commandArgs)} failed (${result.status}): ${redactSensitiveText((result.stderr || "").trim())}`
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
      ...buildRemoteShellCommand({ ...config, remoteCommand }),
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
  imageRef,
  dataVolume,
  command,
  commandArgs = [],
}) => {
  const immutableImageRef = assertImmutableImageRef(imageRef);
  if (typeof dataVolume !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(dataVolume)) {
    throw new Error("Production DB command requires the exact Docker data volume name.");
  }
  const renderedCommandArgs = commandArgs.map((arg) => quoteShellValue(arg));
  const args = [
    "sudo docker run --rm --user 0:0 --entrypoint node",
    "-e NODE_ENV=production",
    "-e DB_STRICT_SCHEMA=1",
    "-e DB_AUTO_MIGRATE=0",
    `-v ${quoteShellValue(`${dataVolume}:/data:rw`)}`,
    quoteShellValue(immutableImageRef),
    "src/db-cli.js",
    command,
    ...renderedCommandArgs,
    "--json",
  ].filter(Boolean);
  return assertArtifactOnlyRemoteCommand(args.join(" "));
};

const resolveBackendImageRef = ({ runtime }) => {
  if (runtime.backendImageRef) {
    return runtime.backendImageRef;
  }
  if (runtime.args.image) {
    runtime.backendImageRef = assertImmutableImageRef(runtime.args.image);
    return runtime.backendImageRef;
  }
  const result = runtime.runRemote({
    remoteCommand: "sudo docker inspect --format '{{.Config.Image}}' gantt-bb-backend",
    executeInDryRun: true,
  });
  runtime.backendImageRef = assertImmutableImageRef(result.stdout.trim());
  return runtime.backendImageRef;
};

const resolveMaintenanceImageRef = ({ runtime }) => {
  if (runtime.maintenanceImageRef) return runtime.maintenanceImageRef;
  if (runtime.args.image) {
    runtime.maintenanceImageRef = assertImmutableImageRef(runtime.args.image);
    return runtime.maintenanceImageRef;
  }

  const status = runtime.runLocal({
    command: "git",
    commandArgs: ["status", "--porcelain", "--untracked-files=all"],
    executeInDryRun: true,
  }).stdout.trim();
  if (status) {
    throw new Error("DB prod maintenance image requires a clean local main worktree.");
  }
  const head = runtime.runLocal({
    command: "git",
    commandArgs: ["rev-parse", "HEAD"],
    executeInDryRun: true,
  }).stdout.trim();
  const originMain = runtime.runLocal({
    command: "git",
    commandArgs: ["rev-parse", "origin/main"],
    executeInDryRun: true,
  }).stdout.trim();
  if (!/^[0-9a-f]{40}$/i.test(head) || head !== originMain) {
    throw new Error("DB prod maintenance image requires local main to match exact origin/main.");
  }
  runtime.maintenanceImageRef = assertImmutableImageRef(
    `${runtime.config.backendImageRepository}:${head}`,
  );
  return runtime.maintenanceImageRef;
};

const resolveDataVolume = ({ runtime }) => {
  if (runtime.dataVolume) return runtime.dataVolume;
  const result = runtime.runRemote({
    remoteCommand:
      "sudo docker inspect --format '{{range .Mounts}}{{if eq .Destination \"/data\"}}{{.Name}}{{end}}{{end}}' gantt-bb-backend",
    executeInDryRun: true,
  });
  const volume = result.stdout.trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(volume)) {
    throw new Error("Не удалось доказать exact production data volume.");
  }
  runtime.dataVolume = volume;
  return volume;
};

const resolveComposeProject = ({ runtime }) => {
  if (runtime.composeProject) return runtime.composeProject;
  const result = runtime.runRemote({
    remoteCommand: "sudo docker inspect --format '{{ index .Config.Labels \"com.docker.compose.project\" }}' gantt-bb-backend",
    executeInDryRun: true,
  });
  const project = result.stdout.trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(project)) {
    throw new Error("Не удалось доказать exact production compose project.");
  }
  runtime.composeProject = project;
  return project;
};

const runRemoteDbCli = ({ runtime, command, commandArgs = [] }) => {
  const remoteCommand = buildRemoteDbCliCommand({
    imageRef: resolveMaintenanceImageRef({ runtime }),
    dataVolume: resolveDataVolume({ runtime }),
    command,
    commandArgs,
  });
  const result = runtime.runRemote({ remoteCommand });
  return tryParseJsonLine(result.stdout);
};

const buildProductionComposeCommand = ({ runtime, action }) => {
  const imageRef = resolveBackendImageRef({ runtime });
  const composeProject = resolveComposeProject({ runtime });
  return assertArtifactOnlyRemoteCommand(
    `cd ${quoteShellValue(getBackendServicePath(runtime.config))} && ` +
      `sudo env GANTT_BB_BACKEND_IMAGE=${quoteShellValue(imageRef)} ` +
      `docker compose -p ${quoteShellValue(composeProject)} -f ${quoteShellValue(runtime.config.backendComposeFile)} ${action}`,
  );
};

const buildBackendHealthCommand = ({ runtime }) =>
  `curl -fsS --retry 20 --retry-all-errors --retry-delay 1 --max-time 5 ${quoteShellValue(
    runtime.config.backendHealthUrl,
  )}`;

const withProductionLock = ({ releaseAdapter, operation, execute, now = new Date() }) => {
  const lock = releaseAdapter.acquireLock({
    operationId: `db-${operation}-${now.getTime()}`,
    command: `db:prod:${operation}`,
    startedAt: now.toISOString(),
  });
  try {
    return execute();
  } finally {
    releaseAdapter.releaseLock(lock);
  }
};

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
  void runtime;
  void backupPath;
  throw new Error(
    "Direct production DB restore is blocked. Use npm run deploy:rollback -- --release-id <id> " +
      "to preview data loss, then execute mode full with the exact confirmation digest.",
  );
};

const runMigrate = ({
  runtime,
  label,
  releaseId,
  releaseAdapter,
  appendEvent = appendProdDbEvent,
  logger = console.log,
  errorLogger = console.error,
}) => {
  if (!label) {
    throw new Error("Для migrate требуется --label <release-tag>.");
  }
  if (!releaseId) {
    throw new Error("Для migrate требуется exact --release-id подготовленного rollback point.");
  }
  const manifest = releaseAdapter.getManifest(releaseId);
  const state = releaseAdapter.getState(releaseId);
  if (state !== "migration_required") {
    throw new Error(`Release ${releaseId} must be migration_required, got ${state}.`);
  }
  if (runtime.args.image && runtime.args.image !== manifest.target.backendImageRef) {
    throw new Error("Explicit maintenance image drifted from the sealed release target image.");
  }
  runtime.maintenanceImageRef = assertImmutableImageRef(manifest.target.backendImageRef);

  const statusBefore = runRemoteDbCli({
    runtime,
    command: "status",
  }) || {};
  const pendingCount = Number(statusBefore.pendingCount || 0);
  if (pendingCount === 0) {
    throw new Error("Sealed release expected migrations, but current runtime reports pending migrations: 0.");
  }
  const pending = Array.isArray(statusBefore.pending) ? statusBefore.pending : [];
  if (JSON.stringify(pending) !== JSON.stringify(manifest.database.pendingBefore)) {
    throw new Error("Pending migration inventory drifted from the sealed rollback point.");
  }

  const backupPath = buildBackupFilePath(label);
  runRemoteDbCli({
    runtime,
    command: "backup",
    commandArgs: ["--out", backupPath],
  });

  try {
    runtime.runRemote({
      remoteCommand: buildProductionComposeCommand({ runtime, action: "stop gantt-bb-backend" }),
    });
    const activeWriters = runtime.runRemote({
      remoteCommand:
        `sudo docker ps --filter volume=${quoteShellValue(resolveDataVolume({ runtime }))} --format '{{.ID}}'`,
    }).stdout.trim();
    if (activeWriters) throw new Error("A running container still mounts the production data volume.");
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
    runtime.runRemote({
      remoteCommand: buildProductionComposeCommand({ runtime, action: "up -d --no-build gantt-bb-backend" }),
    });
    runtime.runRemote({ remoteCommand: buildBackendHealthCommand({ runtime }) });
    releaseAdapter.transitionState({
      releaseId,
      expectedFrom: "migration_required",
      to: "migration_ready",
      evidence: { pendingBefore: pending, pendingAfter: statusAfter.pending ?? [] },
    });
    appendEvent({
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
    logger(`[db-prod-agent] Migrate completed. Backup: ${backupPath}`);
  } catch (error) {
    errorLogger(`[db-prod-agent] migrate failed; backend remains stopped for verified recovery: ${backupPath}`);
    let stopProofError = null;
    try {
      runtime.runRemote({
        remoteCommand: buildProductionComposeCommand({ runtime, action: "stop gantt-bb-backend" }),
      });
      const activeWriters = runtime.runRemote({
        remoteCommand:
          `sudo docker ps --filter volume=${quoteShellValue(resolveDataVolume({ runtime }))} --format '{{.ID}}'`,
      }).stdout.trim();
      if (activeWriters) throw new Error("A running container still mounts the production data volume.");
    } catch (stopError) {
      stopProofError = redactSensitiveText(stopError instanceof Error ? stopError.message : String(stopError));
      if (error && typeof error === "object") error.backendStopProofError = stopProofError;
    }
    try {
      releaseAdapter.transitionState({
        releaseId,
        expectedFrom: "migration_required",
        to: "changed_unverified",
        evidence: { reason: redactSensitiveText(error instanceof Error ? error.message : String(error)), backupPath },
      });
    } catch (stateError) {
      if (error && typeof error === "object") {
        error.releaseStateError = redactSensitiveText(
          stateError instanceof Error ? stateError.message : String(stateError),
        );
      }
    }
    appendEvent({
      repoRoot: runtime.repoRoot,
      eventName: "DB_PROD_MIGRATE_FAILED",
      fields: {
        backup_path: backupPath,
        status: stopProofError ? "changed_unverified_writer_unknown" : "changed_unverified_backend_stopped",
        reason: redactSensitiveText(error instanceof Error ? error.message : String(error)),
        stop_proof_error: stopProofError,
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
  const imageRef = resolveBackendImageRef({ runtime });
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
    let primaryRollbackError = null;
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
        } catch (caughtPrimaryRollbackError) {
          primaryRollbackError = caughtPrimaryRollbackError;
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
        reason: redactSensitiveText(error instanceof Error ? error.message : String(error)),
        rollback_source: primaryRollbackError ? "backup" : "pre_swap",
        primary_rollback_error: primaryRollbackError
          ? redactSensitiveText(
              primaryRollbackError instanceof Error
                ? primaryRollbackError.message
                : String(primaryRollbackError),
            )
          : null,
      },
    });
    if (rollbackError) {
      throw new Error(
        `Compaction failed and rollback also failed: ${redactSensitiveText(
          rollbackError instanceof Error ? rollbackError.message : String(rollbackError),
        )}`,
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
  if (args.command === "space") {
    runSpace({ runtime });
    return;
  }
  if (args.command === "restore") {
    runRestore({ runtime, backupPath: args.backup });
    return;
  }
  const releaseAdapter = createProductionReleaseAdapter({ runtime, config });
  return withProductionLock({
    releaseAdapter,
    operation: args.command,
    execute: () => {
    if (args.command === "backup") {
      runBackup({ runtime, label: args.label });
      return;
    }
    if (args.command === "migrate") {
      runMigrate({ runtime, label: args.label, releaseId: args.releaseId, releaseAdapter });
      return;
    }
    if (args.command === "compact") {
      runCompact({ runtime, label: args.label, confirm: args.confirm });
    }
    },
  });
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    run();
  } catch (error) {
    const message = redactSensitiveText(error instanceof Error ? error.message : String(error));
    console.error(`[db-prod-agent] ${message}`);
    process.exit(1);
  }
}

export {
  assertArtifactOnlyRemoteCommand,
  buildBackupFilePath,
  buildCompactionPaths,
  buildRemoteDbCliCommand,
  createRuntime,
  parseArgs,
  resolveBackendImageRef,
  resolveMaintenanceImageRef,
  runCompact,
  runMigrate,
  runRestore,
  tryParseJsonLine,
  withProductionLock,
};
