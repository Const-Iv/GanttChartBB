#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  assertScopedHealthDelta,
  captureScopedHealthSnapshot,
  evaluateScopedHealthDelta,
  resolveOwnedCapabilities,
} from "./scoped-health-delta.mjs";
import { buildFrontendTreeManifest, redactSensitiveText } from "./release-bundle.mjs";
import { createDeployReleaseController } from "./release-agent.mjs";
import { createProductionReleaseAdapter } from "./release-production-adapter.mjs";
import { buildRemoteShellCommand } from "./remote-shell.mjs";
import { runStoragePolicyAfterDeploy, runStoragePolicyBeforeDeploy, STORAGE_MINIMUM_FREE_BYTES } from "./storage-policy.mjs";

const CANONICAL_SSH_KEY = path.join(os.homedir(), ".ssh", "gantt-bb-deploy-ed25519-20261103");

const STEP_IDS = [1, 2];

const STEP_TITLES = {
  1: "Обновление бэкенда (сервер + docker compose)",
  2: "Обновление фронтенда (build + rsync)",
};

const DEFAULT_SSH_KEY_CANDIDATES = [
  CANONICAL_SSH_KEY,
];

const DEFAULT_CONFIG = {
  sshKey: DEFAULT_SSH_KEY_CANDIDATES[0],
  sshUser: "ubuntu",
  sshHost: "18.199.37.133",
  backendRoot: "/srv/gant/backend",
  backendSubdir: "backend",
  frontendRoot: "/srv/gant/frontend/",
  frontendReleasesRoot: "/srv/gant/releases/frontend",
  rollbackRoot: "/srv/gant/rollback",
  serverGitSshCommand: "ssh -i ~/.ssh/gant -o IdentitiesOnly=yes",
  backendImageRepository: "ghcr.io/const-iv/ganttchartbb-backend",
  backendArtifactPath: null,
  backendArtifactSha256: null,
  localDeployConfirmation: null,
  backendComposeFile: "docker-compose.prod.yml",
  backendHealthUrl: "http://127.0.0.1:4000/api/health",
  frontendHealthUrl: "http://18.199.37.133/gant/",
};

const parseInteger = (value, fallback) => {
  if (value === undefined || value === null) {
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
};

const resolveDefaultSshKey = (fileExists = fs.existsSync) => {
  return DEFAULT_SSH_KEY_CANDIDATES.find((candidate) => fileExists(candidate)) || DEFAULT_CONFIG.sshKey;
};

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
  const normalizedArgs = Array.isArray(args) ? args : [];
  return [command, ...normalizedArgs.map((arg) => quoteShellValue(arg))].join(" ");
};

const parseChangedFilesFromPorcelain = (porcelainOutput) => {
  const lines = String(porcelainOutput ?? "")
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0);

  return lines.map((line) => {
    const normalized = line.slice(3).trim();
    const renamed = normalized.split("->").map((part) => part.trim());
    return renamed.length > 1 ? renamed[renamed.length - 1] : normalized;
  });
};

const buildResumeCommand = (args, failedStep) => {
  const parts = [
    "npm run deploy:agent --",
    `--from-step ${failedStep}`,
    `--to-step ${args.toStep}`,
  ];

  if (args.dryRun) {
    parts.push("--dry-run");
  }
  if (args.releaseId) {
    parts.push(`--release-id ${args.releaseId}`);
  }

  return parts.join(" ");
};

const buildBackendImageRef = (repository, sha) => {
  const normalizedRepository = String(repository ?? "").trim();
  const normalizedSha = String(sha ?? "").trim().toLowerCase();
  if (!normalizedRepository) {
    throw new Error("Backend image repository is required.");
  }
  if (!/^[0-9a-f]{40}$/.test(normalizedSha)) {
    throw new Error("Backend image tag requires a full 40-character Git SHA.");
  }
  return `${normalizedRepository}:${normalizedSha}`;
};

const buildBackendImageArtifactName = (sha) => `gantt-bb-backend-image-${sha}`;
const buildBackendImageArchiveName = (sha) => `gantt-bb-backend-${sha}.tar.gz`;

