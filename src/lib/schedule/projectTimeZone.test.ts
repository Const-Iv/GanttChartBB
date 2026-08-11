import { describe, expect, it } from "vitest";

import {
  DEFAULT_PROJECT_REPORTING_TIMEZONE,
  formatProjectDateKey,
  isProjectDateKey,
  isProjectWeekendDateKey,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";

describe("project reporting timezone", () => {
  it("keeps invalid dates fail-closed", () => {
    expect(formatProjectDateKey(new Date(Number.NaN))).toBe("");
  });

  it("uses Madagascar as the default project accounting timezone", () => {
    expect(DEFAULT_PROJECT_REPORTING_TIMEZONE).toBe("Indian/Antananarivo");
  });

  it("buckets real instants by Madagascar calendar day", () => {
    expect(formatProjectDateKey(new Date("2026-05-03T20:59:59.000Z"))).toBe("2026-05-03");
    expect(formatProjectDateKey(new Date("2026-05-03T21:00:00.000Z"))).toBe("2026-05-04");
  });

  it("parses date keys into a stable in-day anchor instead of local midnight", () => {
    const parsed = parseProjectDateKey("2026-05-04");

    expect(formatProjectDateKey(parsed)).toBe("2026-05-04");
    expect(parsed.toISOString()).toBe("2026-05-04T12:00:00.000Z");
  });

  it("checks weekends from the project calendar date", () => {
    expect(isProjectWeekendDateKey("2026-05-02")).toBe(true);
    expect(isProjectWeekendDateKey("2026-05-04")).toBe(false);
  });

  it("rejects calendar rollovers instead of normalizing them into another day", () => {
    expect(isProjectDateKey("2026-02-31")).toBe(false);
  });
});
