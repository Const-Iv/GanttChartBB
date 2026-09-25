const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];
const { formatProjectDateKey, normalizeProjectDate, parseProjectDateKey } = require("./projectTimeZone");
const { resolveAdministrativeHoursForDate, resolveEffectiveWeeklyCapacity } = require("./administrativeWorkloadModel");

const toDateKey = (value) => {
  if (!value) return null;
  const date = normalizeProjectDate(value);
  return date ? formatProjectDateKey(date) : null;
};

const isDateInsideException = (dateKey, exception) => {
  const startKey = toDateKey(exception.startDate ?? exception.date);
  const endKey = toDateKey(exception.endDate ?? exception.date);
  return Boolean(startKey && endKey && dateKey >= startKey && dateKey <= endKey);
};

const createResourceDailyCapacityResolver = ({
  resources,
  resourceLoads,
  resourceCalendars,
  administrativeWorkloadNorms = [],
  defaultHoursPerDay = 8,
  ignoreAvailability = false,
}) => {
  const resourceById = new Map((resources || []).map((resource) => [resource.id, resource]));
  const calendarByResourceId = new Map(
    (resourceCalendars || []).map((calendar) => [calendar.resourceId, calendar])
  );
  const loadsByResourceId = new Map();
  (resourceLoads || []).forEach((entry) => {
    const entries = loadsByResourceId.get(entry.resourceId) || [];
    entries.push(entry);
    loadsByResourceId.set(entry.resourceId, entries);
  });

  return (resourceId, dateKey, allowNonWorkingDay = false) => {
    const resource = resourceById.get(resourceId);
    if (!resource || !/^\d{4}-\d{2}-\d{2}$/u.test(dateKey)) return 0;
    const calendar = calendarByResourceId.get(resourceId);
    const workingDays = calendar?.workingDays ?? DEFAULT_WORKING_DAYS;
    const date = parseProjectDateKey(dateKey);
    if (!date) return 0;
    if (!ignoreAvailability && !allowNonWorkingDay && !workingDays.includes(date.getUTCDay())) return 0;
    if (!ignoreAvailability && (calendar?.exceptions || []).some((exception) => isDateInsideException(dateKey, exception))) return 0;

    const weeklyHours = resolveEffectiveWeeklyCapacity({ resource,
      resourceLoads: loadsByResourceId.get(resourceId) || [], date,
      defaultWeeklyHours: defaultHoursPerDay * workingDays.length });
    const administrativeHours = administrativeWorkloadNorms.length > 0 ? resolveAdministrativeHoursForDate(resourceId, date, {
      resources: resources || [], resourceLoads: resourceLoads || [], resourceCalendars: resourceCalendars || [], administrativeWorkloadNorms,
    }) : 0;
    return workingDays.length > 0 ? Math.max(0, weeklyHours / workingDays.length - administrativeHours) : 0;
  };
};

module.exports = { createResourceDailyCapacityResolver };
