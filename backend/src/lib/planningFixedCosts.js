"use strict";

const { resolveAdministrativePlanForDate } = require("./administrativeWorkloadModel");
const { createPeriodRateResolver } = require("./periodPricing");
const { sumWorkHours } = require("./taskWorkEstimate");
const { normalizeProjectDate, formatProjectDateKey, addProjectCalendarDays, getProjectCalendarDayDiff, isProjectDateKey } = require("./projectTimeZone");

const roundMoney = (value) => Math.round((value + Number.EPSILON * Math.max(1, Math.abs(value)) * 4) * 100) / 100;
const dateKey = value => typeof value === "string" && isProjectDateKey(value) ? value
  : value == null || value === "" ? null : normalizeProjectDate(value) ? formatProjectDateKey(normalizeProjectDate(value)) : null;

// One fixed-cost rule for project reports and scenario budget reservations.
const calculatePlanningFixedCosts = ({ snapshot, startDate, endDate }) => {
  const start = dateKey(startDate);
  const end = dateKey(endDate);
  const issues = [];
  if (!start || !end || start > end || getProjectCalendarDayDiff(start, end) > 10000) {
    return { hours: 0, laborCost: 0, serviceCost: 0, totalCost: null,
      issues: [{ kind: "planned", code: "unsupported_cost_range" }] };
  }
  const resolveRate = createPeriodRateResolver(snapshot);
  const context = { resources: snapshot.resources || [], resourceLoads: snapshot.resourceLoads || [],
    resourceCalendars: snapshot.resourceCalendars || [], administrativeWorkloadNorms: snapshot.administrativeWorkloadNorms || [] };
  const administrative = new Map();
  if (context.administrativeWorkloadNorms.length) {
    for (let cursor = normalizeProjectDate(start); formatProjectDateKey(cursor) <= end; cursor = addProjectCalendarDays(cursor, 1)) {
      const date = formatProjectDateKey(cursor);
      for (const resource of context.resources) {
        const plan = resolveAdministrativePlanForDate(resource.id, cursor, context);
        const hours = plan.daily + plan.weekly + plan.other;
        if (hours <= 0) continue;
        const row = administrative.get(resource.id) || { hours: 0, cost: 0 };
        row.hours += hours;
        const rate = resolveRate(resource.id, date);
        if (rate === null) issues.push({ kind: "planned", code: "unknown_rate", resourceId: resource.id, date });
        else row.cost += hours * rate;
        administrative.set(resource.id, row);
      }
    }
  }
  let serviceCost = 0;
  for (const service of snapshot.serviceExpenses || []) {
    if (service.kind !== "plan") continue;
    const date = dateKey(service.date);
    if (!date || typeof service.amount !== "number" || !Number.isFinite(service.amount) || service.amount < 0) {
      issues.push({ kind: "planned", code: "invalid_service_cost", serviceId: service.id });
    } else if (date >= start && date <= end) serviceCost += service.amount;
  }
  const rows = [...administrative.values()];
  const laborCost = roundMoney(rows.reduce((sum, row) => sum + roundMoney(row.cost), 0));
  serviceCost = roundMoney(serviceCost);
  return { hours: sumWorkHours(rows.map(row => row.hours)), laborCost, serviceCost,
    administrativeLaborCosts: Object.fromEntries([...administrative].map(([id, row]) => [id, roundMoney(row.cost)])),
    totalCost: issues.length ? null : roundMoney(laborCost + serviceCost), issues };
};

module.exports = { calculatePlanningFixedCosts, roundMoney };
