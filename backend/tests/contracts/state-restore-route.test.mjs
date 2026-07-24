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
  loadProjectState,
  loadProjectViewState,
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
  resources: [],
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
    assert.deepEqual(body, { ok: true });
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
});
