"use strict";

const { buildPeriodWorkLedger } = require("./periodWorkLedger");
const { sumWorkHours, sameHours } = require("./taskWorkEstimate");
const { getTaskWorkingDateKeys, getTaskSegmentWorkingDateKeys } = require("../periodPlans");
const { applyAvailabilityDraftsToCalendars } = require("./periodAvailability");
const { createResourceDailyCapacityResolver } = require("./resourceCapacity");
const { normalizeProjectDate, formatProjectDateKey, addProjectCalendarDays } = require("./projectTimeZone");

// A necessary capacity bound, independent of queue search. Other tasks are
// ignored, giving this task the entire resource: a shortfall still proves failure.
const provePeriodControlConflict = ({ source, request }) => {
  const ledger = buildPeriodWorkLedger({ snapshot: source, request,
    getWorkingDateKeys: getTaskWorkingDateKeys, getSegmentWorkingDateKeys: getTaskSegmentWorkingDateKeys });
  if (!ledger.consistent) return null;
  const capacity = createResourceDailyCapacityResolver({ ...source,
    resourceCalendars: applyAvailabilityDraftsToCalendars({ ...source, availabilityDrafts: request.availabilityDrafts }) });
  const tasks = new Map(source.tasksData.map(task => [task.id, task]));
  for (const entry of ledger.entries) {
    const task = tasks.get(entry.taskId);
    if (entry.scope === "fixed" || entry.remainingHours <= 0 || !["FNLT", "MFO"].includes(task.constraintType)) continue;
    const assignments = source.assignments.filter(item => item.taskId === task.id && item.units > 0);
    if (assignments.length !== 1) continue;
    const resourceId = assignments[0].resourceId;
    if (!source.resources.some(resource => resource.id === resourceId)) continue;
    const finish = normalizeProjectDate(task.constraintDate);
    const startDate = entry.scope === "remainder" && request.freezeBoundary > request.range.startDate
      ? request.freezeBoundary : request.range.startDate;
    let cursor = normalizeProjectDate(startDate);
    if (!finish || !cursor || (finish - cursor) / 86400000 > 10000) continue;
    const endDate = formatProjectDateKey(finish);
    const dates = [];
    while (cursor <= finish) {
      const date = formatProjectDateKey(cursor);
      const hours = capacity(resourceId, date, (task.manualWorkingDates || []).includes(date));
      if (!Number.isFinite(hours) || hours < 0) return null;
      dates.push({ date, availableHours: hours });
      cursor = addProjectCalendarDays(cursor, 1);
    }
    const availableHours = sumWorkHours(dates.map(day => day.availableHours));
    if (availableHours < entry.remainingHours && !sameHours(availableHours, entry.remainingHours)) return {
      version: "period-control-conflict-v2", scope: "single_assignment_deadline_capacity",
      code: "task_deadline_capacity_conflict", taskId: task.id, resourceId,
      startDate, endDate, requiredHours: entry.remainingHours, availableHours, dates,
    };
  }
  return null;
};

module.exports = { provePeriodControlConflict };
