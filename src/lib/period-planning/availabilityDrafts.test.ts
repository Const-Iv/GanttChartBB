import { describe, expect, it } from "vitest";

import { applyAvailabilityDraftsToCalendars } from "@/lib/period-planning/availabilityDrafts";
import type { Resource, ResourceCalendar } from "@/lib/types";

const resource: Resource = {
  id: "res-1",
  firstName: "Ivan",
  lastName: "Ivanov",
  roleId: null,
  color: "#000",
  maxUnits: 40,
  hourlyRate: 100,
  isActive: true,
};

describe("period planning availability drafts", () => {
  it("does not mutate base calendars before apply", () => {
    const calendars: ResourceCalendar[] = [
      {
        resourceId: "res-1",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [],
      },
    ];

    const next = applyAvailabilityDraftsToCalendars({
      resourceCalendars: calendars,
      resources: [resource],
      availabilityDrafts: [
        {
          id: "draft-1",
          resourceId: "res-1",
          startDate: "2026-05-18",
          endDate: "2026-05-20",
          type: "vacation",
        },
      ],
    });

    expect(calendars[0].exceptions).toEqual([]);
    expect(next[0].exceptions[0]).toMatchObject({
      id: "draft-1",
      type: "vacation",
    });
  });

  it("creates missing resource calendar from resource capacity", () => {
    const next = applyAvailabilityDraftsToCalendars({
      resourceCalendars: [],
      resources: [resource],
      availabilityDrafts: [
        {
          id: "draft-1",
          resourceId: "res-1",
          startDate: "2026-05-18",
          endDate: "2026-05-18",
          type: "sick",
        },
      ],
    });

    expect(next[0].resourceId).toBe("res-1");
    expect(next[0].workingHoursPerDay).toBe(8);
    expect(next[0].exceptions[0].type).toBe("sick");
  });
});
