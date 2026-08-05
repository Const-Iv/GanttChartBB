const express = require("express");
const {
  getSavedStateCatalog,
  saveNamedState,
  setSavedStatePinned,
  deleteSavedState,
  loadSavedState,
} = require("../db");

const router = express.Router();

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
