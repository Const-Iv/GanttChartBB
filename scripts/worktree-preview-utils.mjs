#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { spawnSync } from "node:child_process";
import { buildLocalFullRuntimeEnv, loadLocalAuthEnv } from "./local-full-runtime.mjs";
import {
  encodeBranchName,
  toIsoDateTime,
} from "./worktree-task-utils.mjs";

const PREVIEW_DISCOVERY_WAIT_MS = 15_000;
const PREVIEW_DISCOVERY_POLL_MS = 500;
const PREVIEW_FRONTEND_PORT_START = 3100;
const PREVIEW_BACKEND_PORT_START = 4100;
const PREVIEW_PORT_RANGE_SIZE = 400;
const PREVIEW_DIST_ROOT = path.join("tmp", "qa-next-runs");
const LEGACY_PREVIEW_MODE_ALIASES = new Map([
  ["ask", "auto"],
  ["reuse", "auto"],
]);

const FRONTEND_LOCAL_URL_PATTERN = /Local:\s*(https?:\/\/(?:localhost|127\.0\.0\.1):\d+)/i;
const BACKEND_LOCAL_URL_PATTERN = /Backend listening on\s*(https?:\/\/(?:localhost|127\.0\.0\.1):\d+)/i;
const PORT_IN_USE_PATTERN = /EADDRINUSE[\s\S]*?(?:port|:)\s*(\d{2,5})/i;
const PREVIEW_MODE_VALUES = new Set(["auto", "restart", ...LEGACY_PREVIEW_MODE_ALIASES.keys()]);

export const DEFAULT_PREVIEW_FRONTEND_URL = "http://localhost:3000/gant";
export const DEFAULT_PREVIEW_BACKEND_URL = "http://localhost:4000/api/health";

const trimTrailingSlash = (value) => value.replace(/\/+$/g, "");

const waitSync = (ms) => {
  const buffer = new SharedArrayBuffer(4);
  const view = new Int32Array(buffer);
  Atomics.wait(view, 0, 0, ms);
};

const normalizePidList = (raw) => {
  return String(raw ?? "")
    .split("\n")
    .map((line) => Number.parseInt(line.trim(), 10))
    .filter((value) => Number.isInteger(value) && value > 0);
};

const uniqueNumbers = (values) => {
  return Array.from(new Set(values.filter((value) => Number.isInteger(value) && value > 0)));
};

const hashStringToPositiveInt = (value) => {
  const normalized = String(value ?? "");
  let hash = 0;
  for (let index = 0; index < normalized.length; index += 1) {
    hash = ((hash * 31) + normalized.charCodeAt(index)) >>> 0;
  }
  return hash;
};

const isPortInRange = (port, start) => Number.isInteger(port) && port >= start && port < start + PREVIEW_PORT_RANGE_SIZE;

const resolvePreviewPairIndex = ({ frontendPort, backendPort }) => {
  if (!isPortInRange(frontendPort, PREVIEW_FRONTEND_PORT_START)) {
    return null;
  }
  if (!isPortInRange(backendPort, PREVIEW_BACKEND_PORT_START)) {
    return null;
  }
  const frontendIndex = frontendPort - PREVIEW_FRONTEND_PORT_START;
  const backendIndex = backendPort - PREVIEW_BACKEND_PORT_START;
  return frontendIndex === backendIndex ? frontendIndex : null;
};

const buildPreviewQaMode = (branch) => `preview-${encodeBranchName(branch)}`;
const buildPreviewDistDir = (branch) => path.join(PREVIEW_DIST_ROOT, buildPreviewQaMode(branch));

const runSystemCommand = (command, args) => {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error) {
    return null;
  }
  return result;
};

const getListeningPidsForPort = (port) => {
  if (!Number.isInteger(port) || port <= 0 || process.platform === "win32") {
    return [];
  }
  const result = runSystemCommand("lsof", [`-tiTCP:${port}`, "-sTCP:LISTEN"]);
  if (!result) {
    return [];
  }
  if (result.status !== 0 && result.status !== 1) {
    return [];
  }
  return uniqueNumbers(normalizePidList(result.stdout));
};

