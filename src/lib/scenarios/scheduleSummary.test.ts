import { describe, expect, it } from "vitest";

import { summarizeScenarioSchedule } from "@/lib/scenarios/scheduleSummary";
import type { ScenarioCalculatedSlot } from "@/lib/types";

describe("summarizeScenarioSchedule", () => {
  it("counts working span days across gaps between slot dates", () => {
    const slots: ScenarioCalculatedSlot[] = [
      {
        lineId: "line-1",
        unitIndex: 0,
        resourceId: "res-1",
        startDate: "2026-01-05",
        endDate: "2026-01-12",
        hoursPerDay: {
          "2026-01-05": 8,
          "2026-01-12": 8,
        },
        totalHours: 16,
      },
    ];

    expect(
      summarizeScenarioSchedule({
        startDate: new Date(2026, 0, 5),
        slots,
      })
    ).toEqual({
      totalDurationDays: 6,
      totalCalendarDays: 8,
      forecastStart: "2026-01-05",
      forecastFinish: "2026-01-12",
    });
  });

  it("counts explicit weekend slot dates as working days", () => {
    const slots: ScenarioCalculatedSlot[] = [
      {
        lineId: "line-1",
        unitIndex: 0,
        resourceId: "res-1",
        startDate: "2026-03-21",
        endDate: "2026-03-23",
        hoursPerDay: {
          "2026-03-21": 2,
          "2026-03-23": 2,
        },
        totalHours: 4,
      },
    ];

    expect(
      summarizeScenarioSchedule({
        startDate: new Date(2026, 2, 21),
        slots,
      })
    ).toEqual({
      totalDurationDays: 2,
      totalCalendarDays: 3,
      forecastStart: "2026-03-21",
      forecastFinish: "2026-03-23",
    });
  });
});
