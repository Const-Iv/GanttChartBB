const express = require("express");
const {
  getSavedStateCatalog,
  saveNamedState,
  setSavedStatePinned,
  deleteSavedState,
  loadSavedState,
  loadSavedStatePayloadText,
  inspectSavedStatePayload,
  saveProjectState,
  getProjectStateMetadata,
} = require("../db");

const router = express.Router();
const SAVED_WORKSPACE_COMPRESSION_PROFILE = "saved-workspace-fast";

const normalizeDownloadBaseName = (name, id) => {
  const fallback = `saved-state-${String(id || "snapshot").replace(/[^a-zA-Z0-9._-]+/g, "-")}`;
  const normalized = String(name || fallback)
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.json$/i, "")
    .slice(0, 120);
  return normalized || fallback;
};

const encodeRfc5987Value = (value) => encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
  `%${character.charCodeAt(0).toString(16).toUpperCase()}`
);

const buildDownloadContentDisposition = (name, id) => {
  const baseName = normalizeDownloadBaseName(name, id);
  const fallbackId = String(id || "snapshot").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 80) || "snapshot";
  const fallbackName = `saved-state-${fallbackId}.json`;
  return `attachment; filename="${fallbackName}"; filename*=UTF-8''${encodeRfc5987Value(`${baseName}.json`)}`;
};

const sendRawSavedWorkspace = (res, savedState, { download = false } = {}) => {
  res.locals.responseCompressionProfile = SAVED_WORKSPACE_COMPRESSION_PROFILE;
  res.type("application/json");
  res.setHeader("Cache-Control", "private, no-store");
  res.vary("Cookie");
  res.vary("Authorization");
  if (download) {
    res.setHeader(
      "Content-Disposition",
      buildDownloadContentDisposition(savedState.name, savedState.id)
    );
  }
  res.setHeader("Content-Length", Buffer.byteLength(savedState.payloadText));
  res.end(savedState.payloadText);
};

const sendSavedStateError = (res, error, fallbackMessage) => {
  const message = error?.message || fallbackMessage;
  const code = error?.code || "SAVED_STATE_WRITE_FAILED";
  const notFound = code === "SAVED_STATE_NOT_FOUND" || code === "SAVED_STATE_PROJECT_NOT_FOUND";
  const invalid = code === "SAVED_STATE_INVALID_PIN_REQUEST";
  const conflict =
    code === "SAVED_STATE_PIN_LIMIT" ||
    code === "SAVED_STATE_UNPIN_REQUIRES_DELETE" ||
    code === "SAVED_STATE_RETENTION_CONFLICT" ||
    code === "SAVED_STATE_RETENTION_INVARIANT" ||
    code === "PROJECT_REVISION_CONFLICT" ||
    message === "Project is archived.";
  const status = notFound ? 404 : invalid ? 400 : conflict ? 409 : 500;
  res.status(status).json({ error: message, code, details: error?.details || null });
};

router.get("/", (req, res) => {
  const projectId = req.query.projectId;
  const catalog = getSavedStateCatalog(projectId);
  res.json(catalog);
});

router.post("/", (req, res) => {
  try {
    const { name, state, viewState } = req.body || {};
    if (!name) {
      res.status(400).json({ error: "Missing name or state payload." });
      return;
    }
    const projectId = req.query.projectId;
    const hasLegacyPayload =
      state !== undefined || Object.prototype.hasOwnProperty.call(req.body || {}, "viewState");
    const result = saveNamedState(
      name,
      hasLegacyPayload
        ? { state, viewState: viewState ?? null }
        : undefined,
      projectId,
      req.auth?.username
    );
    const { replacedItem, policy, ...item } = result;
    res.status(201).json({ item, replacedItem, policy });
  } catch (error) {
    sendSavedStateError(res, error, "Failed to save state.");
  }
});

