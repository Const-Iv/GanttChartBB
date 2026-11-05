import { describe, expect, it } from "vitest";

import { createAdministrativeLoadHoursResolver, resolveResourceLoadHours } from "@/lib/resources/resourceLoadHours";
import { addProjectCalendarDays, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { AdministrativeWorkloadFact, AdministrativeWorkloadNorm, Resource } from "@/lib/types";

const date = parseProjectDateKey;
const resource = (id = "constantine"): Resource => ({
  id, firstName: id, lastName: "", roleId: null, color: "#111111",
  maxUnits: 40, hourlyRate: 1000, isActive: true,
});
const norm = (overrides: Partial<AdministrativeWorkloadNorm> = {}): AdministrativeWorkloadNorm => ({
  id: "norm-1", resourceId: "constantine", effectiveDate: date("2026-11-01"),
  mode: "hours", fixedWeeklyHours: 2, capacityPercent: 0,
  dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0,
  ...overrides,
});
const fact = (overrides: Partial<AdministrativeWorkloadFact> = {}): AdministrativeWorkloadFact => ({
  id: "fact-1", resourceId: "constantine", date: date("2026-11-03"),
  category: "other", hours: 1, ...overrides,
});
const input = () => ({
  resources: [resource()], resourceLoads: [],
  resourceCalendars: [{
    resourceId: "constantine", workingDays: [1, 2, 3, 4, 5],
    workingHoursPerDay: 8, exceptions: [],
  }],
  administrativeWorkloadNorms: [norm()], administrativeWorkloadFacts: [],
  projectStartDate: date("2026-11-03"), projectDeadline: date("2026-12-30"),
} satisfies Parameters<typeof createAdministrativeLoadHoursResolver>[0]);

describe("administrative heatmap hours", () => {
  it("does not flag floating-point capacity as overloaded and preserves real excess", () => {
    expect(resolveResourceLoadHours({
      plannedTaskHours: 7.391300000000001, administrativeHours: 0.6087, dailyCapacity: 8,
    }).percent).toBe(100);
    expect(resolveResourceLoadHours({
      plannedTaskHours: 8, administrativeHours: 0.000001, dailyCapacity: 8,
    }).percent).toBeGreaterThan(100);
  });

  it("includes both administrative-only roles over full weeks and 42 working days", () => {
    const source = input();
    const resolve = createAdministrativeLoadHoursResolver({
      ...source, resources: [resource(), resource("nikita")],
      administrativeWorkloadNorms: [norm(), norm({ id: "nikita-norm", resourceId: "nikita", fixedWeeklyHours: 15 })],
    });
    const totals = { constantine: 0, nikita: 0 };
    let workingDays = 0;
    for (let day = source.projectStartDate; day <= source.projectDeadline; day = addProjectCalendarDays(day, 1)!) {
      const hours = resolve("constantine", day);
      if (hours > 0) workingDays += 1;
      totals.constantine += hours;
      totals.nikita += resolve("nikita", day);
    }
    expect(workingDays).toBe(42);
    expect(totals.constantine).toBeCloseTo(16.8, 8);
    expect(totals.nikita).toBe(126);
    for (const [id, expected] of [["constantine", 2], ["nikita", 15]] as const) {
      let week = 0;
      for (let day = 9; day <= 13; day += 1) week += resolve(id, date(`2026-11-${day.toString().padStart(2, "0")}`));
      expect(week).toBe(expected);
    }
  });

  it("replaces each category independently, sums facts and honors explicit zero", () => {
    const resolve = createAdministrativeLoadHoursResolver({
      ...input(), administrativeWorkloadNorms: [norm({
        mode: "detailed", dailyHoursPerWorkingDay: 0.5, weeklyCategoryHours: 5, otherWeeklyHours: 10,
      })],
      administrativeWorkloadFacts: [
        fact({ id: "daily-zero", category: "daily", hours: 0 }),
        fact({ id: "weekly-a", category: "weekly", hours: 1.25 }),
        fact({ id: "weekly-b", category: "weekly", hours: 0.75 }),
      ],
    });
    expect(resolve("constantine", date("2026-11-03"))).toBe(4);
    expect(resolve("constantine", date("2026-11-04"))).toBe(3.5);
  });

  it("honors vacations, weekends and custom working weekdays", () => {
    const source = input();
    const resolve = createAdministrativeLoadHoursResolver({
      ...source, resourceCalendars: [{ ...source.resourceCalendars[0], exceptions: [{
        id: "vacation", startDate: date("2026-11-04"), endDate: date("2026-11-05"), type: "vacation",
      }] }],
    });
    expect(resolve("constantine", date("2026-11-03"))).toBe(0.4);
    expect(resolve("constantine", date("2026-11-04"))).toBe(0);
    expect(resolve("constantine", date("2026-11-05"))).toBe(0);
    expect(resolve("constantine", date("2026-11-06"))).toBe(0.4);
    expect(resolve("constantine", date("2026-11-07"))).toBe(0);
    const custom = createAdministrativeLoadHoursResolver({
      ...source, resourceCalendars: [{ ...source.resourceCalendars[0], workingDays: [2, 4, 6, 0] }],
    });
    expect(custom("constantine", date("2026-11-07"))).toBe(0.5);
    expect(custom("constantine", date("2026-11-09"))).toBe(0);
  });

  it("uses effective norms and capacity changes on their exact dates", () => {
    const resolve = createAdministrativeLoadHoursResolver({
      ...input(),
      administrativeWorkloadNorms: [norm({ mode: "percent", capacityPercent: 10 }), norm({
        id: "later", mode: "percent", capacityPercent: 20, effectiveDate: date("2026-11-05"),
      })],
      resourceLoads: [{ id: "load", resourceId: "constantine", effectiveDate: date("2026-11-04"), maxUnits: 20 }],
    });
    expect(resolve("constantine", date("2026-11-03"))).toBe(0.8);
    expect(resolve("constantine", date("2026-11-04"))).toBe(0.4);
    expect(resolve("constantine", date("2026-11-05"))).toBe(0.8);
  });

  it("bounds only the plan by project dates and keeps facts outside it and on weekends", () => {
    const resolve = createAdministrativeLoadHoursResolver({
      ...input(), administrativeWorkloadFacts: [
        fact({ id: "before", date: date("2026-11-02"), hours: 3 }),
        fact({ id: "after", date: date("2026-12-31"), hours: 4 }),
        fact({ id: "weekend", date: date("2026-11-07"), hours: 2 }),
      ],
    });
    expect(resolve("constantine", date("2026-10-30"))).toBe(0);
    expect(resolve("constantine", date("2026-11-02"))).toBe(3);
    expect(resolve("constantine", date("2026-11-03"))).toBe(0.4);
    expect(resolve("constantine", date("2026-12-30"))).toBe(0.4);
    expect(resolve("constantine", date("2026-12-31"))).toBe(4);
    expect(resolve("constantine", date("2027-01-01"))).toBe(0);
    expect(resolve("constantine", date("2026-11-07"))).toBe(2);
  });

  it("has no plan before the norm becomes effective and retains vacation facts", () => {
    const source = input();
    const resolve = createAdministrativeLoadHoursResolver({
      ...source, administrativeWorkloadNorms: [norm({ effectiveDate: date("2026-11-05") })],
      resourceCalendars: [{ ...source.resourceCalendars[0], exceptions: [{
        id: "vacation", startDate: date("2026-11-06"), endDate: date("2026-11-06"), type: "vacation",
      }] }],
      administrativeWorkloadFacts: [fact({ date: date("2026-11-06"), hours: 2.25 })],
    });
    expect(resolve("constantine", date("2026-11-04"))).toBe(0);
    expect(resolve("constantine", date("2026-11-05"))).toBe(0.4);
    expect(resolve("constantine", date("2026-11-06"))).toBe(2.25);
  });

  it("returns zero without data or a resource, while facts need no norm", () => {
    const source = { ...input(), administrativeWorkloadNorms: undefined };
    const resolve = createAdministrativeLoadHoursResolver(source);
    expect(resolve("constantine", date("2026-11-03"))).toBe(0);
    expect(resolve("missing", date("2026-11-03"))).toBe(0);
    expect(createAdministrativeLoadHoursResolver({ ...source, administrativeWorkloadFacts: [fact()] })(
      "constantine", date("2026-11-03"),
    )).toBe(1);
    expect(createAdministrativeLoadHoursResolver({ ...source, resources: [], administrativeWorkloadFacts: [fact()] })(
      "constantine", date("2026-11-03"),
    )).toBe(0);
  });

  it("caches without changing source rows and refreshes when recreated", () => {
    const source = input();
    const before = structuredClone(source);
    Object.freeze(source.administrativeWorkloadNorms[0]);
    Object.freeze(source.administrativeWorkloadNorms);
    const resolve = createAdministrativeLoadHoursResolver(source);
    expect(resolve("constantine", date("2026-11-03"))).toBe(0.4);
    expect(resolve("constantine", new Date("2026-11-03T18:00:00Z"))).toBe(0.4);
    expect(source).toEqual(before);
    const next = createAdministrativeLoadHoursResolver({ ...source, administrativeWorkloadNorms: [norm({ fixedWeeklyHours: 5 })] });
    expect(next("constantine", date("2026-11-03"))).toBe(1);
    expect(resolve("constantine", date("2026-11-03"))).toBe(0.4);
  });
});

describe("total resource load hours", () => {
  it("adds task and administrative hours against the full capacity", () => {
    expect(resolveResourceLoadHours({ plannedTaskHours: 7.5, administrativeHours: 0.5, dailyCapacity: 8 }))
      .toEqual({ totalHours: 8, percent: 100 });
  });

  it("uses actual task hours including zero instead of planned hours", () => {
    expect(resolveResourceLoadHours({ plannedTaskHours: 7.5, actualTaskHours: 4, administrativeHours: 0.5, dailyCapacity: 8 }))
      .toEqual({ totalHours: 4.5, percent: 56.25 });
    expect(resolveResourceLoadHours({ plannedTaskHours: 7.5, actualTaskHours: 0, administrativeHours: 0.5, dailyCapacity: 8 }))
      .toEqual({ totalHours: 0.5, percent: 6.25 });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("keeps hours with unavailable capacity %s", (dailyCapacity) => {
    expect(resolveResourceLoadHours({ plannedTaskHours: 7.5, administrativeHours: 0.5, dailyCapacity }))
      .toEqual({ totalHours: 8, percent: 0 });
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])("ignores invalid task/admin hours %s", (hours) => {
    expect(resolveResourceLoadHours({ plannedTaskHours: hours, administrativeHours: hours, dailyCapacity: 8 }))
      .toEqual({ totalHours: 0, percent: 0 });
    expect(resolveResourceLoadHours({ plannedTaskHours: 8, actualTaskHours: hours, administrativeHours: 0.5, dailyCapacity: 8 }))
      .toEqual({ totalHours: 0.5, percent: 6.25 });
  });
});
