import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  applyOrphanAssignmentRepairManifest,
  buildOrphanAssignmentRepairManifest,
} = require("../../src/lib/orphanAssignmentRepair");

const approvedRows = [
  { taskId: "missing-task", resourceId: "resource-1", units: 100 },
];

const createState = () => ({
  projectName: "QA",
  tasksData: [{ id: "task-1" }],
  resources: [{ id: "resource-1" }],
  assignments: [
    { taskId: "task-1", resourceId: "resource-1", units: 100, actualHours: 2 },
    { taskId: "missing-task", resourceId: "resource-1", units: 100, actualHours: 0 },
  ],
});

describe("orphan assignment repair", () => {
  it("builds an exact manifest and preserves actual totals after apply", () => {
    const state = createState();
    const manifest = buildOrphanAssignmentRepairManifest({ state, approvedRows, sourceHash: "a".repeat(64) });
    const result = applyOrphanAssignmentRepairManifest({ state, approvedRows, sourceHash: "a".repeat(64) });

    assert.equal(manifest.ready, true);
    assert.deepEqual(manifest.safeCandidates, [
      { taskId: "missing-task", resourceId: "resource-1", units: 100, actualSeconds: 0 },
    ]);
    assert.equal(result.applied, true);
    assert.equal(result.state.assignments.length, 1);
    assert.equal(result.totalActualSecondsAfter, manifest.totalActualSecondsBefore);
    assert.equal(state.assignments.length, 2, "source state must stay immutable");
  });

  it("fails closed when units or actual facts changed", () => {
    const state = createState();
    state.assignments[1] = {
      ...state.assignments[1],
      units: 50,
      actualDaily: { "2026-07-21": 1 },
    };

    const manifest = buildOrphanAssignmentRepairManifest({ state, approvedRows, sourceHash: "b".repeat(64) });

    assert.equal(manifest.ready, false);
    assert.equal(manifest.blockedRows[0].reason, "units-changed");
    assert.throws(
      () => applyOrphanAssignmentRepairManifest({ state, approvedRows, sourceHash: "b".repeat(64) }),
      /repair is blocked/u
    );
  });

  it("is idempotent after the exact rows were removed", () => {
    const first = applyOrphanAssignmentRepairManifest({
      state: createState(),
      approvedRows,
      sourceHash: "c".repeat(64),
    });
    const second = applyOrphanAssignmentRepairManifest({
      state: first.state,
      approvedRows,
      sourceHash: "c".repeat(64),
    });

    assert.equal(second.applied, false);
    assert.equal(second.alreadyApplied, true);
    assert.equal(second.state.assignments.length, 1);
  });
});