router.post("/capture", (req, res) => {
  const { name, state, viewState, write } = req.body || {};
  if (
    !name ||
    !state ||
    typeof state !== "object" ||
    typeof write?.changeId !== "string" ||
    !Number.isInteger(write?.baseProjectRevision) ||
    write.baseProjectRevision < 0
  ) {
    res.status(400).json({
      error: "Missing saved-state capture payload.",
      code: "SAVED_STATE_CAPTURE_INVALID",
    });
    return;
  }
  const projectId = req.query.projectId;
  const principal = req.auth?.username;
  let acknowledgment = null;
  try {
    const metadata = saveProjectState({ state, viewState: viewState ?? null, write }, projectId, principal);
    acknowledgment = {
      ok: true,
      applied: true,
      changeId: write.changeId,
      projectRevision: metadata.projectRevision,
      viewRevision: metadata.viewRevision,
    };
    const result = saveNamedState(name, { state, viewState: viewState ?? null }, projectId, principal);
    const finalMetadata = getProjectStateMetadata(projectId, principal);
    acknowledgment.projectRevision = finalMetadata.projectRevision;
    acknowledgment.viewRevision = finalMetadata.viewRevision;
    const { replacedItem, policy, ...item } = result;
    res.status(201).json({ acknowledgment, item, replacedItem, policy });
  } catch (error) {
    if (acknowledgment) {
      const partialError = new Error(error?.message || "Failed to capture named state.");
      partialError.code = "SAVED_STATE_CAPTURE_PARTIAL";
      partialError.details = {
        causeCode: error?.code || "SAVED_STATE_WRITE_FAILED",
        acknowledgment,
      };
      sendSavedStateError(res, partialError, "Failed to capture named state.");
      return;
    }
    sendSavedStateError(res, error, "Failed to save current project state.");
  }
});

router.patch("/:id/pin", (req, res) => {
  try {
    const {
      pinned,
      replaceOldestPinned = false,
      expectedOldestPinnedId = null,
      deleteOldestOrdinary = false,
      expectedDeleteId = null,
    } = req.body || {};
    const result = setSavedStatePinned(req.params.id, pinned, req.query.projectId, {
      replaceOldestPinned: replaceOldestPinned === true,
      expectedOldestPinnedId,
      deleteOldestOrdinary: deleteOldestOrdinary === true,
      expectedDeleteId,
    });
    res.json(result);
  } catch (error) {
    if (
      error?.code === "SAVED_STATE_PIN_LIMIT" ||
      error?.code === "SAVED_STATE_UNPIN_REQUIRES_DELETE"
    ) {
      res.json({
        boundary: {
          code: error.code,
          message: error.message,
          details: error.details || null,
        },
      });
      return;
    }
    sendSavedStateError(res, error, "Failed to update saved state pin.");
  }
});

router.delete("/:id", (req, res) => {
  try {
    const result = deleteSavedState(req.params.id, req.query.projectId);
    res.json(result);
  } catch (error) {
    sendSavedStateError(res, error, "Failed to delete saved state.");
  }
});

router.get("/:id/workspace", (req, res) => {
  try {
    const savedState = loadSavedStatePayloadText(req.params.id, req.query.projectId);
    if (!savedState) {
      res.status(404).json({ error: "Saved state not found.", code: "SAVED_STATE_NOT_FOUND" });
      return;
    }
    sendRawSavedWorkspace(res, savedState);
  } catch (error) {
    sendSavedStateError(res, error, "Failed to load saved state.");
  }
});

router.head("/:id/download", (req, res) => {
  try {
    const savedState = inspectSavedStatePayload(req.params.id, req.query.projectId);
    if (!savedState) {
      res.status(404).end();
      return;
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.vary("Cookie");
    res.vary("Authorization");
    res.setHeader(
      "Content-Disposition",
      buildDownloadContentDisposition(savedState.name, savedState.id)
    );
    res.status(204).end();
  } catch (error) {
    const code = error?.code || "SAVED_STATE_WRITE_FAILED";
    res.setHeader("X-Saved-State-Error-Code", code);
    res.status(code === "SAVED_STATE_NOT_FOUND" ? 404 : 500).end();
  }
});

router.get("/:id/download", (req, res) => {
  try {
    const savedState = loadSavedStatePayloadText(req.params.id, req.query.projectId);
    if (!savedState) {
      res.status(404).json({ error: "Saved state not found.", code: "SAVED_STATE_NOT_FOUND" });
      return;
    }
    sendRawSavedWorkspace(res, savedState, { download: true });
  } catch (error) {
    sendSavedStateError(res, error, "Failed to download saved state.");
  }
});

router.get("/:id", (req, res) => {
  const projectId = req.query.projectId;
  const payload = loadSavedState(req.params.id, projectId);
  if (!payload) {
    res.status(404).json({ error: "Saved state not found." });
    return;
  }
  res.json({ payload, state: payload });
});

module.exports = router;
