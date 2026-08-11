import { describe, expect, it } from "vitest";

import { isDateInReportingPeriod } from "@/app/_components/WeeklyReportPanel";
import type { ReportingPeriod } from "@/lib/types";

const week: ReportingPeriod = {
  id: "reporting-week-2026-08-19",
  kind: "week",
  label: "ОГ 26/27 · 2.2.1",
  startDate: new Date("2026-08-18T21:00:00.000Z"),
  endDate: new Date("2026-08-24T21:00:00.000Z"),
  order: 20,
  parentId: "reporting-cycle-2026-08-19",
};

describe("WeeklyReportPanel reporting period selection", () => {
  it("uses UTC+3 calendar dates at both week boundaries", () => {
    expect(isDateInReportingPeriod(new Date("2026-08-18T20:59:59.999Z"), week)).toBe(false);
    expect(isDateInReportingPeriod(new Date("2026-08-18T21:00:00.000Z"), week)).toBe(true);
    expect(isDateInReportingPeriod(new Date("2026-08-25T20:59:59.999Z"), week)).toBe(true);
    expect(isDateInReportingPeriod(new Date("2026-08-25T21:00:00.000Z"), week)).toBe(false);
  });
});
