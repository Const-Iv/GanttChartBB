import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  findReportingEffectiveEntry,
  getReportingPeriodsForRange,
  getReportingPeriodsForYear,
  resolveReportingDateInfo,
  resolveReportingPeriodForDate,
  toLocalReportingDate,
  toReportingCalendarDate,
} from "@/lib/reportingCalendar";
import { formatProjectDateKey, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";

describe("reportingCalendar", () => {
  it("keeps canonical period boundaries identical across runtime timezones", () => {
    const modulePath = path.resolve(process.cwd(), "backend/src/lib/reportingCalendar.js");
    const script = `
      const calendar = require(${JSON.stringify(modulePath)});
      const period = calendar.resolveReportingPeriodByIdOrDate({
        kind: "week",
        periodId: "reporting-week-2026-08-05",
      });
      const toProjectKey = (date) => new Date(date.getTime() + 3 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      process.stdout.write(JSON.stringify({
        id: period.id,
        start: toProjectKey(period.startDate),
        end: toProjectKey(period.endDate),
      }));
    `;

    const results = ["Europe/Moscow", "Asia/Yekaterinburg", "America/New_York"].map((timezone) =>
      JSON.parse(execFileSync(process.execPath, ["-e", script], {
        encoding: "utf8",
        env: { ...process.env, TZ: timezone },
      }))
    );

    expect(results).toEqual([
      { id: "reporting-week-2026-08-05", start: "2026-08-05", end: "2026-08-11" },
      { id: "reporting-week-2026-08-05", start: "2026-08-05", end: "2026-08-11" },
      { id: "reporting-week-2026-08-05", start: "2026-08-05", end: "2026-08-11" },
    ]);
  });

  it("uses 2026-04-01 as the 2026/27 reporting-year anchor", () => {
    const info = resolveReportingDateInfo(parseProjectDateKey("2026-04-01"));

    expect(info?.yearLabel).toBe("ОГ 26/27");
    expect(info?.weekCode).toBe("1.1.1");
    expect(info?.weekOfYear).toBe(1);
    expect(info?.cycleCode).toBe("1.1");
  });

  it("keeps previous reporting years on the same 52-week cadence", () => {
    const info = resolveReportingDateInfo(parseProjectDateKey("2025-04-02"));

    expect(info?.yearLabel).toBe("ОГ 25/26");
    expect(info?.weekCode).toBe("1.1.1");
    expect(info?.weekStartDate.toISOString()).toBe("2025-04-02T12:00:00.000Z");
  });

  it("numbers the fifth reporting week as the first week of the second cycle", () => {
    const info = resolveReportingDateInfo(parseProjectDateKey("2026-04-29"));

    expect(info?.yearLabel).toBe("ОГ 26/27");
    expect(info?.weekCode).toBe("1.2.1");
    expect(info?.cycleCode).toBe("1.2");
  });

  it("rolls 2027-03-31 into the next reporting year", () => {
    const info = resolveReportingDateInfo(parseProjectDateKey("2027-03-31"));

    expect(info?.yearLabel).toBe("ОГ 27/28");
    expect(info?.weekCode).toBe("1.1.1");
  });

  it("builds compatible reporting periods for a range", () => {
    const periods = getReportingPeriodsForRange({
      startDate: parseProjectDateKey("2026-04-27"),
      endDate: parseProjectDateKey("2026-05-10"),
      kinds: ["week", "cycle", "quarter"],
    });

    expect(periods.map((period) => `${period.kind}:${period.label}`)).toEqual([
      "quarter:ОГ 26/27 · Q1",
      "cycle:ОГ 26/27 · 1.1",
      "week:ОГ 26/27 · 1.1.4",
      "cycle:ОГ 26/27 · 1.2",
      "week:ОГ 26/27 · 1.2.1",
      "week:ОГ 26/27 · 1.2.2",
    ]);
  });

  it("builds the canonical 52-week reporting year", () => {
    const periods = getReportingPeriodsForYear(parseProjectDateKey("2026-04-01"));

    expect(periods.filter((period) => period.kind === "week")).toHaveLength(52);
    expect(periods.filter((period) => period.kind === "cycle")).toHaveLength(13);
    expect(periods.filter((period) => period.kind === "quarter")).toHaveLength(4);
    expect(periods.filter((period) => period.kind === "year")).toHaveLength(1);
  });

  it("creates stable canonical period ids", () => {
    const week = resolveReportingPeriodForDate("week", parseProjectDateKey("2026-04-01"));
    const cycle = resolveReportingPeriodForDate("cycle", parseProjectDateKey("2026-04-29"));

    expect(week?.id).toBe("reporting-week-2026-04-01");
    expect(cycle?.id).toBe("reporting-cycle-2026-04-29");
  });

  it("keeps reporting boundaries on the same UTC+3 day across host timezones", () => {
    const originalTimezone = process.env.TZ;
    const timezones = [
      "Europe/Moscow",
      "Asia/Yekaterinburg",
      "America/New_York",
      "Pacific/Kiritimati",
      "Pacific/Pago_Pago",
    ];
    const cases = [
      { value: "2026-08-18T20:59:59.999Z", expectedDateKey: "2026-08-18" },
      { value: "2026-08-18T21:00:00.000Z", expectedDateKey: "2026-08-19" },
      { value: "2026-08-19T12:00:00.000Z", expectedDateKey: "2026-08-19" },
    ];

    try {
      timezones.forEach((timezone) => {
        process.env.TZ = timezone;
        cases.forEach(({ value, expectedDateKey }) => {
          const reportingDate = toReportingCalendarDate(value);

          expect(reportingDate, `${timezone}: ${value}`).not.toBeNull();
          if (!reportingDate) throw new Error(`Expected reporting date for ${timezone}: ${value}.`);
          expect(formatProjectDateKey(reportingDate), `${timezone}: ${value}`).toBe(expectedDateKey);
        });
      });
    } finally {
      if (originalTimezone === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = originalTimezone;
      }
    }
  });

  it("rejects invalid reporting boundaries instead of returning Invalid Date", () => {
    expect(toReportingCalendarDate("not-a-date")).toBeNull();
    expect(toReportingCalendarDate("2026-02-30")).toBeNull();
    expect(toLocalReportingDate("2026-02-30")).toBeNull();
  });

  it("resolves effective entries by the UTC+3 reporting day", () => {
    const entries = [
      { id: "old", effectiveDate: new Date("2026-03-01T00:00:00.000Z") },
      { id: "current", effectiveDate: new Date("2026-04-01T00:00:00.000Z") },
    ];

    const matched = findReportingEffectiveEntry(
      entries,
      new Date("2026-03-31T21:00:00.000Z"),
      entry => entry.effectiveDate,
    );

    expect(matched?.id).toBe("current");
  });
});
