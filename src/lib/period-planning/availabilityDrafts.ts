import type { Resource, ResourceCalendar } from "@/lib/types";
import type { PeriodPlanningAvailabilityDraft } from "@/lib/period-planning/types";
import sharedAvailability from "../../../backend/src/lib/periodAvailability";

type AvailabilityInput = {
  resourceCalendars: ResourceCalendar[];
  resources: Resource[];
  availabilityDrafts: PeriodPlanningAvailabilityDraft[];
};
const availability = sharedAvailability as unknown as {
  applyAvailabilityDraftsToCalendars: (input: AvailabilityInput) => ResourceCalendar[];
};

export const applyAvailabilityDraftsToCalendars = ({
  resourceCalendars,
  resources,
  availabilityDrafts,
}: {
  resourceCalendars: ResourceCalendar[];
  resources: Resource[];
  availabilityDrafts: PeriodPlanningAvailabilityDraft[];
}): ResourceCalendar[] => {
  return availability.applyAvailabilityDraftsToCalendars({ resourceCalendars, resources, availabilityDrafts });
};
