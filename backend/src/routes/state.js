const { captureError, markTransactionCommitted } = require("../diagnostics/http");
const express = require("express");
const crypto = require("crypto");
const { projectVisibleSections } = require("../projectAccess");
const {
  applyProjectChanges,
  previewHoursImport,
  personalHoursDrafts,
  writePersonalHoursDraft,
  readManualMoveOutcome,
  closeManualMove,
  exportProjectWorkspace,
  getResourceSafetyPreflight,
  getProjectStateMetadata,
  loadProjectStateSections,
  loadProjectViewState,
  PROJECT_STATE_SECTION_NAMES,
  restoreProjectWorkspace,
  saveProjectState,
} = require("../db");

const router = express.Router();
const STATE_RESPONSE_CACHE_LIMIT = 20;
const stateResponseCache = new Map();
const STATE_SECTION_NAMES = new Set(PROJECT_STATE_SECTION_NAMES);
const PROJECT_WRITE_CONFLICT_CODES = new Set([
  "PROJECT_REVISION_CONFLICT",
  "VIEW_REVISION_CONFLICT",
  "IMPORT_NOT_LATEST",
  "IMPORT_REVIEW_CHANGED",
  "IMPORT_ROLLBACK_UNAVAILABLE",
  "IMPORT_ROLLBACK_CONFLICT",
  "IMPORT_HISTORY_PROTECTED",
  "RESOURCE_DELETE_BLOCKED",
  "RESOURCE_MERGE_BLOCKED",
]);
const PROJECT_WRITE_INVALID_CODES = new Set([
  "TASK_WORK_INVALID",
  "IMPORT_OPERATION_INVALID",
  "IMPORT_RECEIPT_INVALID",
  "IMPORT_ROLLBACK_CORRUPT",
  "IMPORT_ROLLBACK_TOO_LARGE",
  "RESOURCE_OPERATION_INVALID",
  "RESOURCE_RATE_DAY_CONFLICT",
  "RESOURCE_RATE_INVALID",
  "RESOURCE_RATE_TIMESTAMP_AMBIGUOUS",
]);

const getProjectWriteErrorStatus = (error) => {
  if (error?.code === "MANUAL_MOVE_FORBIDDEN") return 403;
  if (error?.code === "MANUAL_MOVE_INVALID") return 400;
  if (error?.code === "MANUAL_MOVE_CLOSED") return 409;
  if (error?.message === "Project is archived." || PROJECT_WRITE_CONFLICT_CODES.has(error?.code)) {
    return 409;
  }
  return PROJECT_WRITE_INVALID_CODES.has(error?.code) ? 422 : 500;
};

const createStateEtag = (metadata, representationKey = "full") => {
  const version = metadata.exists
    ? `${metadata.projectRevision}:${metadata.viewRevision}`
    : "missing";
  const digest = crypto
    .createHash("sha256")
    .update(`${metadata.projectId}\0${metadata.principalKey}\0${version}\0${representationKey}`)
    .digest("base64url")
    .slice(0, 24);
  return `W/"project-state-${digest}"`;
};

const normalizeStateSections = (rawValue) => {
  if (rawValue === undefined) return { sections: null, key: "full" };
  const values = (Array.isArray(rawValue) ? rawValue : [rawValue])
    .flatMap((value) => String(value).split(","))
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const invalid = values.filter((value) => !STATE_SECTION_NAMES.has(value));
  if (values.length === 0 || invalid.length > 0) {
    return { error: `Invalid state sections: ${invalid.join(", ") || "empty"}.` };
  }
  const sections = [...new Set(values)].sort();
  return { sections, key: sections.join(",") };
};

