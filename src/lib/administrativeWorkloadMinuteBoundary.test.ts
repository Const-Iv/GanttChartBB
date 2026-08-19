import { describe, expect, it } from "vitest";

import {
  administrativeHoursToUiMinutes,
  administrativeUiMinutesToHours,
} from "@/lib/administrativeWorkloadMinuteBoundary";

describe("administrative workload minute input boundary", () => {
  it.each([
    [0, 0],
    [0.25, 15],
    [0.5, 30],
    [1.5, 90],
  ])("shows %s stored hours as %s UI minutes", (hours, minutes) => {
    expect(administrativeHoursToUiMinutes(hours)).toBe(minutes);
  });

  it.each([
    [15, 0.25],
    [30, 0.5],
    [45, 0.75],
    [90, 1.5],
  ])("stores %s UI minutes as %s hours", (minutes, hours) => {
    expect(administrativeUiMinutesToHours(minutes)).toBe(hours);
  });

  it.each([0, 0.0001, 0.3333, 0.5, 1.2345])(
    "preserves a four-decimal stored hour value through the UI round trip: %s",
    hours => {
      expect(
        administrativeUiMinutesToHours(administrativeHoursToUiMinutes(hours))
      ).toBe(hours);
    }
  );
});
