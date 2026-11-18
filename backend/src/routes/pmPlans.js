"use strict";
const { captureError } = require("../diagnostics/http");

const express = require("express");
const {
  approvePmPlanVersion,
  assignCorrectPmPlanVersion,
  commitManualPmPlan,
  createPmPlanDraft,
  deleteOrArchivePmPlanVersion,
  getProjectStateMetadata,
  listPmPlanVersions,
  listTaskCompletionEvents,
  loadPlanBaselineRecord,
  loadPmPlanVersion,
  loadProjectState,
  previewManualPmPlan,
  resolveCorrectPmPlanVersion,
} = require("../db");
const {
  buildPmKpiFromSnapshots,
  buildPmPlanManifest,
  buildPlannedCostBreakdown,
  isCountableTask,
  isTaskComplete,
} = require("../pmKpi");
const { formatProjectDateKey } = require("../lib/projectTimeZone");
const {
  addCalendarDays,
  normalizeDate: normalizeReportingDate,
} = require("../lib/reportingCalendar");

const router = express.Router();

const normalizeDate = (value) => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
};

const getReportingRangeTimestampBounds = (rangeStart, rangeEnd) => {
  const start = normalizeReportingDate(rangeStart);
  const end = normalizeReportingDate(rangeEnd);
  const endExclusive = end ? addCalendarDays(end, 1) : null;
  return {
    startIso: start?.toISOString() || null,
    endExclusiveIso: endExclusive?.toISOString() || null,
  };
};
const getScopeRange = (snapshot, scopeKind, scopeKey, body) => {
  if (scopeKind === "project") return { rangeStart: null, rangeEnd: null };
  const explicitStart = normalizeDate(body?.rangeStart);
  const explicitEnd = normalizeDate(body?.rangeEnd);
  if (explicitStart && explicitEnd) return { rangeStart: explicitStart, rangeEnd: explicitEnd };
  const period = (snapshot?.reportingPeriods || []).find(
    (item) => item.id === scopeKey && item.kind === scopeKind
  );
  if (!period) throw new Error("PM plan reporting period was not found.");
  return {
    rangeStart: normalizeDate(period.startDate),
    rangeEnd: normalizeDate(period.endDate),
  };
};

const resolveCompletedTaskIds = ({ snapshot, events, scopeKind, rangeStart, rangeEnd, cutoff }) => {
  const cutoffIso = normalizeDate(cutoff) || new Date().toISOString();
  if (scopeKind !== "project") {
    const { startIso, endExclusiveIso } = getReportingRangeTimestampBounds(rangeStart, rangeEnd);
    const latestByTaskId = new Map();
    events
      .filter((event) => event.isCountable !== false)
      .filter((event) => event.occurredAt <= cutoffIso)
      .forEach((event) => latestByTaskId.set(event.taskId, event));
    const completed = new Set(
      Array.from(latestByTaskId.values())
        .filter((event) => event.eventType === "completed")
        .filter((event) =>
          (!startIso || event.occurredAt >= startIso) &&
          (!endExclusiveIso || event.occurredAt < endExclusiveIso)
        )
        .map((event) => event.taskId)
    );
    (snapshot?.tasksData || []).filter(isCountableTask).forEach((task) => {
      if (latestByTaskId.has(String(task.id)) || !isTaskComplete(task)) return;
      const actualFinish = normalizeDate(task.actualFinish);
      if (
        actualFinish &&
        (!startIso || actualFinish >= startIso) &&
        (!endExclusiveIso || actualFinish < endExclusiveIso) &&
        actualFinish <= cutoffIso
      ) {
        completed.add(String(task.id));
      }
    });
    return Array.from(completed);
  }

  const latestByTaskId = new Map();
  events
    .filter((event) => event.isCountable !== false)
    .filter((event) => event.occurredAt <= cutoffIso)
    .forEach((event) => {
      latestByTaskId.set(event.taskId, event);
    });
  const completed = new Set(
    Array.from(latestByTaskId.values())
      .filter((event) => event.eventType === "completed")
      .map((event) => event.taskId)
  );
  (snapshot?.tasksData || []).filter(isCountableTask).forEach((task) => {
    if (latestByTaskId.has(String(task.id)) || !isTaskComplete(task)) return;
    const actualFinish = normalizeDate(task.actualFinish);
    if (!actualFinish || actualFinish <= cutoffIso) completed.add(String(task.id));
  });
  return Array.from(completed);
};

