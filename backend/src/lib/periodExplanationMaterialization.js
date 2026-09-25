"use strict";

const { stableValue, sameValue } = require("./periodWorkLedger");
const { applyAvailabilityDraftsToCalendars } = require("./periodAvailability");
const { normalizeProjectPlanningPolicy } = require("./projectPlanningPolicy");
const { buildSemanticHash } = require("./stableHash");

const SCHEDULE_FIELDS = Object.freeze(["startDate", "duration", "segments", "plannedDailyHours", "manualWorkingDates",
  "breakDates", "constraintType", "constraintDate", "earlyStart", "earlyFinish", "lateStart", "lateFinish", "float", "isCritical", "work", "workPlan", "planningHistory"]);

// Source-bound validation preserves the saved estimate and norm version.
// Facts, assignments and manual estimates remain immutable.
const buildPeriodExplanationMaterialization = ({ source, snapshot, request }) => {
  const sourceTasks = new Map(source.tasksData.map(task => [task.id, task]));
  const taskPatches = snapshot.tasksData.flatMap(task => {
    const original = sourceTasks.get(task.id);
    if (!original) throw new Error("Period explanation contains an unknown task.");
    const values = {};
    const unset = [];
    for (const field of SCHEDULE_FIELDS) {
      if (sameValue(original[field], task[field])) continue;
      if (task[field] === undefined) unset.push(field);
      else values[field] = task[field];
    }
    return unset.length || Object.keys(values).length ? [{ taskId: task.id, values, unset }] : [];
  }).sort((left, right) => left.taskId < right.taskId ? -1 : left.taskId > right.taskId ? 1 : 0);
  return stableValue({ request, planningPolicy: normalizeProjectPlanningPolicy(snapshot.planningPolicy), taskPatches });
};

const restorePeriodExplanationSnapshot = ({ source, materialization, taskPatchSets = {} }) => {
  const setKey = materialization?.taskPatchSetKey;
  const taskPatches = setKey ? taskPatchSets[setKey] : materialization?.taskPatches;
  if (!materialization || !Array.isArray(taskPatches) || !materialization.request ||
    setKey && (materialization.taskPatches !== undefined || buildSemanticHash(taskPatches) !== setKey)) {
    throw new Error("Period explanation materialization is missing.");
  }
  const allowed = new Set(SCHEDULE_FIELDS);
  const sourceIds = new Set(source.tasksData.map(task => task.id));
  const sourceTasks = new Map(source.tasksData.map(task => [task.id, task]));
  const patches = new Map();
  for (const patch of taskPatches) {
    if (!patch || patches.has(patch.taskId) || !sourceIds.has(patch.taskId) || !patch.values ||
      typeof patch.values !== "object" || Array.isArray(patch.values) || !Array.isArray(patch.unset) ||
      [...Object.keys(patch.values), ...patch.unset].some(field => !allowed.has(field)) ||
      patch.unset.some(field => Object.hasOwn(patch.values, field) || field === "startDate" || field === "duration")) {
      throw new Error("Period explanation contains an invalid schedule patch.");
    }
    const task = sourceTasks.get(patch.taskId);
    const expected = task;
    for (const field of ["work", "workPlan"]) {
      if (patch.unset.includes(field) || Object.hasOwn(patch.values, field) && !sameValue(patch.values[field], expected[field])) {
        throw new Error("Period explanation contains an invalid estimate patch.");
      }
    }
    patches.set(patch.taskId, patch);
  }
  return { ...source, planningPolicy: normalizeProjectPlanningPolicy(materialization.planningPolicy),
    resourceCalendars: applyAvailabilityDraftsToCalendars({ resources: source.resources, resourceCalendars: source.resourceCalendars,
      availabilityDrafts: materialization.request.availabilityDrafts }),
    tasksData: source.tasksData.map(task => {
      const patch = patches.get(task.id);
      if (!patch) return task;
      const result = { ...task, ...patch.values };
      patch.unset.forEach(field => { delete result[field]; });
      return result;
    }) };
};

module.exports = { SCHEDULE_FIELDS, buildPeriodExplanationMaterialization, restorePeriodExplanationSnapshot };
