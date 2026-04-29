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
      cycleSource: "project_reporting_periods",
      includeServices: true,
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
      targetDeadline: "2026-04-15",
      cycleSource: "project_reporting_periods",
      includeServices: true,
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
});
