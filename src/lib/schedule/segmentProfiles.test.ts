import { describe, expect, it } from "vitest";

import {
  buildTaskWindowMappedPlannedDailyHours,
  hasExplicitSegmentLoadProfile,
  hasTaskPlannedDailyProfile,
  normalizePlannedDailyHours,
} from "@/lib/schedule/segmentProfiles";

describe("segmentProfiles", () => {
  it("preserves 0.0001-hour precision and keeps only positive finite hours", () => {
    expect(
      normalizePlannedDailyHours({
        "2026-03-11": 1.499,
        "2026-03-09": 0.5,
        "2026-03-10": 0,
        "2026-03-12": 0.0001,
        "2026/03/12": 2,
        bad: Number.NaN,
      })
    ).toEqual({
      "2026-03-09": 0.5,
      "2026-03-11": 1.499,
      "2026-03-12": 0.0001,
    });
  });

  it("returns true when task has planned daily profile", () => {
    expect(
      hasTaskPlannedDailyProfile({
        plannedDailyHours: {
          "2026-03-09": 0.5,
          "2026-03-10": 1,
        },
      })
    ).toBe(true);
  });

  it("returns false when profile is missing or empty", () => {
    expect(hasTaskPlannedDailyProfile({ plannedDailyHours: undefined })).toBe(false);
    expect(hasTaskPlannedDailyProfile({ plannedDailyHours: {} })).toBe(false);
  });

  it("retains historical dates independently of the current task window", () => {
    expect(
      buildTaskWindowMappedPlannedDailyHours({
        startDate: new Date("2026-03-21T00:00:00.000Z"),
        duration: 2,
        breakDates: [],
        manualWorkingDates: [],
        plannedDailyHours: {
          "2026-03-09": 1,
          "2026-03-10": 0.5,
          "2026-03-11": 0.25,
        },
      })
    ).toEqual({
      dailyHoursByDate: {
        "2026-03-09": 1,
        "2026-03-10": 0.5,
        "2026-03-11": 0.25,
      },
      overflowHours: 0,
    });
  });

  it("returns true when task has explicit segment load profile", () => {
    expect(
      hasExplicitSegmentLoadProfile({
        segments: [
          {
            id: "seg-1",
            startDate: new Date("2026-03-21T00:00:00.000Z"),
            duration: 1,
            status: "todo",
            loadHours: 2,
          },
        ],
      })
    ).toBe(true);
  });

  it("returns false when segments have no explicit load hours", () => {
    expect(
      hasExplicitSegmentLoadProfile({
        segments: [
          {
            id: "seg-1",
            startDate: new Date("2026-03-21T00:00:00.000Z"),
            duration: 1,
            status: "todo",
          },
        ],
      })
    ).toBe(false);
  });
});
