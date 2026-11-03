import { describe, expect, it } from "vitest";
import { updateResourceRate } from "@/lib/scenarios/catalogSync";
import type { Resource, ResourceRateEntry } from "@/lib/types";

describe("scenario catalog daily rate assignment", () => {
  it("uses the shared project-day replacement and preserves future rates", () => {
    const resources: Resource[] = [{ id: "r", firstName: "Rate", lastName: "QA", roleId: null, color: "#111111", maxUnits: 40, hourlyRate: 10, isActive: true }];
    const entry: ResourceRateEntry = { id: "first", resourceId: "r", effectiveDate: new Date("2026-08-18T21:30:00Z"), hourlyRate: 10 };
    const future = { ...entry, id: "future", effectiveDate: new Date("2026-08-20T12:00:00Z"), hourlyRate: 30 };
    const result = updateResourceRate({ resourceId: "r", newRate: 20, effectiveDate: new Date("2026-08-19T10:00:00Z"), resources,
      resourceRates: [entry, { ...entry, id: "duplicate", hourlyRate: 15 }, future] });
    expect(result.resourceRates).toHaveLength(2);
    expect(result.resourceRates.find(rate => rate.id === "first")?.hourlyRate).toBe(20);
    expect(result.resourceRates.find(rate => rate.id === "future")).toEqual(future);
  });
});
