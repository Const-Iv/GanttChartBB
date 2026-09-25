import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);

const dbPath = path.resolve(process.cwd(), "tmp", `qa-cross-workload-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const Database = require("better-sqlite3");
const { initDb, saveProjectState, loadProjectState } = require("../../src/db");
const { createApp } = require("../../src/index");

let server;
let baseUrl = "";

const projectId = "qa-cross-workload";

const projectState = {
  projectName: "QA Cross Workload",
  projectStartDate: "2026-03-10T00:00:00.000Z",
  groups: [{ id: "group-1", name: "Core", color: "#000000", isCollapsed: false, order: 1 }],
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
      maxUnits: 40,
      hourlyRate: 100,
      isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [
    { taskId: "task-stale", resourceId: "res-1", units: 100, actualHours: 0 },
    { taskId: "task-legacy", resourceId: "res-1", units: 100, actualHours: 0 },
  ],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  tasksData: [
    {
      id: "task-stale",
      name: "Stale profile task",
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
      order: 1,
      taskTypeId: null,
      workUnits: undefined,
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
          id: "segment-stale-1",
          startDate: "2026-03-11T00:00:00.000Z",
          duration: 1,
          status: "todo",
        },
      ],
      isCritical: false,
    },
    {
      id: "task-legacy",
      name: "Legacy segmented task",
      startDate: "2026-03-12T00:00:00.000Z",
      duration: 2,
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
      work: undefined,
      assignedResources: ["res-1"],
      progress: 0,
      breakDates: [],
      manualWorkingDates: [],
      plannedDailyHours: undefined,
      segments: [
        {
          id: "segment-legacy-1",
          startDate: "2026-03-12T00:00:00.000Z",
          duration: 1,
          status: "todo",
        },
        {
          id: "segment-legacy-2",
          startDate: "2026-03-13T00:00:00.000Z",
          duration: 1,
          status: "todo",
        },
      ],
      isCritical: false,
    },
  ],
};

const fetchJson = async (route) => {
  const response = await fetch(`${baseUrl}${route}`);
  const body = await response.json();
  return {
    status: response.status,
    body,
  };
};

before(() => {
  initDb();
  saveProjectState(projectState, projectId);

  const db = new Database(dbPath);
  db.prepare(
    `UPDATE tasks
     SET work = NULL,
         planned_daily_hours = '{}',
         segments = ?
     WHERE project_id = ? AND id = ?`
  ).run(
    JSON.stringify([
      {
        id: "segment-legacy-1",
        startDate: "2026-03-12T00:00:00.000Z",
        duration: 1,
        status: "todo",
        loadHours: 2,
        unitCount: 2,
      },
      {
        id: "segment-legacy-2",
        startDate: "2026-03-13T00:00:00.000Z",
        duration: 1,
        status: "todo",
        loadHours: 4,
        unitCount: 3,
      },
    ]),
    projectId,
    "task-legacy"
  );
  db.close();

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

describe("cross-workload planned path", () => {
  it("shares two minutes across employees without duplicating task hours", async () => {
    const before = loadProjectState(projectId);
    const state = structuredClone(projectState);
    state.resources.push({ ...state.resources[0], id: "res-2", firstName: "Second", telegramTag: "second", maxUnits: 20 });
    state.tasksData = [{ ...state.tasksData[0], work: 2 / 60, plannedDailyHours: { "2026-03-03": 2 / 60 }, assignedResources: ["res-1", "res-2"] }];
    state.assignments = ["res-1", "res-2"].map(resourceId => ({ taskId: "task-stale", resourceId, units: 100, actualHours: 0 }));
    saveProjectState(state, projectId);
    try {
      const response = await fetchJson("/api/cross-workload?from=2026-03-03&to=2026-03-03");
      assert.equal(response.status, 200);
      const amounts = response.body.employees.map(employee => employee.projectBreakdown[0].tasks[0].dailyLoad["2026-03-03"]).sort((a, b) => a - b);
      assert.equal(amounts.length, 2);
      assert.equal(amounts[0] + amounts[1], 2 / 60);
      assert.ok(Math.abs(amounts[1] / amounts[0] - 2) < 1e-12);
    } finally { saveProjectState(before, projectId); }
  });
  it("retains recorded dates and legacy segmented load through the canonical model", async () => {
    const response = await fetchJson("/api/cross-workload?from=2026-03-03&to=2026-03-13");

    assert.equal(response.status, 200);
    assert.equal(response.body.employees.length, 1);
    assert.equal(response.body.projects.length, 1);

    const employee = response.body.employees[0];
    assert.equal(employee.projectBreakdown.length, 1);

    const project = employee.projectBreakdown[0];
    const staleTask = project.tasks.find((task) => task.taskId === "task-stale");
    const legacyTask = project.tasks.find((task) => task.taskId === "task-legacy");

    assert(staleTask);
    assert(legacyTask);

    assert.deepEqual(staleTask.dailyLoad, {
      "2026-03-03": 5,
    });
    assert.deepEqual(legacyTask.dailyLoad, {
      "2026-03-12": 2,
      "2026-03-13": 4,
    });
    assert.deepEqual(project.dailyLoad, {
      "2026-03-03": 5,
      "2026-03-12": 2,
      "2026-03-13": 4,
    });
  });

  it("keeps route parity for cross-workload mounts", async () => {
    const [apiResponse, gantResponse] = await Promise.all([
      fetchJson("/api/cross-workload?from=2026-03-11&to=2026-03-13"),
      fetchJson("/gant/api/cross-workload?from=2026-03-11&to=2026-03-13"),
    ]);

    assert.equal(apiResponse.status, gantResponse.status);
    assert.deepEqual(apiResponse.body, gantResponse.body);
  });
});
