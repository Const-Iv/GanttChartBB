import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const dbPath = path.resolve(process.cwd(), "tmp", `qa-import-rollback-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;

const {
  applyProjectChanges,
  deleteProject,
  getProjectStateMetadata,
  initDb,
  loadProjectState,
  saveProjectState,
} = require("../../src/db");
const Database = require("better-sqlite3");

const baseState = {
  projectName: "Import rollback",
  projectStartDate: "2026-07-01T00:00:00.000Z",
  tasksData: [],
  groups: [{ id: "g1", name: "Before", color: "#111111", isCollapsed: false, order: 0 }],
  roles: [], taskTypes: [], workNorms: [], epicTemplates: [], resources: [],
  resourceRates: [], resourceLoads: [],
  resourcePayments: [
    { id: "p1", resourceId: "r1", date: "2026-07-30T00:00:00.000Z", amount: 10 },
    { id: "unrelated", resourceId: "r2", date: "2026-07-30T00:00:00.000Z", amount: 50 },
  ],
  serviceExpenses: [], assignments: [], resourceCalendars: [], reportingPeriods: [],
  weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [], importHistory: [],
};

const paymentEntry = (id) => ({
  id,
  kind: "payment-csv",
  importedAt: "2000-01-01T00:00:00.000Z",
  sourceHash: null,
  sourceFileName: "payments.csv",
  previewHours: null,
  actualHours: null,
  previewAccruedAmount: null,
  actualAccruedAmount: null,
  previewPaidAmount: 20,
  actualPaidAmount: 20,
});

const timeDoctorEntry = (id) => ({
  id,
  kind: "time-doctor",
  importedAt: "2000-01-01T00:00:00.000Z",
  sourceHash: null,
  sourceFileName: "time.csv",
  previewHours: 1,
  actualHours: 1,
  previewAccruedAmount: 10,
  actualAccruedAmount: 10,
  previewPaidAmount: null,
  actualPaidAmount: null,
});

const projectPayload = {
  name: baseState.projectName,
  startDate: baseState.projectStartDate,
};

const applyImport = ({ projectId, changeId, kind, entry, changes, baseProjectRevision }) =>
  applyProjectChanges({
    write: { changeId, baseProjectRevision },
    project: projectPayload,
    changes,
    importOperation: { type: "apply", kind, entry },
  }, projectId);

const rollbackImport = ({ projectId, changeId, importId, baseProjectRevision }) =>
  applyProjectChanges({
    write: { changeId, baseProjectRevision },
    project: projectPayload,
    changes: {},
    importOperation: { type: "rollback", importId },
  }, projectId);

before(() => initDb());
after(() => {
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
});

describe("atomic project import rollback", () => {
  it("restores the replaced daily rate id and date after an import with a new id", () => {
    const projectId = "project-rate-day-replacement";
    saveProjectState({ ...baseState, resources: [{ id: "r1", firstName: "Rate", lastName: "QA", color: "#111111", maxUnits: 40, hourlyRate: 10 }],
      resourceRates: [
        { id: "rate-before", resourceId: "r1", effectiveDate: "2026-07-10T07:00:00.000Z", hourlyRate: 10 },
        { id: "rate-future", resourceId: "r1", effectiveDate: "2026-07-20T07:00:00.000Z", hourlyRate: 30 },
      ] }, projectId);
    const before = loadProjectState(projectId);
    const revision = getProjectStateMetadata(projectId).projectRevision;
    const applied = applyImport({ projectId, changeId: "replace-rate-import", kind: "time-doctor",
      entry: { ...timeDoctorEntry("rate-import"), actualHours: 0 }, baseProjectRevision: revision,
      changes: { resourceRates: { upsert: [
        { id: "rate-imported", resourceId: "r1", effectiveDate: "2026-07-10T17:00:00.000Z", hourlyRate: 20 },
      ] } } });
    const after = loadProjectState(projectId);
    assert.equal(after.resourceRates.length, 2);
    assert.equal(after.resourceRates.some(entry => entry.id === "rate-before"), false);
    assert.equal(after.resourceRates.find(entry => entry.id === "rate-imported").hourlyRate, 20);
    rollbackImport({ projectId, changeId: "rollback-replaced-rate", importId: "rate-import", baseProjectRevision: applied.projectRevision });
    const byId = entries => [...entries].sort((a, b) => a.id.localeCompare(b.id));
    assert.deepEqual(byId(loadProjectState(projectId).resourceRates), byId(before.resourceRates));
  });

  it("applies mixed imports atomically and rolls them back in global LIFO order", () => {
    const projectId = "project-lifo";
    saveProjectState(baseState, projectId);
    let revision = getProjectStateMetadata(projectId).projectRevision;

    const paymentAck = applyImport({
      projectId,
      changeId: "apply-payment",
      kind: "payment-csv",
      entry: paymentEntry("payment-a"),
      changes: {
        resourcePayments: {
          upsert: [{ ...baseState.resourcePayments[0], amount: 20 }],
        },
      },
      baseProjectRevision: revision,
    });
    revision = paymentAck.projectRevision;
    assert.equal(loadProjectState(projectId).resourcePayments.find(item => item.id === "p1").amount, 20);
    assert.deepEqual(
      loadProjectState(projectId).importHistory.map(entry => ({
        id: entry.id,
        appliedRevision: entry.appliedRevision,
        rollbackAvailable: entry.rollbackAvailable,
      })),
      [{ id: "payment-a", appliedRevision: revision, rollbackAvailable: true }]
    );
    assert.equal(applyImport({
      projectId,
      changeId: "apply-payment",
      kind: "payment-csv",
      entry: paymentEntry("payment-a"),
      changes: {},
      baseProjectRevision: 0,
    }).replayed, true);

    const fullSaveRoundTrip = loadProjectState(projectId);
    saveProjectState(fullSaveRoundTrip, projectId);
    revision = getProjectStateMetadata(projectId).projectRevision;
    assert.deepEqual(
      loadProjectState(projectId).importHistory.map(entry => ({
        id: entry.id,
        appliedRevision: entry.appliedRevision,
        rollbackAvailable: entry.rollbackAvailable,
      })),
      [{ id: "payment-a", appliedRevision: paymentAck.projectRevision, rollbackAvailable: true }]
    );
    assert.throws(
      () => saveProjectState({ ...fullSaveRoundTrip, importHistory: [] }, projectId),
      error => error?.code === "IMPORT_HISTORY_PROTECTED"
    );
    assert.equal(loadProjectState(projectId).importHistory[0].id, "payment-a");

    const tdAck = applyImport({
      projectId,
      changeId: "apply-td",
      kind: "time-doctor",
      entry: timeDoctorEntry("td-b"),
      changes: {
        groups: {
          upsert: [{ ...baseState.groups[0], name: "After TD" }],
        },
      },
      baseProjectRevision: revision,
    });
    revision = tdAck.projectRevision;
    assert.deepEqual(loadProjectState(projectId).importHistory.map(entry => entry.id), ["td-b", "payment-a"]);

    assert.throws(
      () => rollbackImport({
        projectId,
        changeId: "rollback-wrong",
        importId: "payment-a",
        baseProjectRevision: revision,
      }),
      error => error?.code === "IMPORT_NOT_LATEST"
    );
    assert.equal(loadProjectState(projectId).groups[0].name, "After TD");

    const tdRollbackAck = rollbackImport({
      projectId,
      changeId: "rollback-td",
      importId: "td-b",
      baseProjectRevision: revision,
    });
    revision = tdRollbackAck.projectRevision;
    assert.equal(rollbackImport({
      projectId,
      changeId: "rollback-td",
      importId: "td-b",
      baseProjectRevision: 0,
    }).replayed, true);
    assert.equal(loadProjectState(projectId).groups[0].name, "Before");
    assert.deepEqual(loadProjectState(projectId).importHistory.map(entry => entry.id), ["payment-a"]);

    revision = applyProjectChanges({
      write: { changeId: "unrelated-edit", baseProjectRevision: revision },
      project: projectPayload,
      changes: {
        resourcePayments: {
          upsert: [{ ...baseState.resourcePayments[1], amount: 75 }],
        },
      },
    }, projectId).projectRevision;

    revision = rollbackImport({
      projectId,
      changeId: "rollback-payment",
      importId: "payment-a",
      baseProjectRevision: revision,
    }).projectRevision;
    const restored = loadProjectState(projectId);
    assert.equal(restored.resourcePayments.find(item => item.id === "p1").amount, 10);
    assert.equal(restored.resourcePayments.find(item => item.id === "unrelated").amount, 75);
    assert.deepEqual(restored.importHistory, []);
    assert.equal(getProjectStateMetadata(projectId).projectRevision, revision);
  });

  it("blocks stale revisions and touched-record drift without partial mutation", () => {
    const projectId = "project-conflict";
    saveProjectState(baseState, projectId);
    let revision = getProjectStateMetadata(projectId).projectRevision;
    revision = applyImport({
      projectId,
      changeId: "apply-conflict",
      kind: "payment-csv",
      entry: paymentEntry("payment-conflict"),
      changes: {
        resourcePayments: {
          upsert: [{ ...baseState.resourcePayments[0], amount: 20 }],
        },
      },
      baseProjectRevision: revision,
    }).projectRevision;

    assert.throws(
      () => rollbackImport({
        projectId,
        changeId: "stale-rollback",
        importId: "payment-conflict",
        baseProjectRevision: revision - 1,
      }),
      error => error?.code === "PROJECT_REVISION_CONFLICT"
    );

    revision = applyProjectChanges({
      write: { changeId: "touched-edit", baseProjectRevision: revision },
      project: projectPayload,
      changes: {
        resourcePayments: {
          upsert: [{ ...baseState.resourcePayments[0], amount: 21 }],
        },
      },
    }, projectId).projectRevision;
    assert.throws(
      () => rollbackImport({
        projectId,
        changeId: "drift-rollback",
        importId: "payment-conflict",
        baseProjectRevision: revision,
      }),
      error => error?.code === "IMPORT_ROLLBACK_CONFLICT"
    );
    const current = loadProjectState(projectId);
    assert.equal(current.resourcePayments.find(item => item.id === "p1").amount, 21);
    assert.equal(current.importHistory[0].id, "payment-conflict");
    assert.throws(
      () => applyProjectChanges({
        write: { changeId: "protected-delete", baseProjectRevision: revision },
        project: projectPayload,
        changes: { importHistory: { delete: ["payment-conflict"] } },
      }, projectId),
      error => error?.code === "IMPORT_HISTORY_PROTECTED"
    );
    assert.throws(
      () => applyProjectChanges({
        write: { changeId: "protected-fake", baseProjectRevision: revision },
        project: projectPayload,
        changes: { importHistory: { upsert: [paymentEntry("fake-latest")] } },
      }, projectId),
      error => error?.code === "IMPORT_HISTORY_PROTECTED"
    );
  });

  it("blocks metadata smuggling and later records that depend on imported entities", () => {
    const projectId = "project-dependent-drift";
    saveProjectState(baseState, projectId);
    let revision = getProjectStateMetadata(projectId).projectRevision;
    assert.throws(
      () => applyProjectChanges({
        write: { changeId: "metadata-smuggle", baseProjectRevision: revision },
        project: { ...projectPayload, name: "Changed by import" },
        changes: { resourcePayments: { upsert: [{ ...baseState.resourcePayments[0], amount: 20 }] } },
        importOperation: {
          type: "apply",
          kind: "payment-csv",
          entry: paymentEntry("metadata-smuggle"),
        },
      }, projectId),
      error => error?.code === "IMPORT_OPERATION_INVALID"
    );
    assert.equal(loadProjectState(projectId).projectName, baseState.projectName);

    revision = applyImport({
      projectId,
      changeId: "apply-created-resource",
      kind: "time-doctor",
      entry: timeDoctorEntry("created-resource"),
      changes: {
        resources: {
          upsert: [{
            id: "imported-resource",
            firstName: "Imported",
            lastName: "Person",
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
      baseProjectRevision: revision,
    }).projectRevision;
    revision = applyProjectChanges({
      write: { changeId: "dependent-payment", baseProjectRevision: revision },
      project: projectPayload,
      changes: {
        resourcePayments: {
          upsert: [{
            id: "later-dependent-payment",
            resourceId: "imported-resource",
            date: "2026-07-31T00:00:00.000Z",
            amount: 99,
          }],
        },
      },
    }, projectId).projectRevision;
    assert.throws(
      () => rollbackImport({
        projectId,
        changeId: "rollback-dependent-resource",
        importId: "created-resource",
        baseProjectRevision: revision,
      }),
      error => error?.code === "IMPORT_ROLLBACK_CONFLICT"
    );
    const current = loadProjectState(projectId);
    assert.equal(current.resources.some(resource => resource.id === "imported-resource"), true);
    assert.equal(current.resourcePayments.some(payment => payment.id === "later-dependent-payment"), true);
    assert.equal(current.importHistory[0].id, "created-resource");
  });

  it("rolls back all entity writes when history validation fails inside the transaction", () => {
    const projectId = "project-atomic-failure";
    saveProjectState(baseState, projectId);
    const revision = getProjectStateMetadata(projectId).projectRevision;
    assert.throws(
      () => applyImport({
        projectId,
        changeId: "invalid-history-entry",
        kind: "payment-csv",
        entry: { ...paymentEntry("invalid"), previewHours: 1, actualHours: 1 },
        changes: {
          resourcePayments: {
            upsert: [{ ...baseState.resourcePayments[0], amount: 999 }],
          },
        },
        baseProjectRevision: revision,
      }),
      /CHECK constraint failed/
    );
    const current = loadProjectState(projectId);
    assert.equal(current.resourcePayments.find(item => item.id === "p1").amount, 10);
    assert.deepEqual(current.importHistory, []);
    assert.equal(getProjectStateMetadata(projectId).projectRevision, revision);
  });

  it("keeps legacy history read-only and fails closed on corrupted rollback data", () => {
    const legacyId = "project-legacy";
    saveProjectState({ ...baseState, importHistory: [paymentEntry("legacy")] }, legacyId);
    const legacy = loadProjectState(legacyId).importHistory[0];
    assert.equal(legacy.rollbackAvailable, false);
    assert.equal(legacy.appliedRevision, null);
    assert.throws(
      () => rollbackImport({
        projectId: legacyId,
        changeId: "legacy-rollback",
        importId: "legacy",
        baseProjectRevision: getProjectStateMetadata(legacyId).projectRevision,
      }),
      error => error?.code === "IMPORT_ROLLBACK_UNAVAILABLE"
    );

    const corruptId = "project-corrupt";
    saveProjectState(baseState, corruptId);
    const revision = applyImport({
      projectId: corruptId,
      changeId: "apply-corrupt",
      kind: "payment-csv",
      entry: paymentEntry("corrupt"),
      changes: {
        resourcePayments: {
          upsert: [{ ...baseState.resourcePayments[0], amount: 20 }],
        },
      },
      baseProjectRevision: getProjectStateMetadata(corruptId).projectRevision,
    }).projectRevision;
    const inspectionDb = new Database(dbPath);
    inspectionDb.prepare(
      "UPDATE project_import_rollbacks SET checksum = ? WHERE project_id = ? AND import_id = ?"
    ).run("0".repeat(64), corruptId, "corrupt");
    inspectionDb.close();
    assert.throws(
      () => rollbackImport({
        projectId: corruptId,
        changeId: "corrupt-rollback",
        importId: "corrupt",
        baseProjectRevision: revision,
      }),
      error => error?.code === "IMPORT_ROLLBACK_CORRUPT"
    );
    assert.equal(loadProjectState(corruptId).resourcePayments.find(item => item.id === "p1").amount, 20);

    assert.equal(deleteProject(corruptId), true);
    const cascadeDb = new Database(dbPath, { readonly: true });
    assert.equal(cascadeDb.prepare(
      "SELECT COUNT(*) AS count FROM project_import_rollbacks WHERE project_id = ?"
    ).get(corruptId).count, 0);
    cascadeDb.close();
  });
});
