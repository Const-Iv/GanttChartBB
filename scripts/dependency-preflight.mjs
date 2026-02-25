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

export const PREVIEW_BACKEND_REQUIRED_FILES = [
  "backend/node_modules/express/index.js",
  "backend/node_modules/cors/lib/index.js",
  "backend/node_modules/better-sqlite3/package.json",
];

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

/**
 * @param {{
 *   repoRoot: string;
 *   requiredFiles: string[];
 *   installArgs: string[];
 *   label: string;
 *   stdio?: import("node:child_process").StdioOptions;
 *   runInstall?: (params: { repoRoot: string; installArgs: string[]; stdio: import("node:child_process").StdioOptions }) => { status: number | null; error?: Error | null };
 *   logger?: (message: string) => void;
 * }} params
 * @returns {{
 *   status: "ready" | "installed" | "install_failed" | "missing_after_install";
 *   missingBefore: string[];
 *   missingAfter: string[];
 *   installExitCode: number | null;
 *   installError: string | null;
 *   installCommand: string;
 * }}
 */
export const ensureDependenciesInstalled = ({
  repoRoot,
  requiredFiles,
  installArgs,
  label,
  stdio = "inherit",
  runInstall = defaultRunInstall,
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
  if (missingBefore.length === 0) {
    return {
      status: "ready",
      missingBefore: [],
      missingAfter: [],
      installExitCode: null,
      installError: null,
      installCommand,
    };
  }

  logger(`[dependency-preflight] ${safeLabel}: missing required files: ${missingBefore.join(", ")}`);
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
    };
  }

  const missingAfter = resolveMissingDependencyFiles({
    repoRoot: normalizedRoot,
    requiredFiles: normalizedRequiredFiles,
  });
  if (missingAfter.length > 0) {
    return {
      status: "missing_after_install",
      missingBefore,
      missingAfter,
      installExitCode,
      installError: null,
      installCommand,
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
  };
};

/**
 * @param {{
 *   status: "ready" | "installed" | "install_failed" | "missing_after_install";
 *   missingAfter: string[];
 *   installExitCode: number | null;
 *   installError: string | null;
 *   installCommand: string;
 * }} result
 * @returns {string}
 */
export const describeDependencyPreflightFailure = (result) => {
  if (result.status === "install_failed") {
    const reason = result.installError ?? `exit ${String(result.installExitCode ?? 1)}`;
    return `${result.installCommand} failed (${reason})`;
  }
  if (result.status === "missing_after_install") {
    return `${result.installCommand} completed, but required files are still missing: ${result.missingAfter.join(", ")}`;
  }
  return "";
};

export const isDependencyPreflightSuccessful = (status) => {
  return status === "ready" || status === "installed";
};
