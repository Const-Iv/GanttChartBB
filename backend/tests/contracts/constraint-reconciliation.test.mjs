import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { prepareConstraintReconciliation, prepareConstraintRollback } = require("../../src/lib/prepareConstraintReconciliation");
const { planningAnchor, assertConstraintMetadata } = require("../../src/lib/taskConstraintPolicy");
const { periodPlanningStateIdentity } = require("../../src/lib/periodPlanningStateIdentity");
const task = id => ({ id, status: "todo", constraintType: "MSO", constraintDate: "2026-08-03T12:00:00.000Z", work: 8, progress: 25 });
const input = () => ({ projectId: "project", revision: 22, snapshot: { projectName: "QA", tasksData: [task("a"), task("b"), task("other")] },
  manifest: { projectId: "project", revision: { projectRevision: 22 }, rows: [task("a"), task("b")] },
  exceptions: [{ id: "b", reason: "Согласованное окно" }] });

test("exact legacy group and exceptions change only provenance, with guarded rollback", () => {
  const source = input(), before = structuredClone(source);
  const bundle = prepareConstraintReconciliation(source);
  assert.deepEqual(source, before);
  assert.deepEqual(bundle.summary, { planning: 1, external: 1 });
  assert.deepEqual(bundle.changedTaskIds, ["a", "b"]);
  assert.equal(bundle.patch.changes.tasks.upsert[1].constraintMetadata.reason, "Согласованное окно");
  for (const changed of bundle.patch.changes.tasks.upsert) {
    const { constraintMetadata, ...rest } = changed;
    assert.deepEqual(rest, task(changed.id));
    assertConstraintMetadata(changed);
    assert.ok(constraintMetadata.origin);
  }
  assert.deepEqual(bundle.expectedAfterSnapshot.tasksData[2], source.snapshot.tasksData[2]);
  const rollback = prepareConstraintRollback({ bundle, projectId: "project", revision: 23, snapshot: bundle.expectedAfterSnapshot });
  assert.deepEqual(rollback.changes.tasks.upsert, bundle.beforeTasks);
  assert.throws(() => prepareConstraintRollback({ bundle, projectId: "project", revision: 24, snapshot: bundle.expectedAfterSnapshot }));
  const changed = structuredClone(bundle.expectedAfterSnapshot); changed.tasksData[0].work = 9;
  assert.throws(() => prepareConstraintRollback({ bundle, projectId: "project", revision: 23, snapshot: changed }));
});
test("preparation stops on other project, changed version/date, external provenance or unknown exception", () => {
  for (const change of [data => data.projectId = "other", data => data.revision++,
    data => data.snapshot.tasksData[0].constraintDate = "2026-08-04T12:00:00.000Z",
    data => data.snapshot.tasksData[0].constraintMetadata = { kind: "external" },
    data => data.exceptions.push({ id: "other", reason: "Event" }), data => data.exceptions[0].reason = ""]) {
    const data = input(); change(data); assert.throws(() => prepareConstraintReconciliation(data));
  }
});
test("moves and imports preserve external and unclassified restrictions and classify new anchors", () => {
  const external = { ...task("event"), constraintMetadata: { version: 1, kind: "external", origin: "owner", reason: "Event" } };
  for (const origin of ["task_move", "segment_edit", "time_doctor_actual"]) {
    assert.equal(planningAnchor(external, "2026-09-09", origin).constraintDate, external.constraintDate);
    assert.equal(planningAnchor(task("legacy"), "2026-09-09", origin).constraintDate, task("legacy").constraintDate);
    assert.equal(planningAnchor({ constraintType: "ASAP" }, "2026-09-09", origin).constraintMetadata.kind, "planning");
  }
  assert.throws(() => assertConstraintMetadata({ ...external, constraintMetadata: { ...external.constraintMetadata, reason: "" } }));
});

test("changing constraint provenance invalidates the planning source identity", () => {
  const original = input().snapshot;
  const changed = structuredClone(original);
  changed.tasksData[0].constraintMetadata = { version: 1, kind: "planning", origin: "owner", reason: "Old date" };
  assert.notDeepEqual(periodPlanningStateIdentity(original), periodPlanningStateIdentity(changed));
});
