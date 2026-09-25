import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);

const dbPath = path.resolve(process.cwd(), "tmp", `qa-period-plans-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const { initDb, saveProjectState } = require("../../src/db");
const { createApp } = require("../../src/index");

let server;
let baseUrl = "";

const projectState = {
  projectName: "QA Project",
  projectStartDate: "2026-03-02T00:00:00.000Z",
  groups: [
    { id: "group-1", name: "Backend", color: "#000000", isCollapsed: false, order: 1 },
  ],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [
    {
      id: "res-1",
      firstName: "Иван",
      lastName: "Иванов",
      nickname: "",
      telegramTag: "ivanov",
      roleId: null,
      color: "#111111",
      maxUnits: 100,
      hourlyRate: 100,
      isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [
    {
      id: "service-1",
      name: "Hosting",
      date: "2026-03-05T00:00:00.000Z",
      amount: 40,
      kind: "plan",
      note: "",
    },
  ],
  assignments: [
    {
      taskId: "task-1",
      resourceId: "res-1",
      units: 100,
      actualHours: 0,
    },
    {
      taskId: "task-2",
      resourceId: "res-1",
      units: 100,
      actualHours: 0,
    },
  ],
  resourceCalendars: [],
  reportingPeriods: [
    {
      id: "week-1",
      kind: "week",
      label: "Week 1",
      startDate: "2026-03-02T00:00:00.000Z",
      endDate: "2026-03-08T00:00:00.000Z",
      order: 1,
      parentId: null,
    },
    {
      id: "cycle-1",
      kind: "cycle",
      label: "Cycle 1",
      startDate: "2026-03-02T00:00:00.000Z",
      endDate: "2026-03-15T00:00:00.000Z",
      order: 1,
      parentId: null,
    },
  ],
  tasksData: [
    {
      id: "task-1",
      name: "API endpoints",
      startDate: "2026-03-03T00:00:00.000Z",
      duration: 2,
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
      workUnits: 8,
      work: 8,
      assignedResources: ["res-1"],
      progress: 0,
      breakDates: [],
      manualWorkingDates: [],
      plannedDailyHours: {
        "2026-03-03": 4,
        "2026-03-04": 4,
      },
      segments: [
        {
          id: "segment-task-1-1",
          startDate: "2026-03-03T00:00:00.000Z",
          duration: 2,
          status: "todo",
          loadHours: 8,
        },
      ],
      isCritical: false,
    },
    {
      id: "task-2",
      name: "Shifted task profile",
      startDate: "2026-03-11T00:00:00.000Z",
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "group-1",
      parentId: null,
      isParent: false,
      isMilestone: false,
      isCollapsed: false,
      level: 0,
      order: 2,
      taskTypeId: null,
      workUnits: 5,
      work: 5,
      assignedResources: ["res-1"],
      progress: 0,
      breakDates: [],
      manualWorkingDates: [],
      plannedDailyHours: {
        "2026-03-03": 5,
      },
      segments: [
        {
          id: "segment-task-2-1",
          startDate: "2026-03-11T00:00:00.000Z",
          duration: 1,
          status: "todo",
          loadHours: 5,
        },
      ],
      isCritical: false,
    },
  ],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
};

const fetchJson = async (route, init) => {
  const response = await fetch(`${baseUrl}${route}`, init);
  const body = await response.json();
  return {
    status: response.status,
    body,
  };
};

before(() => {
  initDb();
  saveProjectState(projectState, "qa-period-plans");
  saveProjectState(
    {
      ...projectState,
      projectName: "Other Project",
    },
    "qa-period-plans-other"
  );
  const app = createApp();
  server = app.listen(0);
  const address = server.address();
  assert(address && typeof address === "object" && typeof address.port === "number");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => {
  if (server) server.close();
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
});

describe("period plan versions API", () => {
  it("generates, loads, publishes and deletes team period plans with project isolation", async () => {
    const generated = await fetchJson("/api/period-plans/generate?projectId=qa-period-plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "week", dayDate: "2026-03-04" }),
    });

    assert.equal(generated.status, 201);
    assert.equal(generated.body.item.status, "draft");
    assert.equal(generated.body.item.label, "Weekly План ОГ 25/26 · 4.3.1");
    assert.match(generated.body.item.markdown, /# Weekly План ОГ 25\/26 · 4\.3\.1/);
    assert.match(generated.body.item.markdown, /Сформировано: \d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}:\d{2}/);
    assert.match(generated.body.item.markdown, /## По сотрудникам/);
    assert.match(generated.body.item.markdown, /### Иван Иванов/);
    assert.match(generated.body.item.markdown, /Telegram: @ivanov/);
    assert.doesNotMatch(generated.body.item.markdown, /Плановый бюджет|Себестоимость|\$/);
    assert.equal(generated.body.item.payload.employeeRows.length, 1);
    assert.equal(generated.body.item.payload.employeeRows[0].telegramTag, "ivanov");
    assert.equal(generated.body.item.payload.range.startDate, "2026-03-04T12:00:00.000Z");
    assert.equal(generated.body.item.payload.range.endDate, "2026-03-10T12:00:00.000Z");

    const listOwn = await fetchJson("/api/period-plans?projectId=qa-period-plans&kind=week");
    const listOther = await fetchJson("/api/period-plans?projectId=qa-period-plans-other&kind=week");
    assert.equal(listOwn.status, 200);
    assert.equal(listOwn.body.items.length, 1);
    assert.equal(listOther.status, 200);
    assert.equal(listOther.body.items.length, 0);

    const loadOwn = await fetchJson(`/api/period-plans/${generated.body.item.id}?projectId=qa-period-plans`);
    assert.equal(loadOwn.status, 200);
    assert.equal(loadOwn.body.item.payload.summary.plannedHours, 4);
    assert.equal(loadOwn.body.item.payload.groupRows[0].groupLabel, "Backend");

    const publishOwn = await fetchJson(`/api/period-plans/${generated.body.item.id}/publish?projectId=qa-period-plans`, {
      method: "POST",
    });
    assert.equal(publishOwn.status, 200);
    assert.equal(publishOwn.body.item.status, "published");
    assert.ok(publishOwn.body.item.publishedAt);

    const deletePublished = await fetchJson(`/api/period-plans/${generated.body.item.id}?projectId=qa-period-plans`, {
      method: "DELETE",
    });
    assert.equal(deletePublished.status, 409);

    const dayPlan = await fetchJson("/api/period-plans/generate?projectId=qa-period-plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "day", dayDate: "2026-03-03" }),
    });
    assert.equal(dayPlan.status, 201);
    assert.equal(dayPlan.body.item.label, "Daily План 03.03.26");
    assert.match(dayPlan.body.item.markdown, /# Daily План 03\.03\.26/);
    assert.equal(dayPlan.body.item.payload.summary.plannedHours, 9);
    assert.match(dayPlan.body.item.markdown, /Shifted task profile/);
    assert.equal(dayPlan.body.item.payload.range.startDate, "2026-03-03T12:00:00.000Z");
    assert.equal(dayPlan.body.item.payload.range.endDate, "2026-03-03T12:00:00.000Z");

    const shiftedDayPlan = await fetchJson("/api/period-plans/generate?projectId=qa-period-plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "day", dayDate: "2026-03-11" }),
    });
    assert.equal(shiftedDayPlan.status, 201);
    assert.equal(shiftedDayPlan.body.item.label, "Daily План 11.03.26");
    assert.equal(shiftedDayPlan.body.item.payload.summary.plannedHours, 0);
    assert.doesNotMatch(shiftedDayPlan.body.item.markdown, /Shifted task profile/);

    const quarterPlan = await fetchJson("/api/period-plans/generate?projectId=qa-period-plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "quarter", periodId: "reporting-quarter-2026-04-01" }),
    });
    assert.equal(quarterPlan.status, 201);
    assert.equal(quarterPlan.body.item.label, "Quarter План ОГ 26/27 · Q1");
    assert.match(quarterPlan.body.item.markdown, /# Quarter План ОГ 26\/27 · Q1/);
    assert.equal(quarterPlan.body.item.payload.range.id, "reporting-quarter-2026-04-01");
    assert.equal(quarterPlan.body.item.payload.range.startDate, "2026-04-01T12:00:00.000Z");
    assert.equal(quarterPlan.body.item.payload.range.endDate, "2026-07-21T12:00:00.000Z");
    assert.equal(quarterPlan.body.item.payload.summary.plannedHours, 0);

    const deleteDraft = await fetchJson(`/api/period-plans/${dayPlan.body.item.id}?projectId=qa-period-plans`, {
      method: "DELETE",
    });
    assert.equal(deleteDraft.status, 200);
    assert.equal(deleteDraft.body.success, true);
  });
});
