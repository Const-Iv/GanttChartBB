const express = require("express");
const { listSavedStates, saveNamedState, loadSavedState } = require("../db");

const router = express.Router();

router.get("/", (_req, res) => {
  const items = listSavedStates();
  res.json({ items });
});

router.post("/", (req, res) => {
  try {
    const { name, state } = req.body || {};
    if (!name || !state) {
      res.status(400).json({ error: "Missing name or state payload." });
      return;
    }
    const item = saveNamedState(name, state);
    res.json({ item });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to save state." });
  }
});

router.get("/:id", (req, res) => {
  const state = loadSavedState(req.params.id);
  if (!state) {
    res.status(404).json({ error: "Saved state not found." });
    return;
  }
  res.json({ state });
});

module.exports = router;
