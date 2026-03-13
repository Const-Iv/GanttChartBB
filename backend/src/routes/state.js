const express = require("express");
const {
  applyProjectChanges,
  loadProjectState,
  loadProjectViewState,
  restoreProjectWorkspace,
  saveProjectState,
} = require("../db");

const router = express.Router();

router.get("/", (req, res) => {
  const projectId = req.query.projectId;
  const state = loadProjectState(projectId);
  const viewState = loadProjectViewState(projectId);
  res.json({ state, viewState });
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

router.post("/restore-workspace", (req, res) => {
  try {
    const payload = req.body?.payload;
    if (!payload || typeof payload !== "object") {
      res.status(400).json({ error: "Invalid workspace payload." });
      return;
    }
    const projectId = req.query.projectId;
    const workspace = restoreProjectWorkspace(payload, projectId);
    res.json({ ok: true, workspace });
  } catch (error) {
    const message = error?.message || "Failed to restore workspace.";
    const status = message === "Project is archived." ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

module.exports = router;
