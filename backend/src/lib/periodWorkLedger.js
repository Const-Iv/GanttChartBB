"use strict";

const { isPlanningAnchor, historicalStartConstraintIssue } = require("./taskConstraintPolicy");

const { resolveTaskLoadModel, sumDailyHours } = require("./taskLoadModel");
const { isProjectDateKey, normalizeProjectDate, formatProjectDateKey } = require("./projectTimeZone");
const { sumWorkHours, sameHours, resolveRemainingWork } = require("./taskWorkEstimate");

const { captureTaskPlanningHistory } = require("./taskPlanningHistory");
const WORK_LEDGER_VERSION = "period-work-ledger-v6";
const HOUR_SCALE = 1;
const finiteHours = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;
const sumHours = sumWorkHours;
const assignmentKey = (assignment) => JSON.stringify([assignment.taskId, assignment.resourceId]);

// actualHours is a cumulative total; actualDaily is its dated detail, not additional work.
const actualHoursForAssignments = (assignments) => sumHours(assignments.map((assignment) => Math.max(
  finiteHours(assignment.actualHours) ? assignment.actualHours : 0,
  sumHours(Object.values(assignment.actualDaily || {}).filter(finiteHours)),
)));

/** Physical remaining work is independent of elapsed time and a frozen date. */
const classifyResolvedPeriodWork = ({ task, freezeMode, freezeBoundary, load, actualHours }) => {
  const remaining = resolveRemainingWork(task, load.estimate, actualHours);
  const fixed = reason => ({ taskId: task.id, scope: "fixed", remainingHours: 0,
    resolvedRemainingHours: task.isParent ? 0 : remaining.hours, remainingSource: remaining.source,
    remainingIssue: remaining.issue, fixedReason: reason });
  if (task.isParent) return fixed("parent_summary");
  if (task.status === "done") return fixed("done_status");
  const profile = task.plannedDailyHours || load.dailyHoursByDate;
  const hasProtectedDates = freezeMode === "boundary" && Object.keys(profile).some(date => date < freezeBoundary);
  const protectedPlanHours = hasProtectedDates
    ? sumHours(Object.entries(profile).filter(([date]) => date < freezeBoundary).map(([, hours]) => hours)) : 0;
  const profileIsRemainder = Boolean(task.planningHistory?.activeFrom)
    && sameHours(sumHours(Object.values(profile)), remaining.hours);
  const consumedHours = profileIsRemainder ? 0 : Math.max(0, load.totalHours - (remaining.hours ?? 0));
  const protectedRemainingHours = remaining.hours === null ? 0
    : Math.min(remaining.hours, Math.max(0, protectedPlanHours - consumedHours));
  if (hasProtectedDates && !Object.keys(profile).some(date => date >= freezeBoundary)) {
    return { ...fixed("boundary_plan"), remainingHours: remaining.hours ?? 0,
      movableRemainingHours: 0, protectedRemainingHours };
  }
  const hasDoneSegments = task.segments?.some(segment => segment.status === "done");
  const full = !hasProtectedDates && !hasDoneSegments && task.status === "todo" && actualHours === 0
    && sameHours(remaining.hours, load.totalHours);
  return { taskId: task.id, scope: full ? "full" : "remainder",
    remainingHours: remaining.hours ?? 0,
    movableRemainingHours: (remaining.hours ?? 0) - protectedRemainingHours, protectedRemainingHours,
    resolvedRemainingHours: remaining.hours,
    remainingSource: remaining.source, remainingIssue: remaining.issue, fixedReason: null };
};

const classifyPeriodWork = ({ task, assignments = [], freezeMode, freezeBoundary, norm = null, ...calendar }) => {
  const load = resolveTaskLoadModel(task, { norm, ...calendar });
  return classifyResolvedPeriodWork({ task, assignments, freezeMode, freezeBoundary, load,
    totalHours: load.totalHours, actualHours: actualHoursForAssignments(assignments),
    workingDates: calendar.getWorkingDateKeys(task) });
};

