import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const dbPath = path.resolve(process.cwd(), "tmp", `qa-pm-plan-versions-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const {
  initDb,
  listTaskCompletionEvents,
  resolveCorrectPmPlanVersion,
  saveProjectState,
} = require("../../src/db");
const { createApp } = require("../../src/index");

const buildState = ({
  taskOneProgress = 0,
  taskOneStatus = "todo",
  taskOneActualFinish = null,
  parentProgress = 0,
  parentStatus = "todo",
  parentActualFinish = null,
} = {}) => ({
  projectName: "PM KPI QA",
  projectStartDate: "2026-03-01T00:00:00.000Z",
  groups: [{ id: "g", name: "Group", color: "#000", isCollapsed: false, order: 1 }],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [{
    id: "r", firstName: "QA", lastName: "PM", nickname: "", telegramTag: "",
    roleId: null, color: "#000", maxUnits: 100, hourlyRate: 10, isActive: true,
  }],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [
    { id: "sp", name: "Service plan", date: "2026-03-02", amount: 20, kind: "plan", note: "" },
    { id: "sa", name: "Service actual", date: "2026-03-02", amount: 5, kind: "actual", note: "" },
  ],
  assignments: [{
    taskId: "t1", resourceId: "r", units: 100, actualHours: 2,
    actualDaily: { "2026-03-02": 2 },
  }],
  resourceCalendars: [],
  reportingPeriods: [{
    id: "week-1", kind: "week", label: "Week 1", order: 1, parentId: null,
    startDate: "2026-03-01T00:00:00.000Z", endDate: "2026-03-07T00:00:00.000Z",
  }],
  tasksData: [
    {
      id: "parent", name: "Parent", startDate: "2026-03-01T00:00:00.000Z", duration: 2,
      dependencies: [], status: parentStatus, groupId: "g", parentId: null, isParent: true,
      isMilestone: false, isCollapsed: false, level: 0, order: 1, taskTypeId: null,
      workUnits: null, work: 0, assignedResources: [], progress: parentProgress,
      actualFinish: parentActualFinish, breakDates: [],
      manualWorkingDates: [], plannedDailyHours: {}, segments: [], isCritical: false,
    },
    {
      id: "t1", name: "Task 1", startDate: "2026-03-02T00:00:00.000Z", duration: 1,
      dependencies: [], status: taskOneStatus, groupId: "g", parentId: "parent", isParent: false,
      isMilestone: false, isCollapsed: false, level: 1, order: 2, taskTypeId: null,
      workUnits: null, work: 10, assignedResources: ["r"], progress: taskOneProgress,
      actualFinish: taskOneActualFinish, breakDates: [], manualWorkingDates: [],
      plannedDailyHours: { "2026-03-02": 10 }, segments: [], isCritical: false,
    },
    {
      id: "m1", name: "Milestone", startDate: "2026-03-03T00:00:00.000Z", duration: 1,
      dependencies: [], status: "todo", groupId: "g", parentId: "parent", isParent: false,
      isMilestone: true, isCollapsed: false, level: 1, order: 3, taskTypeId: null,
      workUnits: null, work: 0, assignedResources: [], progress: 0, breakDates: [],
      manualWorkingDates: [], plannedDailyHours: {}, segments: [], isCritical: false,
    },
  ],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
});

let server;
let baseUrl;

const fetchJson = async (route, init) => {
  const response = await fetch(`${baseUrl}${route}`, init);
  return { status: response.status, body: await response.json() };
};

const postJson = (route, body = {}) => fetchJson(route, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

before(() => {
  initDb();
  saveProjectState(buildState(), "qa-pm-plans");
  const app = createApp();
  server = app.listen(0);
  const address = server.address();
  assert(address && typeof address === "object");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => {
  if (server) server.close();
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
});

describe("PM plan lifecycle", () => {
  it("keeps immutable versions and one auditable correct assignment", async () => {
    const b1 = await postJson("/api/pm-plans/draft?projectId=qa-pm-plans", {
      scopeKind: "project", scopeKey: "project", name: "B1",
    });
    assert.equal(b1.status, 201);
    assert.equal(b1.body.item.status, "draft");

    const approvedB1 = await postJson(`/api/pm-plans/${b1.body.item.id}/approve?projectId=qa-pm-plans`, {
      reason: "Первый утвержденный план", effectiveFrom: "2026-02-28T00:00:00.000Z",
    });
    assert.equal(approvedB1.status, 200);
    const correctB1 = await postJson(`/api/pm-plans/${b1.body.item.id}/correct?projectId=qa-pm-plans`, {
      reason: "Исходная оценка", effectiveFrom: "2026-02-28T00:00:00.000Z",
    });
    assert.equal(correctB1.status, 200);
    assert.equal(correctB1.body.item.isCorrect, true);
    const b1Assignment = resolveCorrectPmPlanVersion("qa-pm-plans", "project", "project")
      .correctAssignment;

    const b2 = await postJson("/api/pm-plans/draft?projectId=qa-pm-plans", {
      scopeKind: "project", scopeKey: "project", name: "B2",
    });
    await postJson(`/api/pm-plans/${b2.body.item.id}/approve?projectId=qa-pm-plans`, {
      reason: "Исправление до старта", effectiveFrom: "2026-02-28T12:00:00.000Z",
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const correctB2 = await postJson(`/api/pm-plans/${b2.body.item.id}/correct?projectId=qa-pm-plans`, {
      reason: "B2 корректна", effectiveFrom: "2026-02-28T12:00:00.000Z",
    });
    assert.equal(correctB2.status, 200);

    const asReportedB1 = await fetchJson(
      `/api/pm-plans/kpi?projectId=qa-pm-plans&scopeKind=project&scopeKey=project&mode=as-reported&asReportedAt=${encodeURIComponent(b1Assignment.selectedAt)}`
    );
    assert.equal(asReportedB1.status, 200);
    assert.equal(asReportedB1.body.sources.projectPlan.name, "B1");
    assert.equal(asReportedB1.body.metrics.progress.fact, null);
    assert.equal(asReportedB1.body.metrics.progress.historicalFactAvailable, false);

    const list = await fetchJson("/api/pm-plans?projectId=qa-pm-plans&scopeKind=project&scopeKey=project");
    assert.equal(list.status, 200);
    assert.equal(list.body.items.length, 2);
    assert.equal(list.body.items.find((item) => item.name === "B1").isCorrect, false);
    assert.equal(list.body.items.find((item) => item.name === "B1").isReferenced, true);
    assert.equal(list.body.items.find((item) => item.name === "B2").isCorrect, true);

    const p1 = await postJson("/api/pm-plans/draft?projectId=qa-pm-plans", {
      scopeKind: "week", scopeKey: "week-1", name: "P1 · Week 1",
    });
    assert.equal(p1.status, 201);
    assert.equal(p1.body.item.manifest.tasks.length, 2);
    await postJson(`/api/pm-plans/${p1.body.item.id}/approve?projectId=qa-pm-plans`, {
      reason: "План недели", effectiveFrom: "2026-02-28T12:00:00.000Z",
    });
    await postJson(`/api/pm-plans/${p1.body.item.id}/correct?projectId=qa-pm-plans`, {
      reason: "Корректный план недели", effectiveFrom: "2026-02-28T12:00:00.000Z",
    });

    const kpi = await fetchJson(
      "/api/pm-plans/kpi?projectId=qa-pm-plans&scopeKind=week&scopeKey=week-1&cutoff=2026-03-07T23:59:59.999Z"
    );
    assert.equal(kpi.status, 200);
    assert.equal(kpi.body.available, true);
    assert.equal(Number.isInteger(kpi.body.revision.projectRevision), true);
    assert.equal(kpi.body.metrics.formulaVersion, "pm-kpi/v3");
    assert.equal(kpi.body.metrics.progress.fact, null);
    assert.equal(kpi.body.metrics.progress.historicalFactAvailable, false);
    assert.equal(kpi.body.metrics.costBreakdown.fact.laborHours, 2);
    assert.deepEqual(kpi.body.metrics.tasks, {
      plan: 2,
      fact: null,
      completedInPlanTaskIds: [],
      approvedChangeTaskIds: [],
      unplannedActualTaskIds: [],
    });
    assert.equal(kpi.body.metrics.taskCompletionPercent.fact, null);
    assert.equal(kpi.body.metrics.costPerProgressPercent.plan, 1.2);
    assert.equal(kpi.body.metrics.costPerProgressPercent.fact, null);
    assert.equal(kpi.body.metrics.totals.plannedServiceCost, 20);
    assert.equal(kpi.body.metrics.totals.actualServiceCost, 5);
    assert.equal(kpi.body.sources.taskPlan.name, "P1 · Week 1");
    assert.equal(kpi.body.sources.projectPlan.name, "B2");

    const deleteCurrent = await fetchJson(`/api/pm-plans/${b2.body.item.id}?projectId=qa-pm-plans`, {
      method: "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed: true, confirmationName: "B2" }),
    });
    assert.equal(deleteCurrent.status, 409);

    const archiveB1 = await fetchJson(`/api/pm-plans/${b1.body.item.id}?projectId=qa-pm-plans`, {
      method: "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed: true, confirmationName: "B1" }),
    });
    assert.equal(archiveB1.status, 200);
    assert.equal(archiveB1.body.action, "archived");
  });

  it("records complete, reopen and complete transitions once without counting parent rollups", async () => {
    saveProjectState(buildState({
      taskOneProgress: 100,
      taskOneStatus: "done",
      taskOneActualFinish: "2026-03-04T12:00:00.000Z",
      parentProgress: 100,
      parentStatus: "done",
      parentActualFinish: "2026-03-04T12:00:00.000Z",
    }), "qa-pm-plans");
    saveProjectState(buildState({
      taskOneProgress: 50,
      taskOneStatus: "in-progress",
      parentProgress: 100,
      parentStatus: "done",
      parentActualFinish: "2026-03-04T12:00:00.000Z",
    }), "qa-pm-plans");

    const reopenedPeriodKpi = await fetchJson(
      "/api/pm-plans/kpi?projectId=qa-pm-plans&scopeKind=week&scopeKey=week-1&cutoff=9999-12-31T23:59:59.999Z"
    );
    assert.equal(reopenedPeriodKpi.status, 200);
    assert.equal(reopenedPeriodKpi.body.metrics.tasks.fact, 0);

    saveProjectState(buildState({
      taskOneProgress: 100,
      taskOneStatus: "done",
      taskOneActualFinish: "2026-03-07T18:00:00.000Z",
      parentProgress: 100,
      parentStatus: "done",
      parentActualFinish: "2026-03-04T12:00:00.000Z",
    }), "qa-pm-plans");

    const events = listTaskCompletionEvents("qa-pm-plans", { taskId: "t1" });
    assert.deepEqual(events.map((event) => event.eventType), ["completed", "reopened", "completed"]);
    assert.equal(events[0].occurredAt, "2026-03-04T12:00:00.000Z");
    assert.equal(events[2].occurredAt, "2026-03-07T18:00:00.000Z");

    const finalDayPeriodKpi = await fetchJson(
      "/api/pm-plans/kpi?projectId=qa-pm-plans&scopeKind=week&scopeKey=week-1&cutoff=9999-12-31T23:59:59.999Z"
    );
    assert.equal(finalDayPeriodKpi.body.metrics.tasks.fact, 1);

    const parentEvents = listTaskCompletionEvents("qa-pm-plans", { taskId: "parent" });
    assert.equal(parentEvents[0].eventType, "completed");
    assert.equal(parentEvents.every((event) => event.isCountable === false), true);

    const projectKpi = await fetchJson(
      "/api/pm-plans/kpi?projectId=qa-pm-plans&scopeKind=project&scopeKey=project&cutoff=2026-03-07T23:59:59.999Z"
    );
    assert.equal(projectKpi.status, 200);
    assert.equal(projectKpi.body.metrics.tasks.fact, 1);
    assert.deepEqual(projectKpi.body.metrics.tasks.unplannedActualTaskIds, []);

    const completedPeriodKpi = await fetchJson(
      "/api/pm-plans/kpi?projectId=qa-pm-plans&scopeKind=week&scopeKey=week-1&cutoff=2026-03-07T23:59:59.999Z"
    );
    assert.equal(completedPeriodKpi.status, 200);
    assert.equal(completedPeriodKpi.body.metrics.tasks.fact, 1);
  });

  it("rejects malformed historical KPI timestamps instead of silently restating", async () => {
    const response = await fetchJson(
      "/api/pm-plans/kpi?projectId=qa-pm-plans&scopeKind=project&scopeKey=project&mode=as-reported&asReportedAt=not-a-date"
    );
    assert.equal(response.status, 400);
    assert.equal(response.body.error, "Invalid PM KPI as-reported timestamp.");
  });
});
