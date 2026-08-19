import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");
const dbPath = path.resolve(process.cwd(), "tmp", `qa-manual-pm-plan-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const {
  approvePmPlanVersion,
  assignCorrectPmPlanVersion,
  createPeriodPlanVersion,
  createPmPlanDraft,
  getProjectStateMetadata,
  initDb,
  listPmPlanVersions,
  loadPlanBaselineRecord,
  loadProjectState,
  resolveCorrectPmPlanVersion,
  saveProjectState,
} = require("../../src/db");
const { createApp } = require("../../src/index");
const { buildPmPlanManifest } = require("../../src/pmKpi");

const createState = (taskName = "Task 1") => ({
  projectName: "Manual PM Plan QA",
  projectStartDate: "2026-04-01T00:00:00.000Z",
  groups: [{ id: "group-1", name: "Group", color: "#000", isCollapsed: false, order: 1 }],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [
    {
      id: "res-1", firstName: "Anna", lastName: "QA", nickname: "", telegramTag: "",
      roleId: null, color: "#111", maxUnits: 100, hourlyRate: 10, isActive: true,
    },
    {
      id: "res-2", firstName: "Boris", lastName: "QA", nickname: "", telegramTag: "",
      roleId: null, color: "#222", maxUnits: 100, hourlyRate: 20, isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [
    { id: "service-1", name: "Service", date: "2026-04-02", amount: 5, kind: "plan", note: "" },
  ],
  assignments: [
    { taskId: "task-1", resourceId: "res-1", units: 100, actualHours: 0, actualDaily: {} },
    { taskId: "task-2", resourceId: "res-1", units: 100, actualHours: 0, actualDaily: {} },
    { taskId: "task-3", resourceId: "res-2", units: 100, actualHours: 0, actualDaily: {} },
  ],
  resourceCalendars: [],
  reportingPeriods: [
    {
      id: "cycle-1", kind: "cycle", label: "Cycle 1", order: 1, parentId: null,
      startDate: "2026-04-01T00:00:00.000Z", endDate: "2026-04-07T00:00:00.000Z",
    },
  ],
  tasksData: [
    {
      id: "task-1", name: taskName, startDate: "2026-04-01T00:00:00.000Z", duration: 1,
      dependencies: [], status: "todo", groupId: "group-1", parentId: null, isParent: false,
      isMilestone: false, isCollapsed: false, level: 0, order: 1, taskTypeId: null,
      workUnits: null, work: 4, assignedResources: ["res-1"], progress: 0, breakDates: [],
      manualWorkingDates: [], plannedDailyHours: { "2026-04-01": 4 }, segments: [], isCritical: false,
    },
    {
      id: "task-2", name: "Task 2", startDate: "2026-04-01T00:00:00.000Z", duration: 1,
      dependencies: [], status: "todo", groupId: "group-1", parentId: null, isParent: false,
      isMilestone: false, isCollapsed: false, level: 0, order: 2, taskTypeId: null,
      workUnits: null, work: 3, assignedResources: ["res-1"], progress: 0, breakDates: [],
      manualWorkingDates: [], plannedDailyHours: { "2026-04-01": 3 }, segments: [], isCritical: false,
    },
    {
      id: "task-3", name: "Task 3", startDate: "2026-04-02T00:00:00.000Z", duration: 1,
      dependencies: [], status: "todo", groupId: "group-1", parentId: null, isParent: false,
      isMilestone: false, isCollapsed: false, level: 0, order: 3, taskTypeId: null,
      workUnits: null, work: 5, assignedResources: ["res-2"], progress: 0, breakDates: [],
      manualWorkingDates: [], plannedDailyHours: { "2026-04-02": 5 }, segments: [], isCritical: false,
    },
  ],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  planningPolicy: { activeBlockLimitPerResource: 5, source: "manual", sourceScenarioId: null },
});

const createFoundationState = () => {
  const state = createState();
  return {
    ...state,
    assignments: [
      ...state.assignments,
      { taskId: "task-outside", resourceId: "res-2", units: 100, actualHours: 0, actualDaily: {} },
    ],
    tasksData: [
      ...state.tasksData,
      {
        id: "task-outside", name: "Outside selected cycle", startDate: "2026-05-01T00:00:00.000Z", duration: 1,
        dependencies: [], status: "todo", groupId: "group-1", parentId: null, isParent: false,
        isMilestone: false, isCollapsed: false, level: 0, order: 4, taskTypeId: null,
        workUnits: null, work: 2, assignedResources: ["res-2"], progress: 0, breakDates: [],
        manualWorkingDates: [], plannedDailyHours: { "2026-05-01": 2 }, segments: [], isCritical: false,
      },
    ],
  };
};

const createInput = (projectId, overrides = {}) => ({
  periodKind: "cycle",
  rangeId: "cycle-1",
  periodLabel: "Cycle 1",
  startDate: "2026-04-01",
  endDate: "2026-04-07",
  expectedProjectRevision: getProjectStateMetadata(projectId).projectRevision,
  activeBlockLimitPerResource: 1,
  absenceInputConfirmed: true,
  availabilityDrafts: [],
  budgetRows: [
    { id: "cycle-1", label: "Cycle 1", startDate: "2026-04-01", endDate: "2026-04-07", budget: 1000 },
  ],
  ...overrides,
});

const canonicalNamedRanges = [
  {
    id: "reporting-week-2026-08-19",
    kind: "week",
    label: "ОГ 26/27 · 2.2.1",
    parentId: "reporting-cycle-2026-08-19",
    startDate: "2026-08-19",
    endDate: "2026-08-25",
    storedStartDate: "2026-08-18T19:00:00.000Z",
    storedEndDate: "2026-08-24T19:00:00.000Z",
  },
  {
    id: "reporting-cycle-2026-08-19",
    kind: "cycle",
    label: "ОГ 26/27 · 2.2",
    parentId: "reporting-quarter-2026-07-22",
    startDate: "2026-08-19",
    endDate: "2026-09-15",
    storedStartDate: "2026-08-18T19:00:00.000Z",
    storedEndDate: "2026-09-14T19:00:00.000Z",
  },
  {
    id: "reporting-quarter-2026-07-22",
    kind: "quarter",
    label: "ОГ 26/27 · Q2",
    parentId: "reporting-year-2026-04-01",
    startDate: "2026-07-22",
    endDate: "2026-10-13",
    storedStartDate: "2026-07-21T19:00:00.000Z",
    storedEndDate: "2026-10-12T19:00:00.000Z",
  },
];

const createLegacyCanonicalNamedState = () => {
  const state = createState();
  const taskDates = ["2026-08-19", "2026-08-19", "2026-08-20"];
  return {
    ...state,
    projectStartDate: "2026-07-22T00:00:00.000Z",
    reportingPeriods: canonicalNamedRanges.map((range, index) => ({
      id: range.id,
      kind: range.kind,
      label: range.label,
      order: index + 1,
      parentId: range.parentId,
      startDate: range.storedStartDate,
      endDate: range.storedEndDate,
    })),
    serviceExpenses: state.serviceExpenses.map((expense) => ({ ...expense, date: "2026-08-20" })),
    tasksData: state.tasksData.map((task, index) => ({
      ...task,
      startDate: `${taskDates[index]}T00:00:00.000Z`,
      plannedDailyHours: { [taskDates[index]]: task.work },
    })),
  };
};

const createCanonicalNamedInput = (projectId, range, overrides = {}) => createInput(projectId, {
  periodKind: range.kind,
  rangeId: range.id,
  periodLabel: range.label,
  startDate: range.startDate,
  endDate: range.endDate,
  absenceInputConfirmed: false,
  budgetRows: [],
  ...overrides,
});

const createCorrectProjectPlan = (projectId) => {
  const projectSnapshot = loadProjectState(projectId);
  const projectPlan = createPmPlanDraft({
    scopeKind: "project",
    scopeKey: "project",
    name: "Existing project plan",
    snapshot: projectSnapshot,
    manifest: buildPmPlanManifest({
      snapshot: projectSnapshot,
      scopeKind: "project",
      scopeKey: "project",
      rangeStart: null,
      rangeEnd: null,
    }),
  }, projectId);
  approvePmPlanVersion(projectPlan.id, { reason: "Existing approved project plan" }, projectId);
  assignCorrectPmPlanVersion(projectPlan.id, { reason: "Existing correct project plan" }, projectId);
  return projectPlan;
};

let server;
let baseUrl;

const fetchJson = async (route, init = {}) => {
  const response = await fetch(`${baseUrl}${route}`, init);
  return { status: response.status, body: await response.json() };
};

const postJson = (route, body) => fetchJson(route, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

before(() => {
  initDb();
  ["preview", "blockers", "approval", "published-report", "atomic-rollback", "stale", "custom", "kpi-parity"].forEach((suffix) => {
    saveProjectState(createState(), `qa-manual-${suffix}`);
  });
  saveProjectState(createFoundationState(), "qa-manual-foundation");
  saveProjectState(createLegacyCanonicalNamedState(), "qa-manual-legacy-canonical-periods");
  saveProjectState({ ...createState(), tasksData: [], assignments: [] }, "qa-manual-empty");
  server = createApp().listen(0);
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => {
  server?.close();
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
  if (fs.existsSync(`${dbPath}-wal`)) fs.unlinkSync(`${dbPath}-wal`);
  if (fs.existsSync(`${dbPath}-shm`)) fs.unlinkSync(`${dbPath}-shm`);
});

describe("manual PM plan lifecycle", () => {
  it("builds the same server-derived summary on both route mounts", async () => {
    const projectId = "qa-manual-preview";
    const input = createInput(projectId);
    const [direct, prefixed] = await Promise.all([
      postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, input),
      postJson(`/gant/api/pm-plans/manual-preview?projectId=${projectId}`, input),
    ]);

    assert.equal(direct.status, 200, JSON.stringify(direct.body));
    assert.equal(prefixed.status, 200, JSON.stringify(prefixed.body));
    assert.deepEqual(prefixed.body, direct.body);
    assert.equal(direct.body.item.ready, true);
    assert.deepEqual(direct.body.item.summary, {
      completionTaskCount: 3,
      scheduledTaskCount: 3,
      plannedHours: 12,
      employeeCount: 2,
      plannedCost: 175,
      plannedProgressPercent: 100,
      plannedCostPerProgressPercent: 1.75,
    });
    assert.deepEqual(
      direct.body.item.employees.map((employee) => [employee.resourceLabel, employee.taskCount, employee.plannedHours]),
      [["Anna QA", 2, 7], ["Boris QA", 1, 5]]
    );
    assert.equal(direct.body.item.warnings[0].kind, "wip_exceeded");
  });

  it("canonicalizes named reporting periods and rejects client range tampering", async () => {
    const projectId = "qa-manual-preview";
    const canonical = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, createInput(projectId, {
      periodLabel: "Forged label",
    }));
    assert.equal(canonical.status, 200, JSON.stringify(canonical.body));
    assert.equal(canonical.body.item.range.label, "Cycle 1");

    for (const routePrefix of ["/api", "/gant/api"]) {
      const forged = await postJson(`${routePrefix}/pm-plans/manual-preview?projectId=${projectId}`, createInput(projectId, {
        startDate: "2026-04-02",
      }));
      assert.equal(forged.status, 400, JSON.stringify(forged.body));
      assert.equal(forged.body.code, "MANUAL_PM_PLAN_INVALID_REQUEST");
    }

    const missing = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, createInput(projectId, {
      rangeId: "missing-project-cycle",
    }));
    assert.equal(missing.status, 400, JSON.stringify(missing.body));
    assert.equal(missing.body.code, "MANUAL_PM_PLAN_INVALID_REQUEST");
  });

  it("keeps manual preview KPI values equal to Analytics when the project foundation is older", async () => {
    const projectId = "qa-manual-kpi-parity";
    createCorrectProjectPlan(projectId);
    saveProjectState(createFoundationState(), projectId);

    const input = createInput(projectId);
    const preview = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, input);
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.equal(preview.body.item.summary.plannedProgressPercent, 100);
    assert.equal(preview.body.item.summary.plannedCost, 175);
    assert.equal(preview.body.item.summary.plannedCostPerProgressPercent, 1.75);

    const approved = await postJson(`/api/pm-plans/manual-approve?projectId=${projectId}`, {
      ...input,
      validationHash: preview.body.item.validationHash,
      idempotencyKey: "manual-kpi-parity",
    });
    assert.equal(approved.status, 201, JSON.stringify(approved.body));

    const analytics = await fetchJson(
      `/api/pm-plans/kpi?projectId=${projectId}&scopeKind=cycle&scopeKey=cycle-1`
    );
    assert.equal(analytics.status, 200, JSON.stringify(analytics.body));
    assert.equal(analytics.body.available, true);
    assert.equal(analytics.body.metrics.progress.plan, preview.body.item.summary.plannedProgressPercent);
    assert.equal(
      analytics.body.metrics.costBreakdown.plan.totalCost,
      preview.body.item.summary.plannedCost
    );
    assert.equal(
      analytics.body.metrics.costPerProgressPercent.plan,
      preview.body.item.summary.plannedCostPerProgressPercent
    );
  });

  it("uses canonical dates for shifted saved week, cycle, and quarter periods", async () => {
    const projectId = "qa-manual-legacy-canonical-periods";
    const sourceProjectRevision = getProjectStateMetadata(projectId).projectRevision;

    for (const range of canonicalNamedRanges) {
      const input = createCanonicalNamedInput(projectId, range);
      const [direct, prefixed] = await Promise.all([
        postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, input),
        postJson(`/gant/api/pm-plans/manual-preview?projectId=${projectId}`, input),
      ]);

      assert.equal(direct.status, 200, JSON.stringify(direct.body));
      assert.equal(prefixed.status, 200, JSON.stringify(prefixed.body));
      assert.deepEqual(prefixed.body, direct.body);
      assert.deepEqual(direct.body.item.range, {
        id: range.id,
        kind: range.kind,
        label: range.label,
        startDate: range.startDate,
        endDate: range.endDate,
      });
      assert.equal(direct.body.item.sourceProjectRevision, sourceProjectRevision);
      assert.equal(direct.body.item.ready, true);
      assert.equal(direct.body.item.blockers.some((item) => item.kind === "absence_input"), false);
      assert.deepEqual(direct.body.item.summary, {
        completionTaskCount: 3,
        scheduledTaskCount: 3,
        plannedHours: 12,
        employeeCount: 2,
        plannedCost: 175,
        plannedProgressPercent: 100,
        plannedCostPerProgressPercent: 1.75,
      });

      for (const routePrefix of ["/api", "/gant/api"]) {
        const forgedInput = createCanonicalNamedInput(projectId, range, {
          startDate: range.storedStartDate.slice(0, 10),
        });
        const forgedPreview = await postJson(
          `${routePrefix}/pm-plans/manual-preview?projectId=${projectId}`,
          forgedInput
        );
        assert.equal(forgedPreview.status, 400, JSON.stringify(forgedPreview.body));
        assert.equal(forgedPreview.body.code, "MANUAL_PM_PLAN_INVALID_REQUEST");

        const forgedApprove = await postJson(
          `${routePrefix}/pm-plans/manual-approve?projectId=${projectId}`,
          {
            ...forgedInput,
            validationHash: "forged-range",
            idempotencyKey: `forged-${range.kind}-${routePrefix}`,
          }
        );
        assert.equal(forgedApprove.status, 400, JSON.stringify(forgedApprove.body));
        assert.equal(forgedApprove.body.code, "MANUAL_PM_PLAN_INVALID_REQUEST");
      }
      assert.equal(listPmPlanVersions(projectId, range.kind, range.id).length, 0);
      assert.equal(listPmPlanVersions(projectId, "project", "project").length, 0);
    }
  });

  it("accepts an empty absence list and blocks real task/absence conflicts and exceeded budget", async () => {
    const projectId = "qa-manual-blockers";
    const emptyAbsences = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, createInput(projectId, {
      absenceInputConfirmed: false,
    }));
    assert.equal(emptyAbsences.status, 200);
    assert.equal(emptyAbsences.body.item.ready, true);
    assert.equal(emptyAbsences.body.item.blockers.some((item) => item.kind === "absence_input"), false);

    const blockedInput = createInput(projectId, {
      availabilityDrafts: [{
        id: "absence-1", resourceId: "res-1", startDate: "2026-04-01", endDate: "2026-04-01",
        type: "vacation", description: "Vacation",
      }],
      budgetRows: [
        { id: "cycle-1", label: "Cycle 1", startDate: "2026-04-01", endDate: "2026-04-07", budget: 100 },
      ],
    });
    const blocked = await postJson(`/gant/api/pm-plans/manual-preview?projectId=${projectId}`, blockedInput);
    assert.equal(blocked.status, 200, JSON.stringify(blocked.body));
    assert.equal(blocked.body.item.ready, false);
    assert.equal(blocked.body.item.blockers.filter((item) => item.kind === "absence_conflict").length, 2);
    assert.equal(blocked.body.item.blockers.filter((item) => item.kind === "budget_exceeded").length, 1);

    const rejected = await postJson(`/api/pm-plans/manual-approve?projectId=${projectId}`, {
      ...blockedInput,
      validationHash: blocked.body.item.validationHash,
      idempotencyKey: "blocked-plan",
    });
    assert.equal(rejected.status, 409, JSON.stringify(rejected.body));
    assert.equal(rejected.body.code, "MANUAL_PM_PLAN_BLOCKED");
    assert.equal(listPmPlanVersions(projectId, "cycle", "cycle-1").length, 0);
    assert.equal(listPmPlanVersions(projectId, "project", "project").length, 0);
  });

  it("excludes completed work from a new promise and restores a reopened task", async () => {
    const projectId = "qa-manual-completed-tasks";
    const completedState = {
      ...createState(),
      tasksData: createState().tasksData.map((task) => {
        if (task.id === "task-1") return { ...task, status: "done", progress: 0 };
        if (task.id === "task-2") return { ...task, status: "todo", progress: 100 };
        return task;
      }),
    };
    saveProjectState(completedState, projectId);
    const absence = [{
      id: "absence-completed",
      resourceId: "res-1",
      startDate: "2026-04-01",
      endDate: "2026-04-01",
      type: "vacation",
      description: "Vacation",
    }];
    const input = createInput(projectId, { availabilityDrafts: absence });

    for (const routePrefix of ["/api", "/gant/api"]) {
      const preview = await postJson(
        `${routePrefix}/pm-plans/manual-preview?projectId=${projectId}`,
        input
      );
      assert.equal(preview.status, 200, JSON.stringify(preview.body));
      assert.equal(preview.body.item.ready, true);
      assert.deepEqual(preview.body.item.summary, {
        completionTaskCount: 1,
        scheduledTaskCount: 1,
        plannedHours: 5,
        employeeCount: 1,
        plannedCost: 105,
        plannedProgressPercent: 41.67,
        plannedCostPerProgressPercent: 2.52,
      });
      assert.equal(preview.body.item.blockers.some((item) => item.kind === "absence_conflict"), false);
    }

    const preview = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, input);
    const approved = await postJson(`/api/pm-plans/manual-approve?projectId=${projectId}`, {
      ...input,
      validationHash: preview.body.item.validationHash,
      idempotencyKey: "completed-tasks-plan",
    });
    assert.equal(approved.status, 201, JSON.stringify(approved.body));
    assert.deepEqual(approved.body.item.manifest.tasks.map((task) => task.id), ["task-3"]);
    for (const routePrefix of ["/api", "/gant/api"]) {
      const breakdown = await fetchJson(
        `${routePrefix}/pm-plans/${approved.body.item.id}/breakdown?projectId=${projectId}`
      );
      assert.equal(breakdown.status, 200, JSON.stringify(breakdown.body));
      assert.equal(breakdown.body.item.breakdown.laborHours, 5);
      assert.equal(breakdown.body.item.breakdown.laborCost, 100);
      assert.equal(breakdown.body.item.breakdown.serviceCost, 5);
      assert.equal(breakdown.body.item.breakdown.progressDelta, 41.67);
    }

    const reopenedState = {
      ...completedState,
      tasksData: completedState.tasksData.map((task) => task.id === "task-2"
        ? { ...task, status: "in-progress", progress: 50 }
        : task),
    };
    saveProjectState(reopenedState, projectId);
    const reopened = await postJson(
      `/api/pm-plans/manual-preview?projectId=${projectId}`,
      createInput(projectId, { availabilityDrafts: absence })
    );
    assert.equal(reopened.status, 200, JSON.stringify(reopened.body));
    assert.equal(reopened.body.item.ready, false);
    assert.deepEqual(
      reopened.body.item.blockers
        .filter((item) => item.kind === "absence_conflict")
        .map((item) => item.details.taskId),
      ["task-2"]
    );
  });

  it("ignores absences outside the selected range and rejects unknown resources and duplicate ids", async () => {
    const projectId = "qa-manual-blockers";
    const outside = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, createInput(projectId, {
      absenceInputConfirmed: false,
      availabilityDrafts: [{
        id: "outside", resourceId: "res-1", startDate: "2026-05-01", endDate: "2026-05-02",
        type: "vacation", description: "Other period",
      }],
    }));
    assert.equal(outside.status, 200, JSON.stringify(outside.body));
    assert.equal(outside.body.item.ready, true);
    assert.equal(outside.body.item.constraints.availabilityDrafts.length, 0);
    assert.equal(outside.body.item.blockers.some((item) => item.kind === "absence_input"), false);

    const unknownResource = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, createInput(projectId, {
      availabilityDrafts: [{
        id: "unknown", resourceId: "missing-resource", startDate: "2026-04-01", endDate: "2026-04-01",
        type: "vacation", description: "Unknown",
      }],
    }));
    assert.equal(unknownResource.status, 400, JSON.stringify(unknownResource.body));
    assert.equal(unknownResource.body.code, "MANUAL_PM_PLAN_INVALID_REQUEST");

    const duplicateBudgetIds = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, createInput(projectId, {
      budgetRows: [
        { id: "duplicate", label: "One", startDate: "2026-04-01", endDate: "2026-04-01", budget: 100 },
        { id: "duplicate", label: "Two", startDate: "2026-04-02", endDate: "2026-04-02", budget: 100 },
      ],
    }));
    assert.equal(duplicateBudgetIds.status, 400, JSON.stringify(duplicateBudgetIds.body));
    assert.equal(duplicateBudgetIds.body.code, "MANUAL_PM_PLAN_INVALID_REQUEST");
  });

  it("atomically creates approved/correct versions, preserves history, and replays idempotently", async () => {
    const projectId = "qa-manual-approval";
    const existingProjectPlan = createCorrectProjectPlan(projectId);
    const existingProjectCorrect = resolveCorrectPmPlanVersion(projectId, "project", "project");
    const input = createInput(projectId);
    const preview = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, input);
    const firstPayload = {
      ...input,
      validationHash: preview.body.item.validationHash,
      idempotencyKey: "manual-plan-first",
    };
    const first = await postJson(`/api/pm-plans/manual-approve?projectId=${projectId}`, firstPayload);
    assert.equal(first.status, 201, JSON.stringify(first.body));
    assert.equal(first.body.replayed, false);
    assert.equal(first.body.item.status, "approved");
    assert.equal(first.body.item.isCorrect, true);
    assert.equal(first.body.item.manifest.manualCapture.validationHash, preview.body.item.validationHash);
    assert.deepEqual(first.body.item.manifest.manualCapture.summary, preview.body.item.summary);
    assert.deepEqual(first.body.item.manifest.manualCapture.employees, preview.body.item.employees);
    assert.equal(loadPlanBaselineRecord(first.body.item.baselineId, projectId).metadata.immutable, true);
    assert.equal(resolveCorrectPmPlanVersion(projectId, "project", "project").id, existingProjectCorrect.id);
    assert.equal(resolveCorrectPmPlanVersion(projectId, "project", "project").baselineId, existingProjectPlan.baselineId);
    assert.equal(listPmPlanVersions(projectId, "project", "project").length, 1);

    const kpi = await fetchJson(`/api/pm-plans/kpi?projectId=${projectId}&scopeKind=cycle&scopeKey=cycle-1&mode=restated`);
    assert.equal(kpi.status, 200, JSON.stringify(kpi.body));
    assert.equal(kpi.body.available, true);
    assert.equal(kpi.body.sources.taskPlan.id, first.body.item.id);
    assert.equal(kpi.body.sources.taskPlan.sourceProjectRevision, input.expectedProjectRevision);

    const replay = await postJson(`/gant/api/pm-plans/manual-approve?projectId=${projectId}`, firstPayload);
    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    assert.equal(replay.body.replayed, true);
    assert.equal(replay.body.item.id, first.body.item.id);
    assert.equal(listPmPlanVersions(projectId, "cycle", "cycle-1").length, 1);

    const secondPreview = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, input);
    const second = await postJson(`/api/pm-plans/manual-approve?projectId=${projectId}`, {
      ...input,
      validationHash: secondPreview.body.item.validationHash,
      idempotencyKey: "manual-plan-second",
    });
    assert.equal(second.status, 201, JSON.stringify(second.body));
    assert.notEqual(second.body.item.id, first.body.item.id);
    assert.equal(resolveCorrectPmPlanVersion(projectId, "cycle", "cycle-1").id, second.body.item.id);
    const versions = listPmPlanVersions(projectId, "cycle", "cycle-1");
    const previous = versions.find((version) => version.id === first.body.item.id);
    assert.equal(previous.isCorrect, false);
    assert.equal(previous.isReferenced, true);

    saveProjectState(createState("Changed after both approvals"), projectId);
    const replayAfterProjectChange = await postJson(`/api/pm-plans/manual-approve?projectId=${projectId}`, firstPayload);
    assert.equal(replayAfterProjectChange.status, 200, JSON.stringify(replayAfterProjectChange.body));
    assert.equal(replayAfterProjectChange.body.replayed, true);
    assert.equal(replayAfterProjectChange.body.item.id, first.body.item.id);
    assert.deepEqual(replayAfterProjectChange.body.review.summary, preview.body.item.summary);
    assert.equal(resolveCorrectPmPlanVersion(projectId, "cycle", "cycle-1").id, second.body.item.id);
    assert.equal(resolveCorrectPmPlanVersion(projectId, "project", "project").id, existingProjectCorrect.id);
  });

  it("creates a missing project KPI foundation from the same immutable saved baseline", async () => {
    const projectId = "qa-manual-foundation";
    const input = createInput(projectId);
    assert.equal(resolveCorrectPmPlanVersion(projectId, "project", "project"), null);

    const preview = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, input);
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    const payload = {
      ...input,
      validationHash: preview.body.item.validationHash,
      idempotencyKey: "manual-plan-foundation",
    };
    const approved = await postJson(`/gant/api/pm-plans/manual-approve?projectId=${projectId}`, payload);
    assert.equal(approved.status, 201, JSON.stringify(approved.body));

    const periodCorrect = resolveCorrectPmPlanVersion(projectId, "cycle", "cycle-1");
    const projectCorrect = resolveCorrectPmPlanVersion(projectId, "project", "project");
    assert.equal(periodCorrect.id, approved.body.item.id);
    assert.equal(projectCorrect.status, "approved");
    assert.equal(projectCorrect.isCorrect, true);
    assert.equal(projectCorrect.baselineId, periodCorrect.baselineId);
    assert.deepEqual(projectCorrect.manifest.manualCapture, {
      sourceProjectRevision: input.expectedProjectRevision,
    });
    assert.equal(loadPlanBaselineRecord(projectCorrect.baselineId, projectId).metadata.immutable, true);

    const [periodKpi, projectKpi] = await Promise.all([
      fetchJson(`/api/pm-plans/kpi?projectId=${projectId}&scopeKind=cycle&scopeKey=cycle-1&mode=restated`),
      fetchJson(`/gant/api/pm-plans/kpi?projectId=${projectId}&scopeKind=project&scopeKey=project&mode=restated`),
    ]);
    assert.equal(periodKpi.status, 200, JSON.stringify(periodKpi.body));
    assert.equal(periodKpi.body.available, true);
    assert.equal(periodKpi.body.metrics.tasks.plan, 3);
    assert.equal(projectKpi.status, 200, JSON.stringify(projectKpi.body));
    assert.equal(projectKpi.body.available, true);
    assert.equal(projectKpi.body.metrics.tasks.plan, 4);
    assert.equal(projectKpi.body.sources.taskPlan.id, projectCorrect.id);
    assert.equal(projectKpi.body.sources.taskPlan.sourceProjectRevision, input.expectedProjectRevision);

    const replay = await postJson(`/api/pm-plans/manual-approve?projectId=${projectId}`, payload);
    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    assert.equal(replay.body.replayed, true);
    assert.equal(listPmPlanVersions(projectId, "cycle", "cycle-1").length, 1);
    assert.equal(listPmPlanVersions(projectId, "project", "project").length, 1);
    assert.equal(resolveCorrectPmPlanVersion(projectId, "project", "project").id, projectCorrect.id);
  });

  it("rolls back the period write when the missing project foundation insert fails", async () => {
    const projectId = "qa-manual-atomic-rollback";
    const idempotencyKey = "manual-plan-project-insert-failure";
    const operationId = `manual-pm-plan-${createHash("sha256")
      .update(JSON.stringify(`${projectId}:${idempotencyKey}`))
      .digest("hex")
      .slice(0, 24)}`;
    const projectVersionId = `${operationId}-project-pm-plan`;
    const periodVersionId = `${operationId}-pm-plan`;
    const periodBaselineId = `${periodVersionId}-baseline`;
    const collisionDb = new Database(dbPath);
    collisionDb.prepare(`
      INSERT INTO pm_plan_versions (
        id, project_id, scope_kind, scope_key, name, status, baseline_id,
        range_start, range_end, manifest_json, reason, effective_from,
        formula_version, created_at, approved_at, archived_at
      ) VALUES (?, ?, 'project', 'project', 'Collision fixture', 'draft', 'collision-baseline',
        NULL, NULL, '{}', '', NULL, 'pm-kpi/v1', ?, NULL, NULL)
    `).run(projectVersionId, projectId, new Date().toISOString());
    collisionDb.close();

    const input = createInput(projectId);
    const preview = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, input);
    const rejected = await postJson(`/api/pm-plans/manual-approve?projectId=${projectId}`, {
      ...input,
      validationHash: preview.body.item.validationHash,
      idempotencyKey,
    });
    assert.equal(rejected.status, 500, JSON.stringify(rejected.body));
    assert.equal(listPmPlanVersions(projectId, "cycle", "cycle-1").length, 0);
    assert.equal(listPmPlanVersions(projectId, "project", "project").length, 1);
    assert.equal(resolveCorrectPmPlanVersion(projectId, "cycle", "cycle-1"), null);
    assert.equal(resolveCorrectPmPlanVersion(projectId, "project", "project"), null);
    assert.equal(loadPlanBaselineRecord(periodBaselineId, projectId), null);
  });

  it("does not treat a published team period plan as the project KPI foundation", async () => {
    const projectId = "qa-manual-published-report";
    createPeriodPlanVersion({
      kind: "cycle",
      rangeId: "cycle-1",
      label: "Published team report",
      status: "published",
      baselineId: "published-team-report",
      source: "generated",
      startDate: "2026-04-01",
      endDate: "2026-04-07",
      payload: { reportOnly: true },
      markdown: "Published report",
    }, projectId);
    assert.equal(resolveCorrectPmPlanVersion(projectId, "project", "project"), null);

    const input = createInput(projectId);
    const preview = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, input);
    const approved = await postJson(`/api/pm-plans/manual-approve?projectId=${projectId}`, {
      ...input,
      validationHash: preview.body.item.validationHash,
      idempotencyKey: "manual-after-published-report",
    });
    assert.equal(approved.status, 201, JSON.stringify(approved.body));
    const projectCorrect = resolveCorrectPmPlanVersion(projectId, "project", "project");
    assert.ok(projectCorrect);
    assert.equal(projectCorrect.baselineId, approved.body.item.baselineId);
    assert.notEqual(projectCorrect.baselineId, "published-team-report");
  });

  it("blocks an empty completion promise before creating a KPI source", async () => {
    const projectId = "qa-manual-empty";
    const input = createInput(projectId);
    const preview = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, input);
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.equal(preview.body.item.ready, false);
    assert.equal(preview.body.item.blockers.some((item) => item.kind === "empty_promise"), true);

    const rejected = await postJson(`/api/pm-plans/manual-approve?projectId=${projectId}`, {
      ...input,
      validationHash: preview.body.item.validationHash,
      idempotencyKey: "manual-plan-empty",
    });
    assert.equal(rejected.status, 409, JSON.stringify(rejected.body));
    assert.equal(listPmPlanVersions(projectId, "cycle", "cycle-1").length, 0);
    assert.equal(listPmPlanVersions(projectId, "project", "project").length, 0);
  });

  it("rejects approval after the saved project revision changes", async () => {
    const projectId = "qa-manual-stale";
    const input = createInput(projectId);
    const preview = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, input);
    saveProjectState(createState("Changed after preview"), projectId);

    const stale = await postJson(`/api/pm-plans/manual-approve?projectId=${projectId}`, {
      ...input,
      validationHash: preview.body.item.validationHash,
      idempotencyKey: "manual-plan-stale",
    });
    assert.equal(stale.status, 409, JSON.stringify(stale.body));
    assert.equal(stale.body.code, "MANUAL_PM_PLAN_STALE_SOURCE");
    assert.equal(listPmPlanVersions(projectId, "cycle", "cycle-1").length, 0);
    assert.equal(listPmPlanVersions(projectId, "project", "project").length, 0);
  });

  it("uses an exact stable scope key for custom dates", async () => {
    const projectId = "qa-manual-custom";
    createCorrectProjectPlan(projectId);
    const input = createInput(projectId, {
      periodKind: "custom",
      rangeId: "custom",
      periodLabel: "Произвольный диапазон",
      startDate: "2026-04-01",
      endDate: "2026-04-02",
      budgetRows: [],
    });
    const preview = await postJson(`/api/pm-plans/manual-preview?projectId=${projectId}`, input);
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.equal(preview.body.item.range.id, "custom:2026-04-01:2026-04-02");

    const approved = await postJson(`/api/pm-plans/manual-approve?projectId=${projectId}`, {
      ...input,
      validationHash: preview.body.item.validationHash,
      idempotencyKey: "manual-plan-custom",
    });
    assert.equal(approved.status, 201, JSON.stringify(approved.body));
    assert.equal(approved.body.item.scopeKind, "custom");
    assert.equal(approved.body.item.scopeKey, "custom:2026-04-01:2026-04-02");

    const kpi = await fetchJson(
      `/api/pm-plans/kpi?projectId=${projectId}&scopeKind=custom&scopeKey=${encodeURIComponent(approved.body.item.scopeKey)}&mode=restated`
    );
    assert.equal(kpi.status, 200, JSON.stringify(kpi.body));
    assert.equal(kpi.body.available, true);
    assert.equal(kpi.body.sources.taskPlan.id, approved.body.item.id);
    assert.equal(kpi.body.sources.taskPlan.sourceProjectRevision, input.expectedProjectRevision);
    assert.equal(kpi.body.metrics.tasks.plan, 3);
  });
});
