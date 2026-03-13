import { describe, expect, it } from "vitest";

import {
  getOrderedReportingPeriodsByKind,
  isActualServiceExpense,
  parsePlanFactMetric,
  parsePlanFactPeriodKind,
} from "@/lib/planFactControls";

describe("planFactControls", () => {
  it("parses plan/fact selectors with fallback", () => {
    expect(parsePlanFactPeriodKind("quarter", "cycle")).toBe("quarter");
    expect(parsePlanFactPeriodKind("invalid", "cycle")).toBe("cycle");
    expect(parsePlanFactMetric("load", "budget")).toBe("load");
    expect(parsePlanFactMetric("invalid", "budget")).toBe("budget");
  });

  it("filters and sorts reporting periods by selected kind", () => {
    const periods = getOrderedReportingPeriodsByKind(
      [
        {
          id: "year-1",
          kind: "year",
          label: "2026",
          startDate: new Date("2026-01-01T00:00:00.000Z"),
          endDate: new Date("2026-12-31T00:00:00.000Z"),
          order: 2,
        },
        {
          id: "year-0",
          kind: "year",
          label: "2025",
          startDate: new Date("2025-01-01T00:00:00.000Z"),
          endDate: new Date("2025-12-31T00:00:00.000Z"),
          order: 1,
        },
        {
          id: "cycle-1",
          kind: "cycle",
          label: "Cycle 1",
          startDate: new Date("2026-03-01T00:00:00.000Z"),
          endDate: new Date("2026-03-14T00:00:00.000Z"),
          order: 1,
        },
      ],
      "year",
    );

    expect(periods.map((period) => period.id)).toEqual(["year-0", "year-1"]);
  });

  it("detects actual service expenses without unsafe casts", () => {
    expect(isActualServiceExpense({ kind: "actual" })).toBe(true);
    expect(isActualServiceExpense({ kind: "plan" })).toBe(false);
    expect(isActualServiceExpense({ kind: "unexpected" })).toBe(false);
    expect(isActualServiceExpense(null)).toBe(false);
  });
});
