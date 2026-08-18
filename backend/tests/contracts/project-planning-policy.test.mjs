import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");
const dbPath = path.resolve(process.cwd(), "tmp", `qa-project-planning-policy-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;

const {
  applyProjectChanges,
  getProjectStateMetadata,
  initDb,
  loadProjectState,
  saveProjectState,
} = require("../../src/db");

const projectId = "qa-project-planning-policy";
const baseState = {
  projectName: "Planning policy QA",
  projectStartDate: "2026-08-11T00:00:00.000Z",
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
  planningPolicy: {
    activeBlockLimitPerResource: 3,
    deadlineBufferMode: "percent",
    deadlineBufferValue: 12.5,
    source: "scenario",
    sourceScenarioId: "scenario-3",
  },
};

before(() => {
  initDb();
});

after(() => {
  [dbPath, `${dbPath}-wal`, `${dbPath}-shm`].forEach((filePath) => {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  });
});

describe("project planning policy persistence", () => {
  it("keeps scenario WIP provenance through a full project save and load", () => {
    saveProjectState(baseState, projectId);

    assert.deepEqual(loadProjectState(projectId).planningPolicy, baseState.planningPolicy);
  });

  it("treats a WIP policy patch as one revisioned business change", () => {
    const before = getProjectStateMetadata(projectId);
    const nextPolicy = {
      activeBlockLimitPerResource: 6,
      deadlineBufferMode: "days",
      deadlineBufferValue: 4,
      source: "period_replan",
      sourceScenarioId: null,
    };

    const acknowledgment = applyProjectChanges({
      write: {
        changeId: "planning-policy-6",
        baseProjectRevision: before.projectRevision,
        baseViewRevision: before.viewRevision,
      },
      project: {
        name: baseState.projectName,
        startDate: baseState.projectStartDate,
        planningPolicy: nextPolicy,
      },
      changes: {},
    }, projectId);

    assert.equal(acknowledgment.applied, true);
    assert.equal(acknowledgment.projectRevision, before.projectRevision + 1);
    assert.deepEqual(loadProjectState(projectId).planningPolicy, nextPolicy);
  });

  it("allows a guarded import to carry the semantic legacy default without changing WIP", () => {
    const legacyProjectId = `${projectId}-legacy`;
    saveProjectState({ ...baseState, planningPolicy: undefined }, legacyProjectId);
    const legacyDb = new Database(dbPath);
    legacyDb.prepare("UPDATE projects SET planning_policy = 'null' WHERE id = ?").run(legacyProjectId);
    legacyDb.close();
    const before = getProjectStateMetadata(legacyProjectId);

    const acknowledgment = applyProjectChanges({
      write: {
        changeId: "legacy-policy-import",
        baseProjectRevision: before.projectRevision,
        baseViewRevision: before.viewRevision,
      },
      project: {
        name: baseState.projectName,
        startDate: baseState.projectStartDate,
        planningPolicy: {
          activeBlockLimitPerResource: 5,
          deadlineBufferMode: "none",
          deadlineBufferValue: 0,
          source: "legacy_default",
          sourceScenarioId: null,
        },
      },
      changes: {
        resources: {
          upsert: [{
            id: "legacy-policy-resource",
            firstName: "Legacy",
            lastName: "Policy",
            nickname: null,
            telegramTag: null,
            roleId: null,
            color: "#222222",
            maxUnits: 40,
            hourlyRate: 10,
            isActive: true,
          }],
        },
      },
      importOperation: {
        type: "apply",
        kind: "time-doctor",
        entry: {
          id: "legacy-policy-import-operation",
          kind: "time-doctor",
          importedAt: "2026-08-11T00:00:00.000Z",
          sourceHash: null,
          sourceFileName: "legacy-policy.csv",
          previewHours: 0,
          actualHours: 0,
          previewAccruedAmount: 0,
          actualAccruedAmount: 0,
          previewPaidAmount: null,
          actualPaidAmount: null,
        },
      },
    }, legacyProjectId);

    assert.equal(acknowledgment.applied, true);
    assert.deepEqual(loadProjectState(legacyProjectId).planningPolicy, {
      activeBlockLimitPerResource: 5,
      deadlineBufferMode: "none",
      deadlineBufferValue: 0,
      source: "legacy_default",
      sourceScenarioId: null,
    });
  });
});
