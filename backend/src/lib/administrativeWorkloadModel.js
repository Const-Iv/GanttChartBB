"use strict";

const { normalizeProjectDate } = require("./projectTimeZone");
const { getReportingDayOfWeek } = require("./reportingCalendar");
const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];
const roundHours = (value) => Math.round((value + Number.EPSILON) * 10000) / 10000;
const nonNegative = (value) => Number.isFinite(value) ? Math.max(0, Number(value)) : 0;

const findEffectiveEntry = (entries, date) => {
  const target = normalizeProjectDate(date);
  if (!target) return null;
  let matched = null;
  let matchedDay = -Infinity;
  let matchedInstant = -Infinity;
  for (const entry of entries) {
    const day = normalizeProjectDate(entry.effectiveDate)?.getTime();
    const instant = new Date(entry.effectiveDate).getTime();
    if (day <= target.getTime() && (day > matchedDay || (day === matchedDay && instant >= matchedInstant))) {
      matched = entry;
      matchedDay = day;
      matchedInstant = instant;
    }
  }
  return matched;
};

const resolveAdministrativeWorkloadNorm = (norms, resourceId, date) =>
  findEffectiveEntry(norms.filter((norm) => norm.resourceId === resourceId), date);

const resolveEffectiveWeeklyCapacity = ({ resource, resourceLoads, date, defaultWeeklyHours = 40 }) => {
  const load = findEffectiveEntry(resourceLoads.filter((entry) => entry.resourceId === resource?.id), date);
  return nonNegative(load?.maxUnits ?? resource?.maxUnits ?? defaultWeeklyHours);
};

const normalizeAdministrativeWeeklyHours = (norm, weeklyCapacity, workingDayCount = DEFAULT_WORKING_DAYS.length) => {
  const empty = { daily: 0, weekly: 0, other: 0 };
  if (!norm) return empty;
  if (norm.mode === "percent") return { ...empty, other: roundHours(weeklyCapacity * Math.min(100, nonNegative(norm.capacityPercent)) / 100) };
  if (norm.mode === "hours") return { ...empty, other: roundHours(nonNegative(norm.fixedWeeklyHours)) };
  return {
    daily: roundHours(nonNegative(norm.dailyHoursPerWorkingDay) * Math.max(0, workingDayCount)),
    weekly: roundHours(nonNegative(norm.weeklyCategoryHours)),
    other: roundHours(nonNegative(norm.otherWeeklyHours)),
  };
};

const resolveAdministrativePlanForDate = (resourceId, date, context) => {
  const calendar = context.resourceCalendars.find((item) => item.resourceId === resourceId);
  const workingDays = calendar?.workingDays ?? DEFAULT_WORKING_DAYS;
  const dayOfWeek = getReportingDayOfWeek(date);
  const target = normalizeProjectDate(date)?.getTime();
  const absent = (calendar?.exceptions ?? []).some((exception) => {
    const start = normalizeProjectDate(exception.startDate)?.getTime();
    const end = normalizeProjectDate(exception.endDate)?.getTime();
    return Number.isFinite(start) && Number.isFinite(end) && target >= start && target <= end;
  });
  if (dayOfWeek === null || !workingDays.includes(dayOfWeek) || absent) return { daily: 0, weekly: 0, other: 0 };
  const resource = context.resources.find((item) => item.id === resourceId);
  const weeklyCapacity = resolveEffectiveWeeklyCapacity({ resource, resourceLoads: context.resourceLoads, date });
  const norm = resolveAdministrativeWorkloadNorm(context.administrativeWorkloadNorms, resourceId, date);
  const weekly = normalizeAdministrativeWeeklyHours(norm, weeklyCapacity, workingDays.length);
  const divisor = Math.max(1, workingDays.length);
  return { daily: roundHours(weekly.daily / divisor), weekly: roundHours(weekly.weekly / divisor), other: roundHours(weekly.other / divisor) };
};

const resolveAdministrativeHoursForDate = (resourceId, date, context) => {
  const plan = resolveAdministrativePlanForDate(resourceId, date, context);
  return roundHours(plan.daily + plan.weekly + plan.other);
};

module.exports = { resolveAdministrativeWorkloadNorm, resolveEffectiveWeeklyCapacity,
  normalizeAdministrativeWeeklyHours, resolveAdministrativePlanForDate, resolveAdministrativeHoursForDate };
