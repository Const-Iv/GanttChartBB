import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);

const dbPath = path.resolve(process.cwd(), "tmp", `qa-task-load-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const Database = require("better-sqlite3");
const { initDb, loadProjectState, saveProjectState } = require("../../src/db");

const projectId = "qa-task-load";

const baseState = {
  projectName: "QA Task Load",
  projectStartDate: "2026-03-10T00:00:00.000Z",
  groups: [{ id: "group-1", name: "Core", color: "#000000", isCollapsed: false, order: 1 }],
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
  tasksData: [
    {
      id: "task-legacy",
      name: "Legacy segmented task",
      startDate: "2026-03-11T00:00:00.000Z",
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
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      progress: 0,
      breakDates: [],
      manualWorkingDates: [],
      plannedDailyHours: undefined,
      segments: [
        { id: "segment-1", startDate: "2026-03-11T00:00:00.000Z", duration: 1, status: "todo" },
        { id: "segment-2", startDate: "2026-03-12T00:00:00.000Z", duration: 1, status: "todo" },
      ],
      isCritical: false,
    },
  ],
};

before(() => {
  initDb();
  saveProjectState(baseState, projectId);

  const db = new Database(dbPath);
  db.prepare(
    `UPDATE tasks
     SET work = NULL,
         work_units = 5,
         planned_daily_hours = '{}',
         segments = ?
     WHERE project_id = ? AND id = ?`
  ).run(
    JSON.stringify([
      {
        id: "segment-1",
        startDate: "2026-03-11T00:00:00.000Z",
        duration: 1,
        status: "todo",
        loadHours: 3,
        unitCount: 2,
      },
      {
        id: "segment-2",
        startDate: "2026-03-12T00:00:00.000Z",
        duration: 1,
        status: "todo",
        loadHours: 5,
        unitCount: 3,
      },
    ]),
    projectId,
    "task-legacy"
  );
  db.close();
});

after(() => {
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
});

describe("DB task load canonicalization", () => {
  it("preserves legacy planning inputs and segment metrics without inventing a task estimate on load", () => {
    const state = loadProjectState(projectId);
    const task = state.tasksData.find((item) => item.id === "task-legacy");

    assert(task);
    assert.equal(task.work, undefined);
    assert.equal(task.workUnits, 5);
    assert.equal(task.plannedDailyHours, undefined);
    assert.equal(task.workPlan, undefined);
    assert.equal(task.segments[0].loadHours, 3);
    assert.equal(task.segments[0].unitCount, 2);
    assert.equal(task.segments[1].loadHours, 5);
    assert.equal(task.segments[1].unitCount, 3);
  });

  it("round trips the saved input without erasing segment metrics or creating a new profile", () => {
    const loaded = loadProjectState(projectId);
    saveProjectState(loaded, projectId);

    const db = new Database(dbPath, { readonly: true });
    const row = db
      .prepare("SELECT work, work_units, planned_daily_hours, segments FROM tasks WHERE project_id = ? AND id = ?")
      .get(projectId, "task-legacy");
    db.close();

    assert.equal(row.work, null);
    assert.equal(row.work_units, 5);
    assert.deepEqual(JSON.parse(row.planned_daily_hours), {});
    assert.deepEqual(JSON.parse(row.segments), [
      {
        id: "segment-1",
        startDate: "2026-03-11T00:00:00.000Z",
        duration: 1,
        status: "todo",
        loadHours: 3,
        unitCount: 2,
      },
      {
        id: "segment-2",
        startDate: "2026-03-12T00:00:00.000Z",
        duration: 1,
        status: "todo",
        loadHours: 5,
        unitCount: 3,
      },
    ]);
  });
});
