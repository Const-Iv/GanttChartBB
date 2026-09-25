"use strict";

const { applyAvailabilityDraftsToCalendars } = require("./periodAvailability");
const { createResourceDailyCapacityResolver } = require("./resourceCapacity");
const { createPlannedAssignmentAllocator } = require("./plannedAssignmentAllocation");

const measurePeriodAbsenceExposure = ({ source, withRequest, withoutRequest, draft, withState, withoutState }) => {
  const under = request => ({ ...source,
    resourceCalendars: applyAvailabilityDraftsToCalendars({ ...source, availabilityDrafts: request.availabilityDrafts }) });
  const withSnapshot = under(withRequest);
  const withoutSnapshot = under(withoutRequest);
  const withCapacity = createResourceDailyCapacityResolver(withSnapshot);
  const withoutCapacity = createResourceDailyCapacityResolver(withoutSnapshot);
  const allocateWith = createPlannedAssignmentAllocator(withSnapshot);
  const allocateWithout = createPlannedAssignmentAllocator(withoutSnapshot);
  const active = source.resources.find(resource => resource.id === draft.resourceId)?.isActive !== false;
  const dates = [];
  for (let date = draft.startDate; date <= draft.endDate;) {
    dates.push(date);
    const next = new Date(`${date}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    date = next.toISOString().slice(0, 10);
  }
  const capacityByDate = dates.map(date => ({ date, beforeHours: active ? withoutCapacity(draft.resourceId, date) : 0,
    afterHours: active ? withCapacity(draft.resourceId, date) : 0 }));
  const assignments = new Map();
  source.assignments.forEach(assignment => {
    const list = assignments.get(assignment.taskId) || [];
    list.push(assignment);
    assignments.set(assignment.taskId, list);
  });
  const tasks = source.tasksData.filter(task => !task.isParent).flatMap(task => {
    const assigned = assignments.get(task.id) || [];
    const indices = assigned.flatMap((assignment, index) => assignment.resourceId === draft.resourceId ? [index] : []);
    if (!indices.length) return [];
    const hours = (state, allocator) => dates.reduce((sum, date) => {
      const daily = allocator(state.profiles[task.id]?.[date] ?? 0, assigned, date);
      return sum + indices.reduce((units, index) => units + Math.round(daily[index] * 10000), 0);
    }, 0) / 10000;
    const beforeHours = hours(withoutState, allocateWithout);
    const afterHours = hours(withState, allocateWith);
    return beforeHours > 0 || afterHours > 0 ? [{ taskId: task.id, beforeHours, afterHours }] : [];
  });
  return { resourceId: draft.resourceId, startDate: draft.startDate, endDate: draft.endDate, capacityByDate, tasks,
    lostCapacityHours: capacityByDate.reduce((sum, day) => sum + Math.round((day.beforeHours - day.afterHours) * 10000), 0) / 10000 };
};

module.exports = { measurePeriodAbsenceExposure };
