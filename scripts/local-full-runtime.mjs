#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { hkdfSync } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

import { selectTaskScopedPreviewPorts } from "./worktree-preview-utils.mjs";

const LOOPBACK_HOST = "127.0.0.1";
const ALLOWED_AUTH_ENV_KEYS = new Set([
  "AUTH_ENABLED",
  "AUTH_USERS_JSON",
  "AUTH_SESSION_SECRET",
  "TIME_DOCTOR_CREDENTIALS_KEY_BASE64",
]);
const LOCAL_KEY_SALT = Buffer.from("ganttbb-local-full-runtime", "utf8");
const LOCAL_KEY_INFO = Buffer.from("time-doctor-credentials-v1", "utf8");

const parsePort = (value, name) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const port = Number.parseInt(String(value), 10);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${name} must be a valid TCP port.`);
  }
  return port;
};

const parseEnvValue = (rawValue, key) => {
  const value = rawValue.trim();
  if (value.startsWith("'")) {
    if (!value.endsWith("'") || value.length < 2) {
      throw new Error(`Invalid single-quoted value for ${key}.`);
    }
    return value.slice(1, -1);
  }
  if (value.startsWith('"')) {
    try {
      const parsed = JSON.parse(value);
      if (typeof parsed !== "string") throw new Error("not a string");
      return parsed;
    } catch {
      throw new Error(`Invalid double-quoted value for ${key}.`);
    }
  }
  if (!value || /[\s;$`]|\$\(/u.test(value)) {
    throw new Error(`${key} must use a quoted or plain value without shell syntax.`);
  }
  return value;
};

export const parseEnvFileContent = (content) => {
  const parsed = {};
  String(content || "")
    .split(/\r?\n/gu)
    .forEach((rawLine, index) => {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) return;
      const separator = line.indexOf("=");
      if (separator < 1) throw new Error(`Invalid auth env line ${index + 1}.`);
      const key = line.slice(0, separator).trim();
      if (!ALLOWED_AUTH_ENV_KEYS.has(key)) {
        throw new Error(`Unsupported auth env key: ${key || "<empty>"}.`);
      }
      if (Object.hasOwn(parsed, key)) throw new Error(`Duplicate auth env key: ${key}.`);
      parsed[key] = parseEnvValue(line.slice(separator + 1), key);
    });
  return parsed;
};

const assertAuthConfig = (authEnv) => {
  if (authEnv.AUTH_ENABLED !== "1") {
    throw new Error("Local full runtime requires AUTH_ENABLED=1.");
  }
  let users;
  try {
    users = JSON.parse(authEnv.AUTH_USERS_JSON || "");
  } catch {
    throw new Error("AUTH_USERS_JSON must be valid JSON.");
  }
  if (!Array.isArray(users) || users.length < 1) {
    throw new Error("AUTH_USERS_JSON must contain at least one account.");
  }
  if (Buffer.byteLength(String(authEnv.AUTH_SESSION_SECRET || ""), "utf8") < 32) {
    throw new Error("AUTH_SESSION_SECRET must contain at least 32 bytes.");
  }
};

const assertCredentialKey = (encodedKey) => {
  const normalized = String(encodedKey || "").trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/u.test(normalized)) {
    throw new Error("TIME_DOCTOR_CREDENTIALS_KEY_BASE64 must be valid base64.");
  }
  if (Buffer.from(normalized, "base64").length !== 32) {
    throw new Error("TIME_DOCTOR_CREDENTIALS_KEY_BASE64 must decode to exactly 32 bytes.");
  }
  return normalized;
};

const deriveLocalTimeDoctorKey = (sessionSecret) =>
  Buffer.from(hkdfSync(
    "sha256",
    Buffer.from(sessionSecret, "utf8"),
    LOCAL_KEY_SALT,
    LOCAL_KEY_INFO,
    32,
  )).toString("base64");

/**
 * @param {{
 *   authEnv: Record<string, string | undefined>;
 *   frontendOrigin: string;
 *   parentEnv?: Record<string, string | undefined>;
 * }} options
 * @returns {Record<string, string | undefined> & {
 *   AUTH_ENABLED: string;
 *   FRONTEND_ORIGIN: string;
 *   TIME_DOCTOR_CREDENTIALS_KEY_BASE64: string;
 * }}
 */
export const buildLocalFullRuntimeEnv = ({ authEnv, frontendOrigin, parentEnv = process.env }) => {
  assertAuthConfig(authEnv);
  const explicitCredentialKey = authEnv.TIME_DOCTOR_CREDENTIALS_KEY_BASE64
    || parentEnv.TIME_DOCTOR_CREDENTIALS_KEY_BASE64;
  const credentialKey = explicitCredentialKey
    ? assertCredentialKey(explicitCredentialKey)
    : deriveLocalTimeDoctorKey(authEnv.AUTH_SESSION_SECRET);

  return {
    ...parentEnv,
    ...authEnv,
    AUTH_ENABLED: "1",
    FRONTEND_ORIGIN: new URL(frontendOrigin).origin,
    TIME_DOCTOR_CREDENTIALS_KEY_BASE64: credentialKey,
  };
};

