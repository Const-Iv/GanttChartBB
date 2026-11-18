const { captureError } = require("../diagnostics/http");
const express = require("express");
const {
  loadProjectState,
  createPlanBaseline,
  listPeriodPlanVersions,
  createPeriodPlanVersion,
  loadPeriodPlanVersion,
  publishPeriodPlanVersion,
  deletePeriodPlanVersion,
  commitScenarioTransferPlan,
} = require("../db");
const { resolveReportRange, createAutoPlanBaselineName, buildPeriodPlanPayload } = require("../periodPlans");
const {
  addProjectCalendarDays,
  formatProjectDateKey,
  normalizeProjectDate,
  parseProjectDateKey,
} = require("../lib/projectTimeZone");

const router = express.Router();
const PLAN_VERSION_KINDS = new Set(["day", "week", "cycle", "quarter", "custom"]);

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isSnapshotLike = (value) =>
  isPlainObject(value) && Array.isArray(value.tasksData) && typeof value.projectName === "string";

const isScenarioTransferSnapshot = (value) =>
  isSnapshotLike(value) &&
  Array.isArray(value.groups) &&
  Array.isArray(value.assignments) &&
  Object.prototype.hasOwnProperty.call(value, "planningPolicy");

const normalizeSnapshotDate = (value) => {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = normalizeProjectDate(value);
  return date ? formatProjectDateKey(date) : null;
};

const addDays = addProjectCalendarDays;

const getTaskEndDate = (task) => {
  const startDateKey = normalizeSnapshotDate(task?.startDate);
  if (!startDateKey) return null;
  const startDate = parseProjectDateKey(startDateKey);
  return normalizeSnapshotDate(addDays(startDate, Math.max(1, Math.round(Number(task.duration) || 1)) - 1));
};

const deriveSnapshotDateRange = (snapshot) => {
  const startKeys = [];
  const endKeys = [];
  (Array.isArray(snapshot?.tasksData) ? snapshot.tasksData : [])
    .filter((task) => !task?.isParent)
    .forEach((task) => {
      const startKey = normalizeSnapshotDate(task.startDate);
      const endKey = getTaskEndDate(task);
      if (startKey) startKeys.push(startKey);
      if (endKey) endKeys.push(endKey);
    });
  startKeys.sort();
  endKeys.sort();
  const fallback = normalizeSnapshotDate(snapshot?.projectStartDate) || normalizeSnapshotDate(new Date());
  return {
    startDate: startKeys[0] || fallback,
    endDate: endKeys[endKeys.length - 1] || startKeys[0] || fallback,
  };
};

const createSnapshotRange = ({ kind, rangeId, label, startDate, endDate, snapshot, fallbackLabel, source }) => {
  const normalizedKind = PLAN_VERSION_KINDS.has(String(kind)) ? String(kind) : "custom";
  const derived = deriveSnapshotDateRange(snapshot);
  const normalizedStartDate = normalizeSnapshotDate(startDate) || derived.startDate;
  const normalizedEndDate = normalizeSnapshotDate(endDate) || derived.endDate || normalizedStartDate;
  return {
    id: String(rangeId || `${source}:${normalizedKind}:${normalizedStartDate}:${normalizedEndDate}`),
    kind: normalizedKind,
    label: String(label || fallbackLabel || "Слепок текущего плана"),
    startDate: normalizedStartDate,
    endDate: normalizedEndDate,
  };
};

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
    captureError(error);
    const message = error?.message || "Failed to generate period plan.";
    const status = message === "Project is archived." ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

