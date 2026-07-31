import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  buildImportRollbackChanges,
  createImportRollbackManifest,
  parseAndVerifyImportRollbackManifest,
} = require("../../src/importRollback");

const state = (overrides = {}) => ({
  tasksData: [],
  groups: [],
  resources: [],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  assignments: [],
  resourceCalendars: [],
  ...overrides,
});

describe("import rollback manifest", () => {
  it("restores create, update and delete records including composite assignment keys", () => {
    const beforeState = state({
      tasksData: [
        { id: "updated", name: "Before" },
        { id: "deleted", name: "Deleted" },
      ],
      assignments: [{ taskId: "updated", resourceId: "r1", units: 1 }],
    });
    const afterState = state({
      tasksData: [
        { id: "updated", name: "After" },
        { id: "created", name: "Created" },
      ],
      assignments: [{ taskId: "updated", resourceId: "r1", units: 2 }],
    });
    const changes = {
      tasks: {
        delete: ["deleted"],
        upsert: [afterState.tasksData[0], afterState.tasksData[1]],
      },
      assignments: { upsert: afterState.assignments },
    };
    const created = createImportRollbackManifest({
      kind: "time-doctor",
      beforeState,
      afterState,
      changes,
    });
    const manifest = parseAndVerifyImportRollbackManifest(created.manifestJson, created.checksum);

    assert.deepEqual(buildImportRollbackChanges({ currentState: afterState, manifest }), {
      tasks: {
        upsert: [
          { id: "deleted", name: "Deleted" },
          { id: "updated", name: "Before" },
        ],
        delete: ["created"],
      },
      assignments: {
        upsert: [{ taskId: "updated", resourceId: "r1", units: 1 }],
      },
    });
  });

  it("preserves unrelated records but blocks drift on an affected record", () => {
    const beforeState = state({ resourcePayments: [{ id: "p1", amount: 10 }] });
    const afterState = state({ resourcePayments: [{ id: "p1", amount: 20 }] });
    const created = createImportRollbackManifest({
      kind: "payment-csv",
      beforeState,
      afterState,
      changes: { resourcePayments: { upsert: afterState.resourcePayments } },
    });
    const currentWithUnrelatedChange = state({
      resourcePayments: [afterState.resourcePayments[0], { id: "p2", amount: 99 }],
    });
    assert.deepEqual(buildImportRollbackChanges({
      currentState: currentWithUnrelatedChange,
      manifest: created.manifest,
    }), {
      resourcePayments: { upsert: beforeState.resourcePayments },
    });

    assert.throws(
      () => buildImportRollbackChanges({
        currentState: state({ resourcePayments: [{ id: "p1", amount: 21 }] }),
        manifest: created.manifest,
      }),
      error => error?.code === "IMPORT_ROLLBACK_CONFLICT"
    );
  });

  it("rejects disallowed sections and a corrupted checksum", () => {
    assert.throws(
      () => createImportRollbackManifest({
        kind: "payment-csv",
        beforeState: state(),
        afterState: state({ tasksData: [{ id: "t1" }] }),
        changes: { tasks: { upsert: [{ id: "t1" }] } },
      }),
      error => error?.code === "IMPORT_OPERATION_INVALID"
    );

    const created = createImportRollbackManifest({
      kind: "payment-csv",
      beforeState: state(),
      afterState: state(),
      changes: {},
    });
    assert.throws(
      () => parseAndVerifyImportRollbackManifest(created.manifestJson, "0".repeat(64)),
      error => error?.code === "IMPORT_ROLLBACK_CORRUPT"
    );
  });
});
