import type { CalendarException, Resource, ResourceCalendar } from "@/lib/types";
import type { PeriodPlanningAvailabilityDraft } from "@/lib/period-planning/types";

const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];

const parseDateKey = (value: string): Date => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const cloneException = (exception: CalendarException): CalendarException => ({
  ...exception,
  startDate: new Date(exception.startDate),
  endDate: new Date(exception.endDate),
});

const cloneCalendar = (calendar: ResourceCalendar): ResourceCalendar => ({
  ...calendar,
  workingDays: [...calendar.workingDays],
  exceptions: calendar.exceptions.map(cloneException),
});

const draftToException = (draft: PeriodPlanningAvailabilityDraft): CalendarException => ({
  id: draft.id,
  startDate: parseDateKey(draft.startDate),
  endDate: parseDateKey(draft.endDate),
  type: draft.type,
  description: draft.description,
});

export const applyAvailabilityDraftsToCalendars = ({
  resourceCalendars,
  resources,
  availabilityDrafts,
}: {
  resourceCalendars: ResourceCalendar[];
  resources: Resource[];
  availabilityDrafts: PeriodPlanningAvailabilityDraft[];
}): ResourceCalendar[] => {
  const calendarsByResource = new Map(resourceCalendars.map((calendar) => [calendar.resourceId, cloneCalendar(calendar)]));

  availabilityDrafts.forEach((draft) => {
    const resource = resources.find((item) => item.id === draft.resourceId);
    if (!resource) return;
    const existing = calendarsByResource.get(draft.resourceId);
    const calendar = existing ?? {
      resourceId: draft.resourceId,
      workingDays: DEFAULT_WORKING_DAYS,
      workingHoursPerDay: Math.max(0, resource.maxUnits || 40) / DEFAULT_WORKING_DAYS.length,
      exceptions: [],
    };
    calendarsByResource.set(draft.resourceId, {
      ...calendar,
      exceptions: [
        ...calendar.exceptions.filter((exception) => exception.id !== draft.id),
        draftToException(draft),
      ],
    });
  });

  return [...calendarsByResource.values()];
};
