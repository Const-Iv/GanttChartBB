import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);

const dbPath = path.resolve(process.cwd(), "tmp", `qa-state-restore-route-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const {
  createProject,
  initDb,
  listSavedStates,
  loadProjectState,
  loadProjectViewState,
  saveNamedState,
} = require("../../src/db");
const { createApp } = require("../../src/index");

let server;
let baseUrl = "";

const createProjectState = (projectName) => ({
  projectName,
  projectStartDate: "2026-04-24T00:00:00.000Z",
  groups: [
    { id: "group-1", name: "Imported", color: "#FFD200", isCollapsed: false, order: 0 },
  ],
  roles: [],
  taskTypes: [],
  workNorms: [],
  resources: [
    {
      id: "resource-1",
      firstName: "Анна",
      lastName: "Иванова",
      nickname: "",
      roleId: null,
      color: "#111111",
      maxUnits: 40,
      hourlyRate: 1000,
      isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods: [],
  epicTemplates: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  tasksData: [
    {
      id: "task-1",
      name: "Imported task",
      startDate: "2026-04-24T00:00:00.000Z",
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "group-1",
      parentId: null,
      isParent: false,
      isMilestone: false,
      isCollapsed: false,
      level: 0,
      order: 0,
      progress: 0,
    },
  ],
});

before(() => {
  initDb();
  createProject("qa-route-restore", {
    name: "QA container name",
    startDate: new Date("2026-04-24T00:00:00.000Z"),
  });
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
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
});

describe("state restore route", () => {
  it("replaces a project-day rate through both API aliases and preserves neighboring dates", async () => {
    for (const prefix of ["api", "gant/api"]) {
      const projectId = `qa-rate-assignment-${prefix.replaceAll("/", "-")}`;
      createProject(projectId, { name: projectId, startDate: new Date("2026-08-18T12:00:00Z") });
      const state = createProjectState(projectId);
      state.resourceRates = [
        { id: "previous", resourceId: "resource-1", effectiveDate: "2026-08-18T07:00:00Z", hourlyRate: 10 },
        { id: "existing", resourceId: "resource-1", effectiveDate: "2026-08-18T21:30:00Z", hourlyRate: 20 },
        { id: "future", resourceId: "resource-1", effectiveDate: "2026-08-19T21:00:00Z", hourlyRate: 40 },
      ];
      const url = `${baseUrl}/${prefix}/state?projectId=${projectId}`;
      const seed = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state }) });
      assert.equal(seed.status, 200);
      const metadata = await seed.json();
      const patch = { project: { name: projectId, startDate: state.projectStartDate },
        write: { changeId: "replace-rate-day", baseProjectRevision: metadata.projectRevision },
        changes: { resourceRates: { upsert: [{ id: "replacement", resourceId: "resource-1",
          effectiveDate: "2026-08-19T18:00:00Z", hourlyRate: 30 }] } } };
      const apply = () => fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      const result = await apply();
      assert.equal(result.status, 200);
      assert.equal((await result.json()).applied, true);
      assert.equal((await (await apply()).json()).replayed, true);
      const saved = (await (await fetch(url)).json()).state;
      assert.equal(saved.resourceRates.length, 3);
      assert.equal(saved.resourceRates.some(entry => entry.id === "existing"), false);
      assert.equal(saved.resourceRates.find(entry => entry.id === "replacement").hourlyRate, 30);
      for (const id of ["previous", "future"]) {
        assert.deepEqual(saved.resourceRates.find(entry => entry.id === id), state.resourceRates.find(entry => entry.id === id));
      }
      const stale = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...patch, write: { ...patch.write, changeId: "stale-rate-day" } }) });
      assert.equal(stale.status, 409);
      assert.deepEqual(loadProjectState(projectId).resourceRates, saved.resourceRates);
    }
  });

  it("keeps the target project name and returns a compact success payload", async () => {
    const response = await fetch(`${baseUrl}/api/state/restore-workspace?projectId=qa-route-restore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payload: {
          version: 2,
          state: createProjectState("Imported save name"),
          viewState: {
            activeTab: "analytics",
            selectedPlanBaselineId: "missing-baseline",
            selectedScenarioIds: ["missing-scenario"],
            comparisonBaselineScenarioId: "missing-scenario",
            comparisonExpandedRoleRows: { "missing-scenario": true },
          },
          scenarios: [],
          planBaselines: [],
          periodPlanVersions: [],
        },
      }),
    });

    const body = await response.json();
    const restoredState = loadProjectState("qa-route-restore");
    const restoredViewState = loadProjectViewState("qa-route-restore");

    assert.equal(response.status, 200);
    assert.deepEqual(body, { ok: true, rateNormalizations: [] });
    assert.equal(restoredState.projectName, "QA container name");
    assert.equal(restoredState.tasksData.length, 1);
    assert.equal(restoredState.tasksData[0].name, "Imported task");
    assert.deepEqual(restoredViewState, {
      activeTab: "analytics",
      selectedPlanBaselineId: "",
      selectedScenarioIds: [],
      comparisonBaselineScenarioId: "",
      comparisonExpandedRoleRows: {},
    });
  });

  it("normalizes identical legacy duplicate rates and returns the saved employee/day/rate", async () => {
    const state = createProjectState("Legacy rates");
    state.resourceRates = [
      {
        id: "rate-early",
        resourceId: "resource-1",
        effectiveDate: "2026-04-24T07:00:00.000Z",
        hourlyRate: 1250,
      },
      {
        id: "rate-latest",
        resourceId: "resource-1",
        effectiveDate: "2026-04-24T17:00:00.000Z",
        hourlyRate: 1250,
      },
    ];

    const expectedNormalization = [{
      resourceId: "resource-1",
      resourceName: "Анна Иванова",
      dateKey: "2026-04-24",
      keptEntryId: "rate-latest",
      keptRate: 1250,
      keptTimestamp: "2026-04-24T17:00:00.000Z",
      removedCount: 1,
    }];
    const results = [];
    for (const { prefix, projectId } of [
      { prefix: "api", projectId: "qa-route-rates-api" },
      { prefix: "gant/api", projectId: "qa-route-rates-gant" },
    ]) {
      createProject(projectId, { name: projectId, startDate: new Date("2026-04-24T00:00:00.000Z") });
      const response = await fetch(`${baseUrl}/${prefix}/state/restore-workspace?projectId=${projectId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload: state }),
      });
      const body = await response.json();
      const restoredState = loadProjectState(projectId);
      results.push({ status: response.status, body, restoredState });
    }

    results.forEach(({ status, body, restoredState }) => {
      assert.equal(status, 200);
      assert.deepEqual(body.rateNormalizations, expectedNormalization);
      assert.equal(restoredState.resourceRates.length, 1);
      assert.equal(restoredState.resourceRates[0].id, "rate-latest");
      assert.equal(restoredState.resourceRates[0].effectiveDate, "2026-04-24T12:00:00.000Z");
    });
    assert.deepEqual(results[0].body, results[1].body);
  });

  it("fails closed through both route aliases without changing project or named states", async () => {
    const projectId = "qa-route-restore";
    const beforeState = loadProjectState(projectId);
    saveNamedState("Before invalid restore", beforeState, projectId);
    const beforeCatalog = listSavedStates(projectId);
    const invalidState = createProjectState("Invalid rates");
    invalidState.resourceRates = [
      { id: "a", resourceId: "resource-1", effectiveDate: "2026-04-24T17:00:00.000Z", hourlyRate: 1000 },
      { id: "b", resourceId: "resource-1", effectiveDate: "2026-04-24T18:00:00.000Z", hourlyRate: 1250 },
    ];

    const responses = [];
    for (const prefix of ["api", "gant/api"]) {
      const response = await fetch(`${baseUrl}/${prefix}/state/restore-workspace?projectId=${projectId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload: invalidState }),
      });
      responses.push({ status: response.status, body: await response.json() });
    }

    assert.deepEqual(responses[0], responses[1]);
    assert.equal(responses[0].status, 422);
    assert.equal(responses[0].body.code, "RESOURCE_RATE_TIMESTAMP_AMBIGUOUS");
    assert.match(responses[0].body.error, /Анна Иванова/);
    assert.deepEqual(loadProjectState(projectId), beforeState);
    assert.deepEqual(listSavedStates(projectId), beforeCatalog);
  });
});
