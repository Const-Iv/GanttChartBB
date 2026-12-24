import { describe, expect, it } from "vitest";

import { findResourceRateDayConflict, getResourceRateAssignmentError, upsertResourceRateForDay, upsertResourceRatesForDays, withChangedActiveRates } from "@/lib/resourceRateDayPolicy";
import { findEffectiveEntry } from "@/lib/dateUtils";
import type { ResourceRateEntry } from "@/lib/types";

const entries: ResourceRateEntry[] = [{
  id: "rate-1",
  resourceId: "resource-1",
  effectiveDate: new Date("2026-08-18T12:00:00.000Z"),
  hourlyRate: 1000,
}];

it("updates only the changed active rate on the project day, including edits and deletion", () => {
  const today = new Date("2026-12-24T12:00:00Z");
  const cards = [{ id: "resource-1", hourlyRate: 10 }, { id: "other", hourlyRate: 12 }];
  const before = [...entries, { ...entries[0], id: "unchanged", resourceId: "other" }];
  const rate = { ...entries[0], id: "edited", hourlyRate: 15, effectiveDate: today };
  const after = [...before, rate];
  const next = withChangedActiveRates(cards, before, after, today);
  expect(next[0].hourlyRate).toBe(15);
  expect(next[1]).toBe(cards[1]);
  expect(cards[0].hourlyRate).toBe(10);
  expect(withChangedActiveRates(next, after, [...before, { ...rate, hourlyRate: 0 }], today)[0].hourlyRate).toBe(0);
  expect(withChangedActiveRates(next, after, before, today)[0].hourlyRate).toBe(1000);
  expect(withChangedActiveRates(cards, before, after, new Date("2026-12-23T12:00:00Z"))).toBe(cards);
});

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

describe("daily rate assignments", () => {
  const future: ResourceRateEntry = { ...entries[0], id: "future", effectiveDate: new Date("2026-08-20T12:00:00Z"), hourlyRate: 20 };

  it("returns the existing validation message before dispatching invalid input", () => {
    expect(getResourceRateAssignmentError({ ...entries[0], hourlyRate: -1 })).toMatch(/ставк/);
    expect(getResourceRateAssignmentError({ ...entries[0], effectiveDate: new Date("invalid") })).toMatch(/ставк/);
    expect(getResourceRateAssignmentError({ ...entries[0], hourlyRate: 0 })).toBeNull();
  });

  it("replaces every row of the assigned project day, preserving the existing id and other dates", () => {
    const input = [...entries, { ...entries[0], id: "duplicate", hourlyRate: 7 }, future];
    const result = upsertResourceRateForDay({ entries: input, entry: { ...entries[0], id: "new", hourlyRate: 15 } });
    expect(result).toHaveLength(2);
    expect(result.find(entry => entry.id === "rate-1")?.hourlyRate).toBe(15);
    expect(result.find(entry => entry.id === "future")).toBe(future);
    expect(input).toHaveLength(3);
    expect(input[0].hourlyRate).toBe(1000);
  });

  it("moves a history entry onto an occupied day and keeps the edited id", () => {
    const result = upsertResourceRateForDay({ entries: [...entries, future], sourceEntryId: "future",
      entry: { ...future, effectiveDate: entries[0].effectiveDate, hourlyRate: 30 } });
    expect(result).toEqual([{ ...future, effectiveDate: entries[0].effectiveDate, hourlyRate: 30 }]);
  });

  it("keeps both days when a batch moves an id then fills its original day", () => {
    const result = upsertResourceRatesForDays(entries, [
      { ...entries[0], effectiveDate: new Date("2026-08-19T12:00:00Z"), hourlyRate: 12 },
      { ...entries[0], id: "replacement", hourlyRate: 14 },
    ]);
    expect(result).toHaveLength(2);
    expect(result.find(entry => entry.id === "rate-1")?.hourlyRate).toBe(12);
    expect(result.find(entry => entry.id === "replacement")?.hourlyRate).toBe(14);
  });

  it("uses project days for ordered assignments across the UTC midnight boundary", () => {
    const result = upsertResourceRatesForDays([...entries, future], [
      { ...entries[0], id: "new-day", effectiveDate: new Date("2026-08-18T21:00:00Z"), hourlyRate: 12 },
      { ...entries[0], id: "same-project-day", effectiveDate: new Date("2026-08-19T18:00:00Z"), hourlyRate: 14 },
    ]);
    expect(result).toHaveLength(3);
    expect(result.find(entry => entry.id === "new-day")).toMatchObject({ hourlyRate: 14, effectiveDate: new Date("2026-08-19T12:00:00Z") });
    const rateOn = (date: string) => findEffectiveEntry(result, new Date(date), entry => entry.effectiveDate)?.hourlyRate;
    expect(rateOn("2026-08-18T20:59:59Z")).toBe(1000);
    expect(rateOn("2026-08-18T21:00:00Z")).toBe(14);
    expect(rateOn("2026-08-19T20:59:59Z")).toBe(14);
    expect(rateOn("2026-08-19T21:00:00Z")).toBe(20);
  });
});