export const normalizePreviewMode = (value, fallback = "auto") => {
  const normalizedFallback = PREVIEW_MODE_VALUES.has(fallback) ? fallback : "auto";
  if (value === undefined || value === null || String(value).trim().length === 0) {
    return LEGACY_PREVIEW_MODE_ALIASES.get(normalizedFallback) ?? normalizedFallback;
  }
  const normalized = String(value).trim().toLowerCase();
  if (!PREVIEW_MODE_VALUES.has(normalized)) {
    throw new Error(
      `Unsupported preview mode: ${value}. Expected one of: ${Array.from(PREVIEW_MODE_VALUES).join(", ")}.`,
    );
  }
  return LEGACY_PREVIEW_MODE_ALIASES.get(normalized) ?? normalized;
};

export const ensurePreviewDefaults = (state) => {
  const next = state;

  if (!Object.hasOwn(next, "previewStatus")) {
    next.previewStatus = null;
  }
  if (!Object.hasOwn(next, "pendingPreviewDecision")) {
    next.pendingPreviewDecision = false;
  }
  if (!Object.hasOwn(next, "previewPid")) {
    next.previewPid = null;
  }
  if (!Object.hasOwn(next, "previewManagedByTask")) {
    next.previewManagedByTask = Number.isInteger(next.previewPid) && next.previewPid > 0;
  }
  if (!Object.hasOwn(next, "previewStartedAt")) {
    next.previewStartedAt = null;
  }
  if (!Object.hasOwn(next, "previewFrontendUrl")) {
    next.previewFrontendUrl = DEFAULT_PREVIEW_FRONTEND_URL;
  }
  if (!Object.hasOwn(next, "previewBackendUrl")) {
    next.previewBackendUrl = DEFAULT_PREVIEW_BACKEND_URL;
  }
  if (!Object.hasOwn(next, "previewBackendIssue")) {
    next.previewBackendIssue = null;
  }
  if (!Object.hasOwn(next, "previewResolvedAt")) {
    next.previewResolvedAt = null;
  }
  if (!Object.hasOwn(next, "previewLogPath")) {
    next.previewLogPath = null;
  }
  if (!Object.hasOwn(next, "previewPreparedSha")) {
    next.previewPreparedSha = null;
  }
  if (!Object.hasOwn(next, "previewPreparedAt")) {
    next.previewPreparedAt = null;
  }
  if (!Object.hasOwn(next, "previewPreparedBy")) {
    next.previewPreparedBy = null;
  }
  if (!Object.hasOwn(next, "previewFrontendPort")) {
    next.previewFrontendPort = null;
  }
  if (!Object.hasOwn(next, "previewBackendPort")) {
    next.previewBackendPort = null;
  }
  if (!Object.hasOwn(next, "previewDistDir")) {
    next.previewDistDir = null;
  }
  if (!Object.hasOwn(next, "previewAuthFingerprint")) {
    next.previewAuthFingerprint = null;
  }

  return next;
};

const isPortAvailable = (port) => getListeningPidsForPort(port).length === 0;

const resolveReservedPreviewPorts = ({ commonDir, branch }) => {
  const taskStateDir = path.join(commonDir, "codex-task-pipeline", "tasks");
  const reservedPorts = new Set();
  if (!fs.existsSync(taskStateDir)) {
    return reservedPorts;
  }

  for (const entry of fs.readdirSync(taskStateDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) {
      continue;
    }
    const taskStatePath = path.join(taskStateDir, entry.name);
    let taskState = null;
    try {
      taskState = JSON.parse(fs.readFileSync(taskStatePath, "utf8"));
    } catch {
      taskState = null;
    }
    if (!taskState || taskState.branch === branch) {
      continue;
    }
    if (taskState.previewManagedByTask === false || !isProcessRunning(taskState.previewPid)) {
      continue;
    }
    if (Number.isInteger(taskState.previewFrontendPort) && taskState.previewFrontendPort > 0) {
      reservedPorts.add(taskState.previewFrontendPort);
    }
    if (Number.isInteger(taskState.previewBackendPort) && taskState.previewBackendPort > 0) {
      reservedPorts.add(taskState.previewBackendPort);
    }
  }

  return reservedPorts;
};