const hasHistoricalFactForScope = ({
  events,
  currentSnapshot,
  projectPlanManifest,
  scopeKind,
  rangeStart,
  rangeEnd,
  cutoff,
}) => {
  const cutoffIso = normalizeDate(cutoff) || new Date().toISOString();
  const startKey = scopeKind === "project" ? null : formatProjectDateKey(rangeStart);
  const endKey = scopeKind === "project" ? null : formatProjectDateKey(rangeEnd);
  const countableEvents = events.filter(
    (event) => event.isCountable !== false && event.occurredAt <= cutoffIso
  );
  if (countableEvents.length === 0) return false;
  const eventTaskIds = new Set(countableEvents.map((event) => String(event.taskId)));
  const baselineTaskIds = new Set(
    (projectPlanManifest?.tasks || []).map((task) => String(task.id))
  );
  const uncoveredCompletedTask = (currentSnapshot?.tasksData || [])
    .filter((task) => baselineTaskIds.has(String(task.id)) && task?.isParent !== true && isTaskComplete(task))
    .filter((task) => {
      const actualFinish = normalizeDate(task.actualFinish);
      return !actualFinish || actualFinish <= cutoffIso;
    })
    .some((task) => !eventTaskIds.has(String(task.id)));
  if (uncoveredCompletedTask) return false;
  if (scopeKind === "project") return true;
  return countableEvents.some((event) => {
    const eventKey = formatProjectDateKey(event.occurredAt);
    return (!startKey || eventKey >= startKey) && (!endKey || eventKey <= endKey);
  });
};

const collectApprovedTaskIds = (versions, cutoff) => {
  const cutoffIso = normalizeDate(cutoff) || new Date().toISOString();
  const ids = new Set();
  versions
    .filter((version) => version.status === "approved" || version.status === "archived")
    .filter((version) => !version.approvedAt || version.approvedAt <= cutoffIso)
    .forEach((version) => {
      (version.manifest?.tasks || []).forEach((task) => ids.add(String(task.id)));
    });
  return ids;
};

router.get("/", (req, res) => {
  try {
    const scopeKind = String(req.query.scopeKind || "project");
    const scopeKey = String(req.query.scopeKey || (scopeKind === "project" ? "project" : ""));
    res.json({ items: listPmPlanVersions(req.query.projectId, scopeKind, scopeKey) });
  } catch (error) {
    captureError(error);
    res.status(400).json({ error: error?.message || "Failed to list PM plans." });
  }
});