const buildPeriodWorkLedger = ({ snapshot, request, ...calendar }) => {
  const issues = [];
  const issue = (code, taskId, detail = {}) => issues.push({ code, taskId, ...detail });
  const taskIds = new Set();
  const resourceIds = new Set();
  for (const resource of snapshot.resources || []) {
    if (resourceIds.has(resource.id)) issue("duplicate_resource", null, { resourceId: resource.id });
    resourceIds.add(resource.id);
  }
  const assignmentsByTask = new Map();
  const assignmentKeys = new Set();
  for (const assignment of snapshot.assignments || []) {
    const key = assignmentKey(assignment);
    if (assignmentKeys.has(key)) issue("duplicate_assignment", assignment.taskId, { resourceId: assignment.resourceId });
    assignmentKeys.add(key);
    if (!resourceIds.has(assignment.resourceId)) issue("missing_resource", assignment.taskId, { resourceId: assignment.resourceId });
    if (!finiteHours(assignment.units)) issue("invalid_assignment_units", assignment.taskId, { resourceId: assignment.resourceId });
    if (assignment.actualHours != null && !finiteHours(assignment.actualHours)) issue("invalid_actual_hours", assignment.taskId);
    for (const [date, value] of Object.entries(assignment.actualDaily || {})) {
      if (!isProjectDateKey(date) || !finiteHours(value)) issue("invalid_actual_daily", assignment.taskId, { date });
    }
    const list = assignmentsByTask.get(assignment.taskId) || [];
    list.push(assignment);
    assignmentsByTask.set(assignment.taskId, list);
  }
  const norms = new Map((snapshot.workNorms || []).map((norm) => [norm.taskTypeId, norm]));
  const entries = [];
  for (const task of snapshot.tasksData || []) {
    if (taskIds.has(task.id)) issue("duplicate_task", task.id);
    taskIds.add(task.id);
    if (task.isParent) continue;
    const historicalStartIssue = historicalStartConstraintIssue(task);
    if (historicalStartIssue) issues.push(historicalStartIssue);
    const assignments = assignmentsByTask.get(task.id) || [];
    const norm = norms.get(task.taskTypeId) || null;
    const planningTask = task;
    const load = resolveTaskLoadModel(planningTask, { norm, ...calendar });
    const actualHours = actualHoursForAssignments(assignments);
    const workingDateKeys = calendar.getWorkingDateKeys(task);
    const freeze = classifyResolvedPeriodWork({ task: planningTask, assignments, load, totalHours: load.totalHours, actualHours, workingDates: workingDateKeys,
      freezeMode: request.freezeMode, freezeBoundary: request.freezeBoundary });
    if (freeze.remainingHours > 0 && assignments.length > 0 && !assignments.some((assignment) => assignment.units > 0)) {
      issue("no_planned_assignment_capacity", task.id);
    }
    const profile = task.plannedDailyHours || {};
    for (const [date, value] of Object.entries(profile)) {
      if (!isProjectDateKey(date) || !finiteHours(value)) issue("invalid_planned_daily", task.id, { date });
    }
    const hasEstimate = finiteHours(load.estimate.hours);
    if (load.estimate.issue) issue(load.estimate.issue, task.id, {
      ...(task.status === "done" ? { severity: "warning", affects: ["historical_plan"] } : {}),
      ...(load.estimate.normativeHours === null ? {} : { expected: load.estimate.normativeHours }),
      ...(load.estimate.storedHours === null ? {} : { actual: load.estimate.storedHours }),
    });
    if (freeze.remainingIssue && freeze.remainingIssue !== load.estimate.issue) {
      issue(freeze.remainingIssue, task.id, { field: "remainingHours", affects: ["schedule", "forecast"],
        expected: load.estimate.hours, actual: actualHours });
    }
    const rawProfileHours = sumHours(Object.values(profile).filter(finiteHours));
    const accountedHours = sumDailyHours(load.dailyHoursByDate);
    const sourceProfileHours = load.source === "plannedDailyHours" ? rawProfileHours : accountedHours;
    const workingDates = new Set(workingDateKeys);
    const staleProfile = Object.keys(profile).some((date) => !workingDates.has(date));
    const profileMismatch = load.explicitProfile && !sameHours(sourceProfileHours, load.totalHours);
    // A saved full estimate and a resolved remainder explain obsolete allocations.
    // Archive those allocations at apply; they must not become additional work.
    const canNormalize = task.status !== "done" && hasEstimate && !freeze.remainingIssue;
    const historicalProfileExplained = task.status === "done"
      || Boolean(task.planningHistory?.activeFrom) && !staleProfile;
    let drift = "none";
    if (staleProfile || load.overflowHours > 0 || profileMismatch) {
      drift = canNormalize ? "derived_profile_correction" : "protected_profile";
      if (!canNormalize && !historicalProfileExplained && freeze.remainingIssue !== "missing_remaining_estimate" && (staleProfile || load.overflowHours > 0 || (profileMismatch && freeze.scope === "full"))) {
        issue("ambiguous_work_profile", task.id, { expected: load.totalHours, actual: sourceProfileHours, overflowHours: load.overflowHours });
      }
      if (!canNormalize && sourceProfileHours > load.totalHours && !sameHours(sourceProfileHours, load.totalHours) && freeze.scope === "full" && actualHours === 0) {
        issue("profile_exceeds_estimate", task.id, { expected: load.totalHours, actual: sourceProfileHours });
      }
    }
    if (task.status === "done" && drift !== "none") {
      issue("historical_work_profile", task.id, { severity: "warning", affects: ["historical_plan"],
        expected: load.totalHours, actual: sourceProfileHours });
    }
    // After replanning, the active profile describes the remainder, not the
    // historical full estimate. Reading it must preserve the saved daily split.
    const savedRemainderProfile = historicalProfileExplained && sameHours(rawProfileHours, freeze.remainingHours);
    const correctedProfile = savedRemainderProfile ? profile : canNormalize && drift !== "none"
      ? resolveTaskLoadModel({ ...planningTask, work: freeze.remainingHours, workPlan: { source: "manual" }, plannedDailyHours: undefined, segments: undefined }, { norm, ...calendar }).dailyHoursByDate
      : historicalProfileExplained ? profile : load.dailyHoursByDate;
    const protectedDailyHours = freeze.scope === "fixed" ? { ...correctedProfile }
      : request.freezeMode === "boundary" ? Object.fromEntries(Object.entries(correctedProfile)
        .filter(([date]) => date < request.freezeBoundary)) : {};
    entries.push({ ...freeze, estimateHours: load.totalHours, actualHours,
      estimateSource: load.estimate.source,
      planningWorkPlan: planningTask.workPlan,
      resolvedEstimateHours: load.estimate.hours,
      assignmentKeys: assignments.map(assignmentKey),
      resourceIds: assignments.map((assignment) => assignment.resourceId),
      rawDailyHours: { ...profile }, rawProfileHours, accountedHours, overflowHours: load.overflowHours,
      derivedDailyHours: { ...correctedProfile }, protectedDailyHours, drift });
  }
  for (const assignment of snapshot.assignments || []) {
    if (!taskIds.has(assignment.taskId)) issue("missing_task", assignment.taskId);
  }
  const tasksById = new Map((snapshot.tasksData || []).map(task => [task.id, task]));
  const acceptedIssues = [];
  const unresolvedIssues = issues.filter(row => {
    const task = tasksById.get(row.taskId);
    if (row.code !== "historical_work_profile" || task?.status !== "done" || row.severity !== "warning") return true;
    const fingerprint = historicalIssueFingerprint(task, assignmentsByTask.get(task.id) || [], row);
    const accepted = task.planningHistory?.acceptedIssues?.some(receipt => receipt.code === row.code && receipt.fingerprint === fingerprint);
    if (accepted) acceptedIssues.push(row);
    return !accepted;
  });
  return { version: WORK_LEDGER_VERSION, hourScale: HOUR_SCALE, consistent: !unresolvedIssues.some(row => row.severity !== "warning"),
    entries, issues: unresolvedIssues, acceptedIssues, totals: {
      estimateHours: sumHours(entries.map((entry) => entry.estimateHours)),
      actualHours: sumHours(entries.map((entry) => entry.actualHours)),
      remainingHours: sumHours(entries.map((entry) => entry.remainingHours)),
      accountedHours: sumHours(entries.map((entry) => entry.accountedHours)),
      overflowHours: sumHours(entries.map((entry) => entry.overflowHours)),
    } };
};