/**
 * @param {{
 *   branch: string;
 *   preferredFrontendPort?: number | null;
 *   preferredBackendPort?: number | null;
 *   reservedPorts?: Set<number>;
 *   isPortFree?: (port: number) => boolean;
 * }} options
 * @returns {{ frontendPort: number; backendPort: number }}
 */
export const selectTaskScopedPreviewPorts = ({
  branch,
  preferredFrontendPort = null,
  preferredBackendPort = null,
  reservedPorts = new Set(),
  isPortFree = isPortAvailable,
}) => {
  const preferredPairIndex = resolvePreviewPairIndex({
    frontendPort: preferredFrontendPort,
    backendPort: preferredBackendPort,
  });
  const startingPairIndex = preferredPairIndex ?? (hashStringToPositiveInt(branch) % PREVIEW_PORT_RANGE_SIZE);
  const pairIndices = preferredPairIndex === null
    ? Array.from({ length: PREVIEW_PORT_RANGE_SIZE }, (_, index) => (startingPairIndex + index) % PREVIEW_PORT_RANGE_SIZE)
    : [
      preferredPairIndex,
      ...Array.from({ length: PREVIEW_PORT_RANGE_SIZE - 1 }, (_, index) =>
        (preferredPairIndex + index + 1) % PREVIEW_PORT_RANGE_SIZE,
      ),
    ];

  for (const pairIndex of pairIndices) {
    const frontendPort = PREVIEW_FRONTEND_PORT_START + pairIndex;
    const backendPort = PREVIEW_BACKEND_PORT_START + pairIndex;
    const reservedPair = reservedPorts.has(frontendPort) || reservedPorts.has(backendPort);
    if (reservedPair) {
      continue;
    }
    if (!isPortFree(frontendPort) || !isPortFree(backendPort)) {
      continue;
    }
    return {
      frontendPort,
      backendPort,
    };
  }

  throw new Error("Не удалось выделить task-scoped preview порты в локальном диапазоне 3100-3499/4100-4499.");
};

export const isProcessRunning = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export const stopPreviewServer = (state) => {
  const managedByTask = state.previewManagedByTask !== false;
  const pid = state.previewPid;
  if (!managedByTask) {
    state.previewPid = null;
    state.previewManagedByTask = false;
    return;
  }
  if (!Number.isInteger(pid) || pid <= 0) {
    state.previewPid = null;
    state.previewManagedByTask = false;
    return;
  }

  try {
    if (process.platform === "win32") {
      process.kill(pid, "SIGTERM");
    } else {
      process.kill(-pid, "SIGTERM");
    }
  } catch {
    // Ignore stop errors; process may already be terminated.
  }

  state.previewPid = null;
  state.previewManagedByTask = false;
};

const assertTaskOwnedPreviewProcess = (pid, repoRoot) => {
  const result = spawnSync("ps", ["-p", String(pid), "-o", "pgid=,args="], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  });
  const identity = /^\s*(\d+)\s+(.+?)\s*$/.exec(String(result.stdout ?? ""));
  const expectedCommand = `${process.execPath} ${path.join(repoRoot, "scripts", "qa-dev-server.mjs")}`;
  if (result.status !== 0 || Number(identity?.[1]) !== pid || identity?.[2] !== expectedCommand) {
    throw new Error("Preview process ownership is unverified; no process was stopped. Inspect the recorded PID before restarting this task preview.");
  }
};

