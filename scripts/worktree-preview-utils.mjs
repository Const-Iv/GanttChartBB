#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import {
  encodeBranchName,
  toIsoDateTime,
} from "./worktree-task-utils.mjs";

const PREVIEW_DISCOVERY_WAIT_MS = 15_000;
const PREVIEW_DISCOVERY_POLL_MS = 500;

const FRONTEND_LOCAL_URL_PATTERN = /Local:\s*(https?:\/\/(?:localhost|127\.0\.0\.1):\d+)/i;
const BACKEND_LOCAL_URL_PATTERN = /Backend listening on\s*(https?:\/\/(?:localhost|127\.0\.0\.1):\d+)/i;
const PORT_IN_USE_PATTERN = /EADDRINUSE[\s\S]*?(?:port|:)\s*(\d{2,5})/i;

export const DEFAULT_PREVIEW_FRONTEND_URL = "http://localhost:3000/gant";
export const DEFAULT_PREVIEW_BACKEND_URL = "http://localhost:4000/api/health";

const trimTrailingSlash = (value) => value.replace(/\/+$/g, "");

const waitSync = (ms) => {
  const buffer = new SharedArrayBuffer(4);
  const view = new Int32Array(buffer);
  Atomics.wait(view, 0, 0, ms);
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
  const pid = state.previewPid;
  if (!Number.isInteger(pid) || pid <= 0) {
    state.previewPid = null;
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

export const ensurePreviewServerSession = ({ repoRoot, commonDir, state }) => {
  ensurePreviewDefaults(state);

  let pid = state.previewPid;
  let logPath = state.previewLogPath;
  let startedAt = state.previewStartedAt;

  const canReuse = Number.isInteger(pid)
    && pid > 0
    && isProcessRunning(pid)
    && typeof logPath === "string"
    && logPath.length > 0;

  if (!canReuse) {
    stopPreviewServer(state);
    const launched = launchPreviewProcess({
      repoRoot,
      commonDir,
      branch: state.branch,
    });
    pid = launched.pid;
    logPath = launched.logPath;
    startedAt = launched.startedAt;
  }

  const runtimeInfo = resolvePreviewRuntimeInfo({ logPath });

  return {
    pid,
    logPath,
    startedAt,
    resolvedAt: toIsoDateTime(new Date()),
    frontendUrl: runtimeInfo.frontendUrl,
    backendUrl: runtimeInfo.backendUrl,
    backendIssue: runtimeInfo.backendIssue,
    reused: canReuse,
  };
};
