import { describe, expect, it } from "vitest";

import {
  createResourceDailyCapacityResolver,
  resolveResourceCalendarForDate,
} from "@/lib/resources/resourceCalendar";
import fixture from "@/lib/resources/resourceCapacity.fixture.json";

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

  it("returns one dated capacity for working days, overrides and exceptions", () => {
    const resolveCapacity = createResourceDailyCapacityResolver({
      resources: [{ id: "res-1", maxUnits: 40 }],
      resourceCalendars: [{
        resourceId: "res-1",
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: 8,
        exceptions: [{
          id: "vacation-1",
          startDate: new Date("2026-03-18T00:00:00.000Z"),
          endDate: new Date("2026-03-18T00:00:00.000Z"),
          type: "vacation",
        }],
      }],
      resourceLoads: [{
        id: "load-1",
        resourceId: "res-1",
        effectiveDate: new Date("2026-03-01T00:00:00.000Z"),
        maxUnits: 30,
      }],
    });

    expect(resolveCapacity("res-1", new Date("2026-03-16T00:00:00.000Z"))).toBe(6);
    expect(resolveCapacity("res-1", new Date("2026-03-18T00:00:00.000Z"))).toBe(0);
    expect(resolveCapacity("res-1", new Date("2026-03-22T00:00:00.000Z"))).toBe(0);
  });

  it("matches the canonical cross-runtime capacity fixture", () => {
    const resolveCapacity = createResourceDailyCapacityResolver({
      resources: fixture.resources,
      resourceLoads: fixture.resourceLoads.map((entry) => ({
        ...entry,
        effectiveDate: new Date(entry.effectiveDate),
      })),
      resourceCalendars: fixture.resourceCalendars.map((calendar) => ({
        ...calendar,
        exceptions: calendar.exceptions.map((exception) => ({
          ...exception,
          startDate: new Date(exception.startDate),
          endDate: new Date(exception.endDate),
          type: exception.type as "vacation",
        })),
      })),
    });

    Object.entries(fixture.expectations).forEach(([dateKey, expected]) => {
      expect(resolveCapacity("res-1", new Date(`${dateKey}T00:00:00`))).toBe(expected);
    });
  });

  it("subtracts date-effective administrative hours without going below zero", () => {
    const resolveCapacity = createResourceDailyCapacityResolver({
      resources: [{ id: "res-1", maxUnits: 40 }],
      resourceLoads: [],
      resourceCalendars: [],
      administrativeWorkloadNorms: [{
        id: "admin-1",
        resourceId: "res-1",
        effectiveDate: new Date("2026-03-16T00:00:00.000Z"),
        mode: "hours",
        capacityPercent: 0,
        fixedWeeklyHours: 10,
        dailyHoursPerWorkingDay: 0,
        weeklyCategoryHours: 0,
        otherWeeklyHours: 0,
      }],
    });

    expect(resolveCapacity("res-1", new Date("2026-03-16T00:00:00.000Z"))).toBe(6);
    expect(resolveCapacity("res-1", new Date("2026-03-15T00:00:00.000Z"))).toBe(0);
  });
});
