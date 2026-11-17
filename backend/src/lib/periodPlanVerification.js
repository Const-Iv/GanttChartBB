"use strict";

const { validatePeriodSchedule, PERIOD_VALIDATOR_VERSION } = require("./periodPlanValidation");
const { applyAvailabilityDraftsToCalendars } = require("./periodAvailability");
const { createResourceDailyCapacityResolver } = require("./resourceCapacity");
const { roundMoney } = require("./periodCosts");
const { calculatePeriodForecast } = require("./periodForecast");
const { getTaskWorkingDateKeys, getTaskSegmentWorkingDateKeys, getHourlyRateDetailsForDate } = require("../periodPlans");
const { normalizeProjectDate, isProjectDateKey, formatProjectDateKey } = require("./projectTimeZone");

const calculateBudgetRows = ({ source, snapshot, request, excludeMovableLabor = false }) => request.budgetRows.map((row) => {
  const costs = calculatePeriodForecast({ source: source || snapshot, snapshot, request,
    startDate: row.startDate, endDate: row.endDate, excludeMovableLabor });
  const total = costs.forecastAtCompletion;
  return { id: row.id, label: row.label, startDate: row.startDate, endDate: row.endDate, budgetLimit: row.budget,
    costBasis: "forecastAtCompletion", plannedCost: costs.planned?.totalCost ?? null,
    actualCost: costs.actual?.totalCost ?? null, remainingForecastCost: costs.remainingForecast?.totalCost ?? null,
    ...(costs.remainingForecast?.reserveBaseCost !== undefined ? { reserveBaseCost: costs.remainingForecast.reserveBaseCost } : {}),
    laborCost: total?.laborCost ?? null, serviceCost: total?.serviceCost ?? null,
    totalCost: total?.totalCost ?? null,
    remainingBudget: total ? roundMoney(row.budget - total.totalCost) : null,
    issues: costs.issues.filter((issue) => issue.kind !== "planned") };
});
const buildPeriodBudgetDiagnostics = (input) => calculateBudgetRows(input);
const buildPeriodFixedBudgetDiagnostics = (input) => {
  const source = input.source || input.snapshot;
  const snapshot = { ...input.snapshot, resourceCalendars: applyAvailabilityDraftsToCalendars({
    resources: source.resources, resourceCalendars: source.resourceCalendars || [], availabilityDrafts: input.request.availabilityDrafts || [],
  }) };
  return calculateBudgetRows({ ...input, source, snapshot, excludeMovableLabor: true });
};

