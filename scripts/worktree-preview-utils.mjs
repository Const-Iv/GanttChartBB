#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { spawnSync } from "node:child_process";
import {
  encodeBranchName,
  toIsoDateTime,
} from "./worktree-task-utils.mjs";

const PREVIEW_DISCOVERY_WAIT_MS = 15_000;
const PREVIEW_DISCOVERY_POLL_MS = 500;
const PREVIEW_FORCE_STOP_TIMEOUT_MS = 3_000;

const FRONTEND_LOCAL_URL_PATTERN = /Local:\s*(https?:\/\/(?:localhost|127\.0\.0\.1):\d+)/i;
const BACKEND_LOCAL_URL_PATTERN = /Backend listening on\s*(https?:\/\/(?:localhost|127\.0\.0\.1):\d+)/i;
const PORT_IN_USE_PATTERN = /EADDRINUSE[\s\S]*?(?:port|:)\s*(\d{2,5})/i;
const FRONTEND_PORT_CANDIDATES = [3000, 3001, 3002, 3003];
const BACKEND_PORT = 4000;
const PREVIEW_MODE_VALUES = new Set(["ask", "reuse", "restart"]);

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

const getLockOwnerPids = (lockPath) => {
  if (process.platform === "win32" || !lockPath || !fs.existsSync(lockPath)) {
    return [];
  }
  const result = runSystemCommand("lsof", ["-t", lockPath]);
  if (!result) {
    return [];
  }
  if (result.status !== 0 && result.status !== 1) {
    return [];
  }
  return uniqueNumbers(normalizePidList(result.stdout));
};

const getListeningPortsForPid = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0 || process.platform === "win32") {
    return [];
  }
  const result = runSystemCommand("lsof", ["-Pan", "-p", String(pid), "-iTCP", "-sTCP:LISTEN"]);
  if (!result || result.status !== 0) {
    return [];
  }
  return uniqueNumbers(
    String(result.stdout)
      .split("\n")
      .map((line) => {
        const match = line.match(/:(\d+)\s+\(LISTEN\)/);
        return match ? Number.parseInt(match[1], 10) : null;
      })
      .filter((value) => Number.isInteger(value) && value > 0),
  );
};

const detectFrontendPort = ({ lockOwnerPids, frontendPortPids }) => {
  for (const pid of lockOwnerPids) {
    const ports = getListeningPortsForPid(pid).filter((port) => FRONTEND_PORT_CANDIDATES.includes(port));
    if (ports.length > 0) {
      return ports[0];
    }
  }
  for (const port of FRONTEND_PORT_CANDIDATES) {
    if ((frontendPortPids[port] ?? []).length > 0) {
      return port;
    }
  }
  return null;
};

const inspectExistingPreviewEnvironment = (repoRoot) => {
  const lockPath = path.join(repoRoot, ".next", "dev", "lock");
  const lockExists = fs.existsSync(lockPath);
  const lockOwnerPids = getLockOwnerPids(lockPath);
  const frontendPortPids = Object.fromEntries(
    FRONTEND_PORT_CANDIDATES.map((port) => [port, getListeningPidsForPort(port)]),
  );
  const backendPortPids = getListeningPidsForPort(BACKEND_PORT);
  const frontendPort = detectFrontendPort({ lockOwnerPids, frontendPortPids });
  const hasExternalSession = lockExists
    || lockOwnerPids.length > 0
    || backendPortPids.length > 0
    || FRONTEND_PORT_CANDIDATES.some((port) => (frontendPortPids[port] ?? []).length > 0);

  return {
    lockPath,
    lockExists,
    lockOwnerPids,
    frontendPortPids,
    backendPortPids,
    frontendPort,
    hasExternalSession,
  };
};

const formatModeDecisionReason = (environment) => {
  const frontendPids = FRONTEND_PORT_CANDIDATES.flatMap((port) => environment.frontendPortPids[port] ?? []);
  const details = [];
  if (environment.lockExists) {
    details.push(`.next/dev/lock=${environment.lockPath}`);
  }
  if (environment.lockOwnerPids.length > 0) {
    details.push(`lock_owner_pid=${environment.lockOwnerPids.join(",")}`);
  }
  if (frontendPids.length > 0) {
    details.push(`frontend_pids=${uniqueNumbers(frontendPids).join(",")}`);
  }
  if (environment.backendPortPids.length > 0) {
    details.push(`backend_pids=${environment.backendPortPids.join(",")}`);
  }
  return details.length > 0 ? details.join("; ") : "external preview session detected";
};

const forceStopPid = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0 || !isProcessRunning(pid)) {
    return;
  }
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    return;
  }

  const startedAt = Date.now();
  while (Date.now() - startedAt < PREVIEW_FORCE_STOP_TIMEOUT_MS) {
    if (!isProcessRunning(pid)) {
      return;
    }
    waitSync(150);
  }

  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // Ignore force-stop failures.
  }
};

