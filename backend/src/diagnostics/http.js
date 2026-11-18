"use strict";

const { AsyncLocalStorage } = require("node:async_hooks");
const crypto = require("node:crypto");
const { sanitizeEvent, safeCode, safeUuid, decodeRouteId, safeRoute, safeRelease, summarizeChanges } = require("./schema");
const { hashId } = require("./store");
const context = new AsyncLocalStorage();
const noopStore = { write() {}, status: () => ({ state: "disabled", dropped: 0 }), actorKey: () => undefined };
const MESSAGE_CODES = new Map([
  ["Project not found.", "PROJECT_NOT_FOUND"], ["Project is archived.", "PROJECT_ARCHIVED"],
  ["Missing project id.", "INVALID_INPUT"], ["Invalid changes payload.", "INVALID_INPUT"],
  ["Missing project payload.", "INVALID_INPUT"], ["Workspace import is not valid JSON.", "INVALID_JSON"],
  ["Missing archived boolean.", "INVALID_INPUT"], ["Invalid state payload.", "INVALID_INPUT"],
  ["Invalid workspace payload.", "INVALID_INPUT"],
]);
const errorCode = error => safeCode(error?.code) !== "UNKNOWN_ERROR" ? safeCode(error.code)
  : error?.type === "entity.too.large" ? "REQUEST_TOO_LARGE" : error?.type === "entity.parse.failed" ? "INVALID_JSON"
    : MESSAGE_CODES.get(error?.message) ?? (typeof error?.message === "string" && error.message.startsWith("Corrupted JSON in ") ? "JSON_CORRUPTION"
      : /^TimeDoctor/.test(error?.name ?? "") ? "EXTERNAL_API_ERROR" : "UNKNOWN_ERROR");

const captureError = (error) => {
  try {
    const current = context.getStore();
    if (!current || current.error) return;
    const positions = typeof error?.stack === "string" ? error.stack.split("\n").slice(1, 12)
      .map(line => /\/([^/\s]+\.js:\d+:\d+)\)?$/.exec(line)?.[1]).filter(Boolean) : [];
    const code = errorCode(error);
    current.error = { code, positions, phase: ["INVALID_JSON", "REQUEST_TOO_LARGE"].includes(code) ? "parse"
      : code.startsWith("SQLITE_") ? "transaction" : code === "EXTERNAL_API_ERROR" ? "external" : "request" };
  } catch { /* Diagnostics must never change the original error path. */ }
};

const markTransactionCommitted = () => {
  const current = context.getStore();
  if (current) current.confirmation = "transaction";
};

const responseCode = (payload, status) => {
  const raw = payload?.code ?? payload?.error?.code;
  if (safeCode(raw) !== "UNKNOWN_ERROR") return safeCode(raw);
  if (MESSAGE_CODES.has(payload?.error)) return MESSAGE_CODES.get(payload.error);
  if (status === 401) return "AUTH_REQUIRED";
  if (status === 403) return "ACCESS_DENIED";
  if (status === 413) return "REQUEST_TOO_LARGE";
  if (status === 429) return "RATE_LIMITED";
  if (payload?.error === "invalid_json") return "INVALID_JSON";
  return status >= 400 ? "HTTP_REJECTED" : undefined;
};

