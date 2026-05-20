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
const PLAN_VERSION_KINDS = new Set(["day", "week", "cycle", "quarter", "custom"]);

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isSnapshotLike = (value) =>
  isPlainObject(value) && Array.isArray(value.tasksData) && typeof value.projectName === "string";

const normalizeSnapshotDate = (value) => {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const addDays = (date, days) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const getTaskEndDate = (task) => {
  const startDateKey = normalizeSnapshotDate(task?.startDate);
  if (!startDateKey) return null;
  const [year, month, day] = startDateKey.split("-").map(Number);
  const startDate = new Date(year, month - 1, day);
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
    const message = error?.message || "Failed to save period plan snapshot.";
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
