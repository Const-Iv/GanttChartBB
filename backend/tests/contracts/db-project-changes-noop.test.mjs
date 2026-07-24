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
  getProjectStateMetadata,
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
    const beforeMetadata = getProjectStateMetadata(projectId);
    const acknowledgment = applyProjectChanges(
      {
        write: {
          changeId: "noop-1",
          baseProjectRevision: beforeMetadata.projectRevision,
          baseViewRevision: beforeMetadata.viewRevision,
        },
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
    assert.equal(acknowledgment.applied, false);
    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision);
    assert.equal(acknowledgment.viewRevision, beforeMetadata.viewRevision);
  });

  it("saves view changes without mutating the business revision or timestamp", () => {
    const beforeMetadata = getProjectStateMetadata(projectId);
    const payload = {
      write: {
        changeId: "view-change-1",
        baseProjectRevision: beforeMetadata.projectRevision,
        baseViewRevision: beforeMetadata.viewRevision,
      },
      project: {
        name: baseState.projectName,
        startDate: new Date(baseState.projectStartDate),
        viewState: {
          ...baseViewState,
          activeTab: "analytics",
        },
      },
      changes: {},
    };
    const acknowledgment = applyProjectChanges(
      payload,
      projectId
    );

    assert.equal(getProject().updatedAt, fixedUpdatedAt);
    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision);
    assert.equal(acknowledgment.viewRevision, beforeMetadata.viewRevision + 1);
    assert.equal(loadProjectViewState(projectId).activeTab, "analytics");

    const replay = applyProjectChanges(payload, projectId);
    assert.deepEqual(replay, { ...acknowledgment, replayed: true });
    assert.deepEqual(getProjectStateMetadata(projectId), {
      ...getProjectStateMetadata(projectId),
      projectRevision: acknowledgment.projectRevision,
      viewRevision: acknowledgment.viewRevision,
    });
  });

  it("rejects a stale business revision and accepts the current revision once", () => {
    const beforeMetadata = getProjectStateMetadata(projectId);
    const stalePayload = {
      write: {
        changeId: "business-stale-1",
        baseProjectRevision: Math.max(0, beforeMetadata.projectRevision - 1),
        baseViewRevision: beforeMetadata.viewRevision,
      },
      project: {
        name: "Stale write must not win",
        startDate: new Date(baseState.projectStartDate),
      },
      changes: {},
    };

    assert.throws(
      () => applyProjectChanges(stalePayload, projectId),
      (error) => error?.code === "PROJECT_REVISION_CONFLICT"
    );
    assert.equal(getProject().name, baseState.projectName);

    const currentPayload = {
      ...stalePayload,
      write: {
        ...stalePayload.write,
        changeId: "business-current-1",
        baseProjectRevision: beforeMetadata.projectRevision,
      },
      project: {
        ...stalePayload.project,
        name: "Current revision wins",
      },
    };
    const acknowledgment = applyProjectChanges(currentPayload, projectId);
    assert.equal(acknowledgment.applied, true);
    assert.equal(acknowledgment.projectRevision, beforeMetadata.projectRevision + 1);
    assert.equal(getProject().name, "Current revision wins");
  });

  it("keeps supporting legacy direct DB callers without write metadata", () => {
    applyProjectChanges(
      {
        project: {
          name: "Current revision wins",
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

    assert.equal(loadProjectViewState(projectId).activeTab, "analytics");
  });

  it("rejects duplicate actual provenance rows in both snapshot and patch writes", () => {
    const sourceRef = {
      source: "time-doctor",
      sourceFileName: "time-doctor.csv",
      sourceHash: "sha256-fixture",
      batchId: "time-doctor:sha256-fixture",
      sourceRowId: "sha256-fixture:row-2",
      importedAt: "2026-07-23T08:00:00.000Z",
      operation: "append",
      seconds: 3600,
    };
    const duplicateAssignment = {
      taskId: "task-1",
      resourceId: "resource-1",
      units: 1,
      actualHours: 2,
      actualDaily: { "2026-07-22": 2 },
      actualProvenance: {
        "2026-07-22": [sourceRef, { ...sourceRef }],
      },
    };

    assert.throws(
      () => saveProjectState({ ...baseState, assignments: [duplicateAssignment] }, projectId),
      /Duplicate actual provenance.*date=2026-07-22.*sourceRowId=sha256-fixture:row-2/
    );
    assert.throws(
      () => applyProjectChanges(
        {
          project: {
            name: getProject().name,
            startDate: new Date(baseState.projectStartDate),
          },
          changes: {
            assignments: { upsert: [duplicateAssignment] },
          },
        },
        projectId
      ),
      /Duplicate actual provenance.*date=2026-07-22.*sourceRowId=sha256-fixture:row-2/
    );
  });
});