const prepareLocalBackendImageArtifact = (runtime, releaseSha) => {
  const archivePath = String(runtime.config.backendArtifactPath ?? "").trim();
  const expectedSha256 = String(runtime.config.backendArtifactSha256 ?? "").trim().toLowerCase();
  const confirmation = String(runtime.config.localDeployConfirmation ?? "").trim().toLowerCase();
  if (!archivePath && !expectedSha256 && !confirmation) return null;
  if (!archivePath || !expectedSha256 || !confirmation) {
    throw new Error(
      "Local backend artifact requires DEPLOY_BACKEND_ARTIFACT_PATH, "
      + "DEPLOY_BACKEND_ARTIFACT_SHA256 and DEPLOY_LOCAL_CONFIRMATION.",
    );
  }
  if (!path.isAbsolute(archivePath)) {
    throw new Error("DEPLOY_BACKEND_ARTIFACT_PATH must be an absolute path.");
  }
  if (!/^[0-9a-f]{64}$/.test(expectedSha256)) {
    throw new Error("DEPLOY_BACKEND_ARTIFACT_SHA256 must be a 64-character SHA-256 digest.");
  }
  const expectedConfirmation = `deploy-local:${releaseSha}:${expectedSha256}`;
  if (confirmation !== expectedConfirmation) {
    throw new Error("DEPLOY_LOCAL_CONFIRMATION does not match the exact release SHA and archive digest.");
  }
  const expectedArchiveName = buildBackendImageArchiveName(releaseSha);
  if (path.basename(archivePath) !== expectedArchiveName) {
    throw new Error(`Local backend artifact must be named ${expectedArchiveName}.`);
  }
  if (!runtime.fileExists(archivePath)) {
    throw new Error(`Local backend artifact does not exist: ${archivePath}`);
  }

  const hashOutput = runtime.runLocal({
    command: "shasum",
    commandArgs: ["-a", "256", archivePath],
    mutating: false,
    executeInDryRun: true,
  }).stdout.trim();
  const actualSha256 = hashOutput.split(/\s+/)[0]?.toLowerCase() ?? "";
  if (actualSha256 !== expectedSha256) {
    throw new Error(
      `Local backend artifact digest drifted (${actualSha256 || "empty"} != ${expectedSha256}).`,
    );
  }

  runtime.logger(
    `[deploy-agent] Локальный backend artifact принят: exact SHA ${releaseSha}, SHA-256 ${actualSha256}.`,
  );
  return {
    artifactName: buildBackendImageArtifactName(releaseSha),
    archivePath,
    archiveSha256: actualSha256,
    cleanup: () => {},
  };
};

