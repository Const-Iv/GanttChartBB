import { describe, expect, it } from "vitest";

import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { buildProjectToTodayInterval } from "@/lib/teamInterval";

describe("team interval presets", () => {
  it("builds an inclusive project-start-to-today interval in the project UTC+3 day", () => {
    const interval = buildProjectToTodayInterval(
      new Date("2026-04-23T12:00:00.000Z"),
      new Date("2026-08-05T20:59:59.000Z")
    );

    expect(formatProjectDateKey(interval.start)).toBe("2026-04-23");
    expect(formatProjectDateKey(interval.end)).toBe("2026-08-05");
    expect(interval.projectStartsAfterToday).toBe(false);
  });

  it("uses the next project calendar day after the UTC+3 boundary", () => {
    const interval = buildProjectToTodayInterval(
      new Date("2026-04-23T12:00:00.000Z"),
      new Date("2026-08-05T21:00:00.000Z")
    );

    expect(formatProjectDateKey(interval.end)).toBe("2026-08-06");
  });

  it("keeps the interval valid when the project starts after today", () => {
    const interval = buildProjectToTodayInterval(
      new Date("2026-08-06T12:00:00.000Z"),
      new Date("2026-08-05T12:00:00.000Z")
    );

    expect(formatProjectDateKey(interval.start)).toBe("2026-08-05");
    expect(formatProjectDateKey(interval.end)).toBe("2026-08-05");
    expect(interval.projectStartsAfterToday).toBe(true);
  });
});