export const parsePreviewRuntimeInfoFromLog = (logOutput) => {
  const normalizedLog = logOutput ?? "";
  const frontendMatch = normalizedLog.match(FRONTEND_LOCAL_URL_PATTERN);
  const backendMatch = normalizedLog.match(BACKEND_LOCAL_URL_PATTERN);
  const portConflict = normalizedLog.match(PORT_IN_USE_PATTERN);

  return {
    frontendBaseUrl: frontendMatch?.[1] ?? null,
    backendBaseUrl: backendMatch?.[1] ?? null,
    backendIssue: backendMatch?.[1]
      ? null
      : (portConflict?.[1] ? `EADDRINUSE:${portConflict[1]}` : null),
  };
};

export const resolvePreviewRuntimeInfo = ({
  logPath,
  frontendPort = null,
  backendPort = null,
  waitMs = PREVIEW_DISCOVERY_WAIT_MS,
  pollMs = PREVIEW_DISCOVERY_POLL_MS,
}) => {
  const startedAt = Date.now();
  let frontendBaseUrl = null;
  let backendBaseUrl = null;
  let backendIssue = null;

  while (Date.now() - startedAt < waitMs) {
    let logOutput = "";
    try {
      logOutput = fs.readFileSync(logPath, "utf8");
    } catch {
      logOutput = "";
    }

    const parsed = parsePreviewRuntimeInfoFromLog(logOutput);
    if (parsed.frontendBaseUrl) {
      frontendBaseUrl = parsed.frontendBaseUrl;
    }
    if (parsed.backendBaseUrl) {
      backendBaseUrl = parsed.backendBaseUrl;
    }
    if (parsed.backendIssue) {
      backendIssue = parsed.backendIssue;
    }
    if (parsed.backendBaseUrl) {
      backendIssue = null;
    }

    if (frontendBaseUrl && (backendBaseUrl || backendIssue)) {
      break;
    }

    if (Date.now() - startedAt < waitMs) {
      waitSync(pollMs);
      continue;
    }
    break;
  }

  const fallbackFrontendBaseUrl = Number.isInteger(frontendPort) && frontendPort > 0 && getListeningPidsForPort(frontendPort).length > 0
    ? `http://127.0.0.1:${frontendPort}`
    : null;
  const fallbackBackendBaseUrl = Number.isInteger(backendPort) && backendPort > 0 && getListeningPidsForPort(backendPort).length > 0
    ? `http://127.0.0.1:${backendPort}`
    : null;

  const resolvedFrontendBaseUrl = frontendBaseUrl ?? fallbackFrontendBaseUrl ?? "http://localhost:3000";
  const resolvedBackendBaseUrl = backendBaseUrl ?? fallbackBackendBaseUrl ?? null;
  const frontendUrl = `${trimTrailingSlash(resolvedFrontendBaseUrl)}/gant`;
  const backendUrl = resolvedBackendBaseUrl
    ? `${trimTrailingSlash(resolvedBackendBaseUrl)}/api/health`
    : null;

  return {
    frontendUrl,
    backendUrl,
    backendIssue: backendIssue ?? (backendUrl ? null : "backend_url_not_detected"),
  };
};

/**
 * @param {{ repoRoot: string; commonDir: string; frontendPort: number; parentEnv?: Record<string, string | undefined> }} options
 */
export const buildPreviewRuntimeEnv = ({ repoRoot, commonDir, frontendPort, parentEnv = process.env }) => {
  const configPath = path.join(commonDir, "codex-task-pipeline", "preview", "local-auth.json");
  const configuredPath = parentEnv.GANTTBB_LOCAL_AUTH_ENV_FILE
    || (fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, "utf8")).authEnvPath : null);
  if (typeof configuredPath !== "string" || !configuredPath.trim()) {
    throw new Error("Authenticated preview requires GANTTBB_LOCAL_AUTH_ENV_FILE or preview/local-auth.json with authEnvPath. Configure a private auth env before starting preview.");
  }
  return buildLocalFullRuntimeEnv({
    authEnv: loadLocalAuthEnv(path.resolve(repoRoot, configuredPath)),
    frontendOrigin: `http://127.0.0.1:${frontendPort}`,
    parentEnv,
  });
};

