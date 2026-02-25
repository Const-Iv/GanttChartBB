import { describe, expect, it } from "vitest";

import {
  hasTaskPlannedDailyProfile,
  normalizePlannedDailyHours,
} from "@/lib/schedule/segmentProfiles";

describe("segmentProfiles", () => {
  it("normalizes daily profile and keeps only positive finite hours", () => {
    expect(
      normalizePlannedDailyHours({
        "2026-03-11": 1.499,
        "2026-03-09": 0.5,
        "2026-03-10": 0,
        "2026/03/12": 2,
        bad: Number.NaN,
      })
    ).toEqual({
      "2026-03-09": 0.5,
      "2026-03-11": 1.5,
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
});
