const express = require("express");
const { listSavedStates, saveNamedState, loadSavedState } = require("../db");

const router = express.Router();

router.get("/", (req, res) => {
  const projectId = req.query.projectId;
  const items = listSavedStates(projectId);
  res.json({ items });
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
    const item = saveNamedState(
      name,
      hasLegacyPayload
        ? { state, viewState: viewState ?? null }
        : undefined,
      projectId
    );
    res.status(201).json({ item });
  } catch (error) {
    const message = error?.message || "Failed to save state.";
    const status = message === "Project is archived." ? 409 : 500;
    res.status(status).json({ error: message });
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
