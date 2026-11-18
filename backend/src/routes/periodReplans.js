const { captureError } = require("../diagnostics/http");
const express = require("express");
const { decodePlanningPayload } = require("../lib/planningProofTransport");
const {
  listPeriodReplans,
  comparePeriodPlanCandidate,
  applyPeriodReplan,
  rollbackPeriodReplan,
  getPeriodReplanRollbackAvailability,
  getPeriodReplanOperationResult,
} = require("../db");

const router = express.Router();

const PERIOD_REPLAN_CONFLICT_CODES = new Set([
  "IMPORT_HISTORY_PROTECTED",
  "PERIOD_REPLAN_ROLLBACK_NOT_LATEST",
  "PERIOD_REPLAN_ROLLBACK_STALE",
  "PERIOD_REPLAN_STALE",
  "PROJECT_ARCHIVED",
  "PROJECT_REVISION_CONFLICT",
  "PERIOD_REPLAN_IDEMPOTENCY_CONFLICT",
]);

const getPeriodReplanErrorCode = (error, message) => {
  if (typeof error?.code === "string" && error.code.trim()) return error.code.trim();
  if (message === "Project is archived.") return "PROJECT_ARCHIVED";
  if (
    message.startsWith("Period planning source is stale.") ||
    message.startsWith("Period plan comparison is stale.") ||
    message === "Period plan preview hash does not match comparison."
  ) {
    return "PERIOD_REPLAN_STALE";
  }
  if (message === "Only latest active period replan can be rolled back.") {
    return "PERIOD_REPLAN_ROLLBACK_NOT_LATEST";
  }
  if (
    message.startsWith("Project changed after period replan.") ||
    message.startsWith("Correct period plan changed after approval.")
  ) {
    return "PERIOD_REPLAN_ROLLBACK_STALE";
  }
  return "PERIOD_REPLAN_FAILED";
};

const sendPeriodReplanError = (res, error, fallbackMessage, fallbackStatus = 400) => {
  const message = error?.message || fallbackMessage;
  const code = getPeriodReplanErrorCode(error, message);
  const status = PERIOD_REPLAN_CONFLICT_CODES.has(code) ? 409 : fallbackStatus;
  res.status(status).json({ error: message, code,
    ...(Array.isArray(error?.violations) ? { violations: error.violations } : {}) });
};

router.get("/", (req, res) => {
  try {
    const projectId = req.query.projectId;
    res.json({ items: listPeriodReplans(projectId, { summaryOnly: req.query.view === "summary" }) });
  } catch (error) {
    captureError(error);
    sendPeriodReplanError(res, error, "Failed to list period replans.", 500);
  }
});

router.post("/preview-comparison", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const item = comparePeriodPlanCandidate(decodePlanningPayload(req.body), projectId);
    res.json({ item });
  } catch (error) {
    captureError(error);
    sendPeriodReplanError(res, error, "Failed to compare period plan preview.");
  }
});

router.post("/apply", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const item = applyPeriodReplan(decodePlanningPayload(req.body), projectId);
    res.status(201).json({ item });
  } catch (error) {
    captureError(error);
    sendPeriodReplanError(res, error, "Failed to apply period replan.");
  }
});

router.get("/:id/rollback-availability", (req, res) => {
  try {
    res.json({ item: getPeriodReplanRollbackAvailability(req.params.id, req.query.projectId) });
  } catch (error) {
    captureError(error);
    sendPeriodReplanError(res, error, "Failed to check rollback availability.");
  }
});

router.get("/:id/result", (req, res) => {
  try {
    res.json({ item: getPeriodReplanOperationResult(req.params.id, req.query.operation || "apply", req.query.projectId) });
  } catch (error) {
    captureError(error);
    sendPeriodReplanError(res, error, "Failed to read period operation result.");
  }
});

router.post("/:id/rollback", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const item = rollbackPeriodReplan(req.params.id, projectId, req.body);
    res.json({ item });
  } catch (error) {
    captureError(error);
    sendPeriodReplanError(res, error, "Failed to rollback period replan.");
  }
});

module.exports = router;
