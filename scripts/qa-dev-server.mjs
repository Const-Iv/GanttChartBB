#!/usr/bin/env node

import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const DEFAULT_FRONTEND_PORT = 3000;
const DEFAULT_BACKEND_PORT = 4000;

const normalizePort = (value, fallback) => {
  const parsed = Number.parseInt(String(value ?? "").trim(), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const trimTrailingSlash = (value) => String(value ?? "").trim().replace(/\/+$/g, "");

/**
 * @param {Record<string, string | undefined>} [env]
 * @param {string} [cwd]
 * @returns {{
 *   repoRoot: string;
 *   backendCwd: string;
 *   frontendPort: number;
 *   backendPort: number;
 *   backendOrigin: string;
 * }}
 */
export const resolveQaDevServerConfig = (env = process.env, cwd = process.cwd()) => {
  const frontendPort = normalizePort(env.QA_FRONTEND_PORT, DEFAULT_FRONTEND_PORT);
  const backendPort = normalizePort(env.QA_BACKEND_PORT, DEFAULT_BACKEND_PORT);
  const backendOrigin = trimTrailingSlash(
    env.NEXT_PUBLIC_API_URL || env.QA_BACKEND_ORIGIN || `http://127.0.0.1:${backendPort}`,
  );

  return {
    repoRoot: cwd,
    backendCwd: path.join(cwd, "backend"),
    frontendPort,
    backendPort,
    backendOrigin,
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

const run = () => {
  const config = resolveQaDevServerConfig();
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

  const frontend = spawn(
    nodeCommand,
    ["./node_modules/next/dist/bin/next", "dev", ".", "--port", String(config.frontendPort)],
    {
    cwd: config.repoRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_PUBLIC_API_URL: config.backendOrigin,
    },
    },
  );

  const backend = spawn(nodeCommand, ["src/index.js"], {
    cwd: config.backendCwd,
    stdio: "inherit",
    env: {
      ...process.env,
      PORT: String(config.backendPort),
    },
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
