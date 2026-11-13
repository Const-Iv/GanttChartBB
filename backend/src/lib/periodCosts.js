"use strict";

const { createPlannedAssignmentAllocator } = require("./plannedAssignmentAllocation");
const { calculatePlanningFixedCosts, roundMoney } = require("./planningFixedCosts");
const { getTaskPlannedDailyMap } = require("../periodPlans");
const { createPeriodRateResolver } = require("./periodPricing");
const { sumWorkHours, sameHours } = require("./taskWorkEstimate");
const { normalizeProjectDate, formatProjectDateKey, getProjectCalendarDayDiff, isProjectDateKey } = require("./projectTimeZone");
const { createTimeTrackerRefValidator, indexTimeTrackerSegments } = require("../timeTrackerImport");

const COST_MODEL_VERSION = "period-dated-costs-v4";
const validAmount = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;
// Imported facts round daily values and their exact source-second total independently.
// Accept only a discrepancy fully explained by the recorded source seconds.
const hasFullyDatedImportedActual = (assignment) => {
  const daily = Object.entries(assignment.actualDaily || {});
  if (!daily.length) return false;
  const importedHours = (seconds) => Math.round(seconds / 3600 * 1e8) / 1e8;
  let totalSeconds = 0;
  const trackerValidator = createTimeTrackerRefValidator();
  const trackerEntries = [];
  for (const [date, hours] of daily) {
    const rows = assignment.actualProvenance?.[date];
    if (!Array.isArray(rows) || !rows.length || rows.some((row) =>
      !["time-doctor", "time-tracker"].includes(row?.source) || !Number.isSafeInteger(row.seconds) || row.seconds < 0)) return false;
    const seconds = rows.reduce((sum, row) => sum + row.seconds, 0);
    for (const row of rows) if (row.source === "time-tracker") {
      try { trackerValidator.slices(row, date); } catch { return false; }
      trackerEntries.push({ ref: row, date });
    }
    if (!Number.isSafeInteger(seconds) || hours !== importedHours(seconds)) return false;
    totalSeconds += seconds;
  }
  try { indexTimeTrackerSegments(trackerEntries); } catch { return false; }
  return Number.isSafeInteger(totalSeconds) && assignment.actualHours === importedHours(totalSeconds);
};
const dateKey = (value) => {
  if (value == null || value === "") return null;
  if (typeof value === "string" && isProjectDateKey(value)) return value;
  const normalized = normalizeProjectDate(value);
  return normalized ? formatProjectDateKey(normalized) : null;
};

