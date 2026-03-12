const express = require("express");
const {
  loadProjectState,
  createPlanBaseline,
  listPeriodPlanVersions,
  createPeriodPlanVersion,
  loadPeriodPlanVersion,
  publishPeriodPlanVersion,
  deletePeriodPlanVersion,
} = require("../db");
const { resolveReportRange, createAutoPlanBaselineName, buildPeriodPlanPayload } = require("../periodPlans");

const router = express.Router();

router.get("/", (req, res) => {
  const projectId = req.query.projectId;
  const kind = typeof req.query.kind === "string" ? req.query.kind.trim() : "";
  const items = listPeriodPlanVersions(projectId, kind || undefined);
  res.json({ items });
});

router.post("/generate", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const { kind, periodId, dayDate } = req.body || {};
    const snapshot = loadProjectState(projectId);
    if (!snapshot) {
      res.status(404).json({ error: "Project not found." });
      return;
    }

    const range = resolveReportRange({
      kind,
      reportingPeriods: snapshot.reportingPeriods || [],
      periodId,
      dayDate,
    });
    if (!range) {
      res.status(400).json({ error: "Invalid period range." });
      return;
    }

    const baseline = createPlanBaseline(createAutoPlanBaselineName(range), snapshot, projectId);
    const payload = buildPeriodPlanPayload({ snapshot, range, generatedAt: new Date() });
    const item = createPeriodPlanVersion(
      {
        kind: range.kind,
        rangeId: range.id,
        label: range.label,
        status: "draft",
        baselineId: baseline.id,
        source: "generated",
        startDate: payload.range.startDate,
        endDate: payload.range.endDate,
        payload,
        markdown: payload.markdown,
      },
      projectId
    );
    res.status(201).json({ item });
  } catch (error) {
    const message = error?.message || "Failed to generate period plan.";
    const status = message === "Project is archived." ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

router.get("/:id", (req, res) => {
  const projectId = req.query.projectId;
  const item = loadPeriodPlanVersion(req.params.id, projectId);
  if (!item) {
    res.status(404).json({ error: "Period plan not found." });
    return;
  }
  res.json({ item });
});

router.post("/:id/publish", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const item = publishPeriodPlanVersion(req.params.id, projectId);
    res.json({ item });
  } catch (error) {
    const message = error?.message || "Failed to publish period plan.";
    const status =
      message === "Period plan not found."
        ? 404
        : message === "Project is archived."
          ? 409
          : 400;
    res.status(status).json({ error: message });
  }
});

router.delete("/:id", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const deleted = deletePeriodPlanVersion(req.params.id, projectId);
    if (!deleted) {
      res.status(404).json({ error: "Period plan not found." });
      return;
    }
    res.json({ success: true });
  } catch (error) {
    const message = error?.message || "Failed to delete period plan.";
    const status =
      message === "Published period plan cannot be deleted."
        ? 409
        : message === "Project is archived."
          ? 409
          : 400;
    res.status(status).json({ error: message });
  }
});

module.exports = router;
