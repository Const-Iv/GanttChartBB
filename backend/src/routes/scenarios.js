const { captureError } = require("../diagnostics/http");
const express = require("express");
const {
  listScenarios,
  getScenario,
  createScenarioWithRevision,
  updateScenarioWithRevision,
  updateScenarioSchedule,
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
  const includeSchedule = req.query.includeSchedule !== "0" && req.query.includeSchedule !== "false";
  const scenario = getScenario(req.params.id, projectId, { includeSchedule });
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
    const {
      name,
      lines,
      startDate,
      catalog,
      calculatedSchedule,
      planningConstraint,
      expectedProjectRevision,
    } = req.body;
    const { scenario, projectRevision } = createScenarioWithRevision(
      name,
      lines,
      startDate,
      catalog ?? null,
      projectId,
      calculatedSchedule,
      planningConstraint,
      expectedProjectRevision,
    );
    res.status(201).json({ scenario, projectRevision });
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to create scenario.";
    const status = message === "Project is archived." || error?.code === "PROJECT_REVISION_CONFLICT"
      ? 409
      : 400;
    res.status(status).json({ error: message, code: error?.code ?? "SCENARIO_CREATE_FAILED" });
  }
});

// PUT /api/scenarios/:id - update a scenario
router.put("/:id", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const { name, lines, startDate, catalog, calculatedSchedule, planningConstraint, expectedProjectRevision } = req.body;
    const { scenario, projectRevision } = updateScenarioWithRevision(
      req.params.id,
      name,
      lines,
      startDate,
      catalog ?? null,
      projectId,
      calculatedSchedule,
      planningConstraint,
      expectedProjectRevision,
    );
    res.json({ scenario, projectRevision });
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to update scenario.";
    const status = message === "Project is archived." || error?.code === "PROJECT_REVISION_CONFLICT" ? 409 : 400;
    res.status(status).json({ error: message, code: error?.code ?? "SCENARIO_UPDATE_FAILED" });
  }
});

// PUT /api/scenarios/:id/schedule - update only the calculated schedule
router.put("/:id/schedule", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const { calculatedSchedule } = req.body;
    const scenario = updateScenarioSchedule(req.params.id, calculatedSchedule, projectId);
    res.json({ scenario });
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to update scenario schedule.";
    const status = message === "Project is archived." ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

// DELETE /api/scenarios/:id - delete a scenario
router.delete("/:id", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const deleted = deleteScenario(req.params.id, projectId);
    if (!deleted) {
      res.status(404).json({ error: "Scenario not found." });
      return;
    }
    res.json({ success: true });
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to delete scenario.";
    const status = message === "Project is archived." ? 409 : 500;
    res.status(status).json({ error: message });
  }
});

// POST /api/scenarios/:id/clone - clone a scenario
router.post("/:id/clone", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const { name } = req.body;
    const scenario = cloneScenario(req.params.id, name, projectId);
    res.status(201).json({ scenario });
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to clone scenario.";
    const status = message === "Project is archived." ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

module.exports = router;
