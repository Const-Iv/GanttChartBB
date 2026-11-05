import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { attachPeriodReplanEvidenceFixture } from "../helpers/periodReplanEvidence.mjs";

const require = createRequire(import.meta.url);

const dbPath = path.resolve(process.cwd(), "tmp", `qa-period-replans-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const {
  applyProjectChanges,
  initDb,
  saveProjectState,
  loadProjectState,
  getProjectStateMetadata,
  setProjectArchived,
  listPeriodPlanVersions,
  loadPeriodPlanVersion,
  listPlanBaselines,
  commitScenarioTransferPlan,
  listPmPlanVersions,
  createPmPlanDraft,
  approvePmPlanVersion,
  assignCorrectPmPlanVersion,
  resolveCorrectPmPlanVersion,
} = require("../../src/db");
const { buildPeriodPlanSnapshotComparison } = require("../../src/periodPlans");
const { createPeriodPlanCertificate } = require("../../src/lib/periodPlanCertificate");
const { createPeriodCandidateEvidence } = require("../../src/lib/periodCandidateEvidence");
const { createApp } = require("../../src/index");
const Database = require("better-sqlite3");

let server;
let baseUrl = "";

const projectId = "qa-period-replans";

const basePlanningPolicy = {
  budgetReservePercent: 12.5,
  activeBlockLimitPerResource: 3,
  deadlineBufferMode: "none",
  deadlineBufferValue: 0,
  source: "scenario",
  sourceScenarioId: "scenario-3",
};

const replannedPlanningPolicy = {
  budgetReservePercent: 12.5,
  activeBlockLimitPerResource: 6,
  deadlineBufferMode: "none",
  deadlineBufferValue: 0,
  source: "period_replan",
  sourceScenarioId: null,
};

const baseState = {
  projectName: "Period Replan QA",
  projectStartDate: "2026-05-18T00:00:00.000Z",
  planningPolicy: basePlanningPolicy,
  groups: [{ id: "group-1", name: "Group", color: "#000", isCollapsed: false, order: 1 }],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [
    {
      id: "res-1",
      firstName: "Ivan",
      lastName: "Ivanov",
      roleId: null,
      color: "#000",
      maxUnits: 40,
      hourlyRate: 100,
      isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [{ taskId: "task-1", resourceId: "res-1", units: 100, actualHours: 0 }],
  resourceCalendars: [
    {
      resourceId: "res-1",
      workingDays: [1, 2, 3, 4, 5],
      workingHoursPerDay: 8,
      exceptions: [],
    },
  ],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  tasksData: [
    {
      id: "task-1",
      name: "Original task",
      startDate: "2026-05-18T00:00:00.000Z",
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "group-1",
      parentId: null,
      isParent: false,
      isMilestone: false,
      isCollapsed: false,
      level: 0,
      order: 1,
      taskTypeId: null,
      work: 8,
      assignedResources: ["res-1"],
      progress: 0,
      breakDates: [],
      manualWorkingDates: [],
      plannedDailyHours: { "2026-05-18": 8 },
      segments: [
        {
          id: "segment-1",
          startDate: "2026-05-18T00:00:00.000Z",
          duration: 1,
          status: "todo",
          loadHours: 8,
        },
      ],
      isCritical: false,
    },
  ],
};

const afterState = {
  ...baseState,
  planningPolicy: replannedPlanningPolicy,
  tasksData: [
    {
      ...baseState.tasksData[0],
      startDate: "2026-05-20T00:00:00.000Z",
      plannedDailyHours: { "2026-05-20": 8 },
    },
  ],
  resourceCalendars: [
    {
      ...baseState.resourceCalendars[0],
      exceptions: [
        {
          id: "absence-1",
          startDate: "2026-05-19T00:00:00.000Z",
          endDate: "2026-05-19T00:00:00.000Z",
          type: "vacation",
        },
      ],
    },
  ],
};

const secondAfterState = {
  ...afterState,
  tasksData: [
    {
      ...afterState.tasksData[0],
      startDate: "2026-05-21T00:00:00.000Z",
      plannedDailyHours: { "2026-05-21": 8 },
    },
  ],
};

const fetchJson = async (route, init = {}) => {
  const response = await fetch(`${baseUrl}${route}`, init);
  const body = await response.json();
  return {
    status: response.status,
    body,
  };
};

const certifiedManifest = (source, candidate, projectRevision, previewHash, freezeMode = "boundary") => {
  candidate = { ...source, assignments: candidate.assignments, resourceCalendars: candidate.resourceCalendars,
    planningPolicy: candidate.planningPolicy, tasksData: candidate.tasksData.map((task) => ({
    ...source.tasksData.find((item) => item.id === task.id), ...task,
  })) };
  const request = {
    kind: "custom", range: { kind: "custom", id: "current-week", label: "Current week", startDate: "2026-05-18", endDate: "2026-05-24" },
    freezeMode, freezeBoundary: "2026-05-18", budgetRows: [],
    availabilityDrafts: candidate.resourceCalendars.flatMap((calendar) => calendar.exceptions
      .filter((exception) => !(source.resourceCalendars.find((item) => item.resourceId === calendar.resourceId)?.exceptions || [])
        .some((item) => item.id === exception.id))
      .map((exception) => ({ ...exception, resourceId: calendar.resourceId,
        startDate: exception.startDate.slice(0, 10), endDate: exception.endDate.slice(0, 10) }))),
  };
  return { previewHash, request, budgetConstraints: [], certificate: createPeriodPlanCertificate({ source, candidate, request,
    projectRevision, activeBlockLimitPerResource: candidate.planningPolicy.activeBlockLimitPerResource }) };
};

const applyPayload = (id, _beforeSnapshot, afterProjectState, targetProjectId = projectId, evidenceOptions = {}) => {
  const source = loadProjectState(targetProjectId);
  const freezeMode = evidenceOptions.freezeMode ?? "boundary";
  const candidate = { ...source, tasksData: afterProjectState.tasksData.map((task) => ({ ...source.tasksData.find((item) => item.id === task.id), ...task })),
    assignments: afterProjectState.assignments, resourceCalendars: afterProjectState.resourceCalendars,
    planningPolicy: afterProjectState.planningPolicy };
  return attachPeriodReplanEvidenceFixture({
  id,
  baselineVersionId: "manual-baseline",
  periodKind: "custom",
  periodLabel: "Custom",
  startDate: "2026-05-18",
  endDate: "2026-05-24",
  freezeMode,
  freezeBoundary: "2026-05-18",
  budgetTotal: 1000,
  oldDeadline: "2026-05-18",
  newDeadline: "2026-05-20",
  previewHash: `hash-${id}`,
  warnings: ["deficit warning"],
  summary: { changedTaskIds: ["task-1"] },
  manifest: certifiedManifest(source, candidate, getProjectStateMetadata(targetProjectId).projectRevision, `hash-${id}`, freezeMode),
  beforeSnapshot: source,
  afterProjectState: { ...candidate, importHistory: afterProjectState.importHistory ?? candidate.importHistory },
  }, source, targetProjectId, getProjectStateMetadata(targetProjectId).projectRevision, evidenceOptions);
};

const buildOptimizationReceipt = (projectId, projectRevision, seed) => ({
  runId: `planning-${seed}`,
  projectId,
  projectRevision,
  inputFingerprint: `input-${seed}`,
  semanticResultHash: `result-${seed}`,
  executionState: "complete",
  validity: "complete_valid",
  completeness: "complete",
  checkpoint: {
    runId: `planning-${seed}`,
    projectId,
    projectRevision,
    inputFingerprint: `input-${seed}`,
    executionState: "complete",
    validity: "complete_valid",
    completeness: "complete",
  },
});

before(() => {
  initDb();
  saveProjectState(baseState, projectId);
  saveProjectState(baseState, "qa-period-approval");
  saveProjectState(baseState, "qa-period-replay");
  saveProjectState(baseState, "qa-period-incomplete");
  saveProjectState(baseState, "qa-period-archived");
  setProjectArchived("qa-period-archived", true);
  const app = createApp();
  server = app.listen(0);
  const address = server.address();
  assert(address && typeof address === "object" && typeof address.port === "number");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close(error => (error ? reject(error) : resolve()));
      server.closeAllConnections?.();
    });
  }
  [dbPath, `${dbPath}-wal`, `${dbPath}-shm`].forEach((filePath) => {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  });
});

describe("period replans API", () => {
  it("applies all 33.7 hours and rolls back the exact original dated accounting source", async () => {
    const targetId = "qa-period-raw-accounting";
    const raw = { ...baseState, resources: [{ ...baseState.resources[0], hourlyRate: 10 }],
      tasksData: [{ ...baseState.tasksData[0], work: 33.7,
        plannedDailyHours: { "2026-05-04": 1.7, "2026-05-05": 32 },
        segments: [{ ...baseState.tasksData[0].segments[0], loadHours: 33.7 }] }] };
    saveProjectState(raw, targetId);
    const source = loadProjectState(targetId);
    const sourceBytes = JSON.stringify(source);
    const otherProjectBytes = JSON.stringify(loadProjectState(projectId));
    const candidate = { ...source, tasksData: [{ ...source.tasksData[0], startDate: "2026-05-20T00:00:00.000Z", duration: 5,
      plannedDailyHours: { "2026-05-20": 8, "2026-05-21": 8, "2026-05-22": 8, "2026-05-25": 8, "2026-05-26": 1.7 },
      segments: [{ ...source.tasksData[0].segments[0], startDate: "2026-05-20T00:00:00.000Z", duration: 5, loadHours: 33.7 }] }] };
    const payload = applyPayload("replan-raw-accounting", source, candidate, targetId, { controlSnapshot: candidate, freezeMode: "status" });
    const explanation = Object.values(payload.optimizationReceipt.periodExplanations.explanations)[0];
    assert.deepEqual(explanation.accountingCorrection, { accountingCostDelta: 337, corrections: [{ taskId: "task-1",
      rawProfileHours: 33.7, accountedHours: 33.7, canonicalHours: 33.7, deltaHours: 0 }] });
    assert.equal(explanation.reconciliation.total.fullCost, 0);
    const applied = await fetchJson(`/api/period-replans/apply?projectId=${targetId}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    assert.equal(applied.status, 201, JSON.stringify(applied.body));
    const saved = loadProjectState(targetId);
    assert.deepEqual(saved.tasksData[0].plannedDailyHours, candidate.tasksData[0].plannedDailyHours);
    assert.equal(saved.tasksData[0].work, 33.7);
    assert.deepEqual(saved.assignments, source.assignments);
    const availability = await fetchJson(`/gant/api/period-replans/replan-raw-accounting/rollback-availability?projectId=${targetId}`);
    assert.equal(availability.body.item.canRollback, true, JSON.stringify(availability.body));
    const rollback = await fetchJson(`/api/period-replans/replan-raw-accounting/rollback?projectId=${targetId}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        idempotencyKey: "raw-accounting-rollback", expectedProjectRevision: availability.body.item.expectedProjectRevision,
        beforeSnapshotHash: availability.body.item.beforeSnapshotHash, expectedAssignmentId: availability.body.item.currentAssignmentId,
      }),
    });
    assert.equal(rollback.status, 200, JSON.stringify(rollback.body));
    assert.equal(JSON.stringify(loadProjectState(targetId)), sourceBytes);
    assert.equal(JSON.stringify(loadProjectState(projectId)), otherProjectBytes);
    const readback = await fetchJson(`/api/period-replans/replan-raw-accounting/result?projectId=${targetId}&operation=rollback`);
    assert.equal(readback.status, 200, JSON.stringify(readback.body));
    assert.equal(JSON.stringify(readback.body.item.snapshot), sourceBytes);
  });

  it("rejects legacy and forged certificates without a partial write", async () => {
    const certificateProjectId = "qa-period-certificate";
    saveProjectState(baseState, certificateProjectId);
    const before = loadProjectState(certificateProjectId);
    const revision = getProjectStateMetadata(certificateProjectId).projectRevision;
    const mutations = [
      { code: "PERIOD_REPLAN_CERTIFICATE_REQUIRED", mutate: (payload) => { delete payload.manifest.certificate; } },
      { code: "PERIOD_REPLAN_INVALID_CANDIDATE", mutate: (payload) => { payload.afterProjectState.tasksData[0].plannedDailyHours = { "2026-05-20": 2 }; } },
      { code: "PERIOD_REPLAN_INVALID_CANDIDATE", mutate: (payload) => { payload.afterProjectState.tasksData[0].work = 2; } },
      { code: "PERIOD_REPLAN_INVALID_CANDIDATE", mutate: (payload) => { payload.afterProjectState.assignments[0].units = 50; } },
      { code: "PERIOD_REPLAN_CERTIFICATE_MISMATCH", mutate: (payload) => { payload.manifest.certificate.modelVersions.validator = "old"; } },
      { code: "PERIOD_REPLAN_CERTIFICATE_MISMATCH", mutate: (payload) => { payload.endDate = "2026-05-25"; } },
      { code: "PERIOD_REPLAN_STALE", mutate: (payload) => { payload.manifest.certificate.projectRevision = revision - 1; } },
      { code: "PERIOD_REPLAN_INVALID_CANDIDATE", mutate: (payload) => {
        payload.manifest.request.budgetRows = [{ id: "tight", label: "Tight", startDate: "2026-05-18", endDate: "2026-05-24", budget: 100 }];
        payload.manifest.budgetConstraints = [{ id: "tight", totalCost: 0, remainingBudget: 100 }];
      } },
    ];
    for (const [index, check] of mutations.entries()) {
      const payload = structuredClone(applyPayload(`certificate-${index}`, before, afterState, certificateProjectId));
      check.mutate(payload);
      const response = await fetchJson(`/api/period-replans/apply?projectId=${certificateProjectId}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      assert.equal(response.body.code, check.code, JSON.stringify(response.body));
      assert.equal(response.status, check.code === "PERIOD_REPLAN_STALE" ? 409 : 400);
      assert.deepEqual(loadProjectState(certificateProjectId), before);
      assert.equal(getProjectStateMetadata(certificateProjectId).projectRevision, revision);
      assert.equal(listPeriodPlanVersions(certificateProjectId).length, 0);
    }
  });

  it("requires selected-candidate evidence and rejects rehashed false explanations without writing", async () => {
    const targetId = "qa-period-evidence";
    saveProjectState(baseState, targetId);
    const before = loadProjectState(targetId);
    const revision = getProjectStateMetadata(targetId).projectRevision;
    for (const fault of ["missing", "wrong-id", "false-delta", "false-optimum"]) {
      const payload = applyPayload(`evidence-${fault}`, before, afterState, targetId);
      if (fault === "missing") delete payload.manifest.candidateEvidence;
      if (fault === "wrong-id") payload.manifest.candidateEvidence.candidateId = "another-candidate";
      if (fault === "false-delta" || fault === "false-optimum") {
        const candidateId = payload.manifest.candidateEvidence.candidateId;
        const cache = payload.optimizationReceipt.periodExplanations;
        if (fault === "false-delta") cache.explanations[cache.candidates[candidateId]].marginalEffects[0].delta.fullCost = -100;
        else payload.optimizationReceipt.searchQuality.globalOptimumProven = true;
        payload.manifest.candidateEvidence = createPeriodCandidateEvidence({ source: before, candidate: payload.afterProjectState,
          request: payload.manifest.request, receipt: payload.optimizationReceipt, candidateId });
      }
      const response = await fetchJson(`/api/period-replans/apply?projectId=${targetId}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      assert.equal(response.status, 400, JSON.stringify(response.body));
      assert.ok(response.body.code.startsWith("PERIOD_REPLAN_EVIDENCE_"), JSON.stringify(response.body));
      assert.deepEqual(loadProjectState(targetId), before);
      assert.equal(getProjectStateMetadata(targetId).projectRevision, revision);
      assert.equal(listPeriodPlanVersions(targetId).length, 0);
    }
  });

  it("can apply a fully checked candidate from a partial search, but never a paused candidate", async () => {
    for (const candidateComplete of [true, false]) {
      const targetId = `qa-period-partial-${candidateComplete}`;
      saveProjectState(baseState, targetId);
      const before = loadProjectState(targetId);
      const payload = applyPayload(`partial-${candidateComplete}`, before, afterState, targetId);
      const receipt = payload.optimizationReceipt;
      receipt.executionState = receipt.checkpoint.executionState = "paused_progress";
      receipt.validity = receipt.checkpoint.validity = "partial_valid";
      receipt.completeness = receipt.checkpoint.completeness = "partial";
      receipt.searchQuality.plannedCandidateCount = 2;
      receipt.searchQuality.complete = false;
      receipt.searchQuality.status = "feasible_not_exhaustive";
      receipt.searchQuality.stopReason = "work_remaining";
      receipt.checkpoint.evaluations[0].needsContinuation = !candidateComplete;
      receipt.searchQuality.checked[0].complete = candidateComplete;
      payload.manifest.candidateEvidence = createPeriodCandidateEvidence({ source: before, candidate: payload.afterProjectState,
        request: payload.manifest.request, receipt, candidateId: payload.manifest.candidateEvidence.candidateId });
      const applied = await fetchJson(`/api/period-replans/apply?projectId=${targetId}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      assert.equal(applied.status, candidateComplete ? 201 : 400, JSON.stringify(applied.body));
      if (candidateComplete) assert.equal(applied.body.item.summary.optimizationReceipt.searchQuality.complete, false);
      else assert.deepEqual(loadProjectState(targetId), before);
    }
  });

  it("uses one backend comparison for exact self-comparison", async () => {
    const sourceSnapshot = loadProjectState("qa-period-approval");
    const browserSnapshot = {
      ...sourceSnapshot,
      reportingPeriods: [
        {
          id: "reporting-week-derived-projection",
          kind: "week",
          label: "Derived browser projection",
          startDate: "2026-05-18T00:00:00.000Z",
          endDate: "2026-05-24T00:00:00.000Z",
        },
      ],
    };
    const response = await fetchJson("/api/period-replans/preview-comparison?projectId=qa-period-approval", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        periodKind: "custom",
        rangeId: "current-week",
        periodLabel: "Current week",
        startDate: "2026-05-18",
        endDate: "2026-05-24",
        previewHash: "self-preview",
        expectedProjectRevision: getProjectStateMetadata("qa-period-approval").projectRevision,
        beforeSnapshot: browserSnapshot,
        afterProjectState: browserSnapshot,
      }),
    });

    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.item.baseline.source, "current_gantt");
    assert.equal(
      response.body.item.sourceProjectRevision,
      getProjectStateMetadata("qa-period-approval").projectRevision
    );
    assert.equal(response.body.item.comparison.deadlineDeltaDays, 0);
    assert.equal(response.body.item.comparison.changedTaskCount, 0);
    assert.equal(response.body.item.comparison.plannedCostDelta, 0);
    assert.equal(response.body.item.comparison.taskDeltas.length, 0);
  });

  it("rejects a comparison built from an older project revision", async () => {
    const sourceSnapshot = loadProjectState("qa-period-approval");
    const currentRevision = getProjectStateMetadata("qa-period-approval").projectRevision;
    const response = await fetchJson("/api/period-replans/preview-comparison?projectId=qa-period-approval", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        periodKind: "custom",
        rangeId: "current-week",
        periodLabel: "Current week",
        startDate: "2026-05-18",
        endDate: "2026-05-24",
        previewHash: "stale-preview",
        expectedProjectRevision: currentRevision - 1,
        beforeSnapshot: sourceSnapshot,
        afterProjectState: sourceSnapshot,
      }),
    });

    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(response.body.code, "PERIOD_REPLAN_STALE");
    assert.match(response.body.error, /source is stale/i);
  });

  it("returns a stable code when a period candidate omits a replan-owned field", async () => {
    const sourceSnapshot = loadProjectState("qa-period-approval");
    const invalidCandidate = { ...sourceSnapshot };
    delete invalidCandidate.assignments;
    const response = await fetchJson("/gant/api/period-replans/preview-comparison?projectId=qa-period-approval", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        periodKind: "custom",
        rangeId: "current-week",
        periodLabel: "Current week",
        startDate: "2026-05-18",
        endDate: "2026-05-24",
        previewHash: "invalid-candidate-preview",
        expectedProjectRevision: getProjectStateMetadata("qa-period-approval").projectRevision,
        beforeSnapshot: sourceSnapshot,
        afterProjectState: invalidCandidate,
      }),
    });

    assert.equal(response.status, 400, JSON.stringify(response.body));
    assert.equal(response.body.code, "PERIOD_REPLAN_INVALID_CANDIDATE");
    assert.match(response.body.error, /missing assignments/i);
  });

  it("anchors comparison to saved state when the client alters its source snapshot", async () => {
    const sourceSnapshot = loadProjectState("qa-period-approval");
    const alteredSnapshot = {
      ...sourceSnapshot,
      tasksData: sourceSnapshot.tasksData.map((task) => ({
        ...task,
        startDate: "2026-05-19T00:00:00.000Z",
        plannedDailyHours: { "2026-05-19": 8 },
      })),
    };
    const response = await fetchJson("/api/period-replans/preview-comparison?projectId=qa-period-approval", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        periodKind: "custom",
        rangeId: "current-week",
        periodLabel: "Current week",
        startDate: "2026-05-18",
        endDate: "2026-05-24",
        previewHash: "altered-source-preview",
        expectedProjectRevision: getProjectStateMetadata("qa-period-approval").projectRevision,
        beforeSnapshot: alteredSnapshot,
        afterProjectState: alteredSnapshot,
      }),
    });

    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.item.baseline.source, "current_gantt");
    assert.equal(response.body.item.comparison.changedTaskCount, 1);
    assert.notEqual(response.body.item.sourceStateHash, response.body.item.candidateStateHash);
  });

  it("does not build a comparison for an archived project", async () => {
    const sourceSnapshot = loadProjectState("qa-period-archived");
    const response = await fetchJson("/api/period-replans/preview-comparison?projectId=qa-period-archived", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        periodKind: "custom",
        rangeId: "current-week",
        periodLabel: "Current week",
        startDate: "2026-05-18",
        endDate: "2026-05-24",
        previewHash: "archived-preview",
        expectedProjectRevision: getProjectStateMetadata("qa-period-archived").projectRevision,
        beforeSnapshot: sourceSnapshot,
        afterProjectState: sourceSnapshot,
      }),
    });

    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.match(response.body.error, /archived/i);
  });

  it("counts both employees when a changed task is reassigned", () => {
    const baselineSnapshot = {
      ...baseState,
      resources: [
        ...baseState.resources,
        { ...baseState.resources[0], id: "res-2", firstName: "Petr" },
      ],
      tasksData: baseState.tasksData.map((task) => ({ ...task, assignedResources: ["res-1"] })),
    };
    const candidateSnapshot = {
      ...baselineSnapshot,
      assignments: baselineSnapshot.assignments.map((assignment) => ({ ...assignment, resourceId: "res-2" })),
      tasksData: baselineSnapshot.tasksData.map((task) => ({ ...task, assignedResources: ["res-2"] })),
    };
    const comparison = buildPeriodPlanSnapshotComparison({
      baselineSnapshot,
      candidateSnapshot,
      range: {
        id: "current-week",
        kind: "custom",
        label: "Current week",
        startDate: "2026-05-18",
        endDate: "2026-05-24",
      },
    });

    assert.equal(comparison.changedTaskCount, 1);
    assert.equal(comparison.affectedResourceCount, 2);
  });

  it("atomically applies and approves one immutable correct period version", async () => {
    const sourceSnapshot = loadProjectState("qa-period-approval");
    const previousDraft = createPmPlanDraft({
      scopeKind: "custom",
      scopeKey: "current-week",
      name: "P0 · Current week",
      snapshot: sourceSnapshot,
      rangeStart: "2026-05-18",
      rangeEnd: "2026-05-24",
      reason: "Исходный план",
    }, "qa-period-approval");
    approvePmPlanVersion(previousDraft.id, { reason: "План согласован" }, "qa-period-approval");
    assignCorrectPmPlanVersion(previousDraft.id, { reason: "Исходная корректная версия" }, "qa-period-approval");
    const previousCorrect = resolveCorrectPmPlanVersion("qa-period-approval", "custom", "current-week");
    const compare = await fetchJson("/gant/api/period-replans/preview-comparison?projectId=qa-period-approval", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        periodKind: "custom",
        rangeId: "current-week",
        periodLabel: "Current week",
        startDate: "2026-05-18",
        endDate: "2026-05-24",
        previewHash: "approval-preview",
        expectedProjectRevision: getProjectStateMetadata("qa-period-approval").projectRevision,
        beforeSnapshot: sourceSnapshot,
        afterProjectState: afterState,
      }),
    });
    assert.equal(compare.status, 200, JSON.stringify(compare.body));

    const payload = {
      ...applyPayload(undefined, sourceSnapshot, afterState),
      id: undefined,
      rangeId: "current-week",
      periodLabel: "Current week",
      previewHash: "approval-preview",
      expectedProjectRevision: compare.body.item.sourceProjectRevision,
      optimizationReceipt: buildOptimizationReceipt(
        "qa-period-approval",
        compare.body.item.sourceProjectRevision,
        "approval",
      ),
      manifest: {
        ...certifiedManifest(sourceSnapshot, { ...sourceSnapshot, ...afterState }, compare.body.item.sourceProjectRevision, "approval-preview"),
        previewHash: "approval-preview",
        budgetConstraints: [{ id: "limit-1", budgetLimit: 1000, totalCost: 800 }],
      },
      approval: {
        name: "P1 · Current week",
        reason: "План проверен PM",
        idempotencyKey: "qa-period-approval-key",
        comparisonHash: compare.body.item.comparisonHash,
      },
    };
    attachPeriodReplanEvidenceFixture(payload, sourceSnapshot, "qa-period-approval", compare.body.item.sourceProjectRevision);
    const first = await fetchJson("/api/period-replans/apply?projectId=qa-period-approval", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    assert.equal(first.body.item.summary.approval.name, "P1 · Current week");
    assert.equal(
      first.body.item.projectRevision,
      getProjectStateMetadata("qa-period-approval").projectRevision
    );
    assert.equal(loadProjectState("qa-period-approval").tasksData[0].startDate.slice(0, 10), "2026-05-20");
    assert.deepEqual(loadProjectState("qa-period-approval").planningPolicy, replannedPlanningPolicy);
    assert.deepEqual(
      loadPeriodPlanVersion(first.body.item.summary.afterVersionId, "qa-period-approval").payload.snapshot.planningPolicy,
      replannedPlanningPolicy
    );
    const correct = resolveCorrectPmPlanVersion("qa-period-approval", "custom", "current-week");
    assert.equal(correct.id, first.body.item.summary.approval.versionId);
    assert.equal(correct.status, "approved");

    const replay = await fetchJson("/gant/api/period-replans/apply?projectId=qa-period-approval", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    assert.equal(replay.status, 201);
    assert.equal(replay.body.item.id, first.body.item.id);
    assert.deepEqual(replay.body.item.terminalReceipt, first.body.item.terminalReceipt);
    assert.equal(listPmPlanVersions("qa-period-approval", "custom", "current-week").length, 2);

    const availability = await fetchJson(`/gant/api/period-replans/${first.body.item.id}/rollback-availability?projectId=qa-period-approval`);
    assert.equal(availability.body.item.canRollback, true, JSON.stringify(availability.body));
    assert.equal(availability.body.item.currentAssignmentId, first.body.item.summary.approval.assignmentId);
    const rollbackInput = { idempotencyKey: "qa-approval-rollback", expectedProjectRevision: availability.body.item.expectedProjectRevision,
      beforeSnapshotHash: availability.body.item.beforeSnapshotHash, expectedAssignmentId: availability.body.item.currentAssignmentId };
    const rollback = await fetchJson(`/api/period-replans/${first.body.item.id}/rollback?projectId=qa-period-approval`, {
      method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(rollbackInput),
    });
    assert.equal(rollback.status, 200, JSON.stringify(rollback.body));
    assert.equal(loadProjectState("qa-period-approval").tasksData[0].name, "Original task");
    assert.deepEqual(loadProjectState("qa-period-approval").planningPolicy, basePlanningPolicy);
    assert.equal(
      resolveCorrectPmPlanVersion("qa-period-approval", "custom", "current-week").id,
      previousCorrect.id
    );
    assert.equal(
      listPmPlanVersions("qa-period-approval", "custom", "current-week")
        .find((version) => version.id === first.body.item.summary.approval.versionId)?.isCorrect,
      false
    );
    const restored = loadProjectState("qa-period-approval");
    const restoredRevision = getProjectStateMetadata("qa-period-approval").projectRevision;
    const applyAfterRollback = await fetchJson("/api/period-replans/apply?projectId=qa-period-approval", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    assert.equal(applyAfterRollback.status, 201, JSON.stringify(applyAfterRollback.body));
    assert.deepEqual(applyAfterRollback.body.item.terminalReceipt, first.body.item.terminalReceipt);
    assert.equal(applyAfterRollback.body.item.currentProjectRevision, restoredRevision);
    assert.deepEqual(loadProjectState("qa-period-approval"), restored);
    const historicalApply = await fetchJson(`/api/period-replans/${first.body.item.id}/result?projectId=qa-period-approval&operation=apply`);
    assert.equal(historicalApply.status, 200, JSON.stringify(historicalApply.body));
    assert.equal(historicalApply.body.item.historical, true);
    assert.equal(historicalApply.body.item.snapshot.tasksData[0].startDate.slice(0, 10), "2026-05-20");
    const rollbackReadback = await fetchJson(`/gant/api/period-replans/${first.body.item.id}/result?projectId=qa-period-approval&operation=rollback`);
    assert.equal(rollbackReadback.status, 200, JSON.stringify(rollbackReadback.body));
    assert.equal(rollbackReadback.body.item.historical, false);
    assert.deepEqual(rollbackReadback.body.item.snapshot, JSON.parse(JSON.stringify(restored)));
    saveProjectState({ ...restored, projectName: "Later edit after rollback" }, "qa-period-approval");
    const laterRevision = getProjectStateMetadata("qa-period-approval").projectRevision;
    const replayRollback = await fetchJson(`/api/period-replans/${first.body.item.id}/rollback?projectId=qa-period-approval`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rollbackInput),
    });
    assert.equal(replayRollback.status, 200, JSON.stringify(replayRollback.body));
    assert.deepEqual(replayRollback.body.item.terminalReceipt, rollback.body.item.terminalReceipt);
    assert.equal(replayRollback.body.item.currentProjectRevision, laterRevision);
    assert.equal(loadProjectState("qa-period-approval").projectName, "Later edit after rollback");
    const differentIntent = await fetchJson(`/api/period-replans/${first.body.item.id}/rollback?projectId=qa-period-approval`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...rollbackInput, idempotencyKey: "different-intent" }),
    });
    assert.equal(differentIntent.status, 409);
    assert.equal(differentIntent.body.code, "PERIOD_REPLAN_IDEMPOTENCY_CONFLICT");
  });

  it("applies a replan from stale client import history without changing reversible import data", async () => {
    const importProjectId = "qa-period-protected-import";
    saveProjectState(baseState, importProjectId);
    applyProjectChanges({
      write: {
        changeId: "qa-period-payment-import",
        baseProjectRevision: getProjectStateMetadata(importProjectId).projectRevision,
      },
      project: {
        name: baseState.projectName,
        startDate: baseState.projectStartDate,
      },
      changes: {
        resourcePayments: {
          upsert: [{
            id: "payment-imported",
            resourceId: "res-1",
            date: "2026-05-18T00:00:00.000Z",
            amount: 250,
          }],
        },
      },
      importOperation: {
        type: "apply",
        kind: "payment-csv",
        entry: {
          id: "payment-import-history",
          kind: "payment-csv",
          importedAt: "2026-05-18T12:00:00.000Z",
          sourceHash: "payment-import-source",
          sourceFileName: "payments.csv",
          previewHours: null,
          actualHours: null,
          previewAccruedAmount: null,
          actualAccruedAmount: null,
          previewPaidAmount: 250,
          actualPaidAmount: 250,
        },
      },
    }, importProjectId);

    const sourceSnapshot = loadProjectState(importProjectId);
    const historyBefore = structuredClone(sourceSnapshot.importHistory);
    const inspectionDb = new Database(dbPath, { readonly: true });
    const rollbackBefore = inspectionDb.prepare(`
      SELECT applied_revision, schema_version, manifest_json, checksum, size_bytes
      FROM project_import_rollbacks
      WHERE project_id = ? AND import_id = ?
    `).get(importProjectId, "payment-import-history");
    inspectionDb.close();
    assert.ok(rollbackBefore);

    const staleClientCandidate = {
      ...sourceSnapshot,
      tasksData: afterState.tasksData,
      assignments: afterState.assignments,
      resourceCalendars: afterState.resourceCalendars,
      planningPolicy: afterState.planningPolicy,
      importHistory: [],
    };
    const compare = await fetchJson(`/api/period-replans/preview-comparison?projectId=${importProjectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        periodKind: "custom",
        rangeId: "current-week",
        periodLabel: "Current week",
        startDate: "2026-05-18",
        endDate: "2026-05-24",
        previewHash: "protected-import-preview",
        expectedProjectRevision: getProjectStateMetadata(importProjectId).projectRevision,
        beforeSnapshot: sourceSnapshot,
        afterProjectState: staleClientCandidate,
      }),
    });
    assert.equal(compare.status, 200, JSON.stringify(compare.body));

    const apply = await fetchJson(`/api/period-replans/apply?projectId=${importProjectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(attachPeriodReplanEvidenceFixture({
        ...applyPayload(undefined, sourceSnapshot, staleClientCandidate),
        id: undefined,
        rangeId: "current-week",
        periodLabel: "Current week",
        previewHash: "protected-import-preview",
        expectedProjectRevision: compare.body.item.sourceProjectRevision,
        optimizationReceipt: buildOptimizationReceipt(
          importProjectId,
          compare.body.item.sourceProjectRevision,
          "protected-import",
        ),
        manifest: certifiedManifest(sourceSnapshot, staleClientCandidate, compare.body.item.sourceProjectRevision, "protected-import-preview"),
        approval: {
          name: "P1 · Current week",
          reason: "Проверка защищённого импорта",
          idempotencyKey: "qa-period-protected-import-key",
          comparisonHash: compare.body.item.comparisonHash,
        },
      }, sourceSnapshot, importProjectId, compare.body.item.sourceProjectRevision)),
    });

    assert.equal(apply.status, 201, JSON.stringify(apply.body));
    const stateAfter = loadProjectState(importProjectId);
    assert.equal(stateAfter.tasksData[0].startDate.slice(0, 10), "2026-05-20");
    assert.deepEqual(stateAfter.importHistory, historyBefore);
    const afterVersion = loadPeriodPlanVersion(apply.body.item.summary.afterVersionId, importProjectId);
    const expectedMaterializedSnapshot = {
      ...sourceSnapshot,
      tasksData: staleClientCandidate.tasksData.map((task) => ({ ...sourceSnapshot.tasksData.find((item) => item.id === task.id), ...task })),
      assignments: staleClientCandidate.assignments,
      resourceCalendars: staleClientCandidate.resourceCalendars,
      planningPolicy: staleClientCandidate.planningPolicy,
    };
    assert.deepEqual(
      afterVersion.payload.snapshot,
      JSON.parse(JSON.stringify(expectedMaterializedSnapshot)),
    );
    assert.equal(
      apply.body.item.summary.comparison.candidateStateHash,
      compare.body.item.candidateStateHash,
    );
    const verificationDb = new Database(dbPath, { readonly: true });
    const rollbackAfter = verificationDb.prepare(`
      SELECT applied_revision, schema_version, manifest_json, checksum, size_bytes
      FROM project_import_rollbacks
      WHERE project_id = ? AND import_id = ?
    `).get(importProjectId, "payment-import-history");
    verificationDb.close();
    assert.deepEqual(rollbackAfter, rollbackBefore);

    const revisionBeforeUnsafeSave = getProjectStateMetadata(importProjectId).projectRevision;
    assert.throws(
      () => saveProjectState({ ...stateAfter, importHistory: [] }, importProjectId),
      (error) => error?.code === "IMPORT_HISTORY_PROTECTED",
    );
    assert.equal(
      getProjectStateMetadata(importProjectId).projectRevision,
      revisionBeforeUnsafeSave,
    );

    applyProjectChanges({
      write: {
        changeId: "qa-period-payment-import-rollback",
        baseProjectRevision: revisionBeforeUnsafeSave,
      },
      project: {
        name: stateAfter.projectName,
        startDate: stateAfter.projectStartDate,
      },
      changes: {},
      importOperation: {
        type: "rollback",
        importId: "payment-import-history",
      },
    }, importProjectId);

    const stateAfterImportRollback = loadProjectState(importProjectId);
    assert.equal(stateAfterImportRollback.tasksData[0].startDate.slice(0, 10), "2026-05-20");
    assert.deepEqual(stateAfterImportRollback.planningPolicy, replannedPlanningPolicy);
    assert.equal(
      stateAfterImportRollback.resourcePayments.some((payment) => payment.id === "payment-imported"),
      false,
    );
    assert.deepEqual(stateAfterImportRollback.importHistory, []);
  });

  it("returns the terminal approval receipt after a newer save without applying the old snapshot again", async () => {
    const sourceSnapshot = loadProjectState("qa-period-replay");
    const compare = await fetchJson("/api/period-replans/preview-comparison?projectId=qa-period-replay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        periodKind: "custom",
        rangeId: "current-week",
        periodLabel: "Current week",
        startDate: "2026-05-18",
        endDate: "2026-05-24",
        previewHash: "replay-preview",
        expectedProjectRevision: getProjectStateMetadata("qa-period-replay").projectRevision,
        beforeSnapshot: sourceSnapshot,
        afterProjectState: afterState,
      }),
    });
    assert.equal(compare.status, 200, JSON.stringify(compare.body));
    const payload = {
      ...applyPayload(undefined, sourceSnapshot, afterState),
      id: undefined,
      rangeId: "current-week",
      periodLabel: "Current week",
      previewHash: "replay-preview",
      expectedProjectRevision: compare.body.item.sourceProjectRevision,
      optimizationReceipt: buildOptimizationReceipt(
        "qa-period-replay",
        compare.body.item.sourceProjectRevision,
        "replay",
      ),
      manifest: certifiedManifest(sourceSnapshot, { ...sourceSnapshot, ...afterState }, compare.body.item.sourceProjectRevision, "replay-preview"),
      approval: {
        name: "P1 · Replay",
        reason: "Проверка повтора",
        idempotencyKey: "qa-period-replay-key",
        comparisonHash: compare.body.item.comparisonHash,
      },
    };
    attachPeriodReplanEvidenceFixture(payload, sourceSnapshot, "qa-period-replay", compare.body.item.sourceProjectRevision);
    const applied = await fetchJson("/api/period-replans/apply?projectId=qa-period-replay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    assert.equal(applied.status, 201, JSON.stringify(applied.body));

    saveProjectState(secondAfterState, "qa-period-replay");
    const replay = await fetchJson("/api/period-replans/apply?projectId=qa-period-replay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    assert.equal(replay.status, 201, JSON.stringify(replay.body));
    assert.deepEqual(replay.body.item.terminalReceipt, applied.body.item.terminalReceipt);
    assert.equal(replay.body.item.currentProjectRevision, getProjectStateMetadata("qa-period-replay").projectRevision);
    assert.equal(loadProjectState("qa-period-replay").tasksData[0].startDate.slice(0, 10), "2026-05-21");
    const conflict = await fetchJson("/api/period-replans/apply?projectId=qa-period-replay", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, afterProjectState: { ...payload.afterProjectState, projectName: "Different payload" } }),
    });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, "PERIOD_REPLAN_IDEMPOTENCY_CONFLICT");
    const unavailable = await fetchJson(`/api/period-replans/${applied.body.item.id}/rollback-availability?projectId=qa-period-replay`);
    assert.equal(unavailable.body.item.canRollback, false);
    assert.equal(unavailable.body.item.reasonCode, "PERIOD_REPLAN_ROLLBACK_STALE");
    const rollback = await fetchJson(`/api/period-replans/${applied.body.item.id}/rollback?projectId=qa-period-replay`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idempotencyKey: "stale-rollback",
        expectedProjectRevision: applied.body.item.projectRevision, beforeSnapshotHash: applied.body.item.summary.rawSourceHash }),
    });
    assert.equal(rollback.status, 409);
    assert.equal(loadProjectState("qa-period-replay").tasksData[0].startDate.slice(0, 10), "2026-05-21");
  });

  it("blocks altered rollback sources and missing history versions without a partial write", async () => {
    for (const fault of ["source", "version"]) {
      const targetId = `qa-period-rollback-${fault}`;
      saveProjectState(baseState, targetId);
      const payload = applyPayload(`operation-${fault}`, baseState, afterState, targetId);
      const applied = await fetchJson(`/api/period-replans/apply?projectId=${targetId}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      assert.equal(applied.status, 201, JSON.stringify(applied.body));
      const availability = await fetchJson(`/api/period-replans/${applied.body.item.id}/rollback-availability?projectId=${targetId}`);
      assert.equal(availability.body.item.canRollback, true);
      const current = loadProjectState(targetId);
      const revision = getProjectStateMetadata(targetId).projectRevision;
      const inspection = new Database(dbPath);
      try {
        if (fault === "source") inspection.prepare("UPDATE period_replans SET before_snapshot_json = ? WHERE project_id = ? AND id = ?")
          .run(JSON.stringify({ ...baseState, projectName: "Corrupted source" }), targetId, applied.body.item.id);
        else inspection.prepare("UPDATE period_plan_versions SET payload = '{}' WHERE project_id = ? AND id = ?")
          .run(targetId, applied.body.item.summary.beforeVersionId);
      } finally { inspection.close(); }
      const unavailable = await fetchJson(`/gant/api/period-replans/${applied.body.item.id}/rollback-availability?projectId=${targetId}`);
      assert.equal(unavailable.body.item.canRollback, false);
      assert.equal(unavailable.body.item.reasonCode, fault === "source" ? "PERIOD_REPLAN_ROLLBACK_UNVERIFIED" : "PERIOD_REPLAN_ROLLBACK_VERSION_MISSING");
      const rollback = await fetchJson(`/api/period-replans/${applied.body.item.id}/rollback?projectId=${targetId}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idempotencyKey: "corrupt-rollback",
          expectedProjectRevision: revision, beforeSnapshotHash: availability.body.item.beforeSnapshotHash }),
      });
      assert.equal(rollback.status, 400);
      assert.deepEqual(loadProjectState(targetId), current);
      assert.equal(getProjectStateMetadata(targetId).projectRevision, revision);
      const listing = await fetchJson(`/api/period-replans?projectId=${targetId}`);
      assert.equal(listing.body.items[0].status, "applied");
      assert.equal(listing.body.items[0].summary.rollbackReceipt, undefined);
    }
  });

  it("rejects approval of an incomplete optimization result without changing the project", async () => {
    const incompleteProjectId = "qa-period-incomplete";
    const sourceSnapshot = loadProjectState(incompleteProjectId);
    const sourceRevision = getProjectStateMetadata(incompleteProjectId).projectRevision;
    const compare = await fetchJson(`/api/period-replans/preview-comparison?projectId=${incompleteProjectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        periodKind: "custom",
        rangeId: "current-week",
        periodLabel: "Current week",
        startDate: "2026-05-18",
        endDate: "2026-05-24",
        previewHash: "incomplete-preview",
        expectedProjectRevision: sourceRevision,
        beforeSnapshot: sourceSnapshot,
        afterProjectState: afterState,
      }),
    });
    assert.equal(compare.status, 200, JSON.stringify(compare.body));
    const optimizationReceipt = buildOptimizationReceipt(
      incompleteProjectId,
      sourceRevision,
      "incomplete",
    );
    optimizationReceipt.executionState = "paused_progress";
    optimizationReceipt.completeness = "partial";

    const response = await fetchJson(`/api/period-replans/apply?projectId=${incompleteProjectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...applyPayload(undefined, sourceSnapshot, afterState),
        rangeId: "current-week",
        previewHash: "incomplete-preview",
        expectedProjectRevision: sourceRevision,
        manifest: { previewHash: "incomplete-preview", budgetConstraints: [] },
        optimizationReceipt,
        approval: {
          name: "Incomplete plan",
          reason: "Must be rejected",
          idempotencyKey: "qa-period-incomplete-key",
          comparisonHash: compare.body.item.comparisonHash,
        },
      }),
    });

    assert.equal(response.status, 400, JSON.stringify(response.body));
    assert.match(response.body.error, /incomplete or invalid/i);
    assert.equal(loadProjectState(incompleteProjectId).tasksData[0].name, "Original task");
    assert.equal(getProjectStateMetadata(incompleteProjectId).projectRevision, sourceRevision);
  });

  it("saves current project state as a period plan version snapshot", async () => {
    const response = await fetchJson(`/api/period-plans/snapshot?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "custom",
        rangeId: "current-week",
        label: "Manual current plan",
        startDate: "2026-05-18",
        endDate: "2026-05-24",
      }),
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.item.source, "manual_snapshot");
    assert.equal(response.body.item.payload.versionKind, "manual");
    assert.equal(response.body.item.payload.snapshot.tasksData[0].name, "Original task");
  });

  it("saves a provided scenario snapshot as a period plan version without changing the project", async () => {
    const response = await fetchJson(`/api/period-plans/snapshot?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "custom",
        rangeId: "scenario:qa:hash",
        label: "Scenario plan",
        source: "scenario_snapshot",
        versionKind: "scenario",
        snapshot: afterState,
        manifest: {
          scenarioId: "scenario-qa",
          scenarioName: "Scenario QA",
          scheduleInputHash: "hash",
        },
      }),
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.item.source, "scenario_snapshot");
    assert.equal(response.body.item.payload.versionKind, "scenario");
    assert.equal(response.body.item.payload.manifest.scenarioId, "scenario-qa");
    assert.equal(response.body.item.payload.snapshot.tasksData[0].startDate.slice(0, 10), "2026-05-20");
    assert.equal(loadProjectState(projectId).tasksData[0].name, "Original task");
  });

  it("atomically transfers a scenario snapshot with both plan artifacts and a final revision acknowledgment", async () => {
    const transferProjectId = "qa-scenario-transfer";
    saveProjectState({
      ...baseState,
      roles: [{ id: "role-preserved", name: "Preserved role", color: "#123456" }],
      taskTypes: [{
        id: "type-preserved",
        name: "Preserved task type",
        preferredRoleIds: ["role-preserved"],
        defaultUnits: 1,
      }],
      resourceRates: [{
        id: "rate-preserved",
        resourceId: "res-1",
        effectiveDate: "2026-05-01",
        hourlyRate: 125,
      }],
      resourcePayments: [{
        id: "payment-preserved",
        resourceId: "res-1",
        amount: 250,
        date: "2026-05-18",
      }],
      serviceExpenses: [{
        id: "expense-preserved",
        name: "Preserved expense",
        amount: 50,
        date: "2026-05-18T00:00:00.000Z",
      }],
      importHistory: [{
        id: "history-preserved",
        kind: "payment-csv",
        importedAt: "2026-05-18T12:00:00.000Z",
        sourceHash: null,
        sourceFileName: null,
        previewHours: null,
        actualHours: null,
        previewAccruedAmount: null,
        actualAccruedAmount: null,
        previewPaidAmount: 250,
        actualPaidAmount: 250,
      }],
    }, transferProjectId);
    const before = getProjectStateMetadata(transferProjectId);

    const response = await fetchJson(`/api/period-plans/scenario-transfer?projectId=${transferProjectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "custom",
        rangeId: "scenario:qa:atomic",
        label: "Scenario atomic plan",
        source: "scenario_snapshot",
        versionKind: "scenario",
        snapshot: afterState,
        baselineName: "Scenario atomic baseline",
        manifest: { scenarioId: "scenario-atomic" },
        write: {
          changeId: "scenario-transfer-atomic",
          baseProjectRevision: before.projectRevision,
          baseViewRevision: before.viewRevision,
        },
      }),
    });

    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.acknowledgment.ok, true);
    assert.equal(response.body.acknowledgment.changeId, "scenario-transfer-atomic");
    assert.ok(response.body.acknowledgment.projectRevision > before.projectRevision);
    assert.equal(response.body.item.source, "scenario_snapshot");
    assert.equal(response.body.baseline.name, "Scenario atomic baseline");
    const transferredState = loadProjectState(transferProjectId);
    assert.equal(transferredState.tasksData[0].startDate.slice(0, 10), "2026-05-20");
    assert.equal(transferredState.roles[0].id, "role-preserved");
    assert.equal(transferredState.taskTypes[0].id, "type-preserved");
    assert.equal(transferredState.resourceRates[0].id, "rate-preserved");
    assert.equal(transferredState.resourcePayments[0].id, "payment-preserved");
    assert.equal(transferredState.serviceExpenses[0].id, "expense-preserved");
    assert.equal(transferredState.importHistory[0].id, "history-preserved");
    assert.equal(listPeriodPlanVersions(transferProjectId).length, 1);
    assert.equal(listPlanBaselines(transferProjectId).length, 1);
  });

  it("rolls back the complete scenario transfer when its project revision is stale", async () => {
    const transferProjectId = "qa-scenario-transfer-stale";
    saveProjectState(baseState, transferProjectId);
    const staleRevision = getProjectStateMetadata(transferProjectId).projectRevision;
    saveProjectState(secondAfterState, transferProjectId);
    const before = getProjectStateMetadata(transferProjectId);

    const response = await fetchJson(`/api/period-plans/scenario-transfer?projectId=${transferProjectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "custom",
        rangeId: "scenario:qa:stale",
        label: "Stale scenario plan",
        source: "scenario_snapshot",
        versionKind: "scenario",
        snapshot: afterState,
        baselineName: "Stale scenario baseline",
        manifest: { scenarioId: "scenario-stale" },
        write: {
          changeId: "scenario-transfer-stale",
          baseProjectRevision: staleRevision,
          baseViewRevision: before.viewRevision,
        },
      }),
    });

    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(response.body.code, "PROJECT_REVISION_CONFLICT");
    assert.equal(loadProjectState(transferProjectId).tasksData[0].startDate.slice(0, 10), "2026-05-21");
    assert.equal(listPeriodPlanVersions(transferProjectId).length, 0);
    assert.equal(listPlanBaselines(transferProjectId).length, 0);
    assert.equal(getProjectStateMetadata(transferProjectId).projectRevision, before.projectRevision);
  });

  it("rolls back project state when period plan creation fails after the state write", () => {
    const transferProjectId = "qa-scenario-transfer-late-failure";
    saveProjectState(baseState, transferProjectId);
    const before = getProjectStateMetadata(transferProjectId);

    assert.throws(
      () => commitScenarioTransferPlan(
        {
          snapshot: afterState,
          baselineName: "Late failure baseline",
          write: {
            changeId: "scenario-transfer-late-failure",
            baseProjectRevision: before.projectRevision,
            baseViewRevision: before.viewRevision,
          },
          periodPlan: {
            kind: "custom",
            rangeId: "scenario:qa:late-failure",
            label: "Late failure plan",
            status: "published",
            baselineId: "scenario_snapshot",
            source: "scenario_snapshot",
            startDate: null,
            endDate: null,
            payload: { snapshot: afterState },
            markdown: "",
          },
        },
        transferProjectId
      ),
      /NOT NULL constraint failed/
    );

    assert.equal(loadProjectState(transferProjectId).tasksData[0].name, "Original task");
    assert.equal(listPeriodPlanVersions(transferProjectId).length, 0);
    assert.equal(listPlanBaselines(transferProjectId).length, 0);
    assert.equal(getProjectStateMetadata(transferProjectId).projectRevision, before.projectRevision);
  });

  it("rejects apply when preview manifest contains exceeded hard budget", async () => {
    const payload = applyPayload("replan-budget-blocked", baseState, afterState);
    payload.manifest.budgetConstraints = [
      {
        id: "limit-1",
        label: "Limit",
        budgetLimit: 100,
        totalCost: 800,
        remainingBudget: -700,
      },
    ];

    const response = await fetchJson(`/api/period-replans/apply?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    assert.equal(response.status, 400);
    assert.match(response.body.error, /budget/i);
    assert.equal(loadProjectState(projectId).tasksData[0].name, "Original task");
  });

  it("applies, lists, rejects older rollback, and restores latest snapshot", async () => {
    const firstApply = await fetchJson(`/api/period-replans/apply?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(applyPayload("replan-1", baseState, afterState)),
    });
    assert.equal(firstApply.status, 201, JSON.stringify(firstApply.body));
    assert.equal(firstApply.body.item.id, "replan-1");
    assert.equal(firstApply.body.item.summary.beforeVersionId, "replan-1-before");
    assert.equal(firstApply.body.item.summary.afterVersionId, "replan-1-after");
    assert.equal(loadProjectState(projectId).tasksData[0].startDate.slice(0, 10), "2026-05-20");
    assert.equal(loadProjectState(projectId).resourceCalendars[0].exceptions.length, 1);

    const versionsAfterFirstApply = listPeriodPlanVersions(projectId);
    assert.ok(versionsAfterFirstApply.some((item) => item.id === "replan-1-before"));
    assert.ok(versionsAfterFirstApply.some((item) => item.id === "replan-1-after"));
    const beforeVersion = loadPeriodPlanVersion("replan-1-before", projectId);
    const afterVersion = loadPeriodPlanVersion("replan-1-after", projectId);
    assert.equal(beforeVersion.source, "period_replan_before");
    assert.equal(afterVersion.source, "period_replan_after");
    assert.equal(beforeVersion.payload.versionKind, "before_replan");
    assert.equal(afterVersion.payload.versionKind, "after_replan");
    assert.equal(beforeVersion.payload.snapshot.tasksData[0].name, "Original task");
    assert.equal(afterVersion.payload.snapshot.tasksData[0].startDate.slice(0, 10), "2026-05-20");
    assert.equal(afterVersion.payload.baselineVersionId, "manual-baseline");
    assert.equal(afterVersion.payload.manifest.previewHash, "hash-replan-1");

    const secondApply = await fetchJson(`/gant/api/period-replans/apply?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(applyPayload("replan-2", afterState, secondAfterState)),
    });
    assert.equal(secondApply.status, 201);
    assert.equal(loadProjectState(projectId).tasksData[0].startDate.slice(0, 10), "2026-05-21");

    const list = await fetchJson(`/api/period-replans?projectId=${projectId}`);
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.items.map((item) => item.id), ["replan-2", "replan-1"]);
    assert.equal(list.body.items[0].summary.changedTaskIds[0], "task-1");
    assert.equal(list.body.items[0].warnings[0], "deficit warning");

    const oldRollback = await fetchJson(`/api/period-replans/replan-1/rollback?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idempotencyKey: "rollback-1",
        expectedProjectRevision: firstApply.body.item.projectRevision, beforeSnapshotHash: firstApply.body.item.summary.rawSourceHash }),
    });
    assert.equal(oldRollback.status, 409);
    assert.equal(loadProjectState(projectId).tasksData[0].startDate.slice(0, 10), "2026-05-21");

    const rollback = await fetchJson(`/gant/api/period-replans/replan-2/rollback?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idempotencyKey: "rollback-2",
        expectedProjectRevision: secondApply.body.item.projectRevision, beforeSnapshotHash: secondApply.body.item.summary.rawSourceHash }),
    });
    assert.equal(rollback.status, 200);
    assert.equal(rollback.body.item.status, "rolled_back");
    assert.equal(loadProjectState(projectId).tasksData[0].startDate.slice(0, 10), "2026-05-20");
    assert.equal(loadProjectState(projectId).resourceCalendars[0].exceptions.length, 1);
  });
});
