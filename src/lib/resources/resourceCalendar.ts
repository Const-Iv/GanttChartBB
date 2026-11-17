import { createEffectiveEntryResolver, findEffectiveEntry } from "@/lib/dateUtils";
import { resolveAdministrativeHoursForDate } from "@/lib/administrativeWorkload";
import {
  getProjectCalendarDayOfWeek,
  normalizeProjectDate,
} from "@/lib/schedule/projectTimeZone";
import type {
  AdministrativeWorkloadNorm,
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
} from "@/lib/types";

const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];

type ResourceCalendarContext = {
  resourceCalendars: ResourceCalendar[];
  resources: Pick<Resource, "id" | "maxUnits">[];
  resourceLoads: ResourceLoadEntry[];
  administrativeWorkloadNorms?: AdministrativeWorkloadNorm[];
  defaultHoursPerDay?: number;
};

const normalizeDay = (value: Date) =>
  normalizeProjectDate(value);

const isDateInsideException = (date: Date, exception: ResourceCalendar["exceptions"][number]) => {
  const target = normalizeDay(date)?.getTime() ?? Number.NaN;
  const start = normalizeDay(new Date(exception.startDate))?.getTime() ?? Number.NaN;
  const end = normalizeDay(new Date(exception.endDate))?.getTime() ?? Number.NaN;
  return Number.isFinite(start) && Number.isFinite(end) && target >= start && target <= end;
};

export const resolveResourceCalendarForDate = (
  resourceId: string,
  date: Date,
  context: ResourceCalendarContext,
): ResourceCalendar => {
  const { defaultHoursPerDay = 8, resourceCalendars, resourceLoads, resources } = context;
  const existing = resourceCalendars.find((calendar) => calendar.resourceId === resourceId);
  const resource = resources.find((item) => item.id === resourceId);
  const workingDays = existing?.workingDays || DEFAULT_WORKING_DAYS;
  let weeklyHours = resource?.maxUnits ?? defaultHoursPerDay * workingDays.length;
  const loadsForResource = resourceLoads.filter((entry) => entry.resourceId === resourceId);
  const matchedLoad = findEffectiveEntry(loadsForResource, date, (entry) => entry.effectiveDate);

  if (matchedLoad && typeof matchedLoad.maxUnits === "number") {
    weeklyHours = matchedLoad.maxUnits;
  }

  const baseDailyHours = workingDays.length > 0 ? weeklyHours / workingDays.length : 0;
  const administrativeHours = resolveAdministrativeHoursForDate(resourceId, date, {
    resources,
    resourceLoads,
    resourceCalendars,
    administrativeWorkloadNorms: context.administrativeWorkloadNorms ?? [],
  });
  return {
    resourceId,
    workingDays,
    workingHoursPerDay: Math.max(0, baseDailyHours - administrativeHours),
    exceptions: existing?.exceptions || [],
  };
};

// The resolver belongs to one immutable calculation snapshot, never to a global cache.
export const createResourceCalendarResolver = (context: ResourceCalendarContext) => {
  const groupByResource = <T extends { resourceId: string }>(entries: T[]) => {
    const grouped = new Map<string, T[]>();
    for (const entry of entries) {
      const list = grouped.get(entry.resourceId) ?? [];
      list.push(entry);
      grouped.set(entry.resourceId, list);
    }
    return grouped;
  };
  const loads = groupByResource(context.resourceLoads);
  const norms = groupByResource(context.administrativeWorkloadNorms ?? []);
  const resolvers = new Map<string, ReturnType<typeof createEffectiveEntryResolver<ResourceLoadEntry>>>();
  const calendars = new Map<string, Map<number, ResourceCalendar>>();
  const copyCalendar = (calendar: ResourceCalendar): ResourceCalendar => ({
    ...calendar,
    workingDays: [...calendar.workingDays],
    exceptions: calendar.exceptions.map(exception => ({
      ...exception, startDate: new Date(exception.startDate), endDate: new Date(exception.endDate),
    })),
  });
  return (resourceId: string, date: Date = new Date()): ResourceCalendar => {
    const day = normalizeProjectDate(date)?.getTime();
    if (day === undefined) return resolveResourceCalendarForDate(resourceId, date, context);
    let cache = calendars.get(resourceId);
    const cached = cache?.get(day);
    if (cached) return copyCalendar(cached);
    let resolveLoad = resolvers.get(resourceId);
    if (!resolveLoad) {
      resolveLoad = createEffectiveEntryResolver(loads.get(resourceId) ?? [], entry => entry.effectiveDate);
      resolvers.set(resourceId, resolveLoad);
    }
    const load = resolveLoad(date);
    const resource = context.resources.find(item => item.id === resourceId);
    const calendar = context.resourceCalendars.find(item => item.resourceId === resourceId);
    const result = resolveResourceCalendarForDate(resourceId, date, {
      ...context,
      resources: resource ? [resource] : [],
      resourceCalendars: calendar ? [calendar] : [],
      resourceLoads: load ? [load] : [],
      administrativeWorkloadNorms: norms.get(resourceId) ?? [],
    });
    cache ??= new Map();
    cache.set(day, result);
    calendars.set(resourceId, cache);
    return copyCalendar(result);
  };
};

export const createResourceDailyCapacityResolver = (context: ResourceCalendarContext) => {
  const { defaultHoursPerDay = 8 } = context;
  const resourceById = new Map(context.resources.map((resource) => [resource.id, resource]));
  const calendarByResourceId = new Map(
    context.resourceCalendars.map((calendar) => [calendar.resourceId, calendar])
  );
  const loadsByResourceId = new Map<string, ResourceLoadEntry[]>();
  context.resourceLoads.forEach((entry) => {
    const entries = loadsByResourceId.get(entry.resourceId) ?? [];
    entries.push(entry);
    loadsByResourceId.set(entry.resourceId, entries);
  });

  return (resourceId: string, date: Date): number => {
    const calendar = calendarByResourceId.get(resourceId);
    const workingDays = calendar?.workingDays ?? DEFAULT_WORKING_DAYS;
    const dayOfWeek = getProjectCalendarDayOfWeek(date);
    if (dayOfWeek === null || !workingDays.includes(dayOfWeek)) return 0;
    if ((calendar?.exceptions ?? []).some((exception) => isDateInsideException(date, exception))) return 0;

    const resource = resourceById.get(resourceId);
    const matchedLoad = findEffectiveEntry(
      loadsByResourceId.get(resourceId) ?? [],
      date,
      (entry) => entry.effectiveDate
    );
    const weeklyHours =
      typeof matchedLoad?.maxUnits === "number"
        ? matchedLoad.maxUnits
        : resource?.maxUnits ?? defaultHoursPerDay * workingDays.length;
    const baseDailyHours = workingDays.length > 0 ? weeklyHours / workingDays.length : 0;
    const administrativeHours = resolveAdministrativeHoursForDate(resourceId, date, {
      resources: context.resources,
      resourceLoads: context.resourceLoads,
      resourceCalendars: context.resourceCalendars,
      administrativeWorkloadNorms: context.administrativeWorkloadNorms ?? [],
    });
    return Math.max(0, baseDailyHours - administrativeHours);
  };
};

export const resolveResourceDailyCapacity = (
  resourceId: string,
  date: Date,
  context: ResourceCalendarContext,
) => createResourceDailyCapacityResolver(context)(resourceId, date);
