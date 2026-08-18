import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const dbPath = path.resolve(process.cwd(), "tmp", `qa-resource-rate-day-policy-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;

const {
  applyProjectChanges,
  getProjectStateMetadata,
  initDb,
  listSavedStates,
  loadProjectState,
  saveNamedState,
  saveProjectState,
} = require("../../src/db");

const projectId = "qa-resource-rate-day-policy";
const resource = {
  id: "resource-1",
  firstName: "Анна",
  lastName: "Иванова",
  nickname: "",
  roleId: null,
  color: "#111111",
  maxUnits: 40,
  hourlyRate: 1000,
  isActive: true,
};
const baseState = {
  projectName: "Rate policy",
  projectStartDate: "2026-08-18",
  tasksData: [],
  groups: [],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [resource],
  resourceRates: [{
    id: "rate-existing",
    resourceId: resource.id,
    effectiveDate: "2026-08-18",
    hourlyRate: 1000,
  }],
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

before(() => {
  initDb();
  saveProjectState(baseState, projectId);
  saveNamedState("Before conflict", baseState, projectId);
});

after(() => {
  fs.rmSync(dbPath, { force: true });
});

const duplicateRate = {
  id: "rate-conflict",
  resourceId: resource.id,
  effectiveDate: "2026-08-18T17:00:00.000Z",
  hourlyRate: 1250,
};

describe("one resource rate per project calendar day", () => {
  it("rejects a conflicting full save before changing project state or named states", () => {
    const beforeState = loadProjectState(projectId);
    const beforeCatalog = listSavedStates(projectId);

    assert.throws(
      () => saveProjectState({
        ...baseState,
        projectName: "Must not be written",
        resourceRates: [...baseState.resourceRates, duplicateRate],
      }, projectId),
      error => {
        assert.equal(error?.code, "RESOURCE_RATE_DAY_CONFLICT");
        assert.match(error?.message ?? "", /Анна Иванова/);
        assert.match(error?.message ?? "", /2026-08-18/);
        return true;
      },
    );

    assert.deepEqual(loadProjectState(projectId), beforeState);
    assert.deepEqual(listSavedStates(projectId), beforeCatalog);
  });

  it("rejects a conflicting incremental patch atomically", () => {
    const beforeState = loadProjectState(projectId);
    const metadata = getProjectStateMetadata(projectId);

    assert.throws(
      () => applyProjectChanges({
        write: {
          changeId: "rate-day-conflict",
          baseProjectRevision: metadata.projectRevision,
          baseViewRevision: metadata.viewRevision,
        },
        project: {
          name: beforeState.projectName,
          startDate: beforeState.projectStartDate,
        },
        changes: { resourceRates: { upsert: [duplicateRate] } },
      }, projectId),
      error => error?.code === "RESOURCE_RATE_DAY_CONFLICT",
    );

    assert.deepEqual(loadProjectState(projectId), beforeState);
    assert.equal(getProjectStateMetadata(projectId).projectRevision, metadata.projectRevision);
  });
});
