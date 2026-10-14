"use strict";

const { reconcilePeriodWork, sameValue } = require("./periodWorkLedger");
const { sameHours } = require("./taskWorkEstimate");
const { isTaskCompletedBefore } = require("./taskActualStatus");
const { applyAvailabilityDraftsToCalendars } = require("./periodAvailability");
const { resolveTaskLoadModel } = require("./taskLoadModel");
const { createPlannedAssignmentAllocator } = require("./plannedAssignmentAllocation");
const { formatProjectDateKey, normalizeProjectDate, isProjectDateKey, addProjectCalendarDays } = require("./projectTimeZone");
const { getReportingDayOfWeek } = require("./reportingCalendar");

const { periodConstraintType, actualStartDate } = require("./taskConstraintPolicy");
const PERIOD_VALIDATOR_VERSION = "period-validator-v8";
const dateKey = (value) => {
  if (value == null || value === "") return null;
  const date = normalizeProjectDate(value);
  return date ? formatProjectDateKey(date) : null;
};
const shiftLag = (date, lag) => {
  let cursor = normalizeProjectDate(date);
  let remaining = Math.abs(lag);
  if (!cursor || !Number.isInteger(lag) || remaining > 10000) return null;
  while (remaining > 0) {
    cursor = addProjectCalendarDays(cursor, Math.sign(lag));
    const day = getReportingDayOfWeek(cursor);
    if (day !== 0 && day !== 6) remaining -= 1;
  }
  return formatProjectDateKey(cursor);
};

