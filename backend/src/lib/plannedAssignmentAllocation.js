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

const getSelectedAssignmentHours = (task, assignments, date, total, isActive = () => true) => {
  const profile = task?.planningHistory?.assignedDays;
  const hours = profile?.hours?.[date];
  if (!hours || !profile.units) return null;
  const active = assignments.filter(item => item.units > 0 && isActive(item.resourceId));
  if (Object.keys(profile.units).length !== active.length ||
    !active.every(item => profile.units[item.resourceId] === item.units)) return null;
  const values = assignments.map(item => hours[item.resourceId] ?? 0);
  return values.every(value => Number.isFinite(value) && value >= 0)
    && Math.abs(values.reduce((sum, value) => sum + value, 0) - total) < 1e-8 ? values : null;
};

const createPlannedAssignmentAllocator = (snapshot) => {
  const selected = new Map((snapshot.tasksData || []).filter(task => task.planningHistory?.assignedDays).map(task => [task.id, task]));
  const grossCapacity = createResourceDailyCapacityResolver({ ...snapshot, ignoreAvailability: true });
  const resources = new Map((snapshot.resources || []).map((resource) => [resource.id, resource]));
  const cache = new Map();
  const getCapacity = (resourceId, date) => {
    const key = JSON.stringify([resourceId, date]);
    if (!cache.has(key)) cache.set(key, resources.get(resourceId)?.isActive === false ? 0 : grossCapacity(resourceId, date));
    return cache.get(key);
  };
  return (hours, assignments, date) => getSelectedAssignmentHours(selected.get(assignments[0]?.taskId), assignments, date, hours, id => resources.has(id) && resources.get(id).isActive !== false)
    ?? allocatePlannedAssignmentHours(hours, assignments, date, getCapacity);
};

module.exports = { PLANNED_ASSIGNMENT_ALLOCATION_VERSION, getSelectedAssignmentHours, allocatePlannedAssignmentHours, createPlannedAssignmentAllocator };
