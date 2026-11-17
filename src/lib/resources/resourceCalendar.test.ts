import { describe, expect, it } from "vitest";

import {
  createResourceDailyCapacityResolver,
  createResourceCalendarResolver,
  resolveResourceCalendarForDate,
} from "@/lib/resources/resourceCalendar";
import fixture from "@/lib/resources/resourceCapacity.fixture.json";

describe("resourceCalendar", () => {
  it("calculates a dated calendar once but isolates each returned value from caller mutation", () => {
    let reads = 0;
    const date = new Date("2026-03-16T12:00:00Z");
    const context = {
      resources: [{ id: "res-1", maxUnits: 40 }],
      resourceLoads: [{ id: "load", resourceId: "res-1", maxUnits: 30,
        get effectiveDate() { reads += 1; return date; } }],
      resourceCalendars: [{ resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8,
        exceptions: [{ id: "vacation", type: "vacation" as const,
          startDate: new Date("2026-03-20T12:00:00Z"), endDate: new Date("2026-03-21T12:00:00Z") }] }],
    };
    const resolve = createResourceCalendarResolver(context);
    const first = resolve("res-1", date);
    const initialReads = reads;
    first.workingHoursPerDay = 0;
    first.workingDays.length = 0;
    first.exceptions[0].startDate.setUTCFullYear(1900);
    first.exceptions.length = 0;
    const second = resolve("res-1", date);
    expect(reads).toBe(initialReads);
    expect(second.workingHoursPerDay).toBe(6);
    expect(second.workingDays).toHaveLength(5);
    expect(second.exceptions[0].startDate.getUTCFullYear()).toBe(2026);
    expect(context.resourceCalendars[0].workingDays).toHaveLength(5);
  });

  it("reuses each project day and preserves legacy calendars across effective histories", () => {
    const context = {
      resources: [{ id: "res-1", maxUnits: 40 }],
      resourceCalendars: [{ resourceId: "res-1", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] }],
      resourceLoads: [
        { id: "future", resourceId: "res-1", effectiveDate: new Date("2026-03-20T12:00:00Z"), maxUnits: 20 },
        { id: "first", resourceId: "res-1", effectiveDate: new Date("2026-03-16T01:00:00Z"), maxUnits: 35 },
        { id: "last", resourceId: "res-1", effectiveDate: new Date("2026-03-16T02:00:00Z"), maxUnits: 30 },
        { id: "tie", resourceId: "res-1", effectiveDate: new Date("2026-03-16T02:00:00Z"), maxUnits: 25 },
      ],
      administrativeWorkloadNorms: [{
        id: "admin", resourceId: "res-1", effectiveDate: new Date("2026-03-16T12:00:00Z"),
        mode: "percent" as const, capacityPercent: 20, fixedWeeklyHours: 0,
        dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0,
      }],
    };
    const before = structuredClone(context);
    const resolve = createResourceCalendarResolver(context);
    for (const day of [15, 16, 17, 20, 21]) {
      const date = new Date(Date.UTC(2026, 2, day, 12));
      expect(resolve("res-1", date)).toEqual(resolveResourceCalendarForDate("res-1", date, context));
    }
    const morning = resolve("res-1", new Date("2026-03-16T01:00:00Z"));
    expect(resolve("res-1", new Date("2026-03-16T18:00:00Z"))).toEqual(morning);
    expect(resolve("res-1", new Date("2026-03-15T22:00:00Z"))).toEqual(morning);
    expect(resolve("unknown", new Date("2026-03-16T12:00:00Z")))
      .toEqual(resolveResourceCalendarForDate("unknown", new Date("2026-03-16T12:00:00Z"), context));
    const changed = { ...context, resourceLoads: context.resourceLoads.map(entry => ({ ...entry, maxUnits: 10 })) };
    expect(createResourceCalendarResolver(changed)("res-1", new Date("2026-03-16T12:00:00Z")).workingHoursPerDay).toBe(1.6);
    expect(resolve("res-1", new Date("2026-03-16T12:00:00Z"))).toEqual(morning);
    const changedNorm = { ...context, administrativeWorkloadNorms: context.administrativeWorkloadNorms.map(norm => ({ ...norm, capacityPercent: 40 })) };
    expect(createResourceCalendarResolver(changedNorm)("res-1", new Date("2026-03-16T12:00:00Z")).workingHoursPerDay).toBe(3);
    const changedCalendar = { ...context, resourceCalendars: context.resourceCalendars.map(calendar => ({ ...calendar, workingDays: [1, 2, 3, 4] })) };
    expect(createResourceCalendarResolver(changedCalendar)("res-1", new Date("2026-03-16T12:00:00Z")))
      .toEqual(resolveResourceCalendarForDate("res-1", new Date("2026-03-16T12:00:00Z"), changedCalendar));
    morning.workingHoursPerDay = 0;
    morning.workingDays.length = 0;
    expect(resolve("res-1", new Date("2026-03-16T12:00:00Z")).workingHoursPerDay).toBe(4);
    expect(resolve("res-1", new Date("2026-03-16T12:00:00Z")).workingDays).toHaveLength(5);
    expect(context).toEqual(before);
    expect(() => resolve("res-1", new Date(Number.NaN))).toThrow(RangeError);
  });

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
