import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

const dbPath = path.resolve(process.cwd(), "tmp", `qa-saved-state-retention-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;

const {
  initDb,
  saveProjectState,
  saveNamedState,
  listSavedStates,
  getSavedStateCatalog,
  setSavedStatePinned,
  deleteSavedState,
  loadSavedState,
  getProjectStateMetadata,
  captureNamedStateAtRevision,
} = require("../../src/db");

const createProjectState = (projectName) => ({
  projectName,
  projectStartDate: "2026-07-30T00:00:00.000Z",
  groups: [],
  roles: [],
  tasksData: [],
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
});

const withDb = (callback) => {
  const database = new Database(dbPath, { fileMustExist: true });
  try {
    return callback(database);
  } finally {
    database.close();
  }
};

const createActiveProject = (projectId) => {
  saveProjectState(createProjectState(projectId), projectId);
};

const createSnapshots = (projectId, count, prefix = "Snapshot") => {
  const items = [];
  for (let index = 0; index < count; index += 1) {
    items.push(saveNamedState(`${prefix} ${index + 1}`, undefined, projectId));
  }
  return items;
};

const setCreatedAtSequence = (projectId, items, month = "01") => {
  withDb((database) => {
    const update = database.prepare(
      "UPDATE saved_states SET created_at = ? WHERE project_id = ? AND id = ?"
    );
    items.forEach((item, index) => {
      const day = String(index + 1).padStart(2, "0");
      update.run(`2026-${month}-${day}T00:00:00.000Z`, projectId, item.id);
    });
  });
};

before(() => {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  initDb();
});

after(() => {
  [dbPath, `${dbPath}-wal`, `${dbPath}-shm`].forEach((filePath) => {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  });
});

describe("saved-state retention 20+10", () => {
  it("rotates exactly the oldest ordinary snapshot after a successful 21st save", () => {
    const projectId = "qa-retention-rotate";
    createActiveProject(projectId);
    const initial = createSnapshots(projectId, 20);
    setCreatedAtSequence(projectId, initial);

    const saved = saveNamedState("Snapshot 21", undefined, projectId);
    const catalog = getSavedStateCatalog(projectId);

    assert.equal(saved.replacedItem.id, initial[0].id);
    assert.equal(loadSavedState(initial[0].id, projectId), null);
    assert.ok(loadSavedState(saved.id, projectId));
    assert.equal(catalog.policy.status, "active");
    assert.equal(catalog.policy.ordinaryCount, 20);
    assert.equal(catalog.policy.pinnedCount, 0);
    assert.equal(catalog.items.length, 20);
  });

  it("rolls back a strict capture when retention deletion fails after insert", () => {
    const projectId = "qa-retention-capture-rollback";
    createActiveProject(projectId);
    const initial = createSnapshots(projectId, 20);
    setCreatedAtSequence(projectId, initial, "09");
    withDb((database) => {
      database.exec(`
        CREATE TRIGGER fail_capture_retention_delete
        BEFORE DELETE ON saved_states
        WHEN OLD.project_id = '${projectId}'
        BEGIN
          SELECT RAISE(ABORT, 'forced retention delete failure');
        END;
      `);
    });

    assert.throws(
      () => captureNamedStateAtRevision({
        name: "Snapshot 21",
        projectId,
        captureId: "00000000-0000-4000-8000-000000000091",
        expectedProjectRevision: getProjectStateMetadata(projectId).projectRevision,
      }),
      /forced retention delete failure/,
    );

    const catalog = getSavedStateCatalog(projectId);
    assert.equal(catalog.items.length, 20);
    assert.deepEqual(
      new Set(catalog.items.map((item) => item.id)),
      new Set(initial.map((item) => item.id)),
    );
  });

  it("swaps the 11th pin atomically without deleting payloads", () => {
    const projectId = "qa-retention-pin-swap";
    createActiveProject(projectId);
    const initial = createSnapshots(projectId, 20);
    setCreatedAtSequence(projectId, initial, "02");

    initial.slice(0, 10).forEach((item) => {
      setSavedStatePinned(item.id, true, projectId);
    });
    createSnapshots(projectId, 10, "Extra");

    const target = initial[10];
    let boundaryError;
    assert.throws(
      () => setSavedStatePinned(target.id, true, projectId),
      (error) => {
        boundaryError = error;
        return error.code === "SAVED_STATE_PIN_LIMIT";
      },
    );
    assert.equal(boundaryError.details.oldestPinned.id, initial[0].id);

    const beforeCount = listSavedStates(projectId).length;
    const swapped = setSavedStatePinned(target.id, true, projectId, {
      replaceOldestPinned: true,
      expectedOldestPinnedId: boundaryError.details.oldestPinned.id,
    });
    const after = getSavedStateCatalog(projectId);

    assert.equal(swapped.displacedItem.id, initial[0].id);
    assert.equal(swapped.item.id, target.id);
    assert.equal(swapped.item.isPinned, true);
    assert.equal(after.items.length, beforeCount);
    assert.equal(after.policy.pinnedCount, 10);
    assert.equal(after.policy.ordinaryCount, 20);
    assert.ok(loadSavedState(initial[0].id, projectId));
    assert.ok(loadSavedState(target.id, projectId));
  });

  it("requires an exact destructive boundary before unpinning into 20 ordinary snapshots", () => {
    const projectId = "qa-retention-unpin-boundary";
    createActiveProject(projectId);
    const initial = createSnapshots(projectId, 20);
    setCreatedAtSequence(projectId, initial, "03");
    initial.slice(0, 10).forEach((item) => setSavedStatePinned(item.id, true, projectId));
    createSnapshots(projectId, 10, "Extra");

    const target = initial[0];
    let boundaryError;
    assert.throws(
      () => setSavedStatePinned(target.id, false, projectId),
      (error) => {
        boundaryError = error;
        return error.code === "SAVED_STATE_UNPIN_REQUIRES_DELETE";
      },
    );
    assert.equal(getSavedStateCatalog(projectId).policy.pinnedCount, 10);

    const result = setSavedStatePinned(target.id, false, projectId, {
      deleteOldestOrdinary: true,
      expectedDeleteId: boundaryError.details.oldestOrdinary.id,
    });
    const after = getSavedStateCatalog(projectId);

    assert.equal(result.deletedItem.id, boundaryError.details.oldestOrdinary.id);
    assert.equal(result.item.isPinned, false);
    assert.equal(after.policy.pinnedCount, 9);
    assert.equal(after.policy.ordinaryCount, 20);
    assert.equal(after.policy.totalCount, 29);
    assert.equal(loadSavedState(result.deletedItem.id, projectId), null);
  });

  it("keeps legacy projects pending and never mass-deletes them on save", () => {
    const projectId = "qa-retention-pending";
    createActiveProject(projectId);
    withDb((database) => {
      database.prepare(
        "UPDATE projects SET saved_state_retention_enabled_at = NULL WHERE id = ?"
      ).run(projectId);
    });

    const items = createSnapshots(projectId, 22, "Legacy");
    const catalog = getSavedStateCatalog(projectId);

    assert.equal(items.every((item) => item.replacedItem === null), true);
    assert.equal(catalog.policy.status, "retention_pending");
    assert.equal(catalog.policy.ordinaryCount, 22);
    assert.equal(catalog.items.length, 22);
  });

  it("fails closed without deleting when an active project already violates the invariant", () => {
    const projectId = "qa-retention-invalid-active";
    createActiveProject(projectId);
    withDb((database) => {
      database.prepare(
        "UPDATE projects SET saved_state_retention_enabled_at = NULL WHERE id = ?"
      ).run(projectId);
    });
    createSnapshots(projectId, 21, "Legacy");
    withDb((database) => {
      database.prepare(
        "UPDATE projects SET saved_state_retention_enabled_at = ? WHERE id = ?"
      ).run("2026-07-30T12:00:00.000Z", projectId);
    });

    assert.throws(
      () => saveNamedState("Must fail", undefined, projectId),
      (error) => error.code === "SAVED_STATE_RETENTION_INVARIANT",
    );
    assert.equal(listSavedStates(projectId).length, 21);
  });

  it("deletes only the explicitly addressed snapshot", () => {
    const projectId = "qa-retention-explicit-delete";
    createActiveProject(projectId);
    const [first, second] = createSnapshots(projectId, 2);

    const result = deleteSavedState(first.id, projectId);

    assert.equal(result.deletedItem.id, first.id);
    assert.equal(loadSavedState(first.id, projectId), null);
    assert.ok(loadSavedState(second.id, projectId));
    assert.equal(result.policy.totalCount, 1);
  });

  it("keeps project and view metadata unchanged for catalog lifecycle operations", () => {
    const projectId = "qa-retention-metadata-isolation";
    createActiveProject(projectId);
    const beforeCreate = getProjectStateMetadata(projectId);

    const saved = saveNamedState("Metadata invariant", undefined, projectId);
    assert.deepEqual(getProjectStateMetadata(projectId), beforeCreate);

    setSavedStatePinned(saved.id, true, projectId);
    assert.deepEqual(getProjectStateMetadata(projectId), beforeCreate);

    setSavedStatePinned(saved.id, false, projectId);
    assert.deepEqual(getProjectStateMetadata(projectId), beforeCreate);

    deleteSavedState(saved.id, projectId);
    assert.deepEqual(getProjectStateMetadata(projectId), beforeCreate);
  });
});