/**
 * @param {{
 *   branch: string;
 *   frontendPort?: string | number | null;
 *   backendPort?: string | number | null;
 *   selectPorts?: (options: { branch: string }) => { frontendPort: number; backendPort: number };
 * }} options
 */
export const resolveLocalFullRuntimePorts = ({
  branch,
  frontendPort = null,
  backendPort = null,
  selectPorts = selectTaskScopedPreviewPorts,
}) => {
  const normalizedFrontendPort = parsePort(frontendPort, "frontend port");
  const normalizedBackendPort = parsePort(backendPort, "backend port");
  if ((normalizedFrontendPort === null) !== (normalizedBackendPort === null)) {
    throw new Error("Pass both frontend and backend ports, or neither.");
  }
  if (normalizedFrontendPort !== null && normalizedBackendPort !== null) {
    return { frontendPort: normalizedFrontendPort, backendPort: normalizedBackendPort };
  }
  return selectPorts({ branch });
};

export const buildLocalFullDistKey = () => "local-full";

const parseArgs = (argv) => {
  const parsed = { authEnvPath: null, frontendPort: null, backendPort: null, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--auth-env") {
      parsed.authEnvPath = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg === "--frontend-port") {
      parsed.frontendPort = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg === "--backend-port") {
      parsed.backendPort = argv[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  return parsed;
};

const resolveBranch = (repoRoot) => {
  const result = spawnSync("git", ["branch", "--show-current"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error("Unable to resolve the current Git branch.");
  return result.stdout.trim() || "local-full-runtime";
};

const assertPrivateAuthEnvFile = (authEnvPath) => {
  const stat = fs.statSync(authEnvPath);
  if (!stat.isFile()) throw new Error("Auth env path must point to a regular file.");
  if (process.platform !== "win32" && (stat.mode & 0o077) !== 0) {
    throw new Error("Auth env file must be private (mode 600). Run: chmod 600 <path>.");
  }
};

export const loadLocalAuthEnv = (authEnvPath) => {
  assertPrivateAuthEnvFile(authEnvPath);
  return parseEnvFileContent(fs.readFileSync(authEnvPath, "utf8"));
};

const printUsage = () => {
  console.log("Usage:");
  console.log("  npm run dev:full -- --auth-env <private-auth-env>");
  console.log("  npm run dev:full -- --auth-env <private-auth-env> --frontend-port 3115 --backend-port 4115");
};

const run = () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const repoRoot = process.cwd();
  const configuredAuthEnvPath = args.authEnvPath || process.env.GANTTBB_LOCAL_AUTH_ENV_FILE;
  if (!configuredAuthEnvPath) {
    throw new Error(
      "Pass --auth-env <path>. Create one safely with: npm run auth:generate -- --username <login> --output tmp/gantt-auth.env",
    );
  }
  const authEnvPath = path.resolve(repoRoot, configuredAuthEnvPath);
  const authEnv = loadLocalAuthEnv(authEnvPath);
  const branch = resolveBranch(repoRoot);
  const ports = resolveLocalFullRuntimePorts({
    branch,
    frontendPort: args.frontendPort,
    backendPort: args.backendPort,
  });
  const frontendOrigin = `http://${LOOPBACK_HOST}:${ports.frontendPort}`;
  const runtimeEnv = buildLocalFullRuntimeEnv({ authEnv, frontendOrigin });
  const distKey = buildLocalFullDistKey();

  console.log("[local-full-runtime] Private auth configuration loaded (contents redacted).");
  console.log(`[local-full-runtime] Frontend: ${frontendOrigin}/gant/`);
  console.log(`[local-full-runtime] Backend health: http://${LOOPBACK_HOST}:${ports.backendPort}/api/health`);

  const child = spawn(process.execPath, [path.join(repoRoot, "scripts", "qa-dev-server.mjs")], {
    cwd: repoRoot,
    stdio: "inherit",
    env: {
      ...runtimeEnv,
      QA_E2E_MODE: distKey,
      QA_E2E_DIST_KEY: distKey,
      QA_HOST: LOOPBACK_HOST,
      QA_FRONTEND_PORT: String(ports.frontendPort),
      QA_BACKEND_PORT: String(ports.backendPort),
      QA_BACKEND_ORIGIN: `http://${LOOPBACK_HOST}:${ports.backendPort}`,
      NEXT_PUBLIC_API_URL: `http://${LOOPBACK_HOST}:${ports.backendPort}`,
    },
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => child.kill(signal));
  }
  child.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 1);
  });
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[local-full-runtime] ${message}`);
    process.exit(1);
  }
}
