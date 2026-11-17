"use strict";

const { calculatePeriodCosts, roundMoney } = require("./periodCosts");
const { calculateBudgetReserve } = require("./budgetReserve");
const { applyPlanningDeadlineBuffer, normalizeProjectPlanningPolicy } = require("./projectPlanningPolicy");
const { createPeriodRateResolver } = require("./periodPricing");
const { buildPeriodWorkLedger, sameValue, historicalIssueFingerprint } = require("./periodWorkLedger");
const { sumWorkHours } = require("./taskWorkEstimate");
const { distributePlannedHours } = require("./taskLoadModel");
const { getTaskWorkingDateKeys, getTaskSegmentWorkingDateKeys, getTaskPlannedDailyMap } = require("../periodPlans");
const { resolveAdministrativePlanForDate } = require("./administrativeWorkloadModel");
const { normalizeProjectDate, formatProjectDateKey, addProjectCalendarDays, getProjectCalendarDayDiff, isProjectDateKey } = require("./projectTimeZone");

const FORECAST_MODEL_VERSION = "period-forecast-v4";
const ZERO_ACTUAL_ISSUE = "consumed_work_without_actual_cost";
const zeroActualFingerprint = (task, assignments) => historicalIssueFingerprint(task, assignments, { code: ZERO_ACTUAL_ISSUE });
const groupAssignments = (rows) => {
  const result = new Map();
  for (const row of rows || []) {
    const list = result.get(row.taskId) || [];
    list.push(row);
    result.set(row.taskId, list);
  }
  return result;
};

// Records an explicit owner's zero, without manufacturing dated facts or changing totals.
const confirmCompletedZeroActualHours = ({ snapshot, request, taskIds, confirmedAt }) => {
  if (!Number.isFinite(Date.parse(confirmedAt))) throw new Error("A confirmation timestamp is required.");
  const ids = new Set(taskIds);
  const ledger = buildPeriodWorkLedger({ snapshot, request, getWorkingDateKeys: getTaskWorkingDateKeys,
    getSegmentWorkingDateKeys: getTaskSegmentWorkingDateKeys });
  const entries = new Map(ledger.entries.map(entry => [entry.taskId, entry]));
  const assignments = groupAssignments(snapshot.assignments);
  const tasks = new Map(snapshot.tasksData.map(task => [task.id, task]));
  for (const id of ids) {
    const task = tasks.get(id);
    const entry = entries.get(id);
    if (!task || task.isParent || task.status !== "done" || !entry || entry.actualHours !== 0
      || entry.remainingHours !== 0 || entry.estimateHours <= 0) {
      throw new Error(`Task is not eligible for completed zero actual confirmation: ${id}`);
    }
  }
  return { ...snapshot, tasksData: snapshot.tasksData.map(task => {
    if (!ids.has(task.id)) return task;
    const fingerprint = zeroActualFingerprint(task, assignments.get(task.id) || []);
    const receipts = task.planningHistory?.acceptedIssues || [];
    if (receipts.some(row => row.code === ZERO_ACTUAL_ISSUE && row.fingerprint === fingerprint)) return task;
    return { ...task, planningHistory: { ...task.planningHistory, version: 1,
      acceptedIssues: [...receipts, { code: ZERO_ACTUAL_ISSUE, fingerprint, acceptedAt: confirmedAt }] } };
  }) };
};
const dateKey = value => {
  if (!value) return null;
  if (typeof value === "string" && isProjectDateKey(value)) return value;
  const normalized = normalizeProjectDate(value);
  return normalized ? formatProjectDateKey(normalized) : null;
};

/** Recorded actuals and forecast of the canonical remainder, without rewriting planned cost.
 * Derived profiles and accounting gaps are calculation data only; nothing is persisted. */
