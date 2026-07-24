const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];

const toDateKey = (value) => {
  if (!value) return null;
  if (typeof value === "string") {
    const match = value.match(/^(\d{4}-\d{2}-\d{2})/u);
    return match ? match[1] : null;
  }
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  }
  return null;
};

const findEffectiveEntry = (entries, dateKey) => {
  let matched = null;
  for (const entry of entries) {
    const effectiveKey = toDateKey(entry.effectiveDate);
    if (effectiveKey && effectiveKey <= dateKey && (!matched || effectiveKey > toDateKey(matched.effectiveDate))) {
      matched = entry;
    }
  }
  return matched;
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
  defaultHoursPerDay = 8,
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

  return (resourceId, dateKey) => {
    const resource = resourceById.get(resourceId);
    if (!resource || !/^\d{4}-\d{2}-\d{2}$/u.test(dateKey)) return 0;
    const calendar = calendarByResourceId.get(resourceId);
    const workingDays = calendar?.workingDays ?? DEFAULT_WORKING_DAYS;
    const date = new Date(`${dateKey}T00:00:00`);
    if (!workingDays.includes(date.getDay())) return 0;
    if ((calendar?.exceptions || []).some((exception) => isDateInsideException(dateKey, exception))) return 0;

    const matchedLoad = findEffectiveEntry(loadsByResourceId.get(resourceId) || [], dateKey);
    const weeklyHours = typeof matchedLoad?.maxUnits === "number"
      ? matchedLoad.maxUnits
      : resource.maxUnits ?? defaultHoursPerDay * workingDays.length;
    return workingDays.length > 0 ? weeklyHours / workingDays.length : 0;
  };
};

module.exports = { createResourceDailyCapacityResolver };
