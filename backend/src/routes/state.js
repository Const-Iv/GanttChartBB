const express = require("express");
const crypto = require("crypto");
const {
  applyProjectChanges,
  exportProjectWorkspace,
  getResourceSafetyPreflight,
  getProjectStateMetadata,
  loadProjectState,
  loadProjectViewState,
  restoreProjectWorkspace,
  saveProjectState,
} = require("../db");

const router = express.Router();
const STATE_RESPONSE_CACHE_LIMIT = 20;
const stateResponseCache = new Map();
const PROJECT_WRITE_CONFLICT_CODES = new Set([
  "PROJECT_REVISION_CONFLICT",
  "VIEW_REVISION_CONFLICT",
  "IMPORT_NOT_LATEST",
  "IMPORT_ROLLBACK_UNAVAILABLE",
  "IMPORT_ROLLBACK_CONFLICT",
  "IMPORT_HISTORY_PROTECTED",
  "RESOURCE_DELETE_BLOCKED",
  "RESOURCE_MERGE_BLOCKED",
]);
const PROJECT_WRITE_INVALID_CODES = new Set([
  "IMPORT_OPERATION_INVALID",
  "IMPORT_ROLLBACK_CORRUPT",
  "IMPORT_ROLLBACK_TOO_LARGE",
  "RESOURCE_OPERATION_INVALID",
  "RESOURCE_RATE_DAY_CONFLICT",
  "RESOURCE_RATE_INVALID",
  "RESOURCE_RATE_TIMESTAMP_AMBIGUOUS",
]);

const getProjectWriteErrorStatus = (error) => {
  if (error?.message === "Project is archived." || PROJECT_WRITE_CONFLICT_CODES.has(error?.code)) {
    return 409;
  }
  return PROJECT_WRITE_INVALID_CODES.has(error?.code) ? 422 : 500;
};

const createStateEtag = (metadata) => {
  const version = metadata.exists
    ? `${metadata.projectRevision}:${metadata.viewRevision}`
    : "missing";
  const digest = crypto
    .createHash("sha256")
    .update(`${metadata.projectId}\0${metadata.principalKey}\0${version}`)
    .digest("base64url")
    .slice(0, 24);
  return `W/"project-state-${digest}"`;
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

router.get("/", (req, res) => {
  const projectId = req.query.projectId;
  const principal = req.auth?.username;
  const metadata = getProjectStateMetadata(projectId, principal);
  const etag = createStateEtag(metadata);
  const cacheKey = `${metadata.projectId}:${metadata.principalKey}:${metadata.projectRevision}:${metadata.viewRevision}:${etag}`;

  res.setHeader("ETag", etag);
  res.setHeader("Cache-Control", "private, no-cache");
  res.vary("Cookie");
  res.vary("Authorization");

  if (matchesIfNoneMatch(req.headers["if-none-match"], etag, metadata.exists)) {
    res.status(304).end();
    return;
  }

  const cachedBody = getCachedStateResponse(cacheKey);
  if (cachedBody) {
    sendStateJson(res, cachedBody);
    return;
  }

  const state = loadProjectState(projectId);
  const viewState = loadProjectViewState(projectId, principal);
  const body = JSON.stringify({
    state,
    viewState,
    revision: {
      projectRevision: metadata.projectRevision,
      viewRevision: metadata.viewRevision,
      updatedAt: metadata.updatedAt,
      viewUpdatedAt: metadata.viewUpdatedAt,
    },
  });
  setCachedStateResponse(cacheKey, body);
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
    const message = error?.message || "Failed to save state.";
    res.status(getProjectWriteErrorStatus(error)).json({
      error: message,
      code: error?.code || "WRITE_FAILED",
    });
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
    res.json(result);
  } catch (error) {
    const message = error?.message || "Failed to restore workspace.";
    const writeStatus = getProjectWriteErrorStatus(error);
    res.status(writeStatus === 500 ? 400 : writeStatus).json({
      error: message,
      code: error?.code || "RESTORE_FAILED",
    });
  }
});

module.exports = router;
