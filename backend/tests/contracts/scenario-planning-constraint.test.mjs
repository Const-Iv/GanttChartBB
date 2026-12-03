import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);

const dbPath = path.resolve(process.cwd(), "tmp", `qa-scenario-planning-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const { initDb, saveProjectState } = require("../../src/db");
const { createApp } = require("../../src/index");

let server;
let baseUrl = "";

const projectId = "qa-scenario-planning-contract";

const projectState = {
  projectName: "Scenario Planning Contract",
  projectStartDate: "2026-03-10T00:00:00.000Z",
  groups: [],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  tasksData: [],
};

const fetchJson = async (route, init = {}) => {
  const response = await fetch(`${baseUrl}${route}`, init);
  const body = await response.json();
  return {
    status: response.status,
    body,
  };
};

before(() => {
  initDb();
  saveProjectState(projectState, projectId);
  const app = createApp();
  server = app.listen(0);
  const address = server.address();
  assert(address && typeof address === "object" && typeof address.port === "number");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => {
  if (server) {
    server.close();
  }
  [dbPath, `${dbPath}-wal`, `${dbPath}-shm`].forEach((filePath) => {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  });
});

describe("Scenario planning constraint contract", () => {
  it("keeps optional planningConstraint through create/get/update/clone routes", async () => {
    const createConstraint = {
      mode: "cycle_budget",
      cycleBudget: 50000,
      budgetLimits: [
        {
          id: "week-1",
          label: "Week 1",
          startDate: "2026-03-10",
          endDate: "2026-03-16",
          budget: 25000,
        },
      ],
      cycleSource: "project_reporting_periods",
      includeServices: true,
      activeBlockLimitPerResource: 8,
      interchangeableRoleIds: ["role-designer"],
    };
    const createResponse = await fetchJson(`/api/scenarios?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Planning Scenario",
        startDate: "2026-03-10",
        lines: [{ id: "line-1", taskTypeId: "task-type-1", roleId: "role-methodist", units: 1, dependencies: [] }],
        planningConstraint: createConstraint,
      }),
    });

    assert.equal(createResponse.status, 201);
    const scenarioId = createResponse.body.scenario.id;
    assert.deepEqual(createResponse.body.scenario.planningConstraint, createConstraint);
    assert.equal(createResponse.body.scenario.lines[0].roleId, "role-methodist");

    const getResponse = await fetchJson(`/gant/api/scenarios/${scenarioId}?projectId=${projectId}`);
    assert.equal(getResponse.status, 200);
    assert.deepEqual(getResponse.body.scenario.planningConstraint, createConstraint);
    assert.equal(getResponse.body.scenario.lines[0].roleId, "role-methodist");

    const updateConstraint = {
      mode: "budget_deadline",
      cycleBudget: 75000,
      budgetLimits: [
        {
          id: "cycle-1",
          label: "Cycle 1",
          startDate: "2026-03-10",
          endDate: "2026-04-06",
          budget: 75000,
        },
        {
          id: "cycle-2",
          label: "Cycle 2",
          startDate: "2026-04-07",
          endDate: "2026-05-04",
          budget: 65000,
        },
      ],
      targetDeadline: "2026-04-15",
      cycleSource: "project_reporting_periods",
      includeServices: true,
      activeBlockLimitPerResource: 3,
      interchangeableRoleIds: ["role-designer", "role-montage"],
    };
    const updateResponse = await fetchJson(`/gant/api/scenarios/${scenarioId}?projectId=${projectId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Planning Scenario Updated",
        startDate: "2026-03-10",
        lines: [{ id: "line-1", taskTypeId: "task-type-1", roleId: "role-producer", units: 2, dependencies: [] }],
        planningConstraint: updateConstraint,
      }),
    });
    assert.equal(updateResponse.status, 200);
    assert.deepEqual(updateResponse.body.scenario.planningConstraint, updateConstraint);
    assert.equal(updateResponse.body.scenario.lines[0].roleId, "role-producer");

    const cloneResponse = await fetchJson(`/api/scenarios/${scenarioId}/clone?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Planning Scenario Clone" }),
    });
    assert.equal(cloneResponse.status, 201);
    assert.deepEqual(cloneResponse.body.scenario.planningConstraint, updateConstraint);
    assert.equal(cloneResponse.body.scenario.lines[0].roleId, "role-producer");
  });

  it("keeps trials on legacy saves and clones, resets explicitly, and rejects invalid hours", async () => {
    const route = "/api/scenarios";
    const query = "?projectId=" + projectId;
    const write = (target, method, data) => fetchJson(target + query, {
      method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
    });
    const create = await write(route, "POST", { name: "Trial", startDate: "2026-12-14",
      planningConstraint: { mode: "none", trialWeeklyHours: { employee: 32 } } });
    assert.equal(create.status, 201);
    const target = route + "/" + create.body.scenario.id;
    const legacy = await write(target, "PUT", { name: "Legacy edit", planningConstraint: { mode: "none" } });
    assert.deepEqual(legacy.body.scenario.planningConstraint.trialWeeklyHours, { employee: 32 });
    const duplicate = await write(target + "/clone", "POST", { name: "Duplicate" });
    assert.deepEqual(duplicate.body.scenario.planningConstraint.trialWeeklyHours, { employee: 32 });
    const bad = await write(target, "PUT", { planningConstraint: { trialWeeklyHours: { employee: -1 } } });
    assert.equal(bad.status, 400);
    const reset = await write(target, "PUT", { planningConstraint: { mode: "none", trialWeeklyHours: {} } });
    assert.deepEqual(reset.body.scenario.planningConstraint.trialWeeklyHours, {});
  });

  it("keeps scenario list and editor fetch lightweight while preserving explicit schedule fetch", async () => {
    const calculatedSchedule = {
      calculatedAt: "2026-03-10T00:00:00.000Z",
      inputHash: "hash-heavy",
      slots: [
        {
          lineId: "line-heavy",
          taskTypeId: "task-type-1",
          resourceId: "res-1",
          startDate: "2026-03-10",
          endDate: "2026-03-10",
          durationDays: 1,
          totalHours: 8,
          hoursPerDay: { "2026-03-10": 8 },
        },
      ],
      totalDurationDays: 1,
      totalCalendarDays: 1,
      forecastStart: "2026-03-10",
      forecastFinish: "2026-03-10",
    };
    const createResponse = await fetchJson(`/api/scenarios?projectId=${projectId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Lightweight Scenario",
        startDate: "2026-03-10",
        lines: [{ id: "line-heavy", taskTypeId: "task-type-1", units: 1, dependencies: [] }],
        calculatedSchedule,
      }),
    });

    assert.equal(createResponse.status, 201);
    const scenarioId = createResponse.body.scenario.id;

    const listResponse = await fetchJson(`/api/scenarios?projectId=${projectId}`);
    assert.equal(listResponse.status, 200);
    const listItem = listResponse.body.items.find((item) => item.id === scenarioId);
    assert.ok(listItem);
    assert.equal(Object.hasOwn(listItem, "lines"), false);
    assert.equal(Object.hasOwn(listItem, "calculatedSchedule"), false);

    const editorResponse = await fetchJson(`/api/scenarios/${scenarioId}?projectId=${projectId}&includeSchedule=0`);
    assert.equal(editorResponse.status, 200);
    assert.equal(editorResponse.body.scenario.calculatedSchedule, null);
    assert.equal(editorResponse.body.scenario.lines[0].id, "line-heavy");

    const fullResponse = await fetchJson(`/api/scenarios/${scenarioId}?projectId=${projectId}`);
    assert.equal(fullResponse.status, 200);
    assert.deepEqual(fullResponse.body.scenario.calculatedSchedule, calculatedSchedule);
  });
});