const BUSINESS_DATE_FIELDS = new Set(["projectStartDate", "startDate", "endDate", "date", "effectiveDate",
  "constraintDate", "actualStart", "actualFinish", "earlyStart", "earlyFinish", "lateStart", "lateFinish"]);
const stableValue = (value, field = "") => {
  if (value != null && BUSINESS_DATE_FIELDS.has(field)) {
    if (typeof value === "string" && isProjectDateKey(value)) return value;
    const date = normalizeProjectDate(value);
    if (date) return formatProjectDateKey(date);
  }
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => stableValue(item));
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort()
    .filter((key) => value[key] !== undefined && !(value[key] === null && BUSINESS_DATE_FIELDS.has(key)))
    .map((key) => [key, stableValue(value[key], key)]));
  return value;
};
// Exact structural equality is a cheap sufficient check. Different transport
// representations still go through the canonical business-date comparison.
const sameStoredStructure = (left, right) => {
  if (left === right) return true;
  if (left instanceof Date || right instanceof Date) {
    return left instanceof Date && right instanceof Date && left.getTime() === right.getTime();
  }
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) !== Array.isArray(right) || Array.isArray(left) && left.length !== right.length) return false;
  const storedKeys = value => Object.keys(value).filter(key => value[key] !== undefined
    && !(value[key] === null && BUSINESS_DATE_FIELDS.has(key)));
  const keys = storedKeys(left);
  return keys.length === storedKeys(right).length && keys.every(key =>
    Object.hasOwn(right, key) && sameStoredStructure(left[key], right[key]));
};
const sameValue = (left, right) => sameStoredStructure(left, right)
  || JSON.stringify(stableValue(left)) === JSON.stringify(stableValue(right));