const calculatePeriodForecast = ({ source, snapshot = source, request, startDate, endDate, administrativeForecastEndDate = endDate,
  excludeMovableLabor = false }) => {
  const storedCosts = calculatePeriodCosts({ snapshot, startDate, endDate });
  const start = dateKey(startDate);
  const end = dateKey(endDate);
  const issues = [...storedCosts.issues];
  const issue = (code, detail = {}) => issues.push({ ...detail, kind: "forecast", code });
  const finish = (remainingForecast) => ({ version: FORECAST_MODEL_VERSION, planned: storedCosts.planned,
    actual: storedCosts.actual, remainingForecast,
    forecastAtCompletion: remainingForecast && storedCosts.actual && !issues.some(row => row.kind === "forecast")
      ? { hours: sumWorkHours([storedCosts.actual.hours, remainingForecast.hours]),
        laborCost: roundMoney(storedCosts.actual.laborCost + remainingForecast.laborCost),
        serviceCost: roundMoney(storedCosts.actual.serviceCost + remainingForecast.serviceCost),
        ...(remainingForecast.reserveCost !== undefined ? { reserveCost: remainingForecast.reserveCost } : {}),
        totalCost: roundMoney(storedCosts.actual.totalCost + remainingForecast.totalCost) } : null,
    issues });
  if (!start || !end || !isProjectDateKey(request.freezeBoundary) || storedCosts.issues.some(row => row.kind === "all")) {
    issue("unsupported_forecast_range");
    return finish(null);
  }
  const ledger = buildPeriodWorkLedger({ snapshot: source, request, getWorkingDateKeys: getTaskWorkingDateKeys,
    getSegmentWorkingDateKeys: getTaskSegmentWorkingDateKeys });
  if (!ledger.consistent) {
    ledger.issues.filter(row => row.severity !== "warning")
      .forEach(row => issue("inconsistent_work_ledger", { taskId: row.taskId, workIssueCode: row.code }));
    return finish(null);
  }
  const taskById = new Map(snapshot.tasksData.map(task => [task.id, task]));
  const sourceTasks = new Map(source.tasksData.map(task => [task.id, task]));
  const norms = new Map((snapshot.workNorms || []).map(norm => [norm.taskTypeId, norm]));
  const assignments = groupAssignments(snapshot.assignments);
  const remainingTasks = [];
  for (const entry of ledger.entries) {
    const task = taskById.get(entry.taskId);
    if (!task || task.isParent) continue;
    const consumed = Math.max(0, entry.estimateHours - entry.remainingHours);
    if (consumed > 0 && entry.actualHours === 0) {
      const confirmed = task.status === "done" && task.planningHistory?.acceptedIssues?.some(receipt =>
        receipt.code === ZERO_ACTUAL_ISSUE && Number.isFinite(Date.parse(receipt.acceptedAt))
        && receipt.fingerprint === zeroActualFingerprint(task, assignments.get(task.id) || []));
      if (!confirmed) issue(ZERO_ACTUAL_ISSUE, { taskId: task.id });
    }
    const remainingHours = excludeMovableLabor ? entry.protectedRemainingHours || 0 : entry.remainingHours;
    if (remainingHours <= 0) continue;
    const rawDates = Object.entries(entry.rawDailyHours).filter(([, hours]) => hours > 0).map(([date]) => date);
    if (entry.actualHours > 0 && rawDates.length
      && rawDates.every(date => date < request.freezeBoundary)
      && (snapshot === source || sameValue(task, sourceTasks.get(task.id)))) {
      issue("unscheduled_remaining_work", { taskId: task.id, hours: remainingHours });
      continue;
    }
    const profile = snapshot === source || sameValue(task, sourceTasks.get(task.id))
      ? entry.derivedDailyHours : getTaskPlannedDailyMap(task, norms);
    // Dated actuals consume the historical part of a started task. An untouched
    // overdue plan retains its original rates as the published comparison basis.
    let consumedProfile = request.freezeMode === "boundary" ? Math.max(0, sumWorkHours(Object.values(profile)) - entry.remainingHours) : 0;
    const dates = Object.entries(profile).sort(([a], [b]) => a.localeCompare(b)).map(([date, amount]) => {
      const consumed = Math.min(amount, consumedProfile);
      consumedProfile -= consumed;
      return [date, amount - consumed];
    }).filter(([date, amount]) => amount > 0 && (request.freezeMode === "boundary"
      ? !excludeMovableLabor || Object.hasOwn(entry.protectedDailyHours, date)
      : (entry.actualHours === 0 || date >= request.freezeBoundary) && !Object.hasOwn(entry.protectedDailyHours, date)));
    if (!dates.length) { issue("unscheduled_remaining_work", { taskId: task.id, hours: remainingHours }); continue; }
    const allocated = distributePlannedHours(remainingHours, dates.map(([, amount]) => amount));
    remainingTasks.push({ ...task, work: remainingHours, workUnits: undefined,
      plannedDailyHours: Object.fromEntries(dates.map(([date], index) => [date, allocated[index]])) });
  }
  const remainingIds = new Set(remainingTasks.map(task => task.id));
  const remainingLabor = calculatePeriodCosts({ snapshot: { ...snapshot, tasksData: remainingTasks,
    assignments: snapshot.assignments.filter(assignment => remainingIds.has(assignment.taskId)),
    administrativeWorkloadNorms: [], administrativeWorkloadFacts: [], serviceExpenses: [],
  }, startDate: start, endDate: end });
  remainingLabor.issues.filter(row => row.kind !== "actual").forEach(row => issue(row.code, row));
  let incompleteRemainder = remainingLabor.planned === null || issues.some(row => row.code === "unscheduled_remaining_work");

  const resolveRate = createPeriodRateResolver(snapshot);
  const adminActual = new Map();
  for (const fact of snapshot.administrativeWorkloadFacts || []) {
    const date = dateKey(fact.date);
    if (!date || !Number.isFinite(fact.hours) || fact.hours < 0 || !["daily", "weekly", "other"].includes(fact.category)) {
      issue("invalid_administrative_forecast_fact", { resourceId: fact.resourceId });
      incompleteRemainder = true;
      continue;
    }
    const key = JSON.stringify([fact.resourceId, date, fact.category]);
    adminActual.set(key, (adminActual.get(key) || 0) + fact.hours);
  }
  const adminRows = new Map();
  const context = { resources: snapshot.resources, resourceLoads: snapshot.resourceLoads || [],
    resourceCalendars: snapshot.resourceCalendars || [], administrativeWorkloadNorms: snapshot.administrativeWorkloadNorms || [] };
  if (context.administrativeWorkloadNorms.length > 0) {
    const forecastStart = start > request.freezeBoundary ? start : request.freezeBoundary;
    const administrativeEnd = dateKey(administrativeForecastEndDate);
    if (!administrativeEnd) { issue("unknown_administrative_forecast_end"); incompleteRemainder = true; }
    for (let day = normalizeProjectDate(forecastStart); administrativeEnd && formatProjectDateKey(day) <= (administrativeEnd < end ? administrativeEnd : end); day = addProjectCalendarDays(day, 1)) {
      const date = formatProjectDateKey(day);
      for (const resource of snapshot.resources) {
        const planned = resolveAdministrativePlanForDate(resource.id, day, context);
        const amount = sumWorkHours(["daily", "weekly", "other"].map(category =>
          Math.max(0, planned[category] - (adminActual.get(JSON.stringify([resource.id, date, category])) || 0))));
        if (amount <= 0) continue;
        const rate = resolveRate(resource.id, date);
        if (rate === null) { issue("unknown_remaining_rate", { resourceId: resource.id, date }); incompleteRemainder = true; continue; }
        const row = adminRows.get(resource.id) || { hours: 0, cost: 0 };
        row.hours += amount;
        row.cost += amount * rate;
        adminRows.set(resource.id, row);
      }
    }
  }
  const actualServices = new Map();
  for (const service of snapshot.serviceExpenses || []) {
    if (service.kind !== "actual") continue;
    const key = JSON.stringify([dateKey(service.date), service.name]);
    const rows = actualServices.get(key) || [];
    rows.push(service);
    actualServices.set(key, rows);
  }
  let remainingServices = 0;
  for (const service of snapshot.serviceExpenses || []) {
    if (service.kind !== "plan") continue;
    const date = dateKey(service.date);
    if (!date || !Number.isFinite(service.amount) || service.amount < 0) {
      issue("invalid_remaining_service", { serviceId: service.id }); incompleteRemainder = true; continue;
    }
    if (date < start || date > end || service.amount === 0) continue;
    const actual = actualServices.get(JSON.stringify([date, service.name])) || [];
    if (date < request.freezeBoundary) {
      if (!actual.length) issue("unresolved_past_service_plan", { serviceId: service.id, date });
      continue;
    }
    if (actual.length) {
      issue("ambiguous_service_actual_overlap", { serviceId: service.id, date, actualServiceIds: actual.map(row => row.id) });
      incompleteRemainder = true;
      continue;
    }
    remainingServices += service.amount;
  }
  if (incompleteRemainder) return finish(null);
  const remainingHours = [remainingLabor.planned.hours];
  let remainingLaborCost = remainingLabor.planned.laborCost;
  for (const row of adminRows.values()) {
    remainingHours.push(row.hours);
    remainingLaborCost += roundMoney(row.cost);
  }
  const remaining = { hours: sumWorkHours(remainingHours), laborCost: roundMoney(remainingLaborCost),
    serviceCost: roundMoney(remainingServices), totalCost: roundMoney(remainingLaborCost + roundMoney(remainingServices)) };
  const reservePercent = normalizeProjectPlanningPolicy(snapshot.planningPolicy).budgetReservePercent || 0;
  if (reservePercent > 0) {
    const administration = roundMoney([...adminRows.values()].reduce((sum, row) => sum + roundMoney(row.cost), 0));
    const budget = calculateBudgetReserve(remaining.totalCost, reservePercent, administration);
    if (!budget) { issue("invalid_budget_reserve"); return finish(null); }
    remaining.reserveBaseCost = roundMoney(remaining.totalCost - administration);
    remaining.reserveCost = budget.reserve;
    remaining.totalCost = budget.total;
  }
  return finish(remaining);
};