const normalizeEntityTag = (value) => String(value || "").trim().replace(/^W\//i, "");

const matchesIfNoneMatch = (headerValue, etag, hasCurrentRepresentation = true) => {
  if (!headerValue || !etag) return false;
  return String(headerValue)
    .split(",")
    .map((entry) => entry.trim())
    .some((entry) => {
      if (entry === "*") return hasCurrentRepresentation;
      return entry === etag || normalizeEntityTag(entry) === normalizeEntityTag(etag);
    });
};

const getCachedStateResponse = (cacheKey) => {
  const cached = stateResponseCache.get(cacheKey);
  if (!cached) return null;
  stateResponseCache.delete(cacheKey);
  stateResponseCache.set(cacheKey, cached);
  return cached;
};

const setCachedStateResponse = (cacheKey, body) => {
  if (stateResponseCache.has(cacheKey)) {
    stateResponseCache.delete(cacheKey);
  }
  stateResponseCache.set(cacheKey, body);
  while (stateResponseCache.size > STATE_RESPONSE_CACHE_LIMIT) {
    const oldestKey = stateResponseCache.keys().next().value;
    stateResponseCache.delete(oldestKey);
  }
};

const sendStateJson = (res, body) => {
  res.type("application/json");
  res.setHeader("Content-Length", Buffer.byteLength(body));
  res.end(body);
};

const formatServerTimingDuration = (value) =>
  Math.max(0, Number.isFinite(value) ? value : 0).toFixed(1);

const setStateServerTiming = (res, timing, totalStartedAt, cache = null) => {
  const entries = [
    `metadata;dur=${formatServerTimingDuration(timing.metadata)}`,
    `sqlite;dur=${formatServerTimingDuration(timing.sqlite)}`,
    `normalize;dur=${formatServerTimingDuration(timing.normalize)}`,
    `stringify;dur=${formatServerTimingDuration(timing.stringify)}`,
  ];
  if (cache) {
    entries.push(`cache;desc="${cache}";dur=${formatServerTimingDuration(timing.cache)}`);
  }
  Object.entries(timing.sections ?? {}).forEach(([section, duration]) => {
    entries.push(`${section};dur=${formatServerTimingDuration(duration)}`);
  });
  entries.push(`total;dur=${formatServerTimingDuration(performance.now() - totalStartedAt)}`);
  res.setHeader("Server-Timing", entries.join(", "));
};

router.get("/", (req, res) => {
  const totalStartedAt = performance.now();
  const timing = { metadata: 0, sqlite: 0, normalize: 0, stringify: 0, cache: 0, sections: {} };
  const projectId = req.query.projectId;
  const principal = req.auth?.username;
  const sectionRequest = normalizeStateSections(req.query.sections);
  if (sectionRequest.error) {
    res.status(400).json({ error: sectionRequest.error, code: "STATE_SECTIONS_INVALID" });
    return;
  }
  if (req.projectAccess?.kind !== "full" && req.projectGrant) {
    const requested = sectionRequest.sections ?? PROJECT_STATE_SECTION_NAMES;
    const loaded = loadProjectStateSections(req.projectGrant.projectId, requested);
    if (!loaded) { res.status(403).json({ error: "У вас нет доступа к этому проекту. Обратитесь к администратору.", code: "PROJECT_ACCESS_DENIED" }); return; }
    const sections = projectVisibleSections(loaded, req.projectGrant);
    const metadata = getProjectStateMetadata(req.projectGrant.projectId, req.auth?.username);
    const revision = { projectRevision: metadata.projectRevision, viewRevision: 0, updatedAt: metadata.updatedAt, viewUpdatedAt: null };
    res.setHeader("Cache-Control", "private, no-store");
    res.vary("Cookie");
    res.json(sectionRequest.sections ? { sections: Object.fromEntries(Object.entries(sections).map(([name, state]) => [name, { state, ...(name === "shell" ? { viewState: null } : {}) }])), revision }
      : { state: Object.assign({}, ...Object.values(sections)), viewState: null, revision });
    return;
  }
  const metadataStartedAt = performance.now();
  const metadata = getProjectStateMetadata(projectId, principal);
  timing.metadata = performance.now() - metadataStartedAt;
  const etag = createStateEtag(metadata, sectionRequest.key);
  const cacheKey = `${metadata.projectId}:${metadata.principalKey}:${metadata.projectRevision}:${metadata.viewRevision}:${sectionRequest.key}:${etag}`;

  res.setHeader("ETag", etag);
  res.setHeader("Cache-Control", "private, no-cache");
  res.vary("Cookie");
  res.vary("Authorization");

  if (matchesIfNoneMatch(req.headers["if-none-match"], etag, metadata.exists)) {
    setStateServerTiming(res, timing, totalStartedAt, "etag");
    res.status(304).end();
    return;
  }

  const cacheStartedAt = performance.now();
  const cachedBody = getCachedStateResponse(cacheKey);
  timing.cache = performance.now() - cacheStartedAt;
  if (cachedBody) {
    setStateServerTiming(res, timing, totalStartedAt, "hit");
    sendStateJson(res, cachedBody);
    return;
  }

  const requestedSections = sectionRequest.sections ?? PROJECT_STATE_SECTION_NAMES;
  const sections = loadProjectStateSections(projectId, requestedSections, { timing });
  const fullState = sectionRequest.sections === null && sections
    ? Object.assign({}, ...PROJECT_STATE_SECTION_NAMES.map((section) => sections[section]))
    : null;
  const shouldLoadViewState = sectionRequest.sections === null || sectionRequest.sections.includes("shell");
  const collapseSnapshot = fullState ?? (sections?.schedule
    ? {
        groups: sections.schedule.groups,
        tasksData: sections.schedule.tasksData,
      }
    : null);
  const viewState = shouldLoadViewState
    ? loadProjectViewState(projectId, principal, {
        timing,
        applyLegacyCollapseFallback: sectionRequest.sections === null,
        collapseSnapshot,
      })
    : null;
  const revision = {
    projectRevision: metadata.projectRevision,
    viewRevision: metadata.viewRevision,
    updatedAt: metadata.updatedAt,
    viewUpdatedAt: metadata.viewUpdatedAt,
  };
  const stringifyStartedAt = performance.now();
  const body = sectionRequest.sections
    ? JSON.stringify({
        sections: Object.fromEntries(
          sectionRequest.sections.map((sectionName) => [
            sectionName,
            {
              state: sections?.[sectionName] ?? null,
              ...(sectionName === "shell" ? { viewState } : {}),
            },
          ])
        ),
        revision,
      })
    : JSON.stringify({ state: fullState, viewState, revision });
  timing.stringify = performance.now() - stringifyStartedAt;
  setCachedStateResponse(cacheKey, body);
  setStateServerTiming(res, timing, totalStartedAt, "miss");
  sendStateJson(res, body);
});

router.get("/revision", (req, res) => {
  const metadata = getProjectStateMetadata(req.query.projectId, req.auth?.username);
  res.setHeader("Cache-Control", "private, no-cache");
  res.vary("Cookie");
  res.vary("Authorization");
  res.json({
    revision: {
      projectRevision: metadata.projectRevision,
      viewRevision: metadata.viewRevision,
      updatedAt: metadata.updatedAt,
      viewUpdatedAt: metadata.viewUpdatedAt,
    },
  });
});

router.get("/workspace", (req, res) => {
  const workspace = exportProjectWorkspace(
    req.query.projectId,
    {},
    req.auth?.username
  );
  if (!workspace) {
    res.status(404).json({
      error: "Project workspace not found.",
      code: "PROJECT_WORKSPACE_NOT_FOUND",
    });
    return;
  }
  res.setHeader("Cache-Control", "private, no-store");
  res.vary("Cookie");
  res.vary("Authorization");
  res.json(workspace);
});

router.get("/resource-safety/:resourceId", (req, res) => {
  const preflight = getResourceSafetyPreflight(
    req.query.projectId,
    req.params.resourceId,
    typeof req.query.targetResourceId === "string" ? req.query.targetResourceId : null
  );
  if (!preflight || preflight.code === "RESOURCE_NOT_FOUND") {
    res.status(404).json({ error: "Resource not found.", code: "RESOURCE_NOT_FOUND" });
    return;
  }
  if (preflight.code === "RESOURCE_OPERATION_INVALID") {
    res.status(422).json({ error: "Invalid resource operation.", code: preflight.code });
    return;
  }
  res.json(preflight);
});

router.put("/", (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== "object") {
      res.status(400).json({ error: "Invalid state payload." });
      return;
    }
    const projectId = req.query.projectId;
    const metadata = saveProjectState(payload, projectId, req.auth?.username);
    res.json({
      ok: true,
      applied: true,
      changeId: typeof payload.write?.changeId === "string" ? payload.write.changeId : "full-state",
      projectRevision: metadata.projectRevision,
      viewRevision: metadata.viewRevision,
    });
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to save state.";
    res.status(getProjectWriteErrorStatus(error)).json({
      error: message,
      code: error?.code || "WRITE_FAILED",
    });
  }
});

