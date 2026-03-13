import { findEffectiveEntry } from "@/lib/dateUtils";
import type { Resource, ResourceCalendar, ResourceLoadEntry } from "@/lib/types";

const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];

type ResourceCalendarContext = {
  resourceCalendars: ResourceCalendar[];
  resources: Pick<Resource, "id" | "maxUnits">[];
  resourceLoads: ResourceLoadEntry[];
  defaultHoursPerDay?: number;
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

  return {
    resourceId,
    workingDays,
    workingHoursPerDay: workingDays.length > 0 ? weeklyHours / workingDays.length : 0,
    exceptions: existing?.exceptions || [],
  };
};
