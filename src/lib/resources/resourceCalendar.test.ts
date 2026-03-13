import { describe, expect, it } from "vitest";

import { resolveResourceCalendarForDate } from "@/lib/resources/resourceCalendar";

describe("resourceCalendar", () => {
  it("uses effective resource load override for working hours per day", () => {
    const calendar = resolveResourceCalendarForDate("res-1", new Date("2026-03-16T00:00:00.000Z"), {
      resources: [
        {
          id: "res-1",
          maxUnits: 40,
        },
      ],
      resourceCalendars: [
        {
          resourceId: "res-1",
          workingDays: [1, 2, 3, 4],
          workingHoursPerDay: 10,
          exceptions: [],
        },
      ],
      resourceLoads: [
        {
          id: "load-1",
          resourceId: "res-1",
          effectiveDate: new Date("2026-03-01T00:00:00.000Z"),
          maxUnits: 24,
        },
      ],
      defaultHoursPerDay: 8,
    });

    expect(calendar.workingDays).toEqual([1, 2, 3, 4]);
    expect(calendar.workingHoursPerDay).toBe(6);
  });

  it("falls back to resource maxUnits and preserves exceptions", () => {
    const exception = {
      id: "ex-1",
      startDate: new Date("2026-03-20T00:00:00.000Z"),
      endDate: new Date("2026-03-21T00:00:00.000Z"),
      type: "vacation" as const,
      description: "PTO",
    };

    const calendar = resolveResourceCalendarForDate("res-2", new Date("2026-03-16T00:00:00.000Z"), {
      resources: [
        {
          id: "res-2",
          maxUnits: 30,
        },
      ],
      resourceCalendars: [
        {
          resourceId: "res-2",
          workingDays: [1, 2, 3, 4, 5],
          workingHoursPerDay: 8,
          exceptions: [exception],
        },
      ],
      resourceLoads: [],
      defaultHoursPerDay: 8,
    });

    expect(calendar.workingHoursPerDay).toBe(6);
    expect(calendar.exceptions).toEqual([exception]);
  });
});