router.get("/manual-move/:id", (req, res) => {
  try {
    res.set("Cache-Control", "no-store").json({ outcome: readManualMoveOutcome(req.query.projectId, req.auth?.username, req.params.id) });
  } catch (error) {
    res.status(getProjectWriteErrorStatus(error)).json({error:error.message,code:error.code});
  }
});

router.post("/manual-move/:id/close", (req,res) => {
  try {
    res.set("Cache-Control", "no-store").json({outcome:closeManualMove(req.query.projectId, req.auth?.username, req.params.id)});
  } catch (error) {
    res.status(getProjectWriteErrorStatus(error)).json({error:error.message,code:error.code});
  }
});

const hoursDraft = action => async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const args = [req.query.projectId, req.auth?.username, req.params.key, action, req.body];
    const draft = action === "save" || action === "clear"
      ? await writePersonalHoursDraft(...args, () => res.destroyed)
      : personalHoursDrafts(...args);
    if (res.destroyed) return;
    if (!draft) return res.status(404).json({ error: "Черновик отсутствует." });
    res.json(draft);
  } catch (error) {
    captureError(error);
    if (error.code === "SQLITE_BUSY") {
      return res.status(503).json({ code: "SQLITE_BUSY", error: "База временно занята. Попробуйте ещё раз." });
    }
    if (error.code?.startsWith("SQLITE_")) {
      return res.status(500).json({ error: "Не удалось обработать личный черновик." });
    }
    res.status(400).json({ error: "Не удалось обработать личный черновик." });
  }
};
router.get("/hours-drafts", hoursDraft("list"));
router.get("/hours-drafts/:key", hoursDraft("get"));
router.put("/hours-drafts/:key", hoursDraft("save"));
router.delete("/hours-drafts/:key", hoursDraft("clear"));

