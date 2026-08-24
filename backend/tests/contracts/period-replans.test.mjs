import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);

const dbPath = path.resolve(process.cwd(), "tmp", `qa-period-replans-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const {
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
const { createApp } = require("../../src/index");

let server;
let baseUrl = "";

const projectId = "qa-period-replans";

const basePlanningPolicy = {
  activeBlockLimitPerResource: 3,
  deadlineBufferMode: "none",
  deadlineBufferValue: 0,
  source: "scenario",
  sourceScenarioId: "scenario-3",
};

const replannedPlanningPolicy = {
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
  assignments: [],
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
      name: "Replanned task",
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
      name: "Second replan",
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

const applyPayload = (id, beforeSnapshot, afterProjectState) => ({
  id,
  baselineVersionId: "manual-baseline",
  periodKind: "custom",
  periodLabel: "Custom",
  startDate: "2026-05-18",
  endDate: "2026-05-24",
  freezeMode: "boundary",
  freezeBoundary: "2026-05-18",
  budgetTotal: 1000,
  oldDeadline: "2026-05-18",
  newDeadline: "2026-05-20",
  previewHash: `hash-${id}`,
  warnings: ["deficit warning"],
  summary: { changedTaskIds: ["task-1"] },
  manifest: {
    previewHash: `hash-${id}`,
    budgetConstraints: [{ id: "limit-1", budgetLimit: 1000, totalCost: 800 }],
  },
  beforeSnapshot,
  afterProjectState,
});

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
    assert.match(response.body.error, /source is stale/i);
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
    assert.equal(loadProjectState("qa-period-approval").tasksData[0].name, "Replanned task");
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
    assert.equal(listPmPlanVersions("qa-period-approval", "custom", "current-week").length, 2);

    const rollback = await fetchJson(`/api/period-replans/${first.body.item.id}/rollback?projectId=qa-period-approval`, {
      method: "POST",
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
  });

  it("rejects an idempotent approval replay after a newer project save", async () => {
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
      manifest: { previewHash: "replay-preview", budgetConstraints: [] },
      approval: {
        name: "P1 · Replay",
        reason: "Проверка повтора",
        idempotencyKey: "qa-period-replay-key",
        comparisonHash: compare.body.item.comparisonHash,
      },
    };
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
    assert.equal(replay.status, 409, JSON.stringify(replay.body));
    assert.match(replay.body.error, /source is stale/i);
    assert.equal(loadProjectState("qa-period-replay").tasksData[0].name, "Second replan");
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
    assert.equal(response.body.item.payload.snapshot.tasksData[0].name, "Replanned task");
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
    assert.equal(transferredState.tasksData[0].name, "Replanned task");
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
    assert.equal(loadProjectState(transferProjectId).tasksData[0].name, "Second replan");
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
    assert.equal(firstApply.status, 201);
    assert.equal(firstApply.body.item.id, "replan-1");
    assert.equal(firstApply.body.item.summary.beforeVersionId, "replan-1-before");
    assert.equal(firstApply.body.item.summary.afterVersionId, "replan-1-after");
    assert.equal(loadProjectState(projectId).tasksData[0].name, "Replanned task");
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
    assert.equal(afterVersion.payload.snapshot.tasksData[0].name, "Replanned task");
    assert.equal(afterVersion.payload.baselineVersionId, "manual-baseline");
    assert.equal(afterVersion.payload.manifest.previewHash, "hash-replan-1");

    const secondApply = await fetchJson(`/gant/api/period-replans/apply?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(applyPayload("replan-2", afterState, secondAfterState)),
    });
    assert.equal(secondApply.status, 201);
    assert.equal(loadProjectState(projectId).tasksData[0].name, "Second replan");

    const list = await fetchJson(`/api/period-replans?projectId=${projectId}`);
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.items.map((item) => item.id), ["replan-2", "replan-1"]);
    assert.equal(list.body.items[0].summary.changedTaskIds[0], "task-1");
    assert.equal(list.body.items[0].warnings[0], "deficit warning");

    const oldRollback = await fetchJson(`/api/period-replans/replan-1/rollback?projectId=${projectId}`, {
      method: "POST",
    });
    assert.equal(oldRollback.status, 409);
    assert.equal(loadProjectState(projectId).tasksData[0].name, "Second replan");

    const rollback = await fetchJson(`/gant/api/period-replans/replan-2/rollback?projectId=${projectId}`, {
      method: "POST",
    });
    assert.equal(rollback.status, 200);
    assert.equal(rollback.body.item.status, "rolled_back");
    assert.equal(loadProjectState(projectId).tasksData[0].name, "Replanned task");
    assert.equal(loadProjectState(projectId).resourceCalendars[0].exceptions.length, 1);
  });
});