const MOVABLE_TASK_FIELDS = new Set(["startDate", "duration", "breakDates", "manualWorkingDates", "segments", "plannedDailyHours",
  "constraintType", "constraintDate", "earlyStart", "earlyFinish", "lateStart", "lateFinish", "float", "isCritical", "planningHistory"]);
const taskIdentity = (task) => Object.fromEntries(Object.entries(task).filter(([key]) => !MOVABLE_TASK_FIELDS.has(key)));

const reconcilePeriodWork = ({ source, candidate, request, baseline = false, ...calendar }) => {
  const ledger = buildPeriodWorkLedger({ snapshot: source, request, ...calendar });
  const violations = ledger.issues.filter(row => row.severity !== "warning");
  const fail = (code, taskId, detail = {}) => violations.push({ code, taskId, ...detail });
  const sourceTasks = new Map((source.tasksData || []).map((task) => [task.id, task]));
  const candidateTasks = new Map();
  for (const task of candidate.tasksData || []) {
    if (candidateTasks.has(task.id)) fail("duplicate_task", task.id);
    if (!sourceTasks.has(task.id)) fail("added_task", task.id);
    candidateTasks.set(task.id, task);
  }
  const entryByTask = new Map(ledger.entries.map((entry) => [entry.taskId, entry]));
  const norms = new Map((source.workNorms || []).map((norm) => [norm.taskTypeId, norm]));
  for (const [id, before] of sourceTasks) {
    const after = candidateTasks.get(id);
    if (!after) { fail("removed_task", id); continue; }
    const entry = entryByTask.get(id);
    if (!entry || entry.scope === "fixed" || entry.remainingHours === 0) {
      if (!sameValue(before, after)) fail("fixed_task_changed", id, {
        fields: [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(field =>
          !sameValue({ [field]: before[field] }, { [field]: after[field] })).sort(),
      });
      continue;
    }
    const expectedIdentity = taskIdentity(before);
    if (!sameValue(expectedIdentity, taskIdentity(after)) && !(baseline && sameValue(taskIdentity(before), taskIdentity(after)))) {
      fail("task_identity_changed", id);
    }
    const historyRequired = before.planningHistory || after.planningHistory || entry.scope === "remainder" && !sameValue(before, after);
    if (historyRequired) {
      const expectedHistory = baseline || sameValue(before, after)
        ? before.planningHistory : captureTaskPlanningHistory(before, request.freezeBoundary);
      if (!sameValue(expectedHistory, after.planningHistory)) fail("planning_history_changed", id);
    }
    for (const segment of before.segments || []) {
      if (segment.status === "done" && !sameValue(segment, (after.segments || []).find(row => row.id === segment.id))) {
        fail("completed_segment_changed", id, { segmentId: segment.id });
      }
    }
    const beforeConstraint = before.constraintType || "ASAP";
    const releasedAnchor = !baseline && isPlanningAnchor(before) && (after.constraintType || "ASAP") === "ASAP";
    if (!releasedAnchor && ((after.constraintType || "ASAP") !== beforeConstraint
      || (beforeConstraint !== "ASAP" && !sameValue({ constraintDate: before.constraintDate }, { constraintDate: after.constraintDate })))) {
      fail("manual_constraint_changed", id);
    }
    const profile = Object.keys(after.plannedDailyHours || {}).length > 0 ? after.plannedDailyHours
      : baseline ? resolveTaskLoadModel(after, { norm: norms.get(after.taskTypeId) || null, ...calendar }).dailyHoursByDate : {};
    if (Object.entries(profile).some(([date, value]) => !isProjectDateKey(date) || !finiteHours(value))) {
      fail("invalid_planned_daily", id);
      continue;
    }
    const workingDates = new Set(calendar.getWorkingDateKeys(after));
    for (const [date, value] of Object.entries(profile)) {
      if (value > 0 && !workingDates.has(date)) fail("profile_outside_task_window", id, { date });
    }
    const past = (daily) => Object.fromEntries(Object.entries(daily).filter(([date]) => date < request.freezeBoundary));
    const future = Object.fromEntries(Object.entries(profile).filter(([date]) => !Object.hasOwn(entry.protectedDailyHours, date)));
    for (const [date, hours] of Object.entries(entry.protectedDailyHours)) {
      if (!sameHours(hours, profile[date])) fail("frozen_profile_changed", id, { date });
    }
    if (entry.scope === "remainder" && baseline) {
      const beforeProfile = Object.keys(before.plannedDailyHours || {}).length > 0 ? before.plannedDailyHours
        : resolveTaskLoadModel(before, { norm: norms.get(before.taskTypeId) || null, ...calendar }).dailyHoursByDate;
      if (!sameValue(past(beforeProfile), past(profile))) fail("frozen_profile_changed", id);
    }
    if (!baseline && Object.keys(profile).some(date => date < request.freezeBoundary
      && !Object.hasOwn(entry.protectedDailyHours, date))) fail("remaining_before_boundary", id);
    const allocatedHours = sumHours(Object.values(future));
    const expectedHours = entry.movableRemainingHours ?? entry.remainingHours;
    if (!baseline && !sameHours(allocatedHours, expectedHours)) {
      fail("remaining_hours_changed", id, { expected: expectedHours, actual: allocatedHours });
    }
    const rendered = resolveTaskLoadModel(after, { norm: norms.get(after.taskTypeId) || null, ...calendar });
    const savedRemaining = resolveRemainingWork(after, rendered.estimate, entry.actualHours);
    if (!baseline && (savedRemaining.issue || !sameHours(savedRemaining.hours, entry.resolvedRemainingHours))) {
      fail("remaining_estimate_changed", id, { expected: entry.resolvedRemainingHours, actual: savedRemaining.hours });
    }
    if (rendered.overflowHours > 0 || !sameValue(rendered.dailyHoursByDate,
      Object.fromEntries(Object.entries(profile).filter(([, value]) => value > 0)))) {
      fail("materialized_profile_mismatch", id);
    }
  }
  const sourceAssignments = new Map((source.assignments || []).map((assignment) => [assignmentKey(assignment), assignment]));
  const seenAssignments = new Set();
  for (const assignment of candidate.assignments || []) {
    const key = assignmentKey(assignment);
    if (seenAssignments.has(key)) fail("duplicate_assignment", assignment.taskId);
    seenAssignments.add(key);
    const before = sourceAssignments.get(key);
    if (!before) fail("added_assignment", assignment.taskId, { resourceId: assignment.resourceId });
    else if (!sameValue(before, assignment)) fail("assignment_changed", assignment.taskId, { resourceId: assignment.resourceId });
  }
  for (const [key, assignment] of sourceAssignments) {
    if (!seenAssignments.has(key)) fail("removed_assignment", assignment.taskId, { resourceId: assignment.resourceId });
  }
  for (const field of ["resources", "groups", "roles", "taskTypes", "workNorms", "resourceRates", "resourceLoads",
    "resourcePayments", "serviceExpenses", "administrativeWorkloadNorms", "administrativeWorkloadFacts"]) {
    if (!sameValue(source[field], candidate[field])) fail("source_catalog_changed", null, { field });
  }
  return { version: WORK_LEDGER_VERSION, consistent: violations.length === 0, ledger, violations };
};

const historicalIssueFingerprint = (task, assignments, issue) => JSON.stringify(stableValue({
  version: 1, taskId: task.id, code: issue.code, status: task.status,
  work: task.work, workUnits: task.workUnits, workPlan: task.workPlan, progress: task.progress,
  startDate: task.startDate, duration: task.duration, breakDates: task.breakDates ? [...task.breakDates].sort() : task.breakDates,
  actualStart: task.actualStart, actualFinish: task.actualFinish, constraintType: task.constraintType, constraintDate: task.constraintDate,
  manualWorkingDates: task.manualWorkingDates ? [...task.manualWorkingDates].sort() : task.manualWorkingDates, plannedDailyHours: task.plannedDailyHours,
  segments: task.segments ? [...task.segments].sort((a, b) => String(a.id).localeCompare(String(b.id))) : task.segments, remainingHours: task.remainingHours, remainingUnits: task.remainingUnits,
  expected: issue.expected, actual: issue.actual,
  assignments: [...assignments].sort((a, b) => assignmentKey(a).localeCompare(assignmentKey(b)))
    .map(row => ({ resourceId: row.resourceId, units: row.units, actualHours: row.actualHours, actualDaily: row.actualDaily })),
}));

// Produces an exact candidate for the normal revision-guarded state PATCH.
// It never writes data or accepts blockers, and repeated execution is idempotent.
const acceptHistoricalWorkIssues = ({ snapshot, acceptedAt, ...options }) => {
  if (!Number.isFinite(Date.parse(acceptedAt))) throw new Error("An acceptance timestamp is required.");
  const ledger = buildPeriodWorkLedger({ snapshot, ...options });
  const assignments = new Map();
  for (const row of snapshot.assignments || []) {
    const list = assignments.get(row.taskId) || [];
    list.push(row); assignments.set(row.taskId, list);
  }
  const byTask = new Map();
  for (const issue of ledger.issues) {
    if (issue.code !== "historical_work_profile" || issue.severity !== "warning") continue;
    const list = byTask.get(issue.taskId) || [];
    list.push(issue); byTask.set(issue.taskId, list);
  }
  return { ...snapshot, tasksData: snapshot.tasksData.map(task => {
    const issues = byTask.get(task.id);
    if (task.status !== "done" || !issues?.length) return task;
    const receipts = issues.map(issue => ({ code: issue.code, acceptedAt,
      fingerprint: historicalIssueFingerprint(task, assignments.get(task.id) || [], issue) }));
    return { ...task, planningHistory: { ...task.planningHistory, version: 1,
      acceptedIssues: [...(task.planningHistory?.acceptedIssues || []), ...receipts] } };
  }) };
};

module.exports = { WORK_LEDGER_VERSION, HOUR_SCALE, assignmentKey, classifyPeriodWork, buildPeriodWorkLedger, reconcilePeriodWork, sameValue, stableValue, historicalIssueFingerprint, acceptHistoricalWorkIssues };
