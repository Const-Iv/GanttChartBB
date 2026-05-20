import { describe, expect, it } from "vitest";
import {
  getAssignmentActualCost,
  getAssignmentActualCostUntil,
  getAssignmentActualHours,
  getAssignmentActualHoursUntil,
} from "@/lib/budget/actualHours";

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

  it("limits actualDaily hours and cost by an inclusive cutoff date", () => {
    const assignment = {
      actualHours: 10,
      actualDaily: {
        "2026-04-23": 1,
        "2026-04-24": 2,
        "2026-04-25": 3,
      },
    };

    expect(getAssignmentActualHoursUntil(assignment, new Date(2026, 3, 24))).toBe(3);

    expect(
      getAssignmentActualCostUntil(assignment, {
        cutoffDate: new Date(2026, 3, 24),
        fallbackDate: new Date(2026, 3, 30),
        getHourlyRateForDate: date => (date.getDate() === 23 ? 5 : 10),
      })
    ).toBe(25);
  });

  it("uses fallback actualHours only when the fallback date is within the cutoff", () => {
    const assignment = {
      actualHours: 2,
    };

    expect(getAssignmentActualHoursUntil(assignment, new Date(2026, 3, 23), new Date(2026, 3, 24))).toBe(0);
    expect(getAssignmentActualHoursUntil(assignment, new Date(2026, 3, 24), new Date(2026, 3, 24))).toBe(2);

    expect(
      getAssignmentActualCostUntil(assignment, {
        cutoffDate: new Date(2026, 3, 23),
        fallbackDate: new Date(2026, 3, 24),
        getHourlyRateForDate: () => 12,
      })
    ).toBe(0);
  });
});