const prepareBackendImageArtifact = (runtime, releaseSha) => {
  const localArtifact = prepareLocalBackendImageArtifact(runtime, releaseSha);
  if (localArtifact) return localArtifact;

  const artifactName = buildBackendImageArtifactName(releaseSha);
  const archiveName = buildBackendImageArchiveName(releaseSha);
  const dryRunDir = path.join(os.tmpdir(), `gantt-backend-image-${releaseSha}`);
  const listArgs = [
    "run",
    "list",
    "--workflow",
    "Backend Image",
    "--commit",
    releaseSha,
    "--status",
    "success",
    "--limit",
    "1",
    "--json",
    "databaseId,headSha,status,conclusion",
  ];
  const runList = runtime.runLocal({
    command: "gh",
    commandArgs: listArgs,
    mutating: false,
    executeInDryRun: true,
  });

  if (runtime.args.dryRun) {
    runtime.runLocal({
      command: "gh",
      commandArgs: ["run", "download", "<exact-run-id>", "--name", artifactName, "--dir", dryRunDir],
      mutating: true,
    });
    return {
      artifactName,
      archivePath: path.join(dryRunDir, archiveName),
      archiveSha256: "0".repeat(64),
      cleanup: () => {},
    };
  }

  const runs = tryParseJsonLine(runList.stdout);
  const exactRun = Array.isArray(runs)
    ? runs.find((entry) => entry?.headSha === releaseSha && entry?.conclusion === "success")
    : null;
  if (!exactRun || !Number.isInteger(exactRun.databaseId)) {
    throw new Error(`Шаг 1: не найден успешный Backend Image run для exact SHA ${releaseSha}.`);
  }

  const artifactDir = runtime.makeTempDir("gantt-backend-image-");
  const cleanup = () => runtime.removeTempDir(artifactDir);
  try {
    runtime.runLocal({
      command: "gh",
      commandArgs: [
        "run",
        "download",
        String(exactRun.databaseId),
        "--name",
        artifactName,
        "--dir",
        artifactDir,
      ],
      mutating: true,
    });
    const archivePath = path.join(artifactDir, archiveName);
    if (!runtime.fileExists(archivePath)) {
      throw new Error(`Шаг 1: скачанный backend image artifact не содержит ${archiveName}.`);
    }
    const hashOutput = runtime.runLocal({
      command: "shasum",
      commandArgs: ["-a", "256", archivePath],
      mutating: false,
    }).stdout.trim();
    const archiveSha256 = hashOutput.split(/\s+/)[0]?.toLowerCase() ?? "";
    if (!/^[0-9a-f]{64}$/.test(archiveSha256)) {
      throw new Error("Шаг 1: не удалось вычислить SHA-256 backend image artifact.");
    }
    return { artifactName, archivePath, archiveSha256, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
};

const stageBackendImageArtifact = (runtime, releaseSha, imageArtifact) => {
  const imageRef = buildBackendImageRef(runtime.config.backendImageRepository, releaseSha);
  const remoteArtifactPath = `/tmp/${buildBackendImageArchiveName(releaseSha)}`;
  try {
    runtime.runLocal({
      command: "scp",
      commandArgs: [
        "-i",
        runtime.config.sshKey,
        imageArtifact.archivePath,
        `${runtime.config.sshUser}@${runtime.config.sshHost}:${remoteArtifactPath}`,
      ],
      mutating: true,
    });
    runtime.runRemote({
      remoteCommand:
        `task_artifact_path=${quoteShellValue(remoteArtifactPath)}; ` +
        `task_actual_hash="$(sha256sum ${quoteShellValue(remoteArtifactPath)} | cut -d ' ' -f 1)"; ` +
        `if [ "${"$"}{task_actual_hash}" != ${quoteShellValue(imageArtifact.archiveSha256)} ]; then ` +
        `rm -f "${"$"}{task_artifact_path}"; exit 1; fi`,
      mutating: true,
    });
    runtime.runRemote({
      remoteCommand:
        `sudo docker load --input ${quoteShellValue(remoteArtifactPath)}; ` +
        "load_exit=$?; " +
        `rm -f ${quoteShellValue(remoteArtifactPath)}; ` +
        "exit ${load_exit}",
      mutating: true,
    });
  } finally {
    imageArtifact.cleanup();
  }
  const revision = runtime.runRemote({
    remoteCommand:
      "sudo docker image inspect --format " +
      quoteShellValue('{{ index .Config.Labels "org.opencontainers.image.revision" }}') +
      ` ${quoteShellValue(imageRef)}`,
    mutating: false,
  }).stdout.trim();
  const imageId = runtime.runRemote({
    remoteCommand:
      "sudo docker image inspect --format " +
      quoteShellValue("{{.Id}}") +
      ` ${quoteShellValue(imageRef)}`,
    mutating: false,
  }).stdout.trim();
  if (!runtime.args.dryRun && revision !== releaseSha) {
    throw new Error(`Staged backend image OCI revision drifted (${revision || "empty"} != ${releaseSha}).`);
  }
  if (!runtime.args.dryRun && !/^sha256:[0-9a-f]{64}$/.test(imageId)) {
    throw new Error("Staged backend image lacks a content-addressed image ID.");
  }
  return { imageRef, imageId, revision, archiveSha256: imageArtifact.archiveSha256 };
};

const buildProductionComposePrefix = ({ imageRef, composeFile }) =>
  `sudo env GANTT_BB_BACKEND_IMAGE=${quoteShellValue(imageRef)} ` +
  `docker compose -f ${quoteShellValue(composeFile)}`;

const buildTimeDoctorCredentialPreflightCommand = ({ backendServicePath, composePrefix }) =>
  `cd ${quoteShellValue(backendServicePath)} && ` +
  `${composePrefix} run --rm -T ` +
  "-e NODE_ENV=production " +
  "-e DB_STRICT_SCHEMA=1 " +
  "-e DB_AUTO_MIGRATE=0 " +
  "gantt-bb-backend node -e " +
  quoteShellValue(
    "const { createTimeDoctorCredentialCrypto } = require('./src/timeDoctorCredentialCrypto'); " +
      "createTimeDoctorCredentialCrypto({ encodedKey: process.env.TIME_DOCTOR_CREDENTIALS_KEY_BASE64 });",
  );

const parseArgs = (argv) => {
  const parsed = {
    fromStep: 1,
    toStep: 2,
    dryRun: false,
    releaseId: null,
    prepareOnly: false,
    label: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === "--from-step") {
      parsed.fromStep = parseInteger(argv[i + 1], parsed.fromStep);
      i += 1;
      continue;
    }
    if (arg === "--to-step") {
      parsed.toStep = parseInteger(argv[i + 1], parsed.toStep);
      i += 1;
      continue;
    }
    if (arg === "--dry-run") {
      parsed.dryRun = true;
      continue;
    }
    if (arg === "--release-id") {
      parsed.releaseId = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--prepare-only") {
      parsed.prepareOnly = true;
      continue;
    }
    if (arg === "--label") {
      parsed.label = argv[i + 1] ?? null;
      i += 1;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
    }
  }

  if (!STEP_IDS.includes(parsed.fromStep)) {
    throw new Error(`--from-step должен быть 1 или 2. Получено: ${parsed.fromStep}`);
  }
  if (!STEP_IDS.includes(parsed.toStep)) {
    throw new Error(`--to-step должен быть 1 или 2. Получено: ${parsed.toStep}`);
  }
  if (parsed.fromStep > parsed.toStep) {
    throw new Error(`--from-step (${parsed.fromStep}) не может быть больше --to-step (${parsed.toStep}).`);
  }
  if (parsed.fromStep > 1 && !parsed.releaseId) {
    throw new Error("Resume after step 1 requires the exact --release-id from the prepared bundle.");
  }
  if (parsed.label && !/^[0-9A-Za-z._-]+$/.test(parsed.label)) {
    throw new Error("--label accepts only safe slug characters.");
  }

  return parsed;
};

const resolveConfig = (env = process.env, fileExists = fs.existsSync) => {
  return {
    sshKey: env.DEPLOY_SSH_KEY || resolveDefaultSshKey(fileExists),
    sshUser: env.DEPLOY_SSH_USER || DEFAULT_CONFIG.sshUser,
    sshHost: env.DEPLOY_SSH_HOST || DEFAULT_CONFIG.sshHost,
    backendRoot: env.DEPLOY_BACKEND_ROOT || DEFAULT_CONFIG.backendRoot,
    backendSubdir: env.DEPLOY_BACKEND_SUBDIR || DEFAULT_CONFIG.backendSubdir,
    frontendRoot: env.DEPLOY_FRONTEND_ROOT || DEFAULT_CONFIG.frontendRoot,
    frontendReleasesRoot:
      env.DEPLOY_FRONTEND_RELEASES_ROOT || DEFAULT_CONFIG.frontendReleasesRoot,
    rollbackRoot: env.DEPLOY_ROLLBACK_ROOT || DEFAULT_CONFIG.rollbackRoot,
    serverGitSshCommand:
      env.DEPLOY_SERVER_GIT_SSH_COMMAND || DEFAULT_CONFIG.serverGitSshCommand,
    backendImageRepository:
      env.DEPLOY_BACKEND_IMAGE_REPOSITORY || DEFAULT_CONFIG.backendImageRepository,
    backendArtifactPath:
      env.DEPLOY_BACKEND_ARTIFACT_PATH || DEFAULT_CONFIG.backendArtifactPath,
    backendArtifactSha256:
      env.DEPLOY_BACKEND_ARTIFACT_SHA256 || DEFAULT_CONFIG.backendArtifactSha256,
    localDeployConfirmation:
      env.DEPLOY_LOCAL_CONFIRMATION || DEFAULT_CONFIG.localDeployConfirmation,
    backendComposeFile:
      env.DEPLOY_BACKEND_COMPOSE_FILE || DEFAULT_CONFIG.backendComposeFile,
    backendHealthUrl: env.DEPLOY_BACKEND_HEALTH_URL || DEFAULT_CONFIG.backendHealthUrl,
    frontendHealthUrl: env.DEPLOY_FRONTEND_HEALTH_URL || DEFAULT_CONFIG.frontendHealthUrl,
  };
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

const createRuntime = ({ args, repoRoot, config, logger = console.log }) => {
  const runSpawn = ({ command, commandArgs, cwd, input = undefined, allowFailure = false }) => {
    const result = spawnSync(command, commandArgs, {
      cwd,
      encoding: "utf8",
      stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      input,
      env: process.env,
    });

    if (result.error) {
      throw new Error(`${command} failed: ${result.error.message}`);
    }

    if (!allowFailure && result.status !== 0) {
      const stderr = redactSensitiveText((result.stderr || "").trim());
      throw new Error(
        `${formatCommand(command, commandArgs)} завершилась с кодом ${result.status}.${
          stderr ? ` stderr: ${stderr}` : ""
        }`,
      );
    }

    return {
      status: typeof result.status === "number" ? result.status : 1,
      stdout: result.stdout || "",
      stderr: result.stderr || "",
    };
  };

  const runLocal = ({
    command,
    commandArgs,
    input = undefined,
    allowFailure = false,
    cwd = repoRoot,
    silent = false,
    executeInDryRun = false,
  }) => {
    const shouldSkipForDryRun = args.dryRun && !executeInDryRun;
    if (!silent) {
      logger(`[deploy-agent] ${shouldSkipForDryRun ? "[DRY-RUN] " : ""}${formatCommand(command, commandArgs)}`);
    }

    if (shouldSkipForDryRun) {
      return {
        status: 0,
        stdout: "",
        stderr: "",
      };
    }

    return runSpawn({ command, commandArgs, cwd, input, allowFailure });
  };

  const runRemote = ({
    remoteCommand,
    mutating = false,
    allowFailure = false,
    executeInDryRun = false,
  }) => {
    return runLocal({
      ...buildRemoteShellCommand({ ...config, remoteCommand }),
      mutating,
      allowFailure,
      executeInDryRun,
      silent: false,
    });
  };

  return {
    repoRoot,
    args,
    config,
    logger,
    runLocal,
    runRemote,
    fileExists: fs.existsSync,
    makeTempDir: (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix)),
    removeTempDir: (dirPath) => fs.rmSync(dirPath, { recursive: true, force: true }),
    persistHealthEvidence: (evidence) => {
      const commonDirRaw = runSpawn({
        command: "git",
        commandArgs: ["rev-parse", "--path-format=absolute", "--git-common-dir"],
        cwd: repoRoot,
      }).stdout.trim();
      const commonDir = path.isAbsolute(commonDirRaw) ? commonDirRaw : path.resolve(repoRoot, commonDirRaw);
      const evidenceDir = path.join(commonDir, "codex-task-pipeline", "deploy-health");
      fs.mkdirSync(evidenceDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const evidencePath = path.join(evidenceDir, `deploy-health-${stamp}.json`);
      fs.writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
      return evidencePath;
    },
  };
};

const assertMainBranch = (runtime, stepId) => {
  const branchResult = runtime.runLocal({
    command: "git",
    commandArgs: ["branch", "--show-current"],
    mutating: false,
    executeInDryRun: true,
  });
  const branch = branchResult.stdout.trim();

  if (branch !== "main") {
    throw new Error(
      `Шаг ${stepId}: деплой разрешен только из ветки main. Текущая ветка: ${branch || "(empty)"}.`,
    );
  }
};

const assertWorkingTreeClean = (runtime, stepId) => {
  const statusResult = runtime.runLocal({
    command: "git",
    commandArgs: ["status", "--porcelain"],
    executeInDryRun: true,
  });
  const changedFiles = parseChangedFilesFromPorcelain(statusResult.stdout);
  if (changedFiles.length > 0) {
    throw new Error(
      `Шаг ${stepId}: обнаружены незакоммиченные изменения в локальном main (${changedFiles.join(", ")}). ` +
      "Сначала зафиксируйте или уберите изменения.",
    );
  }
};

const assertMainIsSyncedWithOrigin = (runtime, stepId) => {
  runtime.runLocal({
    command: "git",
    commandArgs: ["fetch", "origin", "main"],
    executeInDryRun: true,
  });

  const localHead = runtime.runLocal({
    command: "git",
    commandArgs: ["rev-parse", "HEAD"],
    executeInDryRun: true,
  }).stdout.trim();
  const originMain = runtime.runLocal({
    command: "git",
    commandArgs: ["rev-parse", "origin/main"],
    executeInDryRun: true,
  }).stdout.trim();

  if (!localHead || !originMain) {
    throw new Error(
      `Шаг ${stepId}: не удалось определить SHA локального main или origin/main. ` +
      "Проверьте git-состояние и повторите.",
    );
  }

  if (localHead !== originMain) {
    throw new Error(
      `Шаг ${stepId}: локальный main не синхронизирован с origin/main ` +
      `(HEAD=${localHead.slice(0, 7)}, origin/main=${originMain.slice(0, 7)}). ` +
      "Сначала выполните `git pull --ff-only origin main`.",
    );
  }
  return localHead;
};

const assertDeploySourcePreflight = (runtime, stepId) => {
  assertMainBranch(runtime, stepId);
  assertWorkingTreeClean(runtime, stepId);
  return assertMainIsSyncedWithOrigin(runtime, stepId);
};

const runStep1 = (runtime) => {
  assertMainBranch(runtime, 1);

  if (!runtime.args.dryRun && !runtime.fileExists(runtime.config.sshKey)) {
    throw new Error(`Шаг 1: SSH-ключ не найден: ${runtime.config.sshKey}`);
  }

  runtime.runLocal({
    command: "chmod",
    commandArgs: ["400", runtime.config.sshKey],
    mutating: true,
  });

  const backendRoot = runtime.config.backendRoot;
  const backendServicePath = path.posix.join(backendRoot, runtime.config.backendSubdir);
  const releaseSha = runtime.releaseSha;
  const imageRef = buildBackendImageRef(runtime.config.backendImageRepository, releaseSha);
  const composePrefix = buildProductionComposePrefix({
    imageRef,
    composeFile: runtime.config.backendComposeFile,
  });

  if (!runtime.args.dryRun && !/^sha256:[0-9a-f]{64}$/.test(runtime.preparedTargetImageId ?? "")) {
    throw new Error("Шаг 1: verified staged backend image ID отсутствует в release context.");
  }
  runtime.runRemote({
    remoteCommand:
      `cd ${quoteShellValue(backendRoot)} && ` +
      `GIT_SSH_COMMAND=${quoteShellValue(runtime.config.serverGitSshCommand)} ` +
      "git pull --ff-only origin main",
    mutating: true,
  });

  const serverHead = runtime.runRemote({
    remoteCommand: `cd ${quoteShellValue(backendRoot)} && git rev-parse HEAD`,
    mutating: false,
  }).stdout.trim();
  if (!runtime.args.dryRun && serverHead !== releaseSha) {
    throw new Error(
      `Шаг 1: server checkout не совпадает с release SHA (${serverHead || "empty"} != ${releaseSha}).`,
    );
  }

  const imageRevision = runtime.runRemote({
    remoteCommand:
      "sudo docker image inspect --format " +
      quoteShellValue('{{ index .Config.Labels "org.opencontainers.image.revision" }}') +
      ` ${quoteShellValue(imageRef)}`,
    mutating: false,
  }).stdout.trim();
  if (!runtime.args.dryRun && imageRevision !== releaseSha) {
    throw new Error(
      `Шаг 1: OCI revision образа не совпадает с release SHA (${imageRevision || "empty"} != ${releaseSha}).`,
    );
  }

  const imageId = runtime.runRemote({
    remoteCommand:
      "sudo docker image inspect --format " +
      quoteShellValue("{{.Id}}") +
      ` ${quoteShellValue(imageRef)}`,
    mutating: false,
  }).stdout.trim();
  if (!runtime.args.dryRun && !/^sha256:[0-9a-f]{64}$/.test(imageId)) {
    throw new Error("Шаг 1: не удалось подтвердить content-addressed image ID backend-образа.");
  }
  if (!runtime.args.dryRun && imageId !== runtime.preparedTargetImageId) {
    throw new Error("Шаг 1: staged backend image ID drifted before container activation.");
  }

  const migrationStatusResult = runtime.runRemote({
    remoteCommand:
      `cd ${quoteShellValue(backendServicePath)} && ` +
      `${composePrefix} run --rm -T ` +
      "-e NODE_ENV=production " +
      "-e DB_STRICT_SCHEMA=1 " +
      "-e DB_AUTO_MIGRATE=0 " +
      "gantt-bb-backend node src/db-cli.js status --json",
    mutating: false,
  });
  const migrationStatus = tryParseJsonLine(migrationStatusResult.stdout);
  if (!runtime.args.dryRun && (!migrationStatus || typeof migrationStatus.pendingCount !== "number")) {
    throw new Error(
      "Шаг 1: не удалось получить валидный migration status с сервера. " +
      "Проверьте backend DB CLI и выполните ручной preflight: npm run db:prod:status."
    );
  }
  if (!runtime.args.dryRun && migrationStatus?.pendingCount > 0) {
    throw new Error(
      "Шаг 1: обнаружены непримененные DB-миграции на проде. " +
      `Сначала выполните ручную команду: npm run db:prod:migrate -- --release-id ${runtime.releaseId} ` +
      "--label <release-tag>."
    );
  }

  runtime.runRemote({
    remoteCommand:
      `cd ${quoteShellValue(backendServicePath)} && ` +
      `${composePrefix} run --rm -T ` +
      "-e NODE_ENV=production " +
      "gantt-bb-backend node -e \"require('./src/auth').createAuthService();\"",
    mutating: true,
  });

  runtime.runRemote({
    remoteCommand: buildTimeDoctorCredentialPreflightCommand({
      backendServicePath,
      composePrefix,
    }),
    mutating: false,
  });

  runtime.runRemote({
    remoteCommand:
      `cd ${quoteShellValue(backendServicePath)} && ` +
      `${composePrefix} up -d --no-build gantt-bb-backend`,
    mutating: true,
  });

  runtime.runRemote({
    remoteCommand: `cd ${quoteShellValue(backendServicePath)} && ${composePrefix} ps`,
    mutating: false,
  });

  const runningImageRef = runtime.runRemote({
    remoteCommand: "sudo docker inspect --format " + quoteShellValue("{{.Config.Image}}") + " gantt-bb-backend",
    mutating: false,
  }).stdout.trim();
  if (!runtime.args.dryRun && runningImageRef !== imageRef) {
    throw new Error(
      `Шаг 1: работающий контейнер использует неожиданный image ref (${runningImageRef || "empty"} != ${imageRef}).`,
    );
  }

  const runningRevision = runtime.runRemote({
    remoteCommand:
      "sudo docker inspect --format " +
      quoteShellValue('{{ index .Config.Labels "org.opencontainers.image.revision" }}') +
      " gantt-bb-backend",
    mutating: false,
  }).stdout.trim();
  if (!runtime.args.dryRun && runningRevision !== releaseSha) {
    throw new Error(
      `Шаг 1: работающий контейнер не подтверждает release SHA (${runningRevision || "empty"} != ${releaseSha}).`,
    );
  }

  const runningImageId = runtime.runRemote({
    remoteCommand: "sudo docker inspect --format " + quoteShellValue("{{.Image}}") + " gantt-bb-backend",
    mutating: false,
  }).stdout.trim();
  if (!runtime.args.dryRun && runningImageId !== imageId) {
    throw new Error(
      `Шаг 1: работающий контейнер использует неожиданный image ID (${runningImageId || "empty"} != ${imageId}).`,
    );
  }

  runtime.runRemote({
    remoteCommand: `curl -fsS ${quoteShellValue(runtime.config.backendHealthUrl)}`,
    mutating: false,
  });

  for (const authSessionPath of ["/api/auth/session", "/gant/api/auth/session"]) {
    const authSessionUrl = new URL(authSessionPath, runtime.config.backendHealthUrl).toString();
    runtime.runRemote({
      remoteCommand:
        `test "$(curl -sS -o /dev/null -w '%{http_code}' ${quoteShellValue(authSessionUrl)})" = "401"`,
      mutating: false,
    });
  }
  return { imageRef, imageId, revision: releaseSha };
};

const runStep2 = (runtime) => {
  assertMainBranch(runtime, 2);

  if (!runtime.args.dryRun && !runtime.fileExists(runtime.config.sshKey)) {
    throw new Error(`Шаг 2: SSH-ключ не найден: ${runtime.config.sshKey}`);
  }

  const outPath = path.join(runtime.repoRoot, "out");
  if (!runtime.args.dryRun && !runtime.fileExists(outPath)) {
    throw new Error("Шаг 2: после npm run build не найдена папка out/.");
  }

  runtime.releaseController.stageTargetFrontend({
    releaseId: runtime.releaseId,
    sourcePath: outPath,
    sourceManifest: runtime.frontendManifest,
    expectedTreeSha256: runtime.frontendTargetTreeSha256,
  });

  runtime.runLocal({
    command: "curl",
    commandArgs: ["-fsSIL", "--max-time", "20", runtime.config.frontendHealthUrl],
    mutating: false,
  });
};

const STEP_RUNNERS = {
  1: runStep1,
  2: runStep2,
};

const prepareReleaseForPipeline = (runtime) => {
  runtime.runLocal({
    command: "npm",
    commandArgs: ["run", "build"],
    mutating: true,
    cwd: runtime.repoRoot,
  });
  const outPath = path.join(runtime.repoRoot, "out");
  if (!runtime.args.dryRun && !runtime.fileExists(outPath)) {
    throw new Error("Prepare: после npm run build не найдена папка out/.");
  }
  runtime.frontendManifest = runtime.buildFrontendManifest
    ? runtime.buildFrontendManifest(outPath)
    : runtime.args.dryRun
      ? { treeSha256: "0".repeat(64), files: [] }
      : buildFrontendTreeManifest(outPath);

  if (runtime.args.releaseId) {
    let imageArtifact = null;
    let resumed = null;
    try {
      if (runtime.args.fromStep === 1) {
        imageArtifact = prepareBackendImageArtifact(runtime, runtime.releaseSha);
      }
      runStoragePolicyBeforeDeploy(runtime);
      resumed = runtime.releaseController.resume({
        releaseId: runtime.args.releaseId,
        targetSha: runtime.releaseSha,
        frontendTreeSha256: runtime.frontendManifest.treeSha256,
      });
      runtime.frontendTargetTreeSha256 = resumed.target.frontendTreeSha256;
      if (imageArtifact) {
        if (
          !runtime.args.dryRun
          && imageArtifact.archiveSha256 !== resumed.target?.backendArchiveSha256
        ) {
          throw new Error("Resume backend artifact digest drifted from the sealed release manifest.");
        }
        const artifactToStage = imageArtifact;
        imageArtifact = null;
        const staged = stageBackendImageArtifact(runtime, runtime.releaseSha, artifactToStage);
        runtime.preparedTargetImageId = staged.imageId;
      }
    } catch (error) {
      if (imageArtifact) imageArtifact.cleanup();
      if (resumed) runtime.releaseController.pause({ reason: "resume_artifact_failed" });
      throw error;
    }
    runtime.releaseId = resumed.releaseId;
    runtime.args.releaseId = resumed.releaseId;
    return resumed;
  }

  const imageArtifact = prepareBackendImageArtifact(runtime, runtime.releaseSha);
  try {
    runStoragePolicyBeforeDeploy(runtime);
    const staged = stageBackendImageArtifact(runtime, runtime.releaseSha, imageArtifact);
    runtime.preparedTargetImageId = staged.imageId;
    const prepared = runtime.releaseController.prepare({
      target: {
        gitSha: runtime.releaseSha,
        backendImageRef: buildBackendImageRef(runtime.config.backendImageRepository, runtime.releaseSha),
        backendImageId: staged.imageId,
        backendArchiveSha256: staged.archiveSha256,
        frontendTreeSha256: runtime.frontendManifest.treeSha256,
        frontendSourceManifest: runtime.frontendManifest,
        publicBuildEnvSha256: null,
      },
    });
    runtime.frontendTargetTreeSha256 = prepared.target.frontendTreeSha256;
    runtime.releaseId = prepared.releaseId;
    runtime.args.releaseId = prepared.releaseId;
    if (prepared.status === "migration_required") {
      runtime.releaseController.pause({ reason: "migration_required" });
      throw new Error(
        `Prepare: pending migrations требуют ручного шага для release ${prepared.releaseId}. ` +
        `Выполните npm run db:prod:migrate -- --release-id ${prepared.releaseId}, затем ` +
        `npm run deploy:agent -- --release-id ${prepared.releaseId}.`,
      );
    }
    return prepared;
  } catch (error) {
    throw error;
  }
};

const runPipeline = (runtime) => {
  const results = [];
  const preflightStep = runtime.args.fromStep;
  let baseline = null;
  const ownedCapabilities = resolveOwnedCapabilities(runtime.args);
  let healthFinalized = false;
  const finalizeHealthDelta = () => {
    if (!baseline || healthFinalized) return null;
    healthFinalized = true;
    const after = captureScopedHealthSnapshot(runtime);
    const delta = evaluateScopedHealthDelta({ baseline, after, ownedCapabilities });
    const evidence = { version: 1, baseline, after, delta };
    const evidencePath = runtime.persistHealthEvidence?.(evidence) ?? null;
    runtime.logger(`[deploy-agent] Health delta: ${delta.status}; residual=${delta.residualGaps.length}; evidence=${evidencePath ?? "not_persisted"}.`);
    return { delta, evidencePath };
  };

  try {
    runtime.releaseSha = assertDeploySourcePreflight(runtime, preflightStep);
  } catch (error) {
    const message = redactSensitiveText(error instanceof Error ? error.message : String(error));
    const resumeCommand = buildResumeCommand(runtime.args, preflightStep);

    runtime.logger(`\n[deploy-agent] FAILED_STEP=${preflightStep}`);
    runtime.logger(`[deploy-agent] Причина: ${message}`);
    runtime.logger("[deploy-agent] Предложение: устраните ошибку и повторите с проблемного шага.");
    runtime.logger(`[deploy-agent] Команда повтора: ${resumeCommand}`);

    const failure = new Error(message);
    failure.step = preflightStep;
    failure.resumeCommand = resumeCommand;
    throw failure;
  }

  if (!runtime.args.dryRun) {
    baseline = captureScopedHealthSnapshot(runtime);
    runtime.logger(`[deploy-agent] Health baseline сохранён до первой mutation; scope=${ownedCapabilities.join(",")}.`);
  } else {
    runtime.logger(`[deploy-agent] [DRY-RUN] Health baseline/delta; scope=${ownedCapabilities.join(",")}.`);
  }

  try {
    prepareReleaseForPipeline(runtime);
    runtime.logger(`[deploy-agent] Rollback point sealed: releaseId=${runtime.releaseId}.`);
  } catch (error) {
    const message = redactSensitiveText(error instanceof Error ? error.message : String(error));
    runtime.logger(`\n[deploy-agent] FAILED_STEP=prepare`);
    runtime.logger(`[deploy-agent] Причина: ${message}`);
    throw error;
  }
  if (runtime.args.prepareOnly) {
    runtime.releaseController.pause({ reason: "prepare_only" });
    if (runtime.preparedImageArtifact) {
      runtime.preparedImageArtifact.cleanup();
      runtime.preparedImageArtifact = null;
    }
    return [{ step: "prepare", result: { releaseId: runtime.releaseId, status: "prepared" } }];
  }

  for (let step = runtime.args.fromStep; step <= runtime.args.toStep; step += 1) {
    runtime.logger(`\n[deploy-agent] Шаг ${step}: ${STEP_TITLES[step]}`);

    try {
      const stepResult = STEP_RUNNERS[step](runtime) || {};
      if (step === 1) runtime.releaseController.backendActivated(stepResult);
      if (step === 2) runtime.releaseController.frontendActivated();
      results.push({ step, result: stepResult });
      runtime.logger(`[deploy-agent] Шаг ${step} завершен успешно.`);

      if (step < runtime.args.toStep) {
        runtime.logger(`[deploy-agent] Ошибок нет. Переходим к шагу ${step + 1}.`);
      }
    } catch (error) {
      const message = redactSensitiveText(error instanceof Error ? error.message : String(error));
      const resumeCommand = buildResumeCommand(runtime.args, step);

      try {
        finalizeHealthDelta();
      } catch (healthError) {
        runtime.logger(
          `[deploy-agent] Health delta evidence failed: ${redactSensitiveText(
            healthError instanceof Error ? healthError.message : String(healthError),
          )}`,
        );
      }

      let recovery = null;
      try {
        recovery = runtime.releaseController.recoverAfterFailure({ step, error });
      } catch (recoveryError) {
        runtime.logger(
          `[deploy-agent] Automatic code recovery not proven: ${
            redactSensitiveText(recoveryError instanceof Error ? recoveryError.message : String(recoveryError))
          }`,
        );
      }

      runtime.logger(`\n[deploy-agent] FAILED_STEP=${step}`);
      runtime.logger(`[deploy-agent] Причина: ${message}`);
      const nextCommand = recovery?.status === "failed_recovered"
        ? "npm run deploy:status"
        : resumeCommand;
      runtime.logger(
        recovery?.status === "failed_recovered"
          ? "[deploy-agent] Previous code release восстановлен; проверьте status перед новым deploy."
          : "[deploy-agent] Итоговое runtime состояние не доказано; сначала выполните status/recovery triage.",
      );
      runtime.logger(`[deploy-agent] Следующая безопасная команда: ${nextCommand}`);

      const failure = new Error(message);
      failure.step = step;
      failure.resumeCommand = nextCommand;
      throw failure;
    }
  }

  try {
    const finalizedHealth = finalizeHealthDelta();
    if (finalizedHealth) {
      const { delta, evidencePath } = finalizedHealth;
      assertScopedHealthDelta(delta);
      results.push({ step: "health-delta", result: { ...delta, evidencePath } });
    }

    if (runtime.args.toStep === 2) {
      results.push({ step: "release-finalize", result: runtime.releaseController.finalize() });
    } else {
      runtime.releaseController.pause({ reason: `paused_after_step_${runtime.args.toStep}` });
    }
  } catch (error) {
    const message = redactSensitiveText(error instanceof Error ? error.message : String(error));
    let recovery = null;
    try {
      recovery = runtime.releaseController.recoverAfterFailure({ step: "finalize", error });
    } catch (recoveryError) {
      runtime.logger(
        `[deploy-agent] Automatic code recovery not proven: ${
          redactSensitiveText(recoveryError instanceof Error ? recoveryError.message : String(recoveryError))
        }`,
      );
    }
    const nextCommand = recovery?.status === "failed_recovered"
      ? "npm run deploy:status"
      : buildResumeCommand(runtime.args, runtime.args.toStep);
    runtime.logger("\n[deploy-agent] FAILED_STEP=finalize");
    runtime.logger(`[deploy-agent] Причина: ${message}`);
    runtime.logger(`[deploy-agent] Следующая безопасная команда: ${nextCommand}`);
    const failure = new Error(message);
    failure.step = "finalize";
    failure.resumeCommand = nextCommand;
    throw failure;
  }

  if (!runtime.args.prepareOnly && runtime.args.toStep === 2) {
    results.push({ step: "storage-policy", result: runStoragePolicyAfterDeploy(runtime) });
  }
  return results;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  npm run deploy:agent");
  console.log("  npm run deploy:agent -- --from-step 1 --to-step 2 --dry-run");
  console.log("  npm run deploy:agent -- --from-step 1 --to-step 2");
  console.log("  npm run deploy:prepare -- --label <safe-label>");
};

const runCli = () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const config = resolveConfig(process.env);
  const repoRoot = resolveRepoRoot();
  const runtime = createRuntime({ args, repoRoot, config, logger: console.log });
  runtime.releaseController = createDeployReleaseController({
    adapter: createProductionReleaseAdapter({ runtime, config }),
    dryRun: args.dryRun,
    logger: console.log,
    minimumFreeAfterBytes: STORAGE_MINIMUM_FREE_BYTES,
  });

  console.log("[deploy-agent] Запуск конвейера деплоя 1→2");
  console.log(
    `[deploy-agent] Диапазон шагов: ${args.fromStep}..${args.toStep}${
      args.dryRun ? " (DRY-RUN)" : ""
    }`,
  );

  runPipeline(runtime);

  console.log("\n[deploy-agent] Деплой завершен успешно. Ошибок нет.");
  if (args.toStep < 2) {
    console.log(
      `[deploy-agent] Для продолжения выполните: ${buildResumeCommand(
        { ...args, toStep: STEP_IDS[STEP_IDS.length - 1] },
        args.toStep + 1,
      )}`,
    );
  }
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    runCli();
  } catch (error) {
    const message = redactSensitiveText(error instanceof Error ? error.message : String(error));
    console.error(`[deploy-agent] ${message}`);
    process.exit(1);
  }
}

export {
  DEFAULT_CONFIG,
  STEP_IDS,
  STEP_TITLES,
  buildBackendImageRef,
  buildBackendImageArtifactName,
  buildBackendImageArchiveName,
  prepareLocalBackendImageArtifact,
  buildResumeCommand,
  prepareReleaseForPipeline,
  createRuntime,
  parseArgs,
  parseChangedFilesFromPorcelain,
  resolveConfig,
  resolveRepoRoot,
  runPipeline,
};
