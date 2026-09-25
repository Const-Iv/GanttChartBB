"use strict";

const { getHourlyRateDetailsForDate } = require("../periodPlans");
const { normalizeProjectDate } = require("./projectTimeZone");

const createPeriodRateResolver = (snapshot) => {
  const resources = new Map((snapshot.resources || []).map(resource => [resource.id, resource]));
  const rates = new Map();
  for (const entry of snapshot.resourceRates || []) {
    const rows = rates.get(entry.resourceId) || [];
    rows.push(entry);
    rates.set(entry.resourceId, rows);
  }
  const cache = new Map();
  return (resourceId, date) => {
    const key = JSON.stringify([resourceId, date]);
    if (!cache.has(key)) {
      const resource = resources.get(resourceId);
      const day = normalizeProjectDate(date);
      const details = day ? getHourlyRateDetailsForDate({ resources: resource ? [resource] : [],
        resourceRates: rates.get(resourceId) || [] }, resourceId, day) : null;
      cache.set(key, details && details.source !== "missing" && Number.isFinite(details.hourlyRate) && details.hourlyRate >= 0
        ? details.hourlyRate : null);
    }
    return cache.get(key);
  };
};

module.exports = { createPeriodRateResolver };
