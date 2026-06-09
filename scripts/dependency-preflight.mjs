import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";

export const QA_REQUIRED_FILES = [
  "node_modules/eslint/bin/eslint.js",
  "node_modules/typescript/bin/tsc",
  "node_modules/vitest/vitest.mjs",
  "node_modules/next/dist/bin/next",
];

export const PREVIEW_ROOT_REQUIRED_FILES = [
  "node_modules/next/dist/bin/next",
  "node_modules/concurrently/dist/bin/concurrently.js",
];

export const QA_E2E_ROOT_REQUIRED_FILES = [
  "node_modules/next/dist/bin/next",
  "node_modules/playwright/cli.js",
];

export const PREVIEW_BACKEND_REQUIRED_FILES = [
  "backend/node_modules/express/index.js",
  "backend/node_modules/cors/lib/index.js",
  "backend/node_modules/better-sqlite3/package.json",
];

/**
 * @param {{
 *   repoRoot: string;
 *   stdio?: import("node:child_process").StdioOptions;
 *   logger?: (message: string) => void;
 *   rootRequiredFiles?: string[];
 *   backendRequiredFiles?: string[];
 *   rootInstallArgs?: string[];
 *   backendInstallArgs?: string[];
 *   rootRunInstall?: (params: { repoRoot: string; installArgs: string[]; stdio: import("node:child_process").StdioOptions }) => { status: number | null; error?: Error | null };
 *   backendRunInstall?: (params: { repoRoot: string; installArgs: string[]; stdio: import("node:child_process").StdioOptions }) => { status: number | null; error?: Error | null };
 *   backendValidateDependencies?: (params: { repoRoot: string }) => string | null;
 * }} params
 * @returns {{
 *   status: "ready" | "root_failed" | "backend_failed";
 *   root: ReturnType<typeof ensureDependenciesInstalled>;
 *   backend: ReturnType<typeof ensureDependenciesInstalled> | null;
 * }}
 */
export const ensureTaskWorktreeDependencies = ({
  repoRoot,
  stdio = "inherit",
  logger = console.log,
  rootRequiredFiles = QA_REQUIRED_FILES,
  backendRequiredFiles = PREVIEW_BACKEND_REQUIRED_FILES,
  rootInstallArgs = ["ci"],
  backendInstallArgs = ["--prefix", "backend", "ci"],
  rootRunInstall = defaultRunInstall,
  backendRunInstall = defaultRunInstall,
  backendValidateDependencies = validateBackendRuntimeDependencies,
}) => {
  const root = ensureDependenciesInstalled({
    repoRoot,
    requiredFiles: rootRequiredFiles,
    installArgs: rootInstallArgs,
    label: "task-worktree/root",
    stdio,
    runInstall: rootRunInstall,
    logger,
  });
  if (!isDependencyPreflightSuccessful(root.status)) {
    return {
      status: "root_failed",
      root,
      backend: null,
    };
  }

  const backend = ensureDependenciesInstalled({
    repoRoot,
    requiredFiles: backendRequiredFiles,
    installArgs: backendInstallArgs,
    label: "task-worktree/backend",
    stdio,
    runInstall: backendRunInstall,
    validateDependencies: backendValidateDependencies,
    logger,
  });
  if (!isDependencyPreflightSuccessful(backend.status)) {
    return {
      status: "backend_failed",
      root,
      backend,
    };
  }

  return {
    status: "ready",
    root,
    backend,
  };
};

/**
 * @param {{
 *   status: "ready" | "root_failed" | "backend_failed";
 *   root: ReturnType<typeof ensureDependenciesInstalled>;
 *   backend: ReturnType<typeof ensureDependenciesInstalled> | null;
 * }} result
 * @returns {string}
 */
export const describeTaskWorktreeDependencyFailure = (result) => {
  if (result.status === "root_failed") {
    return describeDependencyPreflightFailure(result.root);
  }
  if (result.status === "backend_failed" && result.backend) {
    return describeDependencyPreflightFailure(result.backend);
  }
  return "";
};

/**
 * @param {{ repoRoot: string; requiredFiles: string[] }} params
 * @returns {string[]}
 */
export const resolveMissingDependencyFiles = ({ repoRoot, requiredFiles }) => {
  const normalizedRoot = path.resolve(repoRoot);
  const normalizedFiles = Array.isArray(requiredFiles) ? requiredFiles : [];
  return normalizedFiles.filter((relativeFilePath) => {
    const candidatePath = path.join(normalizedRoot, relativeFilePath);
    return !fs.existsSync(candidatePath);
  });
};

const defaultRunInstall = ({ repoRoot, installArgs, stdio }) => {
  return spawnSync(npmCommand, installArgs, {
    cwd: repoRoot,
    stdio,
    env: process.env,
  });
};

const normalizeValidationError = (value) => {
  const message = typeof value === "string" ? value.trim() : "";
  return message.length > 0 ? message : null;
};

const runDependencyValidator = ({ repoRoot, validateDependencies }) => {
  if (typeof validateDependencies !== "function") {
    return null;
  }

  try {
    return normalizeValidationError(validateDependencies({ repoRoot: path.resolve(repoRoot) }));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `validator threw: ${message}`;
  }
};

export const validateBackendRuntimeDependencies = ({ repoRoot }) => {
  const backendRoot = path.join(path.resolve(repoRoot), "backend");
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      [
        "require('express');",
        "require('cors');",
        "const Database = require('better-sqlite3');",
        "const db = new Database(':memory:');",
        "db.close();",
      ].join(" "),
    ],
    {
      cwd: backendRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    },
  );

  if (result.error) {
    return `backend runtime dependency check failed to start: ${result.error.message}`;
  }

  if (result.status !== 0) {
    const output = [result.stderr, result.stdout]
      .map((value) => String(value || "").trim())
      .filter(Boolean)
      .join("\n");
    return `backend runtime dependencies are invalid: ${output || `exit code ${result.status}`}`;
  }

  return null;
};