const calculatePeriodCosts = ({ snapshot, startDate, endDate }) => {
  const start = dateKey(startDate);
  const end = dateKey(endDate);
  const issues = [];
  const addIssue = (kind, code, detail = {}) => issues.push({ kind, code, ...detail });
  if (!start || !end || start > end || getProjectCalendarDayDiff(start, end) > 10000) {
    return { version: COST_MODEL_VERSION, planned: null, actual: null, issues: [{ code: "unsupported_cost_range", kind: "all" }] };
  }
  const inRange = (date) => date && date >= start && date <= end;
  const resolveRate = createPeriodRateResolver(snapshot);
  const getRate = (resourceId, date, kind, taskId = null) => {
    const value = resolveRate(resourceId, date);
    if (value === null) addIssue(kind, "unknown_rate", { resourceId, date, taskId });
    return value;
  };
  const assignmentsByTask = new Map();
  const allocate = createPlannedAssignmentAllocator(snapshot);
  for (const assignment of snapshot.assignments || []) {
    const entries = assignmentsByTask.get(assignment.taskId) || [];
    entries.push(assignment);
    assignmentsByTask.set(assignment.taskId, entries);
  }
  const norms = new Map((snapshot.workNorms || []).map((norm) => [norm.taskTypeId, norm]));
  const taskById = new Map((snapshot.tasksData || []).map((task) => [task.id, task]));
  const plannedHours = [];
  let plannedLabor = 0;
  const actualHours = [];
  let actualLabor = 0;
  for (const task of snapshot.tasksData || []) {
    if (task.isParent) continue;
    const assignments = assignmentsByTask.get(task.id) || [];
    const daily = getTaskPlannedDailyMap(task, norms);
    for (const [date, total] of Object.entries(daily)) {
      if (!inRange(date) || total <= 0) continue;
      if (assignments.length === 0) { addIssue("planned", "missing_assignment_cost", { taskId: task.id, date }); continue; }
      const allocations = allocate(total, assignments, date);
      assignments.forEach((assignment, index) => {
        const hours = allocations[index];
        if (hours <= 0) return;
        const rate = getRate(assignment.resourceId, date, "planned", task.id);
        plannedHours.push(hours);
        if (rate !== null) plannedLabor += hours * rate;
      });
    }
  }
  for (const assignment of snapshot.assignments || []) {
    const task = taskById.get(assignment.taskId);
    if (!task || task.isParent) continue;
    const datedHours = [];
    for (const [rawDate, amount] of Object.entries(assignment.actualDaily || {})) {
      const date = dateKey(rawDate);
      if (!date || !validAmount(amount)) { addIssue("actual", "invalid_actual_cost", { taskId: task.id, resourceId: assignment.resourceId }); continue; }
      datedHours.push(amount);
      if (!inRange(date) || amount === 0) continue;
      const hours = amount;
      const rate = getRate(assignment.resourceId, date, "actual", task.id);
      actualHours.push(hours);
      if (rate !== null) actualLabor += hours * rate;
    }
    const datedTotal = sumWorkHours(datedHours);
    if (validAmount(assignment.actualHours) && assignment.actualHours > datedTotal
      && !sameHours(assignment.actualHours, datedTotal) && !hasFullyDatedImportedActual(assignment)) {
      addIssue("actual", "undated_actual_hours", { taskId: task.id, resourceId: assignment.resourceId, hours: assignment.actualHours - datedTotal });
    }
  }

  const administrative = new Map();
  const administrativeRow = (resourceId) => {
    if (!administrative.has(resourceId)) administrative.set(resourceId, { plannedHours: 0, plannedCost: 0, actualHours: 0, actualCost: 0 });
    return administrative.get(resourceId);
  };
  const fixed = calculatePlanningFixedCosts({ snapshot, startDate: start, endDate: end });
  issues.push(...fixed.issues);
  plannedHours.push(fixed.hours);
  plannedLabor += fixed.laborCost;
  for (const fact of snapshot.administrativeWorkloadFacts || []) {
    const date = dateKey(fact.date);
    if (!date || !validAmount(fact.hours)) { addIssue("actual", "invalid_administrative_fact", { resourceId: fact.resourceId }); continue; }
    if (!inRange(date)) continue;
    const row = administrativeRow(fact.resourceId);
    const rate = getRate(fact.resourceId, date, "actual");
    row.actualHours += fact.hours;
    if (rate !== null) row.actualCost += fact.hours * rate;
  }
  // Administrative reports finalize each resource before the project total.
  for (const row of administrative.values()) {
    plannedHours.push(row.plannedHours);
    plannedLabor += roundMoney(row.plannedCost);
    actualHours.push(row.actualHours);
    actualLabor += roundMoney(row.actualCost);
  }
  const plannedServices = fixed.serviceCost;
  let actualServices = 0;
  for (const service of snapshot.serviceExpenses || []) {
    if (service.kind === "plan") continue;
    const date = dateKey(service.date);
    if (!date || !validAmount(service.amount) || !["plan", "actual"].includes(service.kind)) {
      addIssue(service.kind === "plan" ? "planned" : "actual", "invalid_service_cost", { serviceId: service.id });
      continue;
    }
    if (!inRange(date)) continue;
    actualServices += service.amount;
  }
  const totals = (hours, labor, services) => ({ hours: sumWorkHours(hours), laborCost: roundMoney(labor),
    serviceCost: roundMoney(services), totalCost: roundMoney(roundMoney(labor) + roundMoney(services)) });
  return { version: COST_MODEL_VERSION,
    planned: issues.some((issue) => issue.kind === "planned") ? null : totals(plannedHours, plannedLabor, plannedServices),
    actual: issues.some((issue) => issue.kind === "actual") ? null : totals(actualHours, actualLabor, actualServices), issues };
};

module.exports = { COST_MODEL_VERSION, calculatePeriodCosts, roundMoney };
