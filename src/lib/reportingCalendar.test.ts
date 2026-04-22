import { describe, expect, it } from "vitest";

import {
  getReportingPeriodsForRange,
  getReportingPeriodsForYear,
  resolveReportingDateInfo,
  resolveReportingPeriodForDate,
} from "@/lib/reportingCalendar";

describe("reportingCalendar", () => {
  it("uses 2026-04-01 as the 2026/27 reporting-year anchor", () => {
    const info = resolveReportingDateInfo(new Date(2026, 3, 1));

    expect(info?.yearLabel).toBe("ОГ 26/27");
    expect(info?.weekCode).toBe("1.1.1");
    expect(info?.weekOfYear).toBe(1);
    expect(info?.cycleCode).toBe("1.1");
  });

  it("keeps previous reporting years on the same 52-week cadence", () => {
    const info = resolveReportingDateInfo(new Date(2025, 3, 2));

    expect(info?.yearLabel).toBe("ОГ 25/26");
    expect(info?.weekCode).toBe("1.1.1");
    expect(info?.weekStartDate).toEqual(new Date(2025, 3, 2));
  });

  it("numbers the fifth reporting week as the first week of the second cycle", () => {
    const info = resolveReportingDateInfo(new Date(2026, 3, 29));

    expect(info?.yearLabel).toBe("ОГ 26/27");
    expect(info?.weekCode).toBe("1.2.1");
    expect(info?.cycleCode).toBe("1.2");
  });

  it("rolls 2027-03-31 into the next reporting year", () => {
    const info = resolveReportingDateInfo(new Date(2027, 2, 31));

    expect(info?.yearLabel).toBe("ОГ 27/28");
    expect(info?.weekCode).toBe("1.1.1");
  });

  it("builds compatible reporting periods for a range", () => {
    const periods = getReportingPeriodsForRange({
      startDate: new Date(2026, 3, 27),
      endDate: new Date(2026, 4, 10),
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
    const periods = getReportingPeriodsForYear(new Date(2026, 3, 1));

    expect(periods.filter((period) => period.kind === "week")).toHaveLength(52);
    expect(periods.filter((period) => period.kind === "cycle")).toHaveLength(13);
    expect(periods.filter((period) => period.kind === "quarter")).toHaveLength(4);
    expect(periods.filter((period) => period.kind === "year")).toHaveLength(1);
  });

  it("creates stable canonical period ids", () => {
    const week = resolveReportingPeriodForDate("week", new Date(2026, 3, 1));
    const cycle = resolveReportingPeriodForDate("cycle", new Date(2026, 3, 29));

    expect(week?.id).toBe("reporting-week-2026-04-01");
    expect(cycle?.id).toBe("reporting-cycle-2026-04-29");
  });
});