// Uses the complete materialized snapshot, never search flags or repair routines.
const validatePeriodSchedule = ({ source, candidate, request, getCapacity, getHourlyRate,
  budgetDiagnostics, activeBlockLimitPerResource, baseline = false, ...calendar }) => {
  const violations = [];
  const fail = (code, taskId, detail = {}) => violations.push({ code, taskId, ...detail });
  if (!isProjectDateKey(request.range.startDate) || !isProjectDateKey(request.range.endDate)
    || request.range.endDate < request.range.startDate || !isProjectDateKey(request.freezeBoundary)) {
    return { version: PERIOD_VALIDATOR_VERSION, valid: false, violations: [{ code: "invalid_period", taskId: null }] };
  }
  for (const task of [...source.tasksData, ...candidate.tasksData]) {
    if (!dateKey(task.startDate) || !Number.isInteger(task.duration) || task.duration < 0 || task.duration > 10000) {
      fail("unsupported_task_window", task.id);
    }
  }
  if (violations.length > 0) return { version: PERIOD_VALIDATOR_VERSION, valid: false, violations };
  const expectedCalendars = applyAvailabilityDraftsToCalendars({ resourceCalendars: source.resourceCalendars || [],
    resources: source.resources, availabilityDrafts: request.availabilityDrafts || [] });
  const calendarIdentity = (calendars) => calendars.map((calendar) => ({ ...calendar,
    exceptions: calendar.exceptions.map((exception) => ({ ...exception,
      startDate: dateKey(exception.startDate), endDate: dateKey(exception.endDate) })),
  }));
  if (!baseline && !sameValue(calendarIdentity(candidate.resourceCalendars || []), calendarIdentity(expectedCalendars))) fail("calendar_changes_mismatch", null);
  for (const draft of request.availabilityDrafts || []) {
    if (!source.resources.some((resource) => resource.id === draft.resourceId) || !isProjectDateKey(draft.startDate)
      || !isProjectDateKey(draft.endDate) || draft.endDate < draft.startDate || !["vacation", "sick", "dayoff"].includes(draft.type)) {
      fail("unsupported_availability", null, { resourceId: draft.resourceId });
    }
  }
  for (const expense of candidate.serviceExpenses || []) {
    const date = dateKey(expense.date);
    const required = (request.budgetRows || []).some(row => !date || date >= row.startDate && date <= row.endDate);
    if (required && (!Number.isFinite(expense.amount) || expense.amount < 0 || !date)) fail("unknown_service_cost", null, { serviceId: expense.id });
  }
  const reconciliation = reconcilePeriodWork({ source, candidate, request, baseline, ...calendar });
  const warnings = reconciliation.ledger.issues.filter(issue => issue.code === "historical_start_constraint_violation");
  violations.push(...reconciliation.violations);
  const workByTask = new Map(reconciliation.ledger.entries.map(entry => [entry.taskId, entry]));
  const beforeById = new Map(source.tasksData.map((task) => [task.id, task]));
  const tasks = new Map(candidate.tasksData.map((task) => [task.id, task]));
  const bounds = new Map(candidate.tasksData.map((task) => {
    const dates = calendar.getWorkingDateKeys(task);
    return [task.id, { start: dates[0] || dateKey(task.startDate), end: dates.at(-1) || dateKey(task.startDate) }];
  }));
  const successors = new Map();
  const indegree = new Map(candidate.tasksData.map((task) => [task.id, 0]));
  const assignments = new Map();
  for (const assignment of candidate.assignments) {
    const group = assignments.get(assignment.taskId) || [];
    group.push(assignment);
    assignments.set(assignment.taskId, group);
  }
  const norms = new Map((source.workNorms || []).map((norm) => [norm.taskTypeId, norm]));
  const allocate = createPlannedAssignmentAllocator({ ...candidate, resourceCalendars: expectedCalendars });
  const resourceIds = new Set(candidate.resources.map((resource) => resource.id));
  const inactiveResources = new Set(candidate.resources.filter((resource) => resource.isActive === false).map((resource) => resource.id));
  const loadByResourceDate = new Map();
  const blocks = new Map();
  for (const task of candidate.tasksData) {
    const taskBounds = bounds.get(task.id);
    for (const dependency of task.dependencies || []) {
      if (!tasks.has(dependency.predecessorId)) { fail("missing_predecessor", task.id, { predecessorId: dependency.predecessorId }); continue; }
      const next = successors.get(dependency.predecessorId) || [];
      next.push(task.id);
      successors.set(dependency.predecessorId, next);
      indegree.set(task.id, indegree.get(task.id) + 1);
      if (!["FS", "SS", "FF", "SF"].includes(dependency.type)) { fail("unsupported_dependency", task.id); continue; }
      const lag = dependency.lag ?? 0;
      if (!Number.isInteger(lag) || Math.abs(lag) > 10000) { fail("unsupported_lag", task.id); continue; }
      if (isTaskCompletedBefore(task, request.range.startDate) || taskBounds.end < request.range.startDate) continue;
      const predecessor = tasks.get(dependency.predecessorId);
      const predecessorBounds = bounds.get(predecessor.id);
      const reference = dependency.type[0] === "F"
        ? predecessor.status === "done" && predecessor.actualFinish ? dateKey(predecessor.actualFinish) : predecessorBounds.end
        : actualStartDate(predecessor) ?? predecessorBounds.start;
      const required = shiftLag(reference, lag);
      const started = dependency.type[1] === "S" && actualStartDate(beforeById.get(task.id) || task);
      const actual = dependency.type[1] === "S" ? started || taskBounds.start : taskBounds.end;
      if (required && actual < required && started) warnings.push({ code: "historical_start_dependency_violation",
        taskId: task.id, severity: "warning", date: actual, expectedDate: required,
        predecessorId: predecessor.id, dependencyType: dependency.type });
      else if (!required || actual < required) fail("dependency_violation", task.id,
        { predecessorId: predecessor.id, dependencyType: dependency.type, lag, expected: required, actual });
    }
    if (task.isParent) continue;
    const before = beforeById.get(task.id);
    if (before && taskBounds.end >= request.range.startDate) {
      const type = periodConstraintType(before);
      const bound = dateKey(before.constraintDate);
      if (!["ASAP", "ALAP", "SNET", "SNLT", "FNET", "FNLT", "MSO", "MFO"].includes(type)) fail("unsupported_constraint", task.id);
      else if (!["ASAP", "ALAP"].includes(type)) {
        const actual = ["FNET", "FNLT", "MFO"].includes(type) ? taskBounds.end : taskBounds.start;
        const broken = !bound || (["MSO", "MFO"].includes(type) ? actual !== bound
          : ["SNET", "FNET"].includes(type) ? actual < bound : actual > bound);
        if (broken) fail("manual_constraint_violation", task.id, { constraintType: type, expected: bound, actual });
      }
    }
    const model = resolveTaskLoadModel(task, { norm: norms.get(task.taskTypeId) || null, ...calendar });
    const entry = workByTask.get(task.id);
    if (entry && entry.scope !== "fixed" && entry.remainingHours > 0) {
      const earliest = entry.scope === "remainder" && request.freezeBoundary > request.range.startDate
        ? request.freezeBoundary : request.range.startDate;
      for (const [date, value] of Object.entries(model.dailyHoursByDate)) {
        if (value > 0 && date < earliest && (entry.scope === "full" || date >= request.freezeBoundary)) {
          fail("movable_work_before_period", task.id, { date, expected: earliest });
        }
      }
    }
    const taskAssignments = assignments.get(task.id) || [];
    for (const [date, amount] of Object.entries(model.dailyHoursByDate)) {
      if (isTaskCompletedBefore(task, request.range.startDate) || date < request.range.startDate || amount <= 0) continue;
      if (taskAssignments.length === 0) { fail("missing_assignment", task.id, { date }); continue; }
      for (const assignment of taskAssignments) {
        if (assignment.units > 0 && inactiveResources.has(assignment.resourceId)) fail("inactive_resource", task.id, { resourceId: assignment.resourceId, date });
      }
      const allocations = allocate(amount, taskAssignments, date);
      taskAssignments.forEach((assignment, index) => {
        const allocation = allocations[index];
        if (allocation <= 0) return;
        if (!resourceIds.has(assignment.resourceId)) { fail("missing_resource", task.id, { resourceId: assignment.resourceId }); return; }
        const key = JSON.stringify([assignment.resourceId, date]);
        const total = loadByResourceDate.get(key) || { resourceId: assignment.resourceId, date, hours: 0, taskIds: [], allowManualWorkingDate: false };
        const manualDate = (before?.manualWorkingDates || []).includes(date);
        if (manualDate) total.allowManualWorkingDate = true;
        if (!manualDate && getCapacity(assignment.resourceId, date) === 0) {
          fail("resource_unavailable", task.id, { resourceId: assignment.resourceId, date });
        }
        total.hours += allocation;
        total.taskIds.push(task.id);
        loadByResourceDate.set(key, total);
        const rate = getHourlyRate(assignment.resourceId, date);
        if (request.budgetRows.some(row => date >= row.startDate && date <= row.endDate)
          && (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0)) {
          fail("unknown_cost", task.id, { resourceId: assignment.resourceId, date });
        }
        if (task.parentId && tasks.get(task.parentId)?.isParent) {
          const blockKey = JSON.stringify([assignment.resourceId, task.parentId]);
          const block = blocks.get(blockKey) || { resourceId: assignment.resourceId, start: date, end: date };
          if (date < block.start) block.start = date;
          if (date > block.end) block.end = date;
          blocks.set(blockKey, block);
        }
      });
    }
  }
  const queue = [...indegree].filter(([, count]) => count === 0).map(([id]) => id);
  for (let index = 0; index < queue.length; index += 1) {
    for (const id of successors.get(queue[index]) || []) {
      const count = indegree.get(id) - 1;
      indegree.set(id, count);
      if (count === 0) queue.push(id);
    }
  }
  for (const [id, count] of indegree) if (count > 0) fail("dependency_cycle", id);
  for (const load of loadByResourceDate.values()) {
    const capacity = getCapacity(load.resourceId, load.date, load.allowManualWorkingDate);
    if (typeof capacity !== "number" || !Number.isFinite(capacity) || capacity < 0) fail("unknown_capacity", null, load);
    else if (load.hours > capacity && !sameHours(load.hours, capacity)) fail("resource_overload", null,
      { resourceId: load.resourceId, date: load.date, taskIds: load.taskIds, expected: capacity, actual: load.hours });
  }
  // Sweep inclusive block intervals: each semantic parent counts once per resource.
  const eventsByResource = new Map();
  for (const block of blocks.values()) {
    const events = eventsByResource.get(block.resourceId) || new Map();
    const afterEnd = formatProjectDateKey(addProjectCalendarDays(normalizeProjectDate(block.end), 1));
    events.set(block.start, (events.get(block.start) || 0) + 1);
    events.set(afterEnd, (events.get(afterEnd) || 0) - 1);
    eventsByResource.set(block.resourceId, events);
  }
  if (!Number.isInteger(activeBlockLimitPerResource) || activeBlockLimitPerResource < 1) fail("invalid_wip", null);
  else for (const [resourceId, events] of eventsByResource) {
    let active = 0;
    for (const [date, delta] of [...events].sort(([a], [b]) => a.localeCompare(b))) {
      active += delta;
      if (active > activeBlockLimitPerResource) fail("wip_exceeded", null, { resourceId, date, expected: activeBlockLimitPerResource, actual: active });
    }
  }
  const budgetById = new Map(budgetDiagnostics.map((row) => [row.id, row]));
  for (const limit of request.budgetRows) {
    const row = budgetById.get(limit.id);
    if (!row || !isProjectDateKey(limit.startDate) || !isProjectDateKey(limit.endDate) || limit.endDate < limit.startDate
      || !Number.isFinite(limit.budget) || limit.budget < 0 || !Number.isFinite(row.totalCost)) fail("invalid_budget", null, { budgetId: limit.id });
    else if (Math.round(row.totalCost * 100) > Math.round(limit.budget * 100)) fail("budget_exceeded", null,
      { budgetId: limit.id, budgetLabel: limit.label, expected: limit.budget, actual: row.totalCost });
  }
  return { version: PERIOD_VALIDATOR_VERSION, valid: violations.length === 0, violations, warnings };
};

module.exports = { PERIOD_VALIDATOR_VERSION, validatePeriodSchedule };
