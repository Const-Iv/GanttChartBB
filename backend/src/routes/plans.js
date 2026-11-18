const { captureError } = require("../diagnostics/http");
const express = require("express");
const {
  listPlanBaselines,
  createPlanBaseline,
  loadPlanBaselineRecord,
  deletePlanBaseline,
} = require("../db");

const router = express.Router();

// GET /api/plans - list all plan baselines
router.get("/", (req, res) => {
  const projectId = req.query.projectId;
  const items = listPlanBaselines(projectId);
  res.json({ items });
});

// POST /api/plans - create a new plan baseline
router.post("/", (req, res) => {
  try {
    const { name, state, metadata } = req.body || {};
    if (!name || !state) {
      res.status(400).json({ error: "Missing name or state payload." });
      return;
    }
    const projectId = req.query.projectId;
    const item = createPlanBaseline(name, state, projectId, metadata);
    res.status(201).json({ item });
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to create plan baseline.";
    const status = message === "Project is archived." ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

// GET /api/plans/:id - load a plan baseline snapshot
router.get("/:id", (req, res) => {
  const projectId = req.query.projectId;
  const record = loadPlanBaselineRecord(req.params.id, projectId);
  if (!record) {
    res.status(404).json({ error: "Plan baseline not found." });
    return;
  }
  res.json({ state: record.state, metadata: record.metadata });
});

// DELETE /api/plans/:id - delete a plan baseline
router.delete("/:id", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const ok = deletePlanBaseline(req.params.id, projectId);
    if (!ok) {
      res.status(404).json({ error: "Plan baseline not found." });
      return;
    }
    res.json({ success: true });
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to delete plan baseline.";
    const status = message === "Project is archived." || message === "Plan baseline v2 is immutable." ? 409 : 500;
    res.status(status).json({ error: message });
  }
});

module.exports = router;
