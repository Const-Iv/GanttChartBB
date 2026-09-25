"use strict";

const { createResourceDailyCapacityResolver } = require("./resourceCapacity");
const { distributePlannedHours } = require("./taskLoadModel");
const PLANNED_ASSIGNMENT_ALLOCATION_VERSION = "period-assignment-allocation-v2";

// Assignment units express a fraction of each employee's own dated capacity.
const allocatePlannedAssignmentHours = (hours, assignments, date, getGrossCapacity) => {
  const weights = assignments.map((assignment) => Math.max(0, assignment.units || 0) * getGrossCapacity(assignment.resourceId, date));
  // Preserve the volume as diagnostic intent even when no resource can execute it.
  const effectiveWeights = weights.some((weight) => weight > 0) ? weights : assignments.map((assignment) => assignment.units);
  if (assignments.length < 2) return distributePlannedHours(hours, effectiveWeights);
  // Resolve rounding ties by stable resource identity, never by database row order.
  const order = assignments.map((_, index) => index).sort((left, right) => {
    const a = String(assignments[left].resourceId);
    const b = String(assignments[right].resourceId);
    return a < b ? -1 : a > b ? 1 : left - right;
  });
  const canonical = distributePlannedHours(hours, order.map(index => effectiveWeights[index]));
  const result = new Array(assignments.length);
  order.forEach((index, position) => { result[index] = canonical[position]; });
  return result;
};

const createPlannedAssignmentAllocator = (snapshot) => {
  const grossCapacity = createResourceDailyCapacityResolver({ ...snapshot, ignoreAvailability: true });
  const resources = new Map((snapshot.resources || []).map((resource) => [resource.id, resource]));
  const cache = new Map();
  const getCapacity = (resourceId, date) => {
    const key = JSON.stringify([resourceId, date]);
    if (!cache.has(key)) cache.set(key, resources.get(resourceId)?.isActive === false ? 0 : grossCapacity(resourceId, date));
    return cache.get(key);
  };
  return (hours, assignments, date) => allocatePlannedAssignmentHours(hours, assignments, date, getCapacity);
};

module.exports = { PLANNED_ASSIGNMENT_ALLOCATION_VERSION, allocatePlannedAssignmentHours, createPlannedAssignmentAllocator };