router.post("/snapshot", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const {
      kind,
      rangeId,
      label,
      startDate,
      endDate,
      baselineVersionId,
      snapshot: snapshotInput,
      source,
      versionKind,
      manifest,
    } = req.body || {};
    const normalizedSource = source === "scenario_snapshot" ? "scenario_snapshot" : "manual_snapshot";
    const snapshot = isSnapshotLike(snapshotInput) ? snapshotInput : loadProjectState(projectId);
    if (!snapshot) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    const normalizedRange = createSnapshotRange({
      kind,
      rangeId,
      label,
      startDate,
      endDate,
      snapshot,
      fallbackLabel: normalizedSource === "scenario_snapshot" ? "Сценарий как план" : "Слепок текущего плана",
      source: normalizedSource,
    });
    const normalizedVersionKind =
      typeof versionKind === "string" && versionKind.trim()
        ? versionKind.trim()
        : normalizedSource === "scenario_snapshot"
          ? "scenario"
          : "manual";
    const payload = {
      ...buildPeriodPlanPayload({ snapshot, range: normalizedRange, generatedAt: new Date() }),
      snapshot,
      versionKind: normalizedVersionKind,
      baselineVersionId: typeof baselineVersionId === "string" && baselineVersionId.trim() ? baselineVersionId.trim() : null,
      manifest: isPlainObject(manifest) ? manifest : null,
    };
    const item = createPeriodPlanVersion(
      {
        kind: payload.range.kind,
        rangeId: payload.range.id,
        label: payload.range.label,
        status: "published",
        baselineId: payload.baselineVersionId || (normalizedSource === "scenario_snapshot" ? "scenario_snapshot" : "manual_snapshot"),
        source: normalizedSource,
        startDate: payload.range.startDate,
        endDate: payload.range.endDate,
        payload,
        markdown: payload.markdown,
      },
      projectId
    );
    res.status(201).json({ item });
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to save period plan snapshot.";
    const status = message === "Project is archived." ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

router.post("/scenario-transfer", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const {
      kind,
      rangeId,
      label,
      startDate,
      endDate,
      snapshot: snapshotInput,
      source,
      versionKind,
      manifest,
      baselineName,
      write,
    } = req.body || {};
    if (
      !isScenarioTransferSnapshot(snapshotInput) ||
      typeof baselineName !== "string" ||
      !baselineName.trim() ||
      source !== "scenario_snapshot" ||
      typeof write?.changeId !== "string" ||
      !Number.isInteger(write?.baseProjectRevision) ||
      write.baseProjectRevision < 0
    ) {
      res.status(400).json({
        error: "Missing scenario transfer payload.",
        code: "SCENARIO_TRANSFER_INVALID",
      });
      return;
    }

    const range = createSnapshotRange({
      kind,
      rangeId,
      label,
      startDate,
      endDate,
      snapshot: snapshotInput,
      fallbackLabel: "Сценарий как план",
      source: "scenario_snapshot",
    });
    const payload = {
      ...buildPeriodPlanPayload({ snapshot: snapshotInput, range, generatedAt: new Date() }),
      snapshot: snapshotInput,
      versionKind: typeof versionKind === "string" && versionKind.trim() ? versionKind.trim() : "scenario",
      baselineVersionId: null,
      manifest: isPlainObject(manifest) ? manifest : null,
    };
    const result = commitScenarioTransferPlan(
      {
        snapshot: snapshotInput,
        baselineName: baselineName.trim(),
        write,
        periodPlan: {
          kind: payload.range.kind,
          rangeId: payload.range.id,
          label: payload.range.label,
          status: "published",
          baselineId: "scenario_snapshot",
          source: "scenario_snapshot",
          startDate: payload.range.startDate,
          endDate: payload.range.endDate,
          payload,
          markdown: payload.markdown,
        },
      },
      projectId,
      req.auth?.username
    );
    res.status(201).json(result);
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to transfer scenario to project.";
    const status =
      error?.code === "PROJECT_NOT_FOUND"
        ? 404
        : error?.code === "PROJECT_REVISION_CONFLICT" || message === "Project is archived."
          ? 409
          : 400;
    res.status(status).json({
      error: message,
      code: error?.code || "SCENARIO_TRANSFER_FAILED",
    });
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
    captureError(error);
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
    captureError(error);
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
