import { after, before, beforeEach, describe, it } from "node:test";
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

beforeEach(() => saveProjectState(baseState, projectId));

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

  it("replaces an existing day through an explicit patch with another entry id", () => {
    const beforeState = loadProjectState(projectId);
    const metadata = getProjectStateMetadata(projectId);
    const payload = {
        write: {
          changeId: "rate-day-replacement",
          baseProjectRevision: metadata.projectRevision,
          baseViewRevision: metadata.viewRevision,
        },
        project: {
          name: beforeState.projectName,
          startDate: beforeState.projectStartDate,
        },
        changes: { resourceRates: { upsert: [duplicateRate] } },
    };
    const result = applyProjectChanges(payload, projectId);
    assert.equal(result.applied, true);
    assert.deepEqual(loadProjectState(projectId).resourceRates, [{
      ...duplicateRate,
    }]);
    const revision = getProjectStateMetadata(projectId).projectRevision;
    assert.equal(revision, metadata.projectRevision + 1);
    assert.equal(applyProjectChanges(payload, projectId).replayed, true);
    assert.equal(getProjectStateMetadata(projectId).projectRevision, revision);
  });

  it("keeps other dates and employees and applies the last explicit assignment", () => {
    const previous = { ...duplicateRate, id: "previous", effectiveDate: "2026-08-17", hourlyRate: 8 };
    const future = { ...duplicateRate, id: "future", effectiveDate: "2026-08-20", hourlyRate: 20 };
    const other = { ...duplicateRate, id: "other", resourceId: "resource-2", hourlyRate: 9 };
    saveProjectState({ ...baseState, resources: [resource, { ...resource, id: "resource-2" }],
      resourceRates: [...baseState.resourceRates, previous, future, other] }, projectId);
    const preserved = loadProjectState(projectId).resourceRates.filter(entry => entry.id !== "rate-existing");
    applyProjectChanges({ project: { name: baseState.projectName, startDate: baseState.projectStartDate },
      changes: { resourceRates: { upsert: [duplicateRate, { ...duplicateRate, id: "latest-assignment", hourlyRate: 15 }] } },
    }, projectId);
    const rates = loadProjectState(projectId).resourceRates;
    assert.equal(rates.length, 4);
    for (const entry of preserved) assert.deepEqual(rates.find(rate => rate.id === entry.id), entry);
    assert.equal(rates.find(rate => rate.id === "latest-assignment").hourlyRate, 15);
    assert.equal(rates.some(rate => ["rate-existing", "rate-conflict"].includes(rate.id)), false);
  });

  it("moves an existing entry onto an occupied day without leaving either old entry", () => {
    saveProjectState({ ...baseState, resourceRates: [...baseState.resourceRates,
      { ...duplicateRate, id: "future", effectiveDate: "2026-08-20", hourlyRate: 20 }] }, projectId);
    applyProjectChanges({ project: { name: baseState.projectName, startDate: baseState.projectStartDate },
      changes: { resourceRates: { upsert: [{ ...duplicateRate, id: "future", hourlyRate: 30 }] } },
    }, projectId);
    assert.deepEqual(loadProjectState(projectId).resourceRates, [{
      ...duplicateRate, id: "future", hourlyRate: 30,
    }]);
  });

  it("rejects an invalid later assignment before writing earlier valid assignments", () => {
    const beforeState = loadProjectState(projectId);
    const metadata = getProjectStateMetadata(projectId);
    assert.throws(() => applyProjectChanges({
      project: { name: baseState.projectName, startDate: baseState.projectStartDate },
      changes: { resourceRates: { upsert: [duplicateRate, { ...duplicateRate, id: "invalid", hourlyRate: -1 }] } },
    }, projectId), error => error?.code === "RESOURCE_RATE_INVALID");

    assert.deepEqual(loadProjectState(projectId), beforeState);
    assert.equal(getProjectStateMetadata(projectId).projectRevision, metadata.projectRevision);
  });

  it("does not bump the revision for the same daily assignment with a new change id", () => {
    const project = { name: baseState.projectName, startDate: baseState.projectStartDate };
    applyProjectChanges({ project, changes: { resourceRates: { upsert: [duplicateRate] } } }, projectId);
    const before = getProjectStateMetadata(projectId).projectRevision;
    const result = applyProjectChanges({ project, write: { changeId: "unchanged-rate-day" },
      changes: { resourceRates: { upsert: [duplicateRate] } } }, projectId);
    assert.equal(result.applied, false);
    assert.equal(getProjectStateMetadata(projectId).projectRevision, before);
  });
});