export const assertPreviewAuthentication = (backendPort, probe = (port) => {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e",
    "try { const r = await fetch(process.argv[1], {signal: AbortSignal.timeout(3000)}); process.exit(r.status === 401 ? 0 : 1); } catch { process.exit(1); }",
    `http://127.0.0.1:${port}/api/auth/session`,
  ], { stdio: "ignore", timeout: 5000 });
  return result.status === 0;
}) => {
  if (!probe(backendPort)) {
    throw new Error("Preview must reject an unauthenticated session with HTTP 401. Check its auth configuration and restart only this task-owned preview.");
  }
};

const launchPreviewProcess = ({ repoRoot, commonDir, branch, frontendPort, backendPort, runtimeEnv }) => {
  const previewDir = path.join(commonDir, "codex-task-pipeline", "preview");
  fs.mkdirSync(previewDir, { recursive: true });

  const logPath = path.join(previewDir, `${encodeBranchName(branch)}-dev-all.log`);
  const logFd = fs.openSync(logPath, "a");
  const child = spawn(process.execPath, [path.join(repoRoot, "scripts", "qa-dev-server.mjs")], {
    cwd: repoRoot,
    detached: true,
    stdio: ["ignore", logFd, logFd],
    env: {
      ...runtimeEnv,
      FRONTEND_ORIGIN: `http://127.0.0.1:${frontendPort}`,
      QA_E2E_MODE: buildPreviewQaMode(branch),
      QA_FRONTEND_PORT: String(frontendPort),
      QA_BACKEND_PORT: String(backendPort),
      QA_BACKEND_ORIGIN: `http://127.0.0.1:${backendPort}`,
      NEXT_PUBLIC_API_URL: `http://127.0.0.1:${backendPort}`,
    },
  });
  fs.closeSync(logFd);

  if (!Number.isInteger(child.pid) || child.pid <= 0) {
    throw new Error("Не удалось запустить предпросмотр через npm run dev:all.");
  }

  child.unref();

  const deadline = Date.now() + PREVIEW_DISCOVERY_WAIT_MS;
  while (true) {
    try {
      assertPreviewAuthentication(backendPort);
      break;
    } catch (error) {
      if (Date.now() >= deadline || !isProcessRunning(child.pid)) {
        stopPreviewServer({ previewPid: child.pid, previewManagedByTask: true });
        throw error;
      }
      waitSync(PREVIEW_DISCOVERY_POLL_MS);
    }
  }

  return {
    pid: child.pid,
    logPath,
    startedAt: toIsoDateTime(new Date()),
    frontendPort,
    backendPort,
    distDir: buildPreviewDistDir(branch),
  };
};

