import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const dbPath = path.resolve(process.cwd(), "tmp", `qa-time-doctor-receipts-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;

const {
  applyProjectChanges,
  getProjectStateMetadata,
  initDb,
  loadProjectState,
  saveProjectState,
} = require("../../src/db");

const baseState = {
  projectName: "Time Doctor receipts",
  projectStartDate: "2026-08-01T00:00:00.000Z",
  tasksData: [{
    id: "task-1",
    name: "Task 1",
    startDate: "2026-08-03T12:00:00.000Z",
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
    taskTypeId: null,
    work: 2,
    assignedResources: ["resource-1"],
    constraintType: "ASAP",
    constraintDate: null,
    progress: 0,
    actualStart: null,
    actualFinish: null,
    breakDates: [],
    manualWorkingDates: [],
    plannedDailyHours: { "2026-08-03": 2 },
    segments: [{ id: "segment-1", startDate: "2026-08-03T12:00:00.000Z", duration: 1, status: "todo" }],
    isCritical: false,
  }],
  groups: [{ id: "group-1", name: "Group 1", color: "#111111", isCollapsed: false, order: 0 }],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [{
    id: "resource-1",
    firstName: "Anna",
    lastName: "Tester",
    aliases: [],
    roleId: null,
    color: "#ffd200",
    maxUnits: 40,
    hourlyRate: 10,
    isActive: true,
  }],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [{ taskId: "task-1", resourceId: "resource-1", units: 100, actualHours: 0 }],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  importHistory: [],
};

const receipt = (overrides = {}) => ({
  sourceRowId: "td-row-1",
  rowNumber: 1,
  taskId: "task-1",
  resourceId: "resource-1",
  dateKey: "2026-08-03",
  seconds: 7200,
  status: "applied",
  operation: "append",
  ...overrides,
});

const receiptSummary = (overrides = {}) => ({
  sourceRowCount: 1,
  appliedRowCount: 1,
  duplicateRowCount: 0,
  excludedRowCount: 0,
  blockedRowCount: 0,
  conflictRowCount: 0,
  sourceSeconds: 7200,
  appliedSeconds: 7200,
  parity: "verified",
  ...overrides,
});

const timeDoctorEntry = (id, overrides = {}) => ({
  id,
  kind: "time-doctor",
  importedAt: "2026-08-12T10:00:00.000Z",
  sourceHash: "hash-1",
  sourceFileName: "time-doctor.csv",
  previewHours: 2,
  actualHours: 2,
  previewAccruedAmount: 20,
  actualAccruedAmount: 20,
  previewPaidAmount: null,
  actualPaidAmount: null,
  rowReceipts: [receipt()],
  receiptSummary: receiptSummary(),
  ...overrides,
});

const stripOptionalAssignmentFields = (assignment) => Object.fromEntries(
  Object.entries(assignment).filter(([key]) => key !== "actualDaily" && key !== "actualProvenance")
);

const projectPayload = {
  name: baseState.projectName,
  startDate: baseState.projectStartDate,
};

before(() => initDb());
after(() => {
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
});

describe("Time Doctor receipt and dated-fact contracts", () => {
  it("persists verified row receipts together with dated provenance", () => {
    const projectId = "project-receipts";
    saveProjectState(baseState, projectId);
    const baseProjectRevision = getProjectStateMetadata(projectId).projectRevision;

    const ack = applyProjectChanges({
      write: { changeId: "apply-receipt", baseProjectRevision },
      project: projectPayload,
      changes: {
        assignments: {
          upsert: [{
            ...baseState.assignments[0],
            actualHours: 2,
            actualDaily: { "2026-08-03": 2 },
            actualProvenance: { "2026-08-03": [{ source: "time-doctor", sourceRowId: "td-row-1", seconds: 7200 }] },
          }],
        },
      },
      importOperation: { type: "apply", kind: "time-doctor", entry: timeDoctorEntry("import-receipts") },
    }, projectId);

    const state = loadProjectState(projectId);
    assert.equal(ack.projectRevision, baseProjectRevision + 1);
    assert.deepEqual(state.assignments[0].actualDaily, { "2026-08-03": 2 });
    assert.deepEqual(state.assignments[0].actualProvenance, {
      "2026-08-03": [{ source: "time-doctor", sourceRowId: "td-row-1", seconds: 7200 }],
    });
    assert.deepEqual(state.importHistory[0].rowReceipts, [receipt()]);
    assert.deepEqual(state.importHistory[0].receiptSummary, receiptSummary());
  });

  it("rolls back the whole import when receipt read-back does not match provenance", () => {
    const projectId = "project-receipt-mismatch";
    saveProjectState(baseState, projectId);
    const baseProjectRevision = getProjectStateMetadata(projectId).projectRevision;

    assert.throws(
      () => applyProjectChanges({
        write: { changeId: "apply-bad-receipt", baseProjectRevision },
        project: projectPayload,
        changes: {
          assignments: {
            upsert: [{
              ...baseState.assignments[0],
              actualHours: 2,
              actualDaily: { "2026-08-03": 2 },
              actualProvenance: { "2026-08-03": [{ source: "time-doctor", sourceRowId: "different-row", seconds: 7200 }] },
            }],
          },
        },
        importOperation: { type: "apply", kind: "time-doctor", entry: timeDoctorEntry("import-bad-receipt") },
      }, projectId),
      error => error?.code === "IMPORT_RECEIPT_READBACK_MISMATCH"
    );

    assert.equal(getProjectStateMetadata(projectId).projectRevision, baseProjectRevision);
    assert.deepEqual(
      loadProjectState(projectId).assignments.map(stripOptionalAssignmentFields),
      baseState.assignments
    );
    assert.deepEqual(loadProjectState(projectId).importHistory, []);
  });

  it("persists an administrative receipt without inventing a task target", () => {
    const projectId = "project-administrative-receipt";
    saveProjectState(baseState, projectId);
    const baseProjectRevision = getProjectStateMetadata(projectId).projectRevision;
    const administrativeReceipt = receipt({
      sourceRowId: "td-admin-row-1",
      taskId: null,
      dateKey: "2026-08-04",
      seconds: 900,
    });
    const entry = timeDoctorEntry("import-administrative-receipt", {
      previewHours: 0.25,
      actualHours: 0.25,
      previewAccruedAmount: 2.5,
      actualAccruedAmount: 2.5,
      rowReceipts: [administrativeReceipt],
      receiptSummary: receiptSummary({ sourceSeconds: 900, appliedSeconds: 900 }),
    });

    const ack = applyProjectChanges({
      write: { changeId: "apply-administrative-receipt", baseProjectRevision },
      project: projectPayload,
      changes: {
        administrativeWorkloadFacts: {
          upsert: [{
            id: "admin-fact:resource-1:2026-08-04:daily",
            resourceId: "resource-1",
            date: "2026-08-04T12:00:00.000Z",
            category: "daily",
            hours: 0.25,
            provenance: [{ source: "time-doctor", sourceRowId: "td-admin-row-1", seconds: 900 }],
          }],
        },
      },
      importOperation: { type: "apply", kind: "time-doctor", entry },
    }, projectId);

    const state = loadProjectState(projectId);
    assert.equal(ack.projectRevision, baseProjectRevision + 1);
    assert.equal(state.administrativeWorkloadFacts.length, 1);
    assert.deepEqual(state.importHistory[0].rowReceipts, [administrativeReceipt]);
  });

  it("rejects new positive actual hours without a dated actualDaily", () => {
    const projectId = "project-undated-fact";
    saveProjectState(baseState, projectId);
    const baseProjectRevision = getProjectStateMetadata(projectId).projectRevision;

    assert.throws(
      () => applyProjectChanges({
        write: { changeId: "undated-fact", baseProjectRevision },
        project: projectPayload,
        changes: {
          assignments: {
            upsert: [{ ...baseState.assignments[0], actualHours: 2 }],
          },
        },
      }, projectId),
      error => error?.code === "ACTUAL_DAILY_REQUIRED"
    );
    assert.deepEqual(
      loadProjectState(projectId).assignments.map(stripOptionalAssignmentFields),
      baseState.assignments
    );
  });

  it("rejects receipts backed by absent or foreign providers, including administrative facts", () => {
    for (const source of [undefined, "time-tracker", "manual"]) for (const administrative of [false, true]) {
      const projectId = `provider-${source || "missing"}-${administrative}`;
      saveProjectState(baseState, projectId);
      const ref = { ...(source ? { source } : {}), sourceRowId: "td-row-1", seconds: 7200 };
      const changes = administrative ? { administrativeWorkloadFacts: { upsert: [{ id: "admin-provider", resourceId: "resource-1", date: "2026-08-03T12:00:00Z", category: "daily", hours: 2, provenance: [ref] }] } } : { assignments: { upsert: [{ ...baseState.assignments[0], actualHours: 2, actualDaily: { "2026-08-03": 2 }, actualProvenance: { "2026-08-03": [ref] } }] } };
      const entry = timeDoctorEntry(`import-${projectId}`, { rowReceipts: [receipt({ taskId: administrative ? null : "task-1" })] });
      assert.throws(() => applyProjectChanges({ write: { changeId: `change-${projectId}`, baseProjectRevision: getProjectStateMetadata(projectId).projectRevision }, project: projectPayload, changes, importOperation: { type: "apply", kind: "time-doctor", entry } }, projectId));
      assert.equal(loadProjectState(projectId).importHistory.length, 0);
      assert.equal(loadProjectState(projectId).assignments[0].actualHours, 0);
      assert.equal(loadProjectState(projectId).administrativeWorkloadFacts.length, 0);
    }
  });
});
