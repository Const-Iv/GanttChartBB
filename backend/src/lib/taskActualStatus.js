"use strict";

const { isHours } = require("./taskWorkEstimate");
const { normalizeProjectDate, formatProjectDateKey } = require("./projectTimeZone");

// A completed historical task's old plan cannot impose a new-work deadline.
const isTaskCompletedBefore = (task, boundary) => {
  if (task.status !== "done" || !task.actualFinish) return false;
  const finish = normalizeProjectDate(task.actualFinish);
  return finish !== null && formatProjectDateKey(finish) < boundary;
};

// Cumulative and dated facts are alternative views; status only needs existence.
const hasActualWork = assignment => isHours(assignment.actualHours) && assignment.actualHours > 0
  || Object.values(assignment.actualDaily || {}).some(value => isHours(value) && value > 0);

const taskIdsWithActualWork = assignments => new Set(assignments.filter(hasActualWork).map(row => row.taskId));

const startTaskWithActual = (task, hasActual) => !task.isParent && task.status === "todo" && hasActual
  ? { ...task, status: "in-progress" } : task;

// Hydration deliberately does not call this: legacy repairs are explicit writes.
const reconcileWrittenActualStatus = (before, after) => {
  if (before === after || before.tasksData === after.tasksData && before.assignments === after.assignments) return after;
  const previousTasks = new Map(before.tasksData.map(task => [task.id, task]));
  const previousFacts = new Map(before.assignments.map(row => [JSON.stringify([row.taskId, row.resourceId]), row]));
  const changedFacts = new Set(after.assignments.filter(row => {
    const previous = previousFacts.get(JSON.stringify([row.taskId, row.resourceId]));
    if (previous === row) return false;
    return !previous || previous.actualHours !== row.actualHours
      || JSON.stringify(previous.actualDaily || {}) !== JSON.stringify(row.actualDaily || {});
  }).map(row => row.taskId));
  const actualTaskIds = taskIdsWithActualWork(after.assignments);
  let changed = false;
  const tasksData = after.tasksData.map(task => {
    const next = changedFacts.has(task.id) || previousTasks.get(task.id)?.status !== task.status
      ? startTaskWithActual(task, actualTaskIds.has(task.id)) : task;
    changed ||= next !== task;
    return next;
  });
  return changed ? { ...after, tasksData } : after;
};

module.exports = { hasActualWork, taskIdsWithActualWork, startTaskWithActual, reconcileWrittenActualStatus, isTaskCompletedBefore };