const stopExternalPreviewProcesses = (environment) => {
  const frontendPids = FRONTEND_PORT_CANDIDATES.flatMap((port) => environment.frontendPortPids[port] ?? []);
  const allPids = uniqueNumbers([
    ...environment.lockOwnerPids,
    ...frontendPids,
    ...environment.backendPortPids,
  ]);
  allPids.forEach((pid) => {
    forceStopPid(pid);
  });

  if (environment.lockExists && fs.existsSync(environment.lockPath)) {
    const lockOwners = getLockOwnerPids(environment.lockPath);
    if (lockOwners.length === 0) {
      fs.rmSync(environment.lockPath, { force: true });
    }
  }
};

export const normalizePreviewMode = (value, fallback = "ask") => {
  const normalizedFallback = PREVIEW_MODE_VALUES.has(fallback) ? fallback : "ask";
  if (value === undefined || value === null || String(value).trim().length === 0) {
    return normalizedFallback;
  }
  const normalized = String(value).trim().toLowerCase();
  if (!PREVIEW_MODE_VALUES.has(normalized)) {
    throw new Error(
      `Unsupported preview mode: ${value}. Expected one of: ${Array.from(PREVIEW_MODE_VALUES).join(", ")}.`,
    );
  }
  return normalized;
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

  return next;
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

  const frontendUrl = `${trimTrailingSlash(frontendBaseUrl ?? "http://localhost:3000")}/gant`;
  const backendUrl = backendBaseUrl
    ? `${trimTrailingSlash(backendBaseUrl)}/api/health`
    : null;

  return {
    frontendUrl,
    backendUrl,
    backendIssue: backendIssue ?? (backendUrl ? null : "backend_url_not_detected"),
  };
};

const launchPreviewProcess = ({ repoRoot, commonDir, branch }) => {
  const previewDir = path.join(commonDir, "codex-task-pipeline", "preview");
  fs.mkdirSync(previewDir, { recursive: true });

  const logPath = path.join(previewDir, `${encodeBranchName(branch)}-dev-all.log`);
  const logFd = fs.openSync(logPath, "a");
  const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
  const child = spawn(npmCommand, ["run", "dev:all"], {
    cwd: repoRoot,
    detached: true,
    stdio: ["ignore", logFd, logFd],
    env: process.env,
  });
  fs.closeSync(logFd);

  if (!Number.isInteger(child.pid) || child.pid <= 0) {
    throw new Error("Не удалось запустить предпросмотр через npm run dev:all.");
  }

  child.unref();

  return {
    pid: child.pid,
    logPath,
    startedAt: toIsoDateTime(new Date()),
  };
};

export const ensurePreviewServerSession = ({ repoRoot, commonDir, state, previewMode }) => {
  ensurePreviewDefaults(state);
  const mode = normalizePreviewMode(previewMode, "ask");

  let pid = state.previewPid;
  let logPath = state.previewLogPath;
  let startedAt = state.previewStartedAt;

  const canReuse = Number.isInteger(pid)
    && pid > 0
    && isProcessRunning(pid)
    && typeof logPath === "string"
    && logPath.length > 0
    && state.previewManagedByTask !== false;

  const environment = inspectExistingPreviewEnvironment(repoRoot);

  if (mode === "restart") {
    stopPreviewServer(state);
    if (environment.hasExternalSession) {
      stopExternalPreviewProcesses(environment);
    }
    const launched = launchPreviewProcess({
      repoRoot,
      commonDir,
      branch: state.branch,
    });
    pid = launched.pid;
    logPath = launched.logPath;
    startedAt = launched.startedAt;

    const runtimeInfo = resolvePreviewRuntimeInfo({ logPath });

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
    };
  }

  if (canReuse) {
    const runtimeInfo = resolvePreviewRuntimeInfo({ logPath });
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
    };
  }

  if (environment.hasExternalSession) {
    if (mode === "ask") {
      return {
        pid: null,
        logPath: state.previewLogPath ?? null,
        startedAt: state.previewStartedAt ?? null,
        resolvedAt: toIsoDateTime(new Date()),
        frontendUrl: state.previewFrontendUrl ?? DEFAULT_PREVIEW_FRONTEND_URL,
        backendUrl: state.previewBackendUrl ?? null,
        backendIssue: state.previewBackendIssue ?? "preview_mode_decision_required",
        reused: false,
        managedByTask: false,
        mode,
        requiresModeDecision: true,
        modeDecisionReason: formatModeDecisionReason(environment),
      };
    }

    const frontendPort = environment.frontendPort ?? FRONTEND_PORT_CANDIDATES[0];
    const backendDetected = environment.backendPortPids.length > 0;
    return {
      pid: null,
      logPath: state.previewLogPath ?? null,
      startedAt: state.previewStartedAt ?? toIsoDateTime(new Date()),
      resolvedAt: toIsoDateTime(new Date()),
      frontendUrl: `http://localhost:${frontendPort}/gant`,
      backendUrl: backendDetected ? DEFAULT_PREVIEW_BACKEND_URL : null,
      backendIssue: backendDetected ? null : "backend_url_not_detected",
      reused: true,
      managedByTask: false,
      mode,
      requiresModeDecision: false,
      modeDecisionReason: null,
    };
  }

  const launched = launchPreviewProcess({
    repoRoot,
    commonDir,
    branch: state.branch,
  });
  pid = launched.pid;
  logPath = launched.logPath;
  startedAt = launched.startedAt;

  const runtimeInfo = resolvePreviewRuntimeInfo({ logPath });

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
  };
};
