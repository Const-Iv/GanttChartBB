const express = require("express");
const { applyProjectChanges, loadProjectState, saveProjectState } = require("../db");

const router = express.Router();

router.get("/", (req, res) => {
  const projectId = req.query.projectId;
  const state = loadProjectState(projectId);
  res.json({ state });
});

router.put("/", (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== "object") {
      res.status(400).json({ error: "Invalid state payload." });
      return;
    }
    const projectId = req.query.projectId;
    saveProjectState(payload, projectId);
    res.json({ ok: true });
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
    applyProjectChanges(payload, projectId);
    res.json({ ok: true });
  } catch (error) {
    const message = error?.message || "Failed to save changes.";
    const status = message === "Project is archived." ? 409 : 500;
    res.status(status).json({ error: message });
  }
});

module.exports = router;