// The same entry point runs on serialized server input and on browser snapshots.
// It derives its own costs/capacity and accepts no client-provided validation flags.
const verifyPeriodPlan = (input) => {
  const { source, candidate, request } = input;
  const violations = [];
  const fail = (code, detail = {}) => violations.push({ code, taskId: null, ...detail });
  const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  if (!object(request) || !object(request.range) || !["status", "boundary"].includes(request.freezeMode)
    || !Array.isArray(request.budgetRows) || !Array.isArray(request.availabilityDrafts)) fail("unsupported_request");
  for (const snapshot of [source, candidate]) {
    if (!object(snapshot) || ["tasksData", "assignments", "resources", "resourceCalendars"].some((field) =>
      !Array.isArray(snapshot[field]) || snapshot[field].some((entry) => !object(entry)))) {
      fail("unsupported_snapshot");
      continue;
    }
    for (const task of snapshot.tasksData) {
      if (!Array.isArray(task.dependencies) || task.dependencies.some((entry) => !object(entry))) fail("unsupported_dependencies", { taskId: task.id });
      for (const field of ["manualWorkingDates", "breakDates", "segments"]) {
        if (task[field] != null && !Array.isArray(task[field])) fail("unsupported_task_calendar", { taskId: task.id });
      }
      for (const field of ["manualWorkingDates", "breakDates"]) {
        if (Array.isArray(task[field]) && task[field].some((date) => !isProjectDateKey(date))) fail("invalid_task_date", { taskId: task.id });
      }
    }
    for (const field of ["resourceRates", "resourceLoads", "administrativeWorkloadNorms"]) {
      const entries = snapshot[field] ?? [];
      const effectiveDays = new Set();
      if (!Array.isArray(entries)) { fail("unsupported_effective_resource_entries", { field }); continue; }
      for (const entry of entries) {
        const day = object(entry) && normalizeProjectDate(entry.effectiveDate);
        if (!day || typeof entry.resourceId !== "string") { fail("invalid_effective_resource_date", { field }); continue; }
        const date = formatProjectDateKey(day);
        const key = JSON.stringify([entry.resourceId, date]);
        if (effectiveDays.has(key)) fail("duplicate_effective_resource_day", { resourceId: entry.resourceId, date, field });
        effectiveDays.add(key);
      }
    }
    const calendarIds = new Set();
    for (const calendar of snapshot.resourceCalendars) {
      if (calendarIds.has(calendar.resourceId)) fail("duplicate_resource_calendar", { resourceId: calendar.resourceId });
      calendarIds.add(calendar.resourceId);
      if (!Array.isArray(calendar.workingDays) || calendar.workingDays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
        || new Set(calendar.workingDays).size !== calendar.workingDays.length || !Array.isArray(calendar.exceptions)
        || calendar.exceptions.some((entry) => !object(entry))) fail("unsupported_resource_calendar", { resourceId: calendar.resourceId });
      else for (const exception of calendar.exceptions) {
        const start = exception.startDate && normalizeProjectDate(exception.startDate);
        const end = exception.endDate && normalizeProjectDate(exception.endDate);
        if (!start || !end || formatProjectDateKey(start) > formatProjectDateKey(end)
          || !["vacation", "sick", "dayoff"].includes(exception.type)) fail("unsupported_calendar_exception", { resourceId: calendar.resourceId });
      }
    }
  }
  if (violations.length === 0) {
    for (const field of ["budgetRows", "availabilityDrafts"]) {
      const ids = new Set();
      for (const row of request[field]) {
        if (!object(row) || typeof row.id !== "string" || !row.id || ids.has(row.id)) fail("invalid_request_identity", { field });
        else ids.add(row.id);
      }
    }
  }
  if (violations.length > 0) return { version: PERIOD_VALIDATOR_VERSION, valid: false, violations };
  const resourceCalendars = applyAvailabilityDraftsToCalendars({ resourceCalendars: source.resourceCalendars || [],
    resources: source.resources, availabilityDrafts: request.availabilityDrafts || [] });
  const getCapacity = createResourceDailyCapacityResolver({ ...source, resourceCalendars });
  const resources = new Map(source.resources.map((resource) => [resource.id, resource]));
  const rates = new Map();
  for (const rate of source.resourceRates || []) {
    const entries = rates.get(rate.resourceId) || [];
    entries.push(rate);
    rates.set(rate.resourceId, entries);
  }
  const rateCache = new Map();
  const getHourlyRate = (resourceId, date) => {
    const key = JSON.stringify([resourceId, date]);
    if (!rateCache.has(key)) {
      const resource = resources.get(resourceId);
      const details = getHourlyRateDetailsForDate({ resources: resource ? [resource] : [],
        resourceRates: rates.get(resourceId) || [] }, resourceId, normalizeProjectDate(date));
      rateCache.set(key, details.source === "missing" ? null : details.hourlyRate);
    }
    return rateCache.get(key);
  };
  return validatePeriodSchedule({ ...input, getCapacity, getHourlyRate,
    getWorkingDateKeys: getTaskWorkingDateKeys, getSegmentWorkingDateKeys: getTaskSegmentWorkingDateKeys,
    budgetDiagnostics: buildPeriodBudgetDiagnostics({ source,
      snapshot: input.baseline ? { ...candidate, resourceCalendars } : candidate, request }) });
};

module.exports = { verifyPeriodPlan, buildPeriodBudgetDiagnostics, buildPeriodFixedBudgetDiagnostics };
