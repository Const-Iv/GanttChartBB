"use strict";

// This allowlist is shared by the browser and server. Never serialize arbitrary errors or payloads.
const { actions } = require("./actions");
const EVENTS = new Set([
  "client.action", "diagnostics.count", "runtime.stopped", "request.started", "request.finished", "request.error", "request.aborted",
  "client.request", "client.error", "client.gap", "workspace.edit",
  "autosave.started", "autosave.finished", "autosave.error", "history.finished",
  "import.started", "import.finished", "import.error", "planning.started",
  "planning.finished", "planning.error", "diagnostics.status", "runtime.started",
]);
const OUTCOMES = new Set(["started", "success", "rejected", "error", "unknown", "noop", "replayed", "partial", "skipped", "cancelled"]);
const CODES = new Set([
  "ACTUAL_DAILY_REQUIRED", "ACTUAL_FACT_INVALID", "IMPORT_REVIEW_CHANGED", "INVALID_PROJECT_REVISION",
  "MANUAL_PM_PLAN_BLOCKED", "MANUAL_PM_PLAN_IDEMPOTENCY_CONFLICT", "MANUAL_PM_PLAN_INTERNAL_ERROR",
  "MANUAL_PM_PLAN_INVALID_IDEMPOTENCY_KEY", "MANUAL_PM_PLAN_INVALID_REVISION", "MANUAL_PM_PLAN_STALE_REVIEW",
  "MANUAL_PM_PLAN_STALE_SOURCE", "OPTIMIZATION_INVALID", "PERIOD_REPLAN_FAILED", "PERIOD_REPLAN_NOT_FOUND",
  "PERIOD_REPLAN_OPERATION_UNVERIFIED", "PERIOD_REPLAN_ROLLBACK_NOT_LATEST", "PERIOD_REPLAN_ROLLBACK_REQUEST_REQUIRED",
  "PERIOD_REPLAN_ROLLBACK_SNAPSHOT_INVALID", "PERIOD_REPLAN_ROLLBACK_STALE", "PERIOD_REPLAN_ROLLBACK_UNAVAILABLE",
  "PERIOD_REPLAN_ROLLBACK_UNVERIFIED", "PERIOD_REPLAN_ROLLBACK_VERSION_MISSING", "SAVED_STATE_CAPTURE_DEPRECATED",
  "SAVED_STATE_CAPTURE_INVALID", "SAVED_STATE_CLIENT_PAYLOAD_UNSUPPORTED", "SAVED_STATE_IDEMPOTENCY_CONFLICT",
  "SAVED_STATE_INVALID_PIN_REQUEST", "SAVED_STATE_NOT_FOUND", "SAVED_STATE_PIN_LIMIT", "SAVED_STATE_PROJECT_ARCHIVED",
  "SAVED_STATE_PROJECT_NOT_FOUND", "SAVED_STATE_RETENTION_CONFLICT", "SAVED_STATE_RETENTION_INVARIANT",
  "SAVED_STATE_UNPIN_REQUIRES_DELETE", "SAVED_STATE_WRITE_FAILED", "SCENARIO_CREATE_FAILED", "SCENARIO_TRANSFER_FAILED",
  "SCENARIO_TRANSFER_INVALID", "SCENARIO_UPDATE_FAILED", "MOVE_BLOCKED", "READBACK_REVISION_CHANGED", "IMPORT_RECEIPT_READBACK_MISMATCH", "PERIOD_REPLAN_READBACK_MISMATCH", "ACTUAL_FACT_DERIVATION_MISMATCH",
  "PERIOD_REPLAN_CERTIFICATE_MISMATCH", "IMPORT_PREVIEW_FAILED", "REQUEST_TIMEOUT", "REQUEST_ABORTED", "CLIENT_REJECTION",
  "CLIENT_RESOURCE_ERROR", "SINK_RECOVERED", "RETENTION", "NETWORK_OFFLINE", "PROJECT_CONFLICT", "INVALID_RESPONSE",
  "SAVE_PENDING", "STATE_SECTIONS_INVALID", "PROJECT_WORKSPACE_NOT_FOUND", "MANUAL_MOVE_FORBIDDEN", "MANUAL_MOVE_INVALID", "RESOURCE_NOT_FOUND",
  "PERIOD_REPLAN_STALE", "PERIOD_REPLAN_INVALID_CANDIDATE", "PERIOD_REPLAN_IDEMPOTENCY_CONFLICT",
  "PERIOD_REPLAN_ROLLBACK_CONFLICT", "PERIOD_REPLAN_OPERATION_INVALID", "PROJECT_WRITE_CONFLICT", "MANUAL_MOVE_CLOSED",
  "SAVED_STATE_PAYLOAD_INVALID", "RESOURCE_PREFLIGHT_FAILED", "FILE_CHANGED", "TOTALS_MISMATCH", "EXTERNAL_ACCESS_DENIED",
  "EXTERNAL_DATA_CHANGED", "SHELL_LOAD_FAILED", "SECTION_LOAD_FAILED", "BACKGROUND_LOAD_FAILED", "REVISION_CHANGED",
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
const ENTITY_KEYS = ["administrativeWorkloadNorms", "administrativeWorkloadFacts", "importHistory",
  "weeklyProfile", "weeklyReportHistory", "weeklyReportLineConfig", "budgetReserve", "tasks", "tasksData", "groups", "resources", "assignments", "roles", "taskTypes", "workNorms",
  "resourceRates", "resourceLoads", "resourcePayments", "serviceExpenses", "resourceCalendars", "reportingPeriods",
  "epicTemplates", "name", "startDate", "planningPolicy", "viewState"];
const NUMBER_KEYS = ["duplicateCount", "excludedCount", "blockedCount", "removedCount", "added", "removed", "updated", "omitted", "affected", "conflicts", "sequence", "status", "durationMs", "attempt", "baseProjectRevision", "baseViewRevision",
  "projectRevision", "viewRevision", "appliedCount", "skippedCount", "dropped", "queued", "repeatCount", "readCount"];
const ID_KEYS = ["requestId", "operationId", "sessionId"];
const HASH_KEYS = ["projectKey", "changeKey", "actorKey"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROUTE_PARTS = new Set(["api", "gant", "state", "revision", "workspace", "restore-workspace", "resource-preflight",
  "projects", "saves", "scenarios", "plans", "period-plans", "period-replans", "planning-optimization-runs", "pm-plans",
  "cross-workload", "workspace-import", "time-doctor", "auth", "login", "logout", "session", "system", "storage-warning",
  "health", "apply", "preflight", "rollback", "rollback-availability", "result", "workspace", "time-tracker", "resource-safety", "manual-move", "close", "hours-drafts", "import-review", "schedule",
  "manual-preview", "manual-approve", "draft", "approve", "correct", "generate", "snapshot", "scenario-transfer",
  "preview-comparison", "download", "pin", "capture",
  "clone", "calculation", "breakdown", "kpi", "connection", "catalog", "report", "claim", "release", "publish", "checkpoint"]);

const DECISIONS = new Set(["append", "sum", "replace", "exclude", "include", "match-task", "match-person",
  "task-type", "create-task", "mark-done", "none", "reopen", "keep-done", "update-rate", "skip-payment",
  "update-role", "ignore-role", "delete", "save", "reset"]);
const FIELDS = new Set([...ENTITY_KEYS,
  "dependencyAdded", "dependencyRemoved", "dependencyType", "dependencyLag",
  "segmentAdded", "segmentRemoved", "segmentStart", "segmentDuration", "segmentHours", "segmentUnits", "segmentStatus",
  "exceptionAdded", "exceptionRemoved", "exceptionStart", "exceptionEnd", "exceptionType",
  "templateTaskAdded", "templateTaskRemoved", "templateTaskTitle", "templateTaskType",
  "color", "order", "level", "groupId", "parentId", "isParent", "isMilestone", "taskTypeId", "workUnits",
  "work", "workPlan", "dependencies", "status", "progress", "segments", "duration", "actualStart",
  "actualFinish", "breakDates", "manualWorkingDates", "manualStartDay", "constraintDate", "constraintType",
  "constraintMetadata", "remainingHours", "remainingUnits", "assignedResources", "plannedDailyHours",
  "actualHours", "units", "resourceId", "taskId", "roleId", "effectiveDate", "hours", "rate", "exceptions",
  "weeklySchedule", "isCollapsed", "sortOrder", "activeTab", "dictTab", "taskFilters", "ganttGroupFilterIds",
  "ganttResourceFilterIds", "ganttIncludeUnassigned", "taskViewShowCompleted", "collapsedGroupIds",
  "collapsedTopLevelEpicIds", "timelineSortMode", "ganttPresentationMode", "ganttTimelineScale",
  "ganttTaskNameWidth", "showHeatmap", "showCriticalPathVisuals", "showDependencyArrows",
  "inactiveHeatmapExpanded", "expandedTaskSegments", "expandedResourceId", "teamIntervalStart",
  "teamIntervalEnd", "selectedPlanBaselineId", "analyticsRoleIds", "analyticsResourceIds",
  "analyticsIntervalStart", "analyticsIntervalEnd", "tableSorts", "tableFilters", "planFactPeriodKind",
  "planFactDimension", "planFactMetric", "planFactPeriodSort", "bottleneckMode", "bottleneckPastPeriodKind",
  "bottleneckPastPeriodId", "periodReportKind", "periodReportDay", "periodReportPeriodId",
  "selectedScenarioIds", "comparisonBaselineScenarioId", "comparisonTopMetric", "comparisonExpandedRoleRows",
  "preferredRoleIds", "defaultUnits", "unitLabel", "unitName", "unitCount", "minutesPerUnit", "firstName",
  "lastName", "nickname", "aliases", "telegramTag", "maxUnits", "hourlyRate", "isActive", "capacityPercent",
  "fixedWeeklyHours", "dailyHoursPerWorkingDay", "weeklyCategoryHours", "otherWeeklyHours", "mode", "date",
  "category", "amount", "note", "kind", "actualDaily", "actualProvenance", "workingDays", "workingHoursPerDay",
  "endDate", "title", "description", "planningHistory", "analyticsIntervalIsDefault",
  "ganttGroupFilterImplicitAll", "ganttResourceFilterImplicitAll"
]);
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
  for (const key of ["time", "receivedAt", "lastTime", "startedAt"]) {
    if (typeof value[key] === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value[key]) && Number.isFinite(Date.parse(value[key]))) result[key] = value[key];
  }
  if (["time-doctor", "time-tracker", "payment-csv"].includes(value.importKind)) result.importKind = value.importKind;
  if (actions.has(value.action)) result.action = value.action;
  if (DECISIONS.has(value.decision)) result.decision = value.decision;
  if (value.detailsLimited === true) result.detailsLimited = true;
  if (ENTITY_KEYS.includes(value.entity)) result.entity = value.entity;
  if (Array.isArray(value.fields)) result.fields = value.fields.slice(0, 16).filter(field => FIELDS.has(field));
  if (Array.isArray(value.objects)) result.objects = value.objects.slice(0, 6).filter(key => typeof key === "string" && /^[a-f0-9]{32}$/.test(key));
  if (Number.isInteger(value.shiftDays) && Math.abs(value.shiftDays) <= 36500) result.shiftDays = value.shiftDays;
  for (const key of ["beforeStatus", "afterStatus"]) if (["todo", "in-progress", "done"].includes(value[key])) result[key] = value[key];
  for (const key of ID_KEYS) if (safeUuid(value[key])) result[key] = value[key];
  for (const key of HASH_KEYS) if (typeof value[key] === "string" && /^[a-f0-9]{64}$/.test(value[key])) result[key] = value[key];
  for (const key of NUMBER_KEYS) if (Number.isFinite(value[key]) && value[key] >= 0) result[key] = Math.min(1e12, Math.round(value[key] * 100) / 100);
  for (const key of ["clientRelease", "serverRelease"]) if (value[key] !== undefined) result[key] = safeRelease(value[key]);
  for (const key of ["method", "transportMethod"]) if (["GET", "HEAD", "OPTIONS", "POST", "PATCH", "PUT", "DELETE"].includes(value[key])) result[key] = value[key];
  if (value.route !== undefined) result.route = safeRoute(value.route);
  if (value.code !== undefined) result.code = safeCode(value.code);
  if (result.source === "server" && ["moveOutcome", "moveClose"].includes(result.action)
    && ["saved", "closed", "unknown", "rejected"].includes(value.verification)) result.verification = value.verification;
  if (typeof value.applied === "boolean") result.applied = value.applied;
  if (["http_response", "write_ack", "transaction"].includes(value.confirmation)) result.confirmation = value.confirmation;
  if (["undo", "redo"].includes(value.direction)) result.direction = value.direction;
  if (["preflight", "apply", "restore", "parse", "calculate", "readback", "request", "authorize", "transaction", "external"].includes(value.phase)) result.phase = value.phase;
  if (["gantt", "tasks", "timeline", "team", "dict", "services", "catalog", "budget", "analytics", "scenarios", "planning"].includes(value.scope)) result.scope = value.scope;
  if (Array.isArray(value.actionIds)) result.actionIds = value.actionIds.slice(0, 12).filter(id => safeUuid(id));
  const counts = record(value.counts);
  const safeCounts = {};
  for (const key of ENTITY_KEYS) if (Number.isInteger(counts[key]) && counts[key] >= 0) safeCounts[key] = Math.min(1e7, counts[key]);
  if (Object.keys(safeCounts).length) result.counts = safeCounts;
  // Positions only, never exception text, function arguments, absolute paths or source snippets.
  if (Array.isArray(value.positions)) result.positions = value.positions.slice(0, 6).filter(position => typeof position === "string"
    && /^(?:db|index|auth|projectAccess|periodPlans|periodReplans|planningOptimizationRuns|timeDoctorConnectionService|timeDoctorApi|timeTrackerApi|timeTracker|timeDoctor|timeTrackerConnectionService|periodReplans|state|snapshots|pmPlans|projects|state|snapshots|scenarios|plans|workspaceImport|pmPlans|crossWorkload|resourceRateNormalization)\.js:\d{1,6}:\d{1,6}$/.test(position));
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
