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
  listPeriodPlanVersions,
  loadPeriodPlanVersion,
} = require("../../src/db");
const { createApp } = require("../../src/index");

let server;
let baseUrl = "";

const projectId = "qa-period-replans";

const baseState = {
  projectName: "Period Replan QA",
  projectStartDate: "2026-05-18T00:00:00.000Z",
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

before(() => {
  initDb();
  saveProjectState(baseState, projectId);
  const app = createApp();
  server = app.listen(0);
  const address = server.address();
  assert(address && typeof address === "object" && typeof address.port === "number");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => {
  if (server) server.close();
  [dbPath, `${dbPath}-wal`, `${dbPath}-shm`].forEach((filePath) => {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  });
});

describe("period replans API", () => {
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
