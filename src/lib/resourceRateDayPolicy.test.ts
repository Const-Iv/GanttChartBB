import { describe, expect, it } from "vitest";

import { findResourceRateDayConflict } from "@/lib/resourceRateDayPolicy";
import type { ResourceRateEntry } from "@/lib/types";

const entries: ResourceRateEntry[] = [{
  id: "rate-1",
  resourceId: "resource-1",
  effectiveDate: new Date("2026-08-18T12:00:00.000Z"),
  hourlyRate: 1000,
}];

describe("findResourceRateDayConflict", () => {
  it("blocks a second rate for the same employee project calendar day", () => {
    expect(findResourceRateDayConflict({
      entries,
      resourceId: "resource-1",
      effectiveDate: new Date("2026-08-18T17:00:00.000Z"),
      excludeEntryId: "rate-2",
    })?.id).toBe("rate-1");
  });

  it("allows editing the existing entry and another employee", () => {
    expect(findResourceRateDayConflict({
      entries,
      resourceId: "resource-1",
      effectiveDate: new Date("2026-08-18T17:00:00.000Z"),
      excludeEntryId: "rate-1",
    })).toBeNull();
    expect(findResourceRateDayConflict({
      entries,
      resourceId: "resource-2",
      effectiveDate: new Date("2026-08-18T17:00:00.000Z"),
    })).toBeNull();
  });
});
