#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  assertScopedHealthDelta,
  captureScopedHealthSnapshot,
  evaluateScopedHealthDelta,
  resolveOwnedCapabilities,
} from "./scoped-health-delta.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const CANONICAL_SSH_KEY = path.resolve(SCRIPT_DIR, "..", "..", "bbai-vibe.pem");

const STEP_IDS = [1, 2];

const STEP_TITLES = {
  1: "Обновление бэкенда (сервер + docker compose)",
  2: "Обновление фронтенда (build + rsync)",
};

const DEFAULT_SSH_KEY_CANDIDATES = [
  CANONICAL_SSH_KEY,
  "/Volumes/Mac Gvozdi/Yandex.Disk.localized/!AI /Project manager Business Booster/bbai-vibe.pem",
  "/Volumes/Mac Gvozdi/Yandex.Disk.localized/!AI стартапы/Project manager Business Booster/bbai-vibe.pem",
];

const DEFAULT_CONFIG = {
  sshKey: DEFAULT_SSH_KEY_CANDIDATES[0],
  sshUser: "ubuntu",
  sshHost: "18.199.37.133",
  backendRoot: "/srv/gant/backend",
  backendSubdir: "backend",
  frontendRoot: "/srv/gant/frontend/",
  serverGitSshCommand: "ssh -i ~/.ssh/gant -o IdentitiesOnly=yes",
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

  return parts.join(" ");
};

