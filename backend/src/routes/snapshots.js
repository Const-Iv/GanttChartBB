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
    const { name, state } = req.body || {};
    if (!name || !state) {
      res.status(400).json({ error: "Missing name or state payload." });
      return;
    }
    const projectId = req.query.projectId;
    const item = saveNamedState(name, state, projectId);
    res.json({ item });
  } catch (error) {
    const message = error?.message || "Failed to save state.";
    const status = message === "Project is archived." ? 409 : 500;
    res.status(status).json({ error: message });
  }
});

router.get("/:id", (req, res) => {
  const projectId = req.query.projectId;
  const state = loadSavedState(req.params.id, projectId);
  if (!state) {
    res.status(404).json({ error: "Saved state not found." });
    return;
  }
  res.json({ state });
});

module.exports = router;
