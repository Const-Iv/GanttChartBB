"use strict";

const { createHash } = require("node:crypto");
const { acceptHistoricalWorkIssues, buildPeriodWorkLedger } = require("./periodWorkLedger");
const { startTaskWithActual, taskIdsWithActualWork } = require("./taskActualStatus");

// Preparation is read-only. The returned PATCH uses the existing revision and
// idempotency contract and is scoped to the exact project and changed task IDs.
const preparePlanningDataReconciliation = ({ projectId, revision, snapshot, acceptedAt, request, ...calendar }) => {
  if (typeof projectId !== "string" || !projectId || !Number.isInteger(revision) || revision < 0) {
    throw new Error("An exact project and revision are required.");
  }
  const accepted = acceptHistoricalWorkIssues({ snapshot, acceptedAt, request, ...calendar });
  const actualIds = taskIdsWithActualWork(snapshot.assignments || []);
  const tasksData = accepted.tasksData.map(task => startTaskWithActual(task, actualIds.has(task.id)));
  const changed = tasksData.filter((task, index) => task !== snapshot.tasksData[index]);
  const changedIds = new Set(changed.map(task => task.id));
  const beforeTasks = snapshot.tasksData.filter(task => changedIds.has(task.id));
  const sourceDigest = createHash("sha256").update(JSON.stringify({ projectId, revision, beforeTasks })).digest("hex");
  const before = buildPeriodWorkLedger({ snapshot, request, ...calendar });
  const after = buildPeriodWorkLedger({ snapshot: { ...snapshot, tasksData }, request, ...calendar });
  return { projectId, sourceDigest, changedTaskIds: [...changedIds], beforeTasks,
    summary: { statusChanges: tasksData.filter((task, index) => task.status !== snapshot.tasksData[index].status).length,
      acceptedHistory: before.issues.length - after.issues.length,
      remainingQuestions: after.issues.filter(issue => issue.severity !== "warning").length },
    patch: { project: { name: snapshot.projectName, startDate: snapshot.projectStartDate },
      write: { changeId: `planning-data-${sourceDigest}`, source: "planning_data_reconciliation", baseProjectRevision: revision, businessTouched: true },
      changes: { tasks: { upsert: changed } } },
  };
};

module.exports = { preparePlanningDataReconciliation };