const buildTimeDoctorCredentialPreflightCommand = (backendServicePath) =>
  `cd ${quoteShellValue(backendServicePath)} && ` +
  "sudo docker compose run --rm -T " +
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
    serverGitSshCommand:
      env.DEPLOY_SERVER_GIT_SSH_COMMAND || DEFAULT_CONFIG.serverGitSshCommand,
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
  const runSpawn = ({ command, commandArgs, cwd, allowFailure = false }) => {
    const result = spawnSync(command, commandArgs, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });

    if (result.error) {
      throw new Error(`${command} failed: ${result.error.message}`);
    }

    if (!allowFailure && result.status !== 0) {
      const stderr = (result.stderr || "").trim();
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

    return runSpawn({ command, commandArgs, cwd, allowFailure });
  };

  const runRemote = ({
    remoteCommand,
    mutating = false,
    allowFailure = false,
    executeInDryRun = false,
  }) => {
    const sshTarget = `${config.sshUser}@${config.sshHost}`;
    const commandArgs = ["-i", config.sshKey, sshTarget, remoteCommand];

    return runLocal({
      command: "ssh",
      commandArgs,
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
};

const assertDeploySourcePreflight = (runtime, stepId) => {
  assertMainBranch(runtime, stepId);
  assertWorkingTreeClean(runtime, stepId);
  assertMainIsSyncedWithOrigin(runtime, stepId);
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

  runtime.runRemote({
    remoteCommand: `cd ${quoteShellValue(backendRoot)} && GIT_SSH_COMMAND=${quoteShellValue(runtime.config.serverGitSshCommand)} git pull`,
    mutating: true,
  });

  const migrationStatusResult = runtime.runRemote({
    remoteCommand:
      `cd ${quoteShellValue(backendServicePath)} && ` +
      "sudo docker compose run --rm --build -T " +
      "-e NODE_ENV=production " +
      "-e DB_STRICT_SCHEMA=1 " +
      "-e DB_AUTO_MIGRATE=0 " +
      "gantt-bb-backend node src/db-cli.js status --json",
    mutating: false,
  });
  const migrationStatus = tryParseJsonLine(migrationStatusResult.stdout);
  if (!migrationStatus || typeof migrationStatus.pendingCount !== "number") {
    throw new Error(
      "Шаг 1: не удалось получить валидный migration status с сервера. " +
      "Проверьте backend DB CLI и выполните ручной preflight: npm run db:prod:status."
    );
  }
  if (migrationStatus?.pendingCount > 0) {
    throw new Error(
      "Шаг 1: обнаружены непримененные DB-миграции на проде. " +
      "Сначала выполните ручную команду: npm run db:prod:migrate -- --label <release-tag>."
    );
  }

  runtime.runRemote({
    remoteCommand:
      `cd ${quoteShellValue(backendServicePath)} && ` +
      "sudo docker compose run --rm --build -T " +
      "-e NODE_ENV=production " +
      "gantt-bb-backend node -e \"require('./src/auth').createAuthService();\"",
    mutating: true,
  });

  runtime.runRemote({
    remoteCommand: buildTimeDoctorCredentialPreflightCommand(backendServicePath),
    mutating: false,
  });

  runtime.runRemote({
    remoteCommand:
      `cd ${quoteShellValue(backendServicePath)} && ` +
      "sudo docker compose down && " +
      "sudo docker compose up -d",
    mutating: true,
  });

  runtime.runRemote({
    remoteCommand: `cd ${quoteShellValue(backendServicePath)} && sudo docker compose ps`,
    mutating: false,
  });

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
};

const runStep2 = (runtime) => {
  assertMainBranch(runtime, 2);

  if (!runtime.args.dryRun && !runtime.fileExists(runtime.config.sshKey)) {
    throw new Error(`Шаг 2: SSH-ключ не найден: ${runtime.config.sshKey}`);
  }

  runtime.runLocal({
    command: "npm",
    commandArgs: ["run", "build"],
    mutating: true,
    cwd: runtime.repoRoot,
  });

  const outPath = path.join(runtime.repoRoot, "out");
  if (!runtime.args.dryRun && !runtime.fileExists(outPath)) {
    throw new Error("Шаг 2: после npm run build не найдена папка out/.");
  }

  const rsyncBinary = runtime.fileExists("/opt/homebrew/bin/rsync")
    ? "/opt/homebrew/bin/rsync"
    : "rsync";

  const rsyncArgs = [
    "-avz",
    "--delete",
    "-e",
    `ssh -i ${quoteShellValue(runtime.config.sshKey)}`,
    "out/",
    `${runtime.config.sshUser}@${runtime.config.sshHost}:${runtime.config.frontendRoot}`,
  ];

  runtime.runLocal({
    command: rsyncBinary,
    commandArgs: rsyncArgs,
    mutating: true,
    cwd: runtime.repoRoot,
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
    assertDeploySourcePreflight(runtime, preflightStep);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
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

  for (let step = runtime.args.fromStep; step <= runtime.args.toStep; step += 1) {
    runtime.logger(`\n[deploy-agent] Шаг ${step}: ${STEP_TITLES[step]}`);

    try {
      const stepResult = STEP_RUNNERS[step](runtime) || {};
      results.push({ step, result: stepResult });
      runtime.logger(`[deploy-agent] Шаг ${step} завершен успешно.`);

      if (step < runtime.args.toStep) {
        runtime.logger(`[deploy-agent] Ошибок нет. Переходим к шагу ${step + 1}.`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const resumeCommand = buildResumeCommand(runtime.args, step);

      try {
        finalizeHealthDelta();
      } catch (healthError) {
        runtime.logger(`[deploy-agent] Health delta evidence failed: ${healthError instanceof Error ? healthError.message : String(healthError)}`);
      }

      runtime.logger(`\n[deploy-agent] FAILED_STEP=${step}`);
      runtime.logger(`[deploy-agent] Причина: ${message}`);
      runtime.logger("[deploy-agent] Предложение: устраните ошибку и повторите с проблемного шага.");
      runtime.logger(`[deploy-agent] Команда повтора: ${resumeCommand}`);

      const failure = new Error(message);
      failure.step = step;
      failure.resumeCommand = resumeCommand;
      throw failure;
    }
  }

  const finalizedHealth = finalizeHealthDelta();
  if (finalizedHealth) {
    const { delta, evidencePath } = finalizedHealth;
    assertScopedHealthDelta(delta);
    results.push({ step: "health-delta", result: { ...delta, evidencePath } });
  }

  return results;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  npm run deploy:agent");
  console.log("  npm run deploy:agent -- --from-step 1 --to-step 2 --dry-run");
  console.log("  npm run deploy:agent -- --from-step 1 --to-step 2");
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

  console.log("[deploy-agent] Запуск конвейера деплоя 1→2");
  console.log(
    `[deploy-agent] Диапазон шагов: ${args.fromStep}..${args.toStep}${
      args.dryRun ? " (DRY-RUN)" : ""
    }`,
  );

  runPipeline(runtime);

  console.log("\n[deploy-agent] Деплой завершен успешно. Ошибок нет.");
  if (args.toStep < 2) {
    console.log(`[deploy-agent] Для продолжения выполните: ${buildResumeCommand(args, args.toStep + 1)}`);
  }
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    runCli();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[deploy-agent] ${message}`);
    process.exit(1);
  }
}

export {
  DEFAULT_CONFIG,
  STEP_IDS,
  STEP_TITLES,
  buildResumeCommand,
  createRuntime,
  parseArgs,
  parseChangedFilesFromPorcelain,
  resolveConfig,
  runPipeline,
};
