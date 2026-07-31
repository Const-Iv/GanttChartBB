import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const dbPath = path.resolve(process.cwd(), "tmp", `qa-import-history-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;

const {
  applyProjectChanges,
  deleteProject,
  initDb,
  loadProjectState,
  saveProjectState,
} = require("../../src/db");

const baseState = {
  projectName: "Import history",
  projectStartDate: "2026-07-01T00:00:00.000Z",
  tasksData: [], groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [],
  resources: [], resourceRates: [], resourceLoads: [], resourcePayments: [], serviceExpenses: [],
  assignments: [], resourceCalendars: [], reportingPeriods: [], weeklyProfile: null,
  weeklyReportHistory: [], weeklyReportLineConfig: [], importHistory: [],
};

const paymentEntry = {
  id: "payment-1",
  kind: "payment-csv",
  importedAt: "2026-07-29T12:00:00.000Z",
  sourceHash: null,
  sourceFileName: "payments.csv",
  previewHours: null,
  actualHours: null,
  previewAccruedAmount: null,
  actualAccruedAmount: null,
  previewPaidAmount: 100,
  actualPaidAmount: 90,
};

before(() => initDb());
after(() => {
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
});

describe("project import history persistence", () => {
  it("round-trips full state and keeps deterministic order", () => {
    saveProjectState({ ...baseState, importHistory: [
      { ...paymentEntry, id: "a" },
      { ...paymentEntry, id: "b" },
    ] }, "project-full");
    assert.deepEqual(loadProjectState("project-full").importHistory.map(entry => entry.id), ["b", "a"]);
  });

  it("rejects direct incremental history mutations in project scope", () => {
    saveProjectState(baseState, "project-patch");
    saveProjectState(baseState, "project-other");
    assert.throws(
      () => applyProjectChanges({
        write: { changeId: "import-history-upsert" },
        project: { name: baseState.projectName, startDate: baseState.projectStartDate },
        changes: { importHistory: { upsert: [paymentEntry] } },
      }, "project-patch"),
      error => error?.code === "IMPORT_HISTORY_PROTECTED"
    );
    assert.deepEqual(loadProjectState("project-patch").importHistory, []);
    assert.deepEqual(loadProjectState("project-other").importHistory, []);
  });

  it("clears history on full replacement and cascades it with project deletion", () => {
    saveProjectState({ ...baseState, importHistory: [paymentEntry] }, "project-clear");
    saveProjectState(baseState, "project-clear");
    assert.deepEqual(loadProjectState("project-clear").importHistory, []);

    saveProjectState({ ...baseState, importHistory: [paymentEntry] }, "project-cascade");
    assert.equal(deleteProject("project-cascade"), true);
    assert.equal(loadProjectState("project-cascade"), null);
  });

  it("rejects invalid timestamps and metric pairs that do not match the import kind", () => {
    assert.throws(
      () => saveProjectState({
        ...baseState,
        importHistory: [{ ...paymentEntry, importedAt: "not-a-date" }],
      }, "project-invalid-date"),
      /Invalid project import history timestamp/
    );
    assert.throws(
      () => saveProjectState({
        ...baseState,
        importHistory: [{ ...paymentEntry, previewHours: 1, actualHours: 1 }],
      }, "project-invalid-kind"),
      /CHECK constraint failed/
    );
  });
});
