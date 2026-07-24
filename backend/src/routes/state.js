const express = require("express");
const crypto = require("crypto");
const {
  applyProjectChanges,
  getProjectStateMetadata,
  loadProjectState,
  loadProjectViewState,
  restoreProjectWorkspace,
  saveProjectState,
} = require("../db");

const router = express.Router();
const STATE_RESPONSE_CACHE_LIMIT = 20;
const stateResponseCache = new Map();

const createStateEtag = (metadata) => {
  const version = metadata.exists
    ? `${metadata.projectRevision}:${metadata.viewRevision}`
    : "missing";
  const digest = crypto
    .createHash("sha256")
    .update(`${metadata.projectId}\0${version}`)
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
  const metadata = getProjectStateMetadata(projectId);
  const etag = createStateEtag(metadata);
  const cacheKey = `${metadata.projectId}:${metadata.projectRevision}:${metadata.viewRevision}:${etag}`;

  res.setHeader("ETag", etag);
  res.setHeader("Cache-Control", "private, no-cache");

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
  const viewState = loadProjectViewState(projectId);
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

router.put("/", (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== "object") {
      res.status(400).json({ error: "Invalid state payload." });
      return;
    }
    const projectId = req.query.projectId;
    const metadata = saveProjectState(payload, projectId);
    res.json({
      ok: true,
      applied: true,
      changeId: typeof payload.write?.changeId === "string" ? payload.write.changeId : "full-state",
      projectRevision: metadata.projectRevision,
      viewRevision: metadata.viewRevision,
    });
  } catch (error) {
    const message = error?.message || "Failed to save state.";
    const status = message === "Project is archived." ? 409 : 500;
    res.status(status).json({ error: message });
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
    const acknowledgment = applyProjectChanges(payload, projectId);
    res.json(acknowledgment);
  } catch (error) {
    const message = error?.message || "Failed to save changes.";
    const status =
      message === "Project is archived." ||
      error?.code === "PROJECT_REVISION_CONFLICT" ||
      error?.code === "VIEW_REVISION_CONFLICT"
        ? 409
        : 500;
    res.status(status).json({ error: message, code: error?.code || "WRITE_FAILED" });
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
    restoreProjectWorkspace(payload, projectId);
    res.json({ ok: true });
  } catch (error) {
    const message = error?.message || "Failed to restore workspace.";
    const status = message === "Project is archived." ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

module.exports = router;