/**
 * @param {{
 *   repoRoot: string;
 *   requiredFiles: string[];
 *   installArgs: string[];
 *   label: string;
 *   stdio?: import("node:child_process").StdioOptions;
 *   runInstall?: (params: { repoRoot: string; installArgs: string[]; stdio: import("node:child_process").StdioOptions }) => { status: number | null; error?: Error | null };
 *   validateDependencies?: (params: { repoRoot: string }) => string | null;
 *   logger?: (message: string) => void;
 * }} params
 * @returns {{
 *   status: "ready" | "installed" | "install_failed" | "missing_after_install";
 *   missingBefore: string[];
 *   missingAfter: string[];
  *   installExitCode: number | null;
  *   installError: string | null;
  *   installCommand: string;
 *   validationErrorBefore: string | null;
 *   validationErrorAfter: string | null;
 * }}
 */
export const ensureDependenciesInstalled = ({
  repoRoot,
  requiredFiles,
  installArgs,
  label,
  stdio = "inherit",
  runInstall = defaultRunInstall,
  validateDependencies = null,
  logger = console.log,
}) => {
  const normalizedRoot = path.resolve(repoRoot);
  const normalizedRequiredFiles = Array.isArray(requiredFiles) ? requiredFiles : [];
  const normalizedInstallArgs = Array.isArray(installArgs) && installArgs.length > 0 ? installArgs : ["ci"];
  const safeLabel = typeof label === "string" && label.trim().length > 0 ? label.trim() : "dependency preflight";
  const installCommand = `npm ${normalizedInstallArgs.join(" ")}`.trim();

  const missingBefore = resolveMissingDependencyFiles({
    repoRoot: normalizedRoot,
    requiredFiles: normalizedRequiredFiles,
  });
  const validationErrorBefore = missingBefore.length === 0
    ? runDependencyValidator({
      repoRoot: normalizedRoot,
      validateDependencies,
    })
    : null;

  if (missingBefore.length === 0 && !validationErrorBefore) {
    return {
      status: "ready",
      missingBefore: [],
      missingAfter: [],
      installExitCode: null,
      installError: null,
      installCommand,
      validationErrorBefore: null,
      validationErrorAfter: null,
    };
  }

  if (missingBefore.length > 0) {
    logger(`[dependency-preflight] ${safeLabel}: missing required files: ${missingBefore.join(", ")}`);
  }
  if (validationErrorBefore) {
    logger(`[dependency-preflight] ${safeLabel}: dependency validation failed: ${validationErrorBefore}`);
  }
  logger(`[dependency-preflight] ${safeLabel}: running ${installCommand}`);

  const installRun = runInstall({
    repoRoot: normalizedRoot,
    installArgs: normalizedInstallArgs,
    stdio,
  });
  const installExitCode = typeof installRun?.status === "number" ? installRun.status : 1;
  const installError = installRun?.error ? installRun.error.message : null;

  if (installRun?.error || installExitCode !== 0) {
    return {
      status: "install_failed",
      missingBefore,
      missingAfter: [...missingBefore],
      installExitCode,
      installError,
      installCommand,
      validationErrorBefore,
      validationErrorAfter: validationErrorBefore,
    };
  }

  const missingAfter = resolveMissingDependencyFiles({
    repoRoot: normalizedRoot,
    requiredFiles: normalizedRequiredFiles,
  });
  const validationErrorAfter = runDependencyValidator({
    repoRoot: normalizedRoot,
    validateDependencies,
  });

  if (missingAfter.length > 0 || validationErrorAfter) {
    return {
      status: "missing_after_install",
      missingBefore,
      missingAfter,
      installExitCode,
      installError: null,
      installCommand,
      validationErrorBefore,
      validationErrorAfter,
    };
  }

  logger(`[dependency-preflight] ${safeLabel}: dependencies are ready`);
  return {
    status: "installed",
    missingBefore,
    missingAfter: [],
    installExitCode,
    installError: null,
    installCommand,
    validationErrorBefore,
    validationErrorAfter: null,
  };
};

/**
 * @param {{
 *   status: "ready" | "installed" | "install_failed" | "missing_after_install";
 *   missingAfter: string[];
  *   installExitCode: number | null;
  *   installError: string | null;
  *   installCommand: string;
 *   validationErrorAfter?: string | null;
 * }} result
 * @returns {string}
 */
export const describeDependencyPreflightFailure = (result) => {
  if (result.status === "install_failed") {
    const reason = result.installError ?? `exit ${String(result.installExitCode ?? 1)}`;
    return `${result.installCommand} failed (${reason})`;
  }
  if (result.status === "missing_after_install") {
    if (result.missingAfter.length > 0 && result.validationErrorAfter) {
      return `${result.installCommand} completed, but required files are still missing: ${result.missingAfter.join(", ")}; validation still fails: ${result.validationErrorAfter}`;
    }
    if (result.validationErrorAfter) {
      return `${result.installCommand} completed, but dependency validation still fails: ${result.validationErrorAfter}`;
    }
    return `${result.installCommand} completed, but required files are still missing: ${result.missingAfter.join(", ")}`;
  }
  return "";
};

export const isDependencyPreflightSuccessful = (status) => {
  return status === "ready" || status === "installed";
};
