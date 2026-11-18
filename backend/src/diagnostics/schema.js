"use strict";

// This allowlist is shared by the browser and server. Never serialize arbitrary errors or payloads.
const EVENTS = new Set([
  "request.started", "request.finished", "request.error", "request.aborted",
  "client.request", "client.error", "client.gap", "workspace.edit",
  "autosave.started", "autosave.finished", "autosave.error", "history.finished",
  "import.started", "import.finished", "import.error", "planning.started",
  "planning.finished", "planning.error", "diagnostics.status", "runtime.started",
]);
const OUTCOMES = new Set(["started", "success", "rejected", "error", "unknown", "noop", "replayed", "partial", "skipped", "cancelled"]);
const CODES = new Set([
  "UNKNOWN_ERROR", "HTTP_REJECTED", "NETWORK_ERROR", "CLIENT_ERROR", "INVALID_JSON", "REQUEST_TOO_LARGE",
  "INVALID_INPUT", "PROJECT_NOT_FOUND", "PROJECT_ARCHIVED", "AUTH_REQUIRED", "ACCESS_DENIED",
  "PROJECT_ACCESS_DENIED", "PROJECT_READ_ONLY", "SECTION_ACCESS_DENIED", "PROJECT_REVISION_CONFLICT",
  "VIEW_REVISION_CONFLICT", "WRITE_FAILED", "INVALID_WRITE_ACK", "RESTORE_FAILED", "JSON_CORRUPTION",
  "TASK_WORK_INVALID", "RESOURCE_RATE_DAY_CONFLICT", "RESOURCE_RATE_INVALID", "RESOURCE_RATE_TIMESTAMP_AMBIGUOUS",
  "RESOURCE_DELETE_BLOCKED", "RESOURCE_MERGE_BLOCKED", "RESOURCE_OPERATION_INVALID",
  "IMPORT_NOT_LATEST", "IMPORT_ROLLBACK_UNAVAILABLE", "IMPORT_ROLLBACK_CONFLICT", "IMPORT_HISTORY_PROTECTED",
  "IMPORT_OPERATION_INVALID", "IMPORT_RECEIPT_INVALID", "IMPORT_ROLLBACK_CORRUPT", "IMPORT_ROLLBACK_TOO_LARGE",
  "OPTIMIZATION_STALE", "OPTIMIZATION_REVISION_CONFLICT", "OPTIMIZATION_WRITER_CONFLICT",
  "SQLITE_BUSY", "SQLITE_LOCKED", "SQLITE_FULL", "SQLITE_READONLY", "SQLITE_IOERR", "SQLITE_CORRUPT",
  "SQLITE_CONSTRAINT", "SQLITE_CONSTRAINT_FOREIGNKEY", "SQLITE_CONSTRAINT_UNIQUE", "SQLITE_CONSTRAINT_NOTNULL",
  "SQLITE_ERROR", "RATE_LIMITED", "EXTERNAL_API_ERROR", "QUEUE_FULL", "SINK_UNAVAILABLE", "LOW_DISK",
  "DELIVERY_UNKNOWN", "BUFFER_OVERFLOW", "LINKS_TRUNCATED",
]);
const ENTITY_KEYS = ["tasks", "tasksData", "groups", "resources", "assignments", "roles", "taskTypes", "workNorms",
  "resourceRates", "resourceLoads", "resourcePayments", "serviceExpenses", "resourceCalendars", "reportingPeriods",
  "epicTemplates", "name", "startDate", "planningPolicy", "viewState"];
const NUMBER_KEYS = ["sequence", "status", "durationMs", "attempt", "baseProjectRevision", "baseViewRevision",
  "projectRevision", "viewRevision", "appliedCount", "skippedCount", "dropped", "queued", "repeatCount", "readCount"];
