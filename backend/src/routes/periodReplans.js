const express = require("express");
const {
  listPeriodReplans,
  applyPeriodReplan,
  rollbackPeriodReplan,
} = require("../db");

const router = express.Router();

router.get("/", (req, res) => {
  try {
    const projectId = req.query.projectId;
    res.json({ items: listPeriodReplans(projectId) });
  } catch (error) {
    const message = error?.message || "Failed to list period replans.";
    res.status(500).json({ error: message });
  }
});

router.post("/apply", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const item = applyPeriodReplan(req.body, projectId);
    res.status(201).json({ item });
  } catch (error) {
    const message = error?.message || "Failed to apply period replan.";
    const status = message === "Project is archived." ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

router.post("/:id/rollback", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const item = rollbackPeriodReplan(req.params.id, projectId);
    res.json({ item });
  } catch (error) {
    const message = error?.message || "Failed to rollback period replan.";
    const status =
      message === "Project is archived." ||
      message === "Only latest active period replan can be rolled back."
        ? 409
        : 400;
    res.status(status).json({ error: message });
  }
});

module.exports = router;