const createDiagnosticMiddleware = (store = noopStore) => (req, res, next) => {
  if (!/^\/(gant\/)?api(?:\/|$)/.test(req.path) || /\/diagnostics(?:\/|$)/.test(req.path)) return next();
  const requestId = crypto.randomUUID();
  const operationId = safeUuid(req.get("x-diagnostic-operation")) ?? crypto.randomUUID();
  const sessionId = safeUuid(req.get("x-diagnostic-session"));
  const started = performance.now();
  const entryPath = req.path;
  const transportMethod = req.method;
  const route = safeRoute(req.path);
  const current = { error: null };
  let responseSummary = {};
  let finished = false;
  const write = (event) => {
    try { store.write(event); } catch { /* Keep a failed sink outside the request contract. */ }
  };
  const initial = { source: "server", requestId, operationId, sessionId, route, transportMethod,
    clientRelease: safeRelease(req.get("x-client-release")) };
  const originalWriteHead = res.writeHead;
  res.writeHead = function diagnosticWriteHead(...args) {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) || Number(args[0]) >= 400) {
      res.setHeader("Access-Control-Expose-Headers", "X-Request-ID,X-Diagnostic-Operation,X-Diagnostics-State,X-Diagnostics-Dropped,X-Diagnostic-Code");
      res.setHeader("X-Request-ID", requestId);
      res.setHeader("X-Diagnostic-Operation", operationId);
      const diagnosticState = store.status();
      res.setHeader("X-Diagnostics-State", ["ready", "starting", "degraded", "disabled"].includes(diagnosticState.state) ? diagnosticState.state : "degraded");
      res.setHeader("X-Diagnostics-Dropped", String(Number(diagnosticState.dropped) || 0));
    }
    return originalWriteHead.apply(this, args);
  };
  const originalJson = res.json;
  res.json = function diagnosticJson(body) {
    // Inspect a fixed number of primitive fields only; never clone or serialize the response here.
    responseSummary = { code: responseCode(body, res.statusCode), projectRevision: body?.projectRevision,
      viewRevision: body?.viewRevision, applied: body?.applied, replayed: body?.replayed };
    if (res.statusCode >= 400) res.setHeader("X-Diagnostic-Code", current.error?.code ?? responseSummary.code ?? "UNKNOWN_ERROR");
    return originalJson.call(this, body);
  };
  const complete = (aborted) => {
    if (finished) return;
    finished = true;
    const status = res.statusCode;
    const isRead = ["GET", "HEAD", "OPTIONS"].includes(req.method);
    if (!aborted && isRead && status < 400) return;
    const claimedProject = typeof req.query.projectId === "string" ? req.query.projectId
      : decodeRouteId(/^\/(gant\/)?api\/projects\/([^/]+)\/?$/.exec(entryPath)?.[2]) ?? req.body?.id;
    const granted = req.projectGrant?.projectId ?? (req.projectAccess?.kind === "full" || req.auth?.access?.kind === "full" ? claimedProject : undefined);
    const summary = { ...initial, method: req.method, status, durationMs: performance.now() - started,
      projectKey: hashId("project", granted), actorKey: store.actorKey(req.auth?.username),
      changeKey: hashId("change", req.body?.write?.changeId),
      phase: req.get("x-workspace-import-mode") ?? ([401, 403].includes(status) ? "authorize" : "request"),
      baseProjectRevision: req.body?.write?.baseProjectRevision, baseViewRevision: req.body?.write?.baseViewRevision,
      ...responseSummary, counts: summarizeChanges(req.body?.changes ?? req.body?.state), ...current.error,
      confirmation: current.confirmation ?? (Number.isInteger(responseSummary.projectRevision) ? "write_ack" : "http_response") };
    if (current.error) write({ ...summary, event: "request.error", level: status >= 500 ? "error" : "warn", outcome: "error" });
    const outcome = aborted ? "unknown" : status >= 500 ? "unknown" : status >= 400 ? "rejected"
      : responseSummary.replayed ? "replayed" : responseSummary.applied === false ? "noop" : "success";
    write({ ...summary, event: aborted ? "request.aborted" : "request.finished",
      level: aborted || status >= 500 ? "error" : status >= 400 ? "warn" : "info", outcome });
  };
  res.once("finish", () => complete(false));
  res.once("close", () => complete(!res.writableFinished));
  context.run(current, () => {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) write({ ...initial, event: "request.started", outcome: "started", method: req.method });
    next();
  });
};

// Only ingestion is exposed over HTTP. Reading all-project history remains a private operator CLI.
const createClientDiagnosticHandler = (store = noopStore, { now = Date.now } = {}) => {
  const limits = new Map();
  return (req, res) => {
    const principal = req.auth?.username;
    const projectId = req.body?.projectId;
    const access = req.auth?.access;
    if (!principal || !access) return res.status(401).json({ code: "AUTH_REQUIRED" });
    if (projectId !== null && (typeof projectId !== "string" || projectId.length > 200
      || access.kind !== "full" && !access.projects?.some(grant => grant.projectId === projectId))) {
      return res.status(403).json({ code: "PROJECT_ACCESS_DENIED" });
    }
    const events = req.body?.events;
    if (!Array.isArray(events) || events.length > 32) return res.status(400).json({ code: "INVALID_INPUT" });
    const time = now();
    for (const [key, item] of limits) if (time - item.time > 60000) limits.delete(key);
    const key = store.actorKey(principal);
    const previous = limits.get(key);
    if (!previous && limits.size >= 1024 || previous && previous.count + events.length > 240) return res.status(429).json({ code: "RATE_LIMITED" });
    limits.set(key, { time: previous?.time ?? time, count: (previous?.count ?? 0) + events.length });
    for (const input of events) {
      const event = sanitizeEvent({ ...input,
        sessionId: req.body.sessionId ?? input?.sessionId,
        clientRelease: req.body.clientRelease ?? input?.clientRelease });
      if (!event || !/^(client\.|workspace\.|autosave\.|history\.|import\.|planning\.)/.test(event.event)) continue;
      // Never accept client-supplied authority, principal, server release or hashed project identity.
      delete event.actorKey; delete event.projectKey; delete event.serverRelease; delete event.receivedAt; delete event.positions; delete event.confirmation;
      store.write({ ...event, source: "client", projectKey: hashId("project", projectId), actorKey: key });
    }
    return res.status(202).json({ accepted: true });
  };
};

module.exports = { captureError, markTransactionCommitted, createDiagnosticMiddleware, createClientDiagnosticHandler, noopStore, errorCode };