const ID_KEYS = ["requestId", "operationId", "sessionId"];
const HASH_KEYS = ["projectKey", "changeKey", "actorKey"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROUTE_PARTS = new Set(["api", "gant", "state", "revision", "workspace", "restore-workspace", "resource-preflight",
  "projects", "saves", "scenarios", "plans", "period-plans", "period-replans", "planning-optimization-runs", "pm-plans",
  "cross-workload", "workspace-import", "time-doctor", "auth", "login", "logout", "session", "system", "storage-warning",
  "health", "apply", "preflight", "rollback", "rollback-availability", "result", "workspace", "download", "pin", "capture",
  "clone", "calculation", "breakdown", "kpi", "connection", "catalog", "report", "claim", "release", "publish", "checkpoint"]);

const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
const safeCode = (value) => CODES.has(value) ? value : "UNKNOWN_ERROR";
const safeUuid = (value) => typeof value === "string" && UUID.test(value) ? value : undefined;
const decodeRouteId = (value) => {
  if (typeof value !== "string" || value.length > 1800) return undefined;
  try {
    const decoded = decodeURIComponent(value);
    return decoded.length > 0 && decoded.length <= 200 ? decoded : undefined;
  } catch { return undefined; }
};
const safeRoute = (value) => typeof value === "string"
  ? value.split("?")[0].split("/").filter(Boolean).slice(0, 6).map(part => ROUTE_PARTS.has(part) ? part : ":id").join("/")
  : "unknown";
const safeRelease = (value) => typeof value === "string" && /^(?:[a-f0-9]{40}|unknown|development)$/.test(value) ? value : "unknown";

/** @param {unknown} input */
const sanitizeEvent = (input) => {
  const value = record(input);
  if (!EVENTS.has(value.event)) return null;
  const result = { schema: 1, event: value.event,
    source: value.source === "client" ? "client" : "server",
    level: ["info", "warn", "error"].includes(value.level) ? value.level : "info",
    outcome: OUTCOMES.has(value.outcome) ? value.outcome : "unknown" };
  for (const key of ["time", "receivedAt", "lastTime"]) {
    if (typeof value[key] === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value[key]) && Number.isFinite(Date.parse(value[key]))) result[key] = value[key];
  }
  for (const key of ID_KEYS) if (safeUuid(value[key])) result[key] = value[key];
  for (const key of HASH_KEYS) if (typeof value[key] === "string" && /^[a-f0-9]{64}$/.test(value[key])) result[key] = value[key];
  for (const key of NUMBER_KEYS) if (Number.isFinite(value[key]) && value[key] >= 0) result[key] = Math.min(1e12, Math.round(value[key] * 100) / 100);
  for (const key of ["clientRelease", "serverRelease"]) if (value[key] !== undefined) result[key] = safeRelease(value[key]);
  for (const key of ["method", "transportMethod"]) if (["GET", "HEAD", "OPTIONS", "POST", "PATCH", "PUT", "DELETE"].includes(value[key])) result[key] = value[key];
  if (value.route !== undefined) result.route = safeRoute(value.route);
  if (value.code !== undefined) result.code = safeCode(value.code);
  if (["http_response", "write_ack", "transaction"].includes(value.confirmation)) result.confirmation = value.confirmation;
  if (["undo", "redo"].includes(value.direction)) result.direction = value.direction;
  if (["preflight", "apply", "restore", "parse", "calculate", "readback", "request", "authorize", "transaction", "external"].includes(value.phase)) result.phase = value.phase;
  if (["gantt", "tasks", "catalog", "budget", "analytics", "scenarios", "planning"].includes(value.scope)) result.scope = value.scope;
  if (Array.isArray(value.actionIds)) result.actionIds = value.actionIds.slice(0, 12).filter(id => safeUuid(id));
  const counts = record(value.counts);
  const safeCounts = {};
  for (const key of ENTITY_KEYS) if (Number.isInteger(counts[key]) && counts[key] >= 0) safeCounts[key] = Math.min(1e7, counts[key]);
  if (Object.keys(safeCounts).length) result.counts = safeCounts;
  // Positions only, never exception text, function arguments, absolute paths or source snippets.
  if (Array.isArray(value.positions)) result.positions = value.positions.slice(0, 6).filter(position => typeof position === "string"
    && /^(?:db|index|auth|projectAccess|periodPlans|periodReplans|planningOptimizationRuns|timeDoctorConnectionService|timeDoctorApi|projects|state|snapshots|scenarios|plans|workspaceImport|pmPlans|crossWorkload|resourceRateNormalization)\.js:\d{1,6}:\d{1,6}$/.test(position));
  return result;
};

const summarizeChanges = (input) => {
  const value = record(input);
  const result = {};
  for (const key of ENTITY_KEYS) {
    const change = value[key];
    if (Array.isArray(change)) result[key] = change.length;
    else if (change && typeof change === "object") result[key] = (Array.isArray(change.upsert) ? change.upsert.length : 0) + (Array.isArray(change.delete) ? change.delete.length : 0);
  }
  return result;
};

module.exports = { sanitizeEvent, safeCode, safeUuid, decodeRouteId, safeRoute, safeRelease, summarizeChanges, ENTITY_KEYS };