router.get("/kpi", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const revision = getProjectStateMetadata(projectId);
    const scopeKind = String(req.query.scopeKind || "project");
    const scopeKey = String(req.query.scopeKey || (scopeKind === "project" ? "project" : ""));
    const normalizedCutoff = normalizeDate(req.query.cutoff);
    if (req.query.cutoff && !normalizedCutoff) {
      res.status(400).json({ error: "Invalid PM KPI cutoff." });
      return;
    }
    const normalizedAsReportedAt = normalizeDate(req.query.asReportedAt);
    if (req.query.mode === "as-reported" && req.query.asReportedAt && !normalizedAsReportedAt) {
      res.status(400).json({ error: "Invalid PM KPI as-reported timestamp." });
      return;
    }
    const cutoff = normalizedCutoff || new Date().toISOString();
    const asReportedAt = req.query.mode === "as-reported"
      ? normalizedAsReportedAt || cutoff
      : null;
    const taskPlan = resolveCorrectPmPlanVersion(projectId, scopeKind, scopeKey, asReportedAt);
    const projectPlan = scopeKind === "project"
      ? taskPlan
      : resolveCorrectPmPlanVersion(projectId, "project", "project", asReportedAt);
    const missing = [];
    if (!taskPlan) missing.push(scopeKind === "project" ? "project-plan" : "period-plan");
    if (!projectPlan && !missing.includes("project-plan")) missing.push("project-plan");
    if (missing.length > 0) {
      res.json({ available: false, missing, scope: { scopeKind, scopeKey }, cutoff, revision });
      return;
    }

    const currentSnapshot = loadProjectState(projectId);
    const projectBaseline = loadPlanBaselineRecord(projectPlan.baselineId, projectId);
    const taskBaseline = loadPlanBaselineRecord(taskPlan.baselineId, projectId);
    if (!currentSnapshot || !projectBaseline || !taskBaseline) {
      res.status(409).json({ error: "PM KPI source snapshot is unavailable." });
      return;
    }
    const invalidBaselineSources = [
      ["task-plan-baseline", taskBaseline],
      ["project-plan-baseline", projectBaseline],
    ]
      .filter(([, baseline]) =>
        baseline.metadata?.immutable !== true ||
        baseline.metadata?.formulaVersion !== "plan-baseline/v2" ||
        !baseline.metadata?.scopeHash
      )
      .map(([name]) => name);
    if (invalidBaselineSources.length > 0) {
      res.json({
        available: false,
        missing: invalidBaselineSources,
        scope: { scopeKind, scopeKey },
        cutoff,
        revision,
      });
      return;
    }
    const events = listTaskCompletionEvents(projectId, { endDate: cutoff });
    const completedTaskIds = resolveCompletedTaskIds({
      snapshot: currentSnapshot,
      events,
      scopeKind,
      rangeStart: taskPlan.rangeStart,
      rangeEnd: taskPlan.rangeEnd,
      cutoff,
    });
    const historicalFactAvailable = hasHistoricalFactForScope({
      events,
      currentSnapshot,
      projectPlanManifest: projectPlan.manifest,
      scopeKind,
      rangeStart: taskPlan.rangeStart,
      rangeEnd: taskPlan.rangeEnd,
      cutoff,
    });
    const approvedTaskIds = collectApprovedTaskIds(
      listPmPlanVersions(projectId, scopeKind, scopeKey),
      cutoff
    );
    const metrics = buildPmKpiFromSnapshots({
      projectPlanManifest: projectPlan.manifest,
      taskPlanManifest: taskPlan.manifest,
      projectPlanSnapshot: projectBaseline.state,
      taskPlanSnapshot: taskBaseline.state,
      currentSnapshot,
      completedTaskIds,
      approvedTaskIds,
      scopeKind,
      scopeKey,
      rangeStart: taskPlan.rangeStart,
      rangeEnd: taskPlan.rangeEnd,
      cutoff,
      historicalFactAvailable,
    });
    res.json({
      available: true,
      scope: {
        scopeKind,
        scopeKey,
        rangeStart: taskPlan.rangeStart,
        rangeEnd: taskPlan.rangeEnd,
      },
      cutoff,
      mode: asReportedAt ? "as-reported" : "restated",
      revision,
      metrics,
      sources: {
        taskPlan: {
          id: taskPlan.id,
          name: taskPlan.name,
          baselineId: taskPlan.baselineId,
          approvedAt: taskPlan.approvedAt,
          effectiveFrom: taskPlan.effectiveFrom,
          scopeHash: taskBaseline.metadata?.scopeHash || null,
          formulaVersion: taskPlan.formulaVersion,
          sourceProjectRevision: Number.isInteger(taskPlan.manifest?.manualCapture?.sourceProjectRevision)
            ? taskPlan.manifest.manualCapture.sourceProjectRevision
            : null,
        },
        projectPlan: {
          id: projectPlan.id,
          name: projectPlan.name,
          baselineId: projectPlan.baselineId,
          approvedAt: projectPlan.approvedAt,
          effectiveFrom: projectPlan.effectiveFrom,
          scopeHash: projectBaseline.metadata?.scopeHash || null,
          formulaVersion: projectPlan.formulaVersion,
          sourceProjectRevision: Number.isInteger(projectPlan.manifest?.manualCapture?.sourceProjectRevision)
            ? projectPlan.manifest.manualCapture.sourceProjectRevision
            : null,
        },
      },
    });
  } catch (error) {
    captureError(error);
    res.status(400).json({ error: error?.message || "Failed to calculate PM KPI." });
  }
});

const getManualPmPlanErrorStatus = (error) => {
  if (error?.code === "PROJECT_NOT_FOUND") return 404;
  if (
    error?.code === "MANUAL_PM_PLAN_STALE_SOURCE" ||
    error?.code === "MANUAL_PM_PLAN_STALE_REVIEW" ||
    error?.code === "MANUAL_PM_PLAN_BLOCKED" ||
    error?.code === "MANUAL_PM_PLAN_IDEMPOTENCY_CONFLICT"
  ) return 409;
  if (String(error?.code || "").startsWith("MANUAL_PM_PLAN_INVALID_")) return 400;
  return 500;
};

const sendManualPmPlanError = (res, error, fallbackMessage) => {
  const status = getManualPmPlanErrorStatus(error);
  if (status >= 500) captureError(error);
  res.status(status).json({
    error: status >= 500 ? fallbackMessage : error?.message || fallbackMessage,
    code: status >= 500 ? "MANUAL_PM_PLAN_INTERNAL_ERROR" : error?.code,
  });
};

router.post("/manual-preview", (req, res) => {
  try {
    const item = previewManualPmPlan(req.body, req.query.projectId);
    res.json({ item });
  } catch (error) {
    captureError(error);
    sendManualPmPlanError(res, error, "Failed to check manual PM plan.");
  }
});

