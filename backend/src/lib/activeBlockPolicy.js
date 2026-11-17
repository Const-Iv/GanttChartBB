"use strict";

const { normalizeProjectDate, formatProjectDateKey, addProjectCalendarDays } = require("./projectTimeZone");

const dateKey = value => {
  const date = value == null ? null : normalizeProjectDate(value);
  return date ? formatProjectDateKey(date) : null;
};

/** Personal intervals include completed earlier stages, not the team's final stage. */
const collectProjectActiveBlocks = ({ tasks, assignments, getDailyHours }) => {
  const byId = new Map(tasks.map(task => [task.id, task]));
  const byTask = new Map();
  for (const assignment of assignments) {
    if (!(assignment.units > 0)) continue;
    const rows = byTask.get(assignment.taskId) || [];
    rows.push(assignment);
    byTask.set(assignment.taskId, rows);
  }
  const intervals = [];
  for (const task of tasks) {
    if (task.isParent || !task.parentId || !byId.get(task.parentId)?.isParent) continue;
    const dates = Object.entries(getDailyHours(task)).filter(([, hours]) => hours > 0).map(([date]) => date).sort();
    const actualStart = dateKey(task.actualStart);
    const actualFinish = task.status === "done" ? dateKey(task.actualFinish) : null;
    const start = actualStart || dates[0] || actualFinish;
    const end = actualFinish || dates.at(-1) || actualStart;
    if (!start || !end) continue;
    for (const assignment of byTask.get(task.id) || []) {
      intervals.push({ resourceId: assignment.resourceId, blockId: task.parentId, start: start < end ? start : end, end });
    }
  }
  return mergeActiveBlockIntervals(intervals);
};

const mergeActiveBlockIntervals = intervals => {
  const blocks = new Map();
  for (const interval of intervals) {
    const key = JSON.stringify([interval.resourceId, interval.blockId]);
    const previous = blocks.get(key);
    blocks.set(key, { ...interval,
      start: previous && previous.start < interval.start ? previous.start : interval.start,
      end: previous && previous.end > interval.end ? previous.end : interval.end });
  }
  return [...blocks.values()];
};

const validateActiveBlockIntervals = (intervals, limit, boundary = null) => {
  if (!Number.isInteger(limit) || limit < 1) return [{ code: "invalid_wip", taskId: null }];
  const eventsByResource = new Map();
  for (const block of mergeActiveBlockIntervals(intervals)) {
    if (boundary && block.end < boundary) continue;
    const start = boundary && block.start < boundary ? boundary : block.start;
    const events = eventsByResource.get(block.resourceId) || new Map();
    const afterEnd = formatProjectDateKey(addProjectCalendarDays(normalizeProjectDate(block.end), 1));
    events.set(start, (events.get(start) || 0) + 1);
    events.set(afterEnd, (events.get(afterEnd) || 0) - 1);
    eventsByResource.set(block.resourceId, events);
  }
  const violations = [];
  for (const [resourceId, events] of eventsByResource) {
    let active = 0;
    for (const [date, delta] of [...events].sort(([a], [b]) => a.localeCompare(b))) {
      active += delta;
      if (active > limit) violations.push({ code: "wip_exceeded", taskId: null, resourceId, date, expected: limit, actual: active });
    }
  }
  return violations;
};

module.exports = { collectProjectActiveBlocks, mergeActiveBlockIntervals, validateActiveBlockIntervals };
