import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const dbPath = path.resolve(process.cwd(), "tmp", `qa-db-administrative-workload-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;

const {
  applyProjectChanges,
  getProjectStateMetadata,
  initDb,
  loadProjectState,
  saveProjectState,
} = await import("../../src/db.js").then((module) => module.default ?? module);

const projectId = "qa-administrative-workload";
const resource = {
  id: "resource-1",
  firstName: "Ирина",
  lastName: "Волкова",
  roleId: null,
  color: "#7c3aed",
  maxUnits: 40,
  hourlyRate: 25,
  isActive: true,
};
const baseState = {
  projectName: "Administrative workload QA",
  projectStartDate: "2026-08-01T00:00:00.000Z",
  tasksData: [],
  groups: [],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [resource],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  importHistory: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  administrativeWorkloadNorms: [{
    id: "admin-norm-1",
    resourceId: resource.id,
    effectiveDate: "2026-08-01T00:00:00.000Z",
    mode: "hours",
    capacityPercent: 0,
    fixedWeeklyHours: 5,
    dailyHoursPerWorkingDay: 0,
    weeklyCategoryHours: 0,
    otherWeeklyHours: 0,
  }],
  administrativeWorkloadFacts: [],
};

before(() => {
  initDb();
});

after(() => {
  [dbPath, `${dbPath}-wal`, `${dbPath}-shm`].forEach((filePath) => {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  });
});

describe("administrative workload persistence", () => {
  it("keeps norms through a full save and facts through a revisioned patch", () => {
    saveProjectState(baseState, projectId);
    const loaded = loadProjectState(projectId);
    assert.deepEqual(loaded.administrativeWorkloadNorms, baseState.administrativeWorkloadNorms);
    assert.deepEqual(loaded.administrativeWorkloadFacts, []);

    const before = getProjectStateMetadata(projectId);
    const fact = {
      id: "admin-fact-1",
      resourceId: resource.id,
      date: "2026-08-04T00:00:00.000Z",
      category: "daily",
      hours: 0.5,
      provenance: [{ sourceRowId: "time-doctor-row-1" }],
    };
    const acknowledgment = applyProjectChanges({
      write: {
        changeId: "administrative-fact-1",
        baseProjectRevision: before.projectRevision,
        baseViewRevision: before.viewRevision,
      },
      project: {
        name: baseState.projectName,
        startDate: baseState.projectStartDate,
      },
      changes: {
        administrativeWorkloadFacts: { upsert: [fact] },
      },
    }, projectId);

    assert.equal(acknowledgment.applied, true);
    assert.equal(acknowledgment.projectRevision, before.projectRevision + 1);
    assert.deepEqual(loadProjectState(projectId).administrativeWorkloadFacts, [fact]);
  });
});
