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
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'snapshots.js:19',message:'save_snapshot_request',data:{projectId,hasName:!!name,hasState:!!state},timestamp:Date.now(),sessionId:'debug-session',runId:'save-issue',hypothesisId:'H3'})}).catch(()=>{});
    // #endregion agent log
    const item = saveNamedState(name, state, projectId);
    res.json({ item });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to save state." });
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