const calculateProjectForecast = ({ source, snapshot = source, request }) => {
  const workDates = snapshot.tasksData.filter(task => !task.isParent).flatMap(getTaskWorkingDateKeys).sort();
  const baseDeadline = workDates.at(-1) || null;
  const projectStarts = snapshot.tasksData.filter(task => !task.isParent).map(task => dateKey(task.startDate)).filter(Boolean).sort();
  const deadline = baseDeadline ? formatProjectDateKey(applyPlanningDeadlineBuffer(baseDeadline,
    getProjectCalendarDayDiff(projectStarts[0] || baseDeadline, baseDeadline) + 1, snapshot.planningPolicy)) : null;
  const projectStart = dateKey(snapshot.projectStartDate);
  const recordedDates = [projectStart, deadline, ...workDates,
    ...snapshot.assignments.flatMap(assignment => Object.keys(assignment.actualDaily || {})),
    ...(snapshot.administrativeWorkloadFacts || []).map(fact => dateKey(fact.date)),
    ...(snapshot.serviceExpenses || []).map(service => dateKey(service.date)),
  ].filter(value => value && isProjectDateKey(value)).sort();
  const startDate = recordedDates[0] || request.range.startDate;
  const endDate = recordedDates.at(-1) || request.range.endDate;
  const result = calculatePeriodForecast({ source, snapshot, request, startDate, endDate, administrativeForecastEndDate: deadline });
  // Preserve the existing project planned-cost horizon while including all recorded
  // project expenses in actual + remainder. A later invoice must not extend admin work.
  const planned = deadline && projectStart ? calculatePeriodCosts({ snapshot, startDate: projectStart, endDate: deadline }).planned : null;
  return { ...result, planned, deadline,
    ranges: { planned: { startDate: projectStart, endDate: deadline },
      actualAndRemaining: { startDate, endDate }, administrativeForecastEndDate: deadline } };
};

module.exports = { FORECAST_MODEL_VERSION, calculatePeriodForecast, calculateProjectForecast, confirmCompletedZeroActualHours };
