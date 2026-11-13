#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const DEFAULT_FRONTEND_PORT = 3000;
const DEFAULT_BACKEND_PORT = 4000;
const DEFAULT_HOST = "127.0.0.1";
const QA_NEXT_DIST_ROOT = path.join("tmp", "qa-next-runs");

const normalizePort = (value, fallback) => {
  const parsed = Number.parseInt(String(value ?? "").trim(), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const trimTrailingSlash = (value) => String(value ?? "").trim().replace(/\/+$/g, "");
const normalizeQaMode = (value) => {
  const normalized = String(value ?? "").trim().toLowerCase();
  return normalized.length > 0 ? normalized : "local";
};

const normalizeQaDistKey = (value, fallback) => {
  const normalized = String(value ?? "").trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]*$/.test(normalized) ? normalized : fallback;
};

const buildQaDistDir = (qaDistKey) => path.join(QA_NEXT_DIST_ROOT, qaDistKey);
const LEGACY_QA_DIST_DIR_PATTERN = /^frontend-\d+-backend-\d+$/;

export const cleanupLegacyQaDistDirs = (repoRoot) => {
  const qaDistRootPath = path.join(repoRoot, QA_NEXT_DIST_ROOT);
  if (!fs.existsSync(qaDistRootPath)) {
    return [];
  }

  return fs
    .readdirSync(qaDistRootPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && LEGACY_QA_DIST_DIR_PATTERN.test(entry.name))
    .map((entry) => {
      const targetPath = path.join(qaDistRootPath, entry.name);
      fs.rmSync(targetPath, { recursive: true, force: true });
      return targetPath;
    });
};

/**
 * @param {Record<string, string | undefined>} [env]
 * @param {string} [cwd]
 * @returns {{
 *   repoRoot: string;
 *   backendCwd: string;
 *   frontendPort: number;
 *   backendPort: number;
 *   host: string;
 *   backendOrigin: string;
 *   frontendDistDir: string;
 * }}
 */
export const resolveQaDevServerConfig = (env = process.env, cwd = process.cwd()) => {
  const frontendPort = normalizePort(env.QA_FRONTEND_PORT, DEFAULT_FRONTEND_PORT);
  const backendPort = normalizePort(env.QA_BACKEND_PORT, DEFAULT_BACKEND_PORT);
  const qaMode = normalizeQaMode(env.QA_E2E_MODE);
  const qaDistKey = normalizeQaDistKey(env.QA_E2E_DIST_KEY, qaMode);
  const backendOrigin = trimTrailingSlash(
    env.NEXT_PUBLIC_API_URL || env.QA_BACKEND_ORIGIN || `http://127.0.0.1:${backendPort}`,
  );

  return {
    repoRoot: cwd,
    backendCwd: path.join(cwd, "backend"),
    frontendPort,
    backendPort,
    host: DEFAULT_HOST,
    backendOrigin,
    frontendDistDir: buildQaDistDir(qaDistKey),
  };
};

const stopChildProcess = (child) => {
  if (!child || !Number.isInteger(child.pid) || child.pid <= 0) {
    return;
  }
  try {
    child.kill("SIGTERM");
  } catch {
    // Ignore shutdown races.
  }
};

/**
 * @param {{ repoRoot: string; host: string; backendPort: number }} config
 * @param {Record<string, string | undefined>} [parentEnv]
 */
export const buildQaBackendEnv = (config, parentEnv = process.env) => ({
  ...parentEnv,
  BACKEND_HOST: config.host,
  PORT: String(config.backendPort),
  ...(parentEnv.QA_E2E_DB_PATH ? { DB_PATH: path.resolve(config.repoRoot, parentEnv.QA_E2E_DB_PATH) } : {}),
});

const run = () => {
  const config = resolveQaDevServerConfig();
  const useProductionFrontend = process.env.QA_E2E_FRONTEND_MODE === "production";
  const frontendDistDirPath = path.join(config.repoRoot, config.frontendDistDir);
  cleanupLegacyQaDistDirs(config.repoRoot);
  fs.rmSync(frontendDistDirPath, { recursive: true, force: true });
  const nodeCommand = process.execPath;
  const patchResult = spawnSync(nodeCommand, ["scripts/patch-next-network-host.js"], {
    cwd: config.repoRoot,
    stdio: "inherit",
    env: process.env,
  });

  if (patchResult.error) {
    throw patchResult.error;
  }
  if (patchResult.status !== 0) {
    throw new Error(`patch-next-network-host failed with exit code ${patchResult.status ?? 1}`);
  }

  const frontendEnv = {
    ...process.env,
    NEXT_PUBLIC_API_URL: config.backendOrigin,
    NEXT_QA_DIST_DIR: config.frontendDistDir,
  };
  if (useProductionFrontend) {
    const buildResult = spawnSync(
      nodeCommand,
      ["./node_modules/next/dist/bin/next", "build", "."],
      {
        cwd: config.repoRoot,
        stdio: "inherit",
        env: frontendEnv,
      },
    );
    if (buildResult.error) throw buildResult.error;
    if (buildResult.status !== 0) {
      throw new Error(`isolated Next production build failed with exit code ${buildResult.status ?? 1}`);
    }
  }

  const frontend = spawn(
    nodeCommand,
    [
      "./node_modules/next/dist/bin/next",
      useProductionFrontend ? "start" : "dev",
      ".",
      "--hostname",
      config.host,
      "--port",
      String(config.frontendPort),
    ],
    {
    cwd: config.repoRoot,
    stdio: "inherit",
    env: frontendEnv,
    },
  );

  const backend = spawn(nodeCommand, ["src/index.js"], {
    cwd: config.backendCwd,
    stdio: "inherit",
    env: buildQaBackendEnv(config),
  });

  let shuttingDown = false;
  const keepAlive = setInterval(() => {}, 60_000);

  const shutdown = (exitCode = 0) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    clearInterval(keepAlive);
    stopChildProcess(frontend);
    stopChildProcess(backend);
    setTimeout(() => {
      fs.rmSync(frontendDistDirPath, { recursive: true, force: true });
      process.exit(exitCode);
    }, 100).unref();
  };

  frontend.on("exit", (code, signal) => {
    if (shuttingDown) {
      return;
    }
    console.error(
      `[qa-dev-server] frontend exited ${signal ? `by signal ${signal}` : `with code ${code ?? 1}`}`,
    );
    shutdown(typeof code === "number" ? code : 1);
  });

  backend.on("exit", (code, signal) => {
    if (shuttingDown) {
      return;
    }
    console.error(
      `[qa-dev-server] backend exited ${signal ? `by signal ${signal}` : `with code ${code ?? 1}`}`,
    );
    shutdown(typeof code === "number" ? code : 1);
  });

  process.on("SIGINT", () => shutdown(0));
  process.on("SIGTERM", () => shutdown(0));
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
}
