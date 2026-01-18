const express = require("express");
const { loadProjectState, saveProjectState } = require("../db");

const router = express.Router();

router.get("/", (req, res) => {
  const state = loadProjectState();
  res.json({ state });
});

router.put("/", (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== "object") {
      res.status(400).json({ error: "Invalid state payload." });
      return;
    }
    saveProjectState(payload);
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to save state." });
  }
});

module.exports = router;