router.post("/import-review", (req, res) => {
  try {
    res.set("Cache-Control", "no-store").json(previewHoursImport(req.body, req.query.projectId, req.auth?.username));
  } catch (error) {
    const status = getProjectWriteErrorStatus(error);
    res.status(status).json({ code: error.code || "IMPORT_PREVIEW_FAILED",
      error: status === 500 ? "Не удалось проверить импорт. Проект не изменён." : error.message });
  }
});

router.patch("/", (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== "object") {
      res.status(400).json({ error: "Invalid changes payload." });
      return;
    }
    const projectId = req.query.projectId;
    const acknowledgment = applyProjectChanges(payload, projectId, req.auth?.username);
    res.json(acknowledgment);
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to save changes.";
    res.status(getProjectWriteErrorStatus(error)).json({
      error: message,
      code: error?.code || "WRITE_FAILED",
    });
  }
});

router.post("/restore-workspace", (req, res) => {
  try {
    const payload = req.body?.payload;
    if (!payload || typeof payload !== "object") {
      res.status(400).json({ error: "Invalid workspace payload." });
      return;
    }
    const projectId = req.query.projectId;
    const result = restoreProjectWorkspace(payload, projectId, req.auth?.username);
    markTransactionCommitted();
    res.json(result);
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to restore workspace.";
    const writeStatus = getProjectWriteErrorStatus(error);
    res.status(writeStatus === 500 ? 400 : writeStatus).json({
      error: message,
      code: error?.code || "RESTORE_FAILED",
    });
  }
});

module.exports = router;
