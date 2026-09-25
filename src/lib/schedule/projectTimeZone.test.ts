import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

import {
  DEFAULT_PROJECT_REPORTING_TIMEZONE,
  formatProjectDateKey,
  isProjectDateKey,
  isProjectWeekendDateKey,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";

describe("project reporting timezone", () => {
  it("preserves frontend/backend calendar parity and fresh Date objects across cache eviction", () => {
    const backend = createRequire(import.meta.url)("../../../backend/src/lib/projectTimeZone.js") as {
      isProjectDateKey: (value: string) => boolean; parseProjectDateKey: (value: string) => Date | null;
    };
    for (let offset = 0; offset < 2200; offset++) {
      const key = new Date(Date.UTC(2024, 0, offset + 1, 12)).toISOString().slice(0, 10);
      expect(isProjectDateKey(key)).toBe(true);
      expect(backend.isProjectDateKey(key)).toBe(true);
      const date = parseProjectDateKey(key);
      expect(date.toISOString()).toBe(backend.parseProjectDateKey(key)?.toISOString());
      date.setUTCFullYear(2099);
      backend.parseProjectDateKey(key)!.setUTCFullYear(2099);
      expect(parseProjectDateKey(key).toISOString()).toBe(`${key}T12:00:00.000Z`);
      expect(backend.parseProjectDateKey(key)?.toISOString()).toBe(`${key}T12:00:00.000Z`);
    }
    for (const key of ["2026-02-29", "2024-02-30", "0000-01-01", "2026-13-01", "not-a-date"]) {
      expect(isProjectDateKey(key)).toBe(false);
      expect(backend.isProjectDateKey(key)).toBe(false);
    }
    expect(parseProjectDateKey("2024-02-29").toISOString()).toBe("2024-02-29T12:00:00.000Z");
  });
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
