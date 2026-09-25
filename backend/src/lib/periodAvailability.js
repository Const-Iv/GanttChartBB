"use strict";

const { parseProjectDateKey } = require("./projectTimeZone");
const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];

const applyAvailabilityDraftsToCalendars = ({ resourceCalendars, resources, availabilityDrafts }) => {
  const resourceById = new Map(resources.map((resource) => [resource.id, resource]));
  const calendars = new Map(resourceCalendars.map((calendar) => [calendar.resourceId, {
    ...calendar, workingDays: [...calendar.workingDays], exceptions: calendar.exceptions.map((exception) => ({
      ...exception, startDate: new Date(exception.startDate), endDate: new Date(exception.endDate),
    })),
  }]));
  for (const draft of availabilityDrafts) {
    const resource = resourceById.get(draft.resourceId);
    if (!resource) continue;
    const calendar = calendars.get(draft.resourceId) ?? {
      resourceId: draft.resourceId, workingDays: [...DEFAULT_WORKING_DAYS],
      workingHoursPerDay: Math.max(0, resource.maxUnits || 40) / DEFAULT_WORKING_DAYS.length, exceptions: [],
    };
    calendars.set(draft.resourceId, { ...calendar,
      exceptions: [...calendar.exceptions.filter((exception) => exception.id !== draft.id), {
        id: draft.id, startDate: parseProjectDateKey(draft.startDate), endDate: parseProjectDateKey(draft.endDate),
        type: draft.type, description: draft.description,
      }],
    });
  }
  return [...calendars.values()];
};

module.exports = { applyAvailabilityDraftsToCalendars };
