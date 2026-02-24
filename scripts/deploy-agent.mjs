#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  inferCommitDescription,
  inferCommitType,
  nextMvpVersionFromLogLine,
} from "./worktree-task-utils.mjs";

const STEP_IDS = [0, 1, 2];
const ALLOWED_TYPES = new Set(["feat", "fix", "docs", "refactor"]);

const STEP_TITLES = {
  0: "Синхронизация кода (git add/commit/push)",
  1: "Обновление бэкенда (сервер + docker compose)",
  2: "Обновление фронтенда (build + rsync)",
};

const DEFAULT_CONFIG = {
  sshKey: "/Users/constantine.ivshin/Cursor/1. Project manager Business Booster/bbai-vibe.pem",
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

const quoteShellValue = (value) => {
  return `'${String(value).replace(/'/g, `'"'"'`)}'`;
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
  if (args.type) {
    parts.push(`--type ${args.type}`);
  }
  if (args.description) {
    parts.push(`--description ${quoteShellValue(args.description)}`);
  }

  return parts.join(" ");
};

const parseArgs = (argv) => {
  const parsed = {
    fromStep: 0,
    toStep: 2,
    dryRun: false,
    type: null,
    description: null,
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
    if (arg === "--type") {
      parsed.type = (argv[i + 1] ?? "").trim() || null;
      i += 1;
      continue;
    }
    if (arg === "--description") {
      parsed.description = (argv[i + 1] ?? "").trim() || null;
      i += 1;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
    }
  }

  if (!STEP_IDS.includes(parsed.fromStep)) {
    throw new Error(`--from-step должен быть 0, 1 или 2. Получено: ${parsed.fromStep}`);
  }
  if (!STEP_IDS.includes(parsed.toStep)) {
    throw new Error(`--to-step должен быть 0, 1 или 2. Получено: ${parsed.toStep}`);
  }
  if (parsed.fromStep > parsed.toStep) {
    throw new Error(`--from-step (${parsed.fromStep}) не может быть больше --to-step (${parsed.toStep}).`);
  }
  if (parsed.type && !ALLOWED_TYPES.has(parsed.type)) {
    throw new Error(`--type должен быть одним из: feat, fix, docs, refactor. Получено: ${parsed.type}`);
  }

  return parsed;
};

const resolveConfig = (env = process.env) => {
  return {
    sshKey: env.DEPLOY_SSH_KEY || DEFAULT_CONFIG.sshKey,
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

const runStep0 = (runtime) => {
  assertMainBranch(runtime, 0);

  const statusResult = runtime.runLocal({
    command: "git",
    commandArgs: ["status", "--porcelain"],
    mutating: false,
    executeInDryRun: true,
  });
  const changedFiles = parseChangedFilesFromPorcelain(statusResult.stdout);

  let committed = false;
  let commitMessage = null;

  if (changedFiles.length > 0) {
    runtime.runLocal({
      command: "git",
      commandArgs: ["add", "-A"],
      mutating: true,
    });

    const stagedCheck = runtime.runLocal({
      command: "git",
      commandArgs: ["diff", "--cached", "--quiet"],
      mutating: false,
      allowFailure: true,
      executeInDryRun: true,
    });

    if (stagedCheck.status !== 0) {
      const latestMvpResult = runtime.runLocal({
        command: "git",
        commandArgs: [
          "log",
          "--oneline",
          "--grep",
          "^MVP [0-9]\\+\\.[0-9]\\+",
          "-n",
          "1",
        ],
        mutating: false,
        allowFailure: true,
        executeInDryRun: true,
      });

      const nextVersion = nextMvpVersionFromLogLine(latestMvpResult.stdout.trim());
      const commitType = runtime.args.type || inferCommitType({
        title: "deploy",
        changedFiles,
      });
      const commitDescription = runtime.args.description || inferCommitDescription({
        type: commitType,
        title: "deploy",
      });

      commitMessage = `MVP ${nextVersion} ${commitType}: ${commitDescription} | билд прошел`;

      runtime.runLocal({
        command: "git",
        commandArgs: ["commit", "-m", commitMessage],
        mutating: true,
      });

      committed = true;
    }
  }

  runtime.runLocal({
    command: "git",
    commandArgs: ["push", "origin", "main"],
    mutating: true,
  });

  return {
    committed,
    commitMessage,
    changedFilesCount: changedFiles.length,
  };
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

  runtime.runRemote({
    remoteCommand:
      `cd ${quoteShellValue(backendServicePath)} && ` +
      "sudo docker compose down && " +
      "sudo docker compose build && " +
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
  0: runStep0,
  1: runStep1,
  2: runStep2,
};

const runPipeline = (runtime) => {
  const results = [];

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

  return results;
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  npm run deploy:agent");
  console.log("  npm run deploy:agent -- --from-step 0 --to-step 2 --dry-run");
  console.log("  npm run deploy:agent -- --from-step 1 --to-step 2");
  console.log("  npm run deploy:agent -- --type fix --description \"fix deploy settings\"");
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

  console.log("[deploy-agent] Запуск конвейера деплоя 0→1→2");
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
