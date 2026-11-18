const { captureError } = require("../diagnostics/http");
const express = require("express");
const { isProjectReaderGrant } = require("../projectAccess");
const { decodePlanningPayload } = require("../lib/planningProofTransport");
const {
  getPlanningOptimizationRun,
  savePlanningOptimizationCheckpoint,
  releasePlanningOptimizationWriter,
} = require("../db");

const router = express.Router();

const getErrorStatus = (error) => {
  if (error?.code === "PROJECT_NOT_FOUND") return 404;
  if (
    error?.code === "OPTIMIZATION_STALE" ||
    error?.code === "OPTIMIZATION_REVISION_CONFLICT" ||
    error?.code === "OPTIMIZATION_WRITER_CONFLICT"
  ) return 409;
  return 400;
};

router.get("/:runId", (req, res) => {
  try {
    const item = getPlanningOptimizationRun(req.params.runId, req.query.projectId);
    if (!item) return res.status(404).json({ error: "Planning optimization run not found." });
    // Writer leases are capabilities, not project information for an observer.
    return res.json({ item: isProjectReaderGrant(req.projectGrant) ? { ...item, writerId: null } : item });
  } catch (error) {
    captureError(error);
    return res.status(getErrorStatus(error)).json({ error: error?.message || "Failed to load planning optimization run." });
  }
});

router.put("/:runId/checkpoint", (req, res) => {
  try {
    const item = savePlanningOptimizationCheckpoint(
      { ...decodePlanningPayload(req.body), runId: req.params.runId },
      req.query.projectId,
    );
    return res.json({ item });
  } catch (error) {
    captureError(error);
    return res.status(getErrorStatus(error)).json({
      error: error?.message || "Failed to save planning optimization checkpoint.",
      code: error?.code ?? null,
      currentProjectRevision: error?.currentProjectRevision ?? null,
      currentCheckpointRevision: error?.currentCheckpointRevision ?? null,
      writerLeaseUntil: error?.writerLeaseUntil ?? null,
    });
  }
});

router.post("/:runId/release", (req, res) => {
  try {
    const item = releasePlanningOptimizationWriter(
      req.params.runId,
      req.body?.writerId,
      req.query.projectId,
    );
    if (!item) return res.status(409).json({ error: "Planning optimization writer does not match." });
    return res.json({ item });
  } catch (error) {
    captureError(error);
    return res.status(getErrorStatus(error)).json({ error: error?.message || "Failed to release planning optimization writer." });
  }
});

module.exports = router;
