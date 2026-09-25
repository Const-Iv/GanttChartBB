"use strict";

const { createHash } = require("node:crypto");
const { sameValue } = require("./periodWorkLedger");

const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
// No DB/runtime imports: preparation and rollback verification are pure.
const prepareConstraintReconciliation = ({ projectId, revision, snapshot, manifest, exceptions = [] }) => {
  if (projectId !== manifest.projectId || revision !== manifest.revision?.projectRevision
    || !Number.isInteger(revision) || !Array.isArray(manifest.rows)) throw new Error("Project/revision mismatch; refresh the manifest.");
  const rows = new Map(manifest.rows.map(row => [row.id, row]));
  const tasks = new Map(snapshot.tasksData.map(task => [task.id, task]));
  const external = new Map(exceptions.map(row => [row.id, row]));
  if (rows.size !== manifest.rows.length || external.size !== exceptions.length) throw new Error("Duplicate task IDs.");
  for (const row of exceptions) {
    if (!rows.has(row.id) || typeof row.reason !== "string" || !row.reason.trim()) throw new Error("An exception needs an in-scope ID and reason.");
  }
  const beforeTasks = [], afterTasks = [];
  for (const [id, row] of rows) {
    const task = tasks.get(id);
    if (!task || task.isParent || task.status === "done" || task.constraintMetadata != null
      || !sameValue({ constraintType: task.constraintType, constraintDate: task.constraintDate },
        { constraintType: row.constraintType, constraintDate: row.constraintDate })) {
      throw new Error(`Constraint changed or already classified: ${id}`);
    }
    beforeTasks.push(structuredClone(task));
    afterTasks.push({ ...structuredClone(task), constraintMetadata: { version: 1,
      kind: external.has(id) ? "external" : "planning",
      origin: "owner_legacy_group_20260909",
      reason: external.get(id)?.reason.trim() || "Согласованная старая плановая привязка без сохранённой причины",
    } });
  }
  const sourceDigest = digest({ projectId, revision, snapshot });
  const afterById = new Map(afterTasks.map(task => [task.id, task]));
  const afterSnapshot = { ...snapshot, tasksData: snapshot.tasksData.map(task => afterById.get(task.id) || task) };
  return { version: 1, projectId, revision, sourceDigest, beforeSnapshot: structuredClone(snapshot),
    expectedAfterSnapshot: afterSnapshot, beforeTasks, exceptions: structuredClone(exceptions),
    changedTaskIds: [...rows.keys()], summary: { planning: rows.size - external.size, external: external.size },
    patch: { project: { name: snapshot.projectName, startDate: snapshot.projectStartDate },
      write: { changeId: `constraint-origin-${digest({ sourceDigest, exceptions })}`, source: "constraint_origin_reconciliation",
        baseProjectRevision: revision, businessTouched: true }, changes: { tasks: { upsert: afterTasks } } },
  };
};

const prepareConstraintRollback = ({ bundle, projectId, revision, snapshot }) => {
  if (projectId !== bundle.projectId || revision !== bundle.revision + 1
    || !sameValue(snapshot, bundle.expectedAfterSnapshot)) throw new Error("Rollback requires the exact applied snapshot and next revision.");
  return { project: bundle.patch.project,
    write: { changeId: `rollback-${bundle.patch.write.changeId}`, source: "constraint_origin_rollback", baseProjectRevision: revision, businessTouched: true },
    changes: { tasks: { upsert: structuredClone(bundle.beforeTasks) } } };
};

module.exports = { prepareConstraintReconciliation, prepareConstraintRollback };