router.post("/manual-approve", (req, res) => {
  try {
    const result = commitManualPmPlan(req.body, req.query.projectId);
    res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    captureError(error);
    sendManualPmPlanError(res, error, "Failed to approve manual PM plan.");
  }
});

router.post("/draft", (req, res) => {
  try {
    const projectId = req.query.projectId;
    const snapshot = loadProjectState(projectId);
    if (!snapshot) {
      res.status(404).json({ error: "Project was not found." });
      return;
    }
    const scopeKind = String(req.body?.scopeKind || "project").trim().toLowerCase();
    const scopeKey = scopeKind === "project" ? "project" : String(req.body?.scopeKey || "").trim();
    const range = getScopeRange(snapshot, scopeKind, scopeKey, req.body);
    const existing = listPmPlanVersions(projectId, scopeKind, scopeKey);
    const defaultName = scopeKind === "project"
      ? `B${existing.length + 1}`
      : `${scopeKey} · P${existing.length + 1}`;
    const manifest = buildPmPlanManifest({ snapshot, scopeKind, scopeKey, ...range });
    const item = createPmPlanDraft({
      scopeKind,
      scopeKey,
      name: String(req.body?.name || defaultName),
      snapshot,
      manifest,
      ...range,
      reason: req.body?.reason,
      effectiveFrom: req.body?.effectiveFrom,
    }, projectId);
    res.status(201).json({ item });
  } catch (error) {
    captureError(error);
    res.status(400).json({ error: error?.message || "Failed to create PM plan draft." });
  }
});

router.post("/:id/approve", (req, res) => {
  try {
    const item = approvePmPlanVersion(req.params.id, req.body, req.query.projectId);
    if (!item) {
      res.status(404).json({ error: "PM plan was not found." });
      return;
    }
    res.json({ item });
  } catch (error) {
    captureError(error);
    res.status(409).json({ error: error?.message || "Failed to approve PM plan." });
  }
});

router.post("/:id/correct", (req, res) => {
  try {
    const item = assignCorrectPmPlanVersion(req.params.id, req.body, req.query.projectId);
    if (!item) {
      res.status(404).json({ error: "PM plan was not found." });
      return;
    }
    res.json({ item });
  } catch (error) {
    captureError(error);
    res.status(409).json({ error: error?.message || "Failed to select correct PM plan." });
  }
});

router.get("/:id/breakdown", (req, res) => {
  try {
    const item = loadPmPlanVersion(req.params.id, req.query.projectId);
    if (!item) {
      res.status(404).json({ error: "PM plan was not found." });
      return;
    }
    const baseline = loadPlanBaselineRecord(item.baselineId, req.query.projectId);
    if (!baseline?.state) {
      res.status(409).json({ error: "PM plan source snapshot is unavailable." });
      return;
    }
    const breakdown = buildPlannedCostBreakdown(baseline.state, {
      scopeKind: item.scopeKind,
      scopeKey: item.scopeKey,
      rangeStart: item.rangeStart,
      rangeEnd: item.rangeEnd,
      includedTaskIds: Array.isArray(item.manifest?.tasks)
        ? item.manifest.tasks.map((task) => String(task.id))
        : null,
      progressDeltaOverride: item.manifest?.manualCapture?.summary?.plannedProgressPercent,
    });
    res.json({
      item: {
        versionId: item.id,
        versionName: item.name,
        baselineId: item.baselineId,
        scopeKind: item.scopeKind,
        scopeKey: item.scopeKey,
        rangeStart: item.rangeStart || item.manifest?.rangeStart || null,
        rangeEnd: item.rangeEnd || item.manifest?.rangeEnd || null,
        manifestLaborCost: item.manifest?.plannedLaborCost || 0,
        manifestServiceCost: item.manifest?.plannedServiceCost || 0,
        breakdown,
      },
    });
  } catch (error) {
    captureError(error);
    res.status(400).json({ error: error?.message || "Failed to build PM plan cost breakdown." });
  }
});

router.get("/:id", (req, res) => {
  const item = loadPmPlanVersion(req.params.id, req.query.projectId);
  if (!item) {
    res.status(404).json({ error: "PM plan was not found." });
    return;
  }
  const baseline = loadPlanBaselineRecord(item.baselineId, req.query.projectId);
  res.json({ item, baselineMetadata: baseline?.metadata || null });
});

router.delete("/:id", (req, res) => {
  try {
    const result = deleteOrArchivePmPlanVersion(req.params.id, req.body, req.query.projectId);
    if (!result) {
      res.status(404).json({ error: "PM plan was not found." });
      return;
    }
    res.json(result);
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to delete PM plan.";
    const status = message.includes("replacement") ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

module.exports = router;