export const ensurePreviewServerSession = ({ repoRoot, commonDir, state, previewMode }) => {
  ensurePreviewDefaults(state);
  const mode = normalizePreviewMode(previewMode, "auto");
  // Validate credentials before stopping a running task-owned preview.
  const runtimeEnv = buildPreviewRuntimeEnv({ repoRoot, commonDir, frontendPort: state.previewFrontendPort ?? PREVIEW_FRONTEND_PORT_START });
  const authFingerprint = createHash("sha256").update(JSON.stringify([
    runtimeEnv.AUTH_USERS_JSON, runtimeEnv.AUTH_SESSION_SECRET, runtimeEnv.TIME_DOCTOR_CREDENTIALS_KEY_BASE64,
  ])).digest("hex");

  let pid = state.previewPid;
  let logPath = state.previewLogPath;
  let startedAt = state.previewStartedAt;

  const canReuse = Number.isInteger(pid)
    && pid > 0
    && isProcessRunning(pid)
    && typeof logPath === "string"
    && logPath.length > 0
    && state.previewManagedByTask !== false;
  let frontendPort = state.previewFrontendPort;
  let backendPort = state.previewBackendPort;
  let distDir = state.previewDistDir;

  let authenticatedReuse = false;
  if (canReuse && mode !== "restart" && state.previewAuthFingerprint === authFingerprint) {
    try {
      assertPreviewAuthentication(backendPort);
      authenticatedReuse = true;
    } catch {
      // Replace an owned runtime that no longer enforces its configured auth.
    }
  }

  if (mode === "restart" || (canReuse && !authenticatedReuse)) {
    if (Number.isInteger(pid) && pid > 0 && isProcessRunning(pid)) {
      assertTaskOwnedPreviewProcess(pid, repoRoot);
    }
    stopPreviewServer(state);
    const ports = selectTaskScopedPreviewPorts({
      branch: state.branch,
      preferredFrontendPort: state.previewFrontendPort,
      preferredBackendPort: state.previewBackendPort,
      reservedPorts: resolveReservedPreviewPorts({ commonDir, branch: state.branch }),
    });
    const launched = launchPreviewProcess({
      repoRoot,
      commonDir,
      branch: state.branch,
      frontendPort: ports.frontendPort,
      backendPort: ports.backendPort,
      runtimeEnv,
    });
    state.previewAuthFingerprint = authFingerprint;
    pid = launched.pid;
    logPath = launched.logPath;
    startedAt = launched.startedAt;
    frontendPort = launched.frontendPort;
    backendPort = launched.backendPort;
    distDir = launched.distDir;

    const runtimeInfo = resolvePreviewRuntimeInfo({ logPath, frontendPort, backendPort });

    return {
      pid,
      logPath,
      startedAt,
      resolvedAt: toIsoDateTime(new Date()),
      frontendUrl: runtimeInfo.frontendUrl,
      backendUrl: runtimeInfo.backendUrl,
      backendIssue: runtimeInfo.backendIssue,
      reused: false,
      managedByTask: true,
      mode,
      requiresModeDecision: false,
      modeDecisionReason: null,
      frontendPort,
      backendPort,
      distDir,
      authFingerprint,
    };
  }

  if (authenticatedReuse) {
    const runtimeInfo = resolvePreviewRuntimeInfo({ logPath, frontendPort, backendPort });
    return {
      pid,
      logPath,
      startedAt,
      resolvedAt: toIsoDateTime(new Date()),
      frontendUrl: runtimeInfo.frontendUrl,
      backendUrl: runtimeInfo.backendUrl,
      backendIssue: runtimeInfo.backendIssue,
      reused: true,
      managedByTask: true,
      mode,
      requiresModeDecision: false,
      modeDecisionReason: null,
      frontendPort,
      backendPort,
      distDir,
      authFingerprint,
    };
  }

  const ports = selectTaskScopedPreviewPorts({
    branch: state.branch,
    preferredFrontendPort: state.previewFrontendPort,
    preferredBackendPort: state.previewBackendPort,
    reservedPorts: resolveReservedPreviewPorts({ commonDir, branch: state.branch }),
  });
  const launched = launchPreviewProcess({
    repoRoot,
    commonDir,
    branch: state.branch,
    frontendPort: ports.frontendPort,
    backendPort: ports.backendPort,
    runtimeEnv,
  });
  state.previewAuthFingerprint = authFingerprint;
  pid = launched.pid;
  logPath = launched.logPath;
  startedAt = launched.startedAt;
  frontendPort = launched.frontendPort;
  backendPort = launched.backendPort;
  distDir = launched.distDir;

  const runtimeInfo = resolvePreviewRuntimeInfo({ logPath, frontendPort, backendPort });

  return {
    pid,
    logPath,
    startedAt,
    resolvedAt: toIsoDateTime(new Date()),
    frontendUrl: runtimeInfo.frontendUrl,
    backendUrl: runtimeInfo.backendUrl,
    backendIssue: runtimeInfo.backendIssue,
    reused: false,
    managedByTask: true,
    mode,
    requiresModeDecision: false,
    modeDecisionReason: null,
    frontendPort,
    backendPort,
    distDir,
    authFingerprint,
  };
};
