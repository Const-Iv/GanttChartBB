const express = require("express");
const {
  listPlanBaselines,
  createPlanBaseline,
  loadPlanBaseline,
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
    const { name, state } = req.body || {};
    if (!name || !state) {
      res.status(400).json({ error: "Missing name or state payload." });
      return;
    }
    const projectId = req.query.projectId;
    const item = createPlanBaseline(name, state, projectId);
    res.status(201).json({ item });
  } catch (error) {
    res.status(400).json({ error: error.message || "Failed to create plan baseline." });
  }
});

// GET /api/plans/:id - load a plan baseline snapshot
router.get("/:id", (req, res) => {
  const projectId = req.query.projectId;
  const state = loadPlanBaseline(req.params.id, projectId);
  if (!state) {
    res.status(404).json({ error: "Plan baseline not found." });
    return;
  }
  res.json({ state });
});

// DELETE /api/plans/:id - delete a plan baseline
router.delete("/:id", (req, res) => {
  const projectId = req.query.projectId;
  const ok = deletePlanBaseline(req.params.id, projectId);
  if (!ok) {
    res.status(404).json({ error: "Plan baseline not found." });
    return;
  }
  res.json({ success: true });
});

module.exports = router;

