const express = require("express");
const {
  listScenarios,
  getScenario,
  createScenario,
  updateScenario,
  deleteScenario,
  cloneScenario,
} = require("../db");

const router = express.Router();

// GET /api/scenarios - list all scenarios
router.get("/", (req, res) => {
  const projectId = req.query.projectId;
  const items = listScenarios(projectId);
  res.json({ items });
});

// GET /api/scenarios/:id - get a single scenario
router.get("/:id", (req, res) => {
  const projectId = req.query.projectId;
  const scenario = getScenario(req.params.id, projectId);
  if (!scenario) {
    res.status(404).json({ error: "Scenario not found." });
    return;
  }
  res.json({ scenario });
});

// POST /api/scenarios - create a new scenario
router.post("/", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const { name, lines, startDate } = req.body;
    const scenario = createScenario(name, lines, startDate, projectId);
    res.status(201).json({ scenario });
  } catch (error) {
    res.status(400).json({ error: error.message || "Failed to create scenario." });
  }
});

// PUT /api/scenarios/:id - update a scenario
router.put("/:id", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const { name, lines, startDate } = req.body;
    const scenario = updateScenario(req.params.id, name, lines, startDate, projectId);
    res.json({ scenario });
  } catch (error) {
    res.status(400).json({ error: error.message || "Failed to update scenario." });
  }
});

// DELETE /api/scenarios/:id - delete a scenario
router.delete("/:id", (req, res) => {
  const projectId = req.query.projectId;
  const deleted = deleteScenario(req.params.id, projectId);
  if (!deleted) {
    res.status(404).json({ error: "Scenario not found." });
    return;
  }
  res.json({ success: true });
});

// POST /api/scenarios/:id/clone - clone a scenario
router.post("/:id/clone", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const { name } = req.body;
    const scenario = cloneScenario(req.params.id, name, projectId);
    res.status(201).json({ scenario });
  } catch (error) {
    res.status(400).json({ error: error.message || "Failed to clone scenario." });
  }
});

module.exports = router;
