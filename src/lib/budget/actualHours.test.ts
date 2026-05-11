import { describe, expect, it } from "vitest";
import { getAssignmentActualCost, getAssignmentActualHours } from "@/lib/budget/actualHours";

describe("budget actual hours", () => {
  it("uses actualDaily as the authoritative source when daily values exist", () => {
    expect(
      getAssignmentActualHours({
        actualHours: 0,
        actualDaily: {
          "2026-04-23": 0.25,
          "2026-04-24": 0.6667,
        },
      })
    ).toBe(0.9167);
  });

  it("falls back to actualHours when there is no daily map", () => {
    expect(
      getAssignmentActualHours({
        actualHours: 1.5,
      })
    ).toBe(1.5);
  });

  it("prices actualDaily by the effective rate for each actual date", () => {
    const cost = getAssignmentActualCost(
      {
        actualHours: 10,
        actualDaily: {
          "2026-04-23": 1,
          "2026-04-24": 2,
        },
      },
      {
        fallbackDate: new Date(2026, 3, 30),
        getHourlyRateForDate: date => (date.getDate() === 23 ? 5 : 10),
      }
    );

    expect(cost).toBe(25);
  });

  it("prices fallback actualHours by the fallback date rate", () => {
    const cost = getAssignmentActualCost(
      {
        actualHours: 2,
      },
      {
        fallbackDate: new Date(2026, 3, 24),
        getHourlyRateForDate: date => (date.getDate() === 24 ? 12 : 5),
      }
    );

    expect(cost).toBe(24);
  });
});
