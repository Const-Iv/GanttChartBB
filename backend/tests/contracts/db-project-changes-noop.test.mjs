import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

const dbPath = path.resolve(process.cwd(), "tmp", `qa-project-changes-noop-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;

const {
  applyProjectChanges,
  initDb,
  listProjects,
  loadProjectViewState,
  saveProjectState,
} = require("../../src/db");

const projectId = "qa-project-noop";
const fixedUpdatedAt = "2026-03-20T10:00:00.000Z";
const baseState = {
  projectName: "No-op Project",
  projectStartDate: "2026-03-10T00:00:00.000Z",
  tasksData: [],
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
};
const baseViewState = {
  activeTab: "gantt",
  dictTab: "roles",
};

let sqlite;

before(() => {
  initDb();
  saveProjectState({ state: baseState, viewState: baseViewState }, projectId);
  sqlite = new Database(dbPath);
  sqlite.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(fixedUpdatedAt, projectId);
});

after(() => {
  sqlite?.close();
  fs.rmSync(dbPath, { force: true });
});

const getProject = () => listProjects().find((project) => project.id === projectId);

describe("applyProjectChanges no-op guard", () => {
  it("does not touch updated_at for an identical project/view payload with no entity changes", () => {
    applyProjectChanges(
      {
        project: {
          name: baseState.projectName,
          startDate: new Date(baseState.projectStartDate),
          viewState: baseViewState,
        },
        changes: {},
      },
      projectId
    );

    assert.equal(getProject().updatedAt, fixedUpdatedAt);
  });

  it("still saves real project view changes", () => {
    applyProjectChanges(
      {
        project: {
          name: baseState.projectName,
          startDate: new Date(baseState.projectStartDate),
          viewState: {
            ...baseViewState,
            activeTab: "analytics",
          },
        },
        changes: {},
      },
      projectId
    );

    assert.notEqual(getProject().updatedAt, fixedUpdatedAt);
    assert.equal(loadProjectViewState(projectId).activeTab, "analytics");
  });
});
