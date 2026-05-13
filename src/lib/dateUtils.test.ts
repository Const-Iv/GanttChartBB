import { describe, it, expect } from "vitest";
import {
  findEffectiveEntry,
  getCalendarDaySpanInclusive,
  isSameLocalDay,
  normalizeToLocalMidnight,
  normalizeToUTCMidnight,
} from "@/lib/dateUtils";

const formatLocalKey = (date: Date) => {
  const normalized = normalizeToLocalMidnight(date);
  const year = normalized.getFullYear();
  const month = String(normalized.getMonth() + 1).padStart(2, "0");
  const day = String(normalized.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

describe("dateUtils", () => {
  it("normalizeToLocalMidnight clears local time", () => {
    const date = new Date(2026, 0, 5, 15, 30, 45, 123);
    const normalized = normalizeToLocalMidnight(date);
    expect(normalized.getHours()).toBe(0);
    expect(normalized.getMinutes()).toBe(0);
    expect(normalized.getSeconds()).toBe(0);
    expect(normalized.getMilliseconds()).toBe(0);
    expect(formatLocalKey(normalized)).toBe(formatLocalKey(date));
  });

  it("normalizeToUTCMidnight clears UTC time", () => {
    const date = new Date(Date.UTC(2026, 0, 5, 12, 45, 30));
    const normalized = normalizeToUTCMidnight(date);
    expect(normalized.getUTCHours()).toBe(0);
    expect(normalized.getUTCMinutes()).toBe(0);
    expect(normalized.getUTCSeconds()).toBe(0);
    expect(normalized.getUTCMilliseconds()).toBe(0);
    expect(normalized.getUTCFullYear()).toBe(date.getUTCFullYear());
    expect(normalized.getUTCMonth()).toBe(date.getUTCMonth());
    expect(normalized.getUTCDate()).toBe(date.getUTCDate());
  });

  it("isSameLocalDay compares by local date", () => {
    const morning = new Date(2026, 0, 5, 9, 0, 0);
    const evening = new Date(2026, 0, 5, 21, 30, 0);
    const nextDay = new Date(2026, 0, 6, 1, 0, 0);
    expect(isSameLocalDay(morning, evening)).toBe(true);
    expect(isSameLocalDay(morning, nextDay)).toBe(false);
  });

  it("findEffectiveEntry returns the last entry by local day", () => {
    const entries = [
      { id: "e1", effectiveDate: new Date(2026, 0, 5, 23, 59) },
      { id: "e2", effectiveDate: new Date(2026, 0, 6, 1, 0) },
      { id: "e3", effectiveDate: new Date(2026, 0, 7, 0, 5) },
    ];
    const target = new Date(2026, 0, 6, 12, 0);
    const matched = findEffectiveEntry(entries, target, entry => entry.effectiveDate);
    expect(matched?.id).toBe("e2");
  });

  it("findEffectiveEntry uses the latest timestamp when entries share a local day", () => {
    const entries = [
      { id: "later", effectiveDate: new Date(2026, 3, 23, 22, 0) },
      { id: "earlier", effectiveDate: new Date(2026, 3, 23, 14, 29) },
    ];
    const target = new Date(2026, 3, 27, 12, 0);
    const matched = findEffectiveEntry(entries, target, entry => entry.effectiveDate);
    expect(matched?.id).toBe("later");
  });

  it("findEffectiveEntry returns null when no entries apply", () => {
    const entries = [{ id: "e1", effectiveDate: new Date(2026, 0, 10, 0, 0) }];
    const target = new Date(2026, 0, 5, 12, 0);
    const matched = findEffectiveEntry(entries, target, entry => entry.effectiveDate);
    expect(matched).toBeNull();
  });

  it("getCalendarDaySpanInclusive counts both boundary days", () => {
    const start = new Date(2026, 2, 5, 23, 30);
    const end = new Date(2026, 2, 26, 1, 10);
    expect(getCalendarDaySpanInclusive(start, end)).toBe(22);
  });

  it("getCalendarDaySpanInclusive keeps minimum span for inverse range", () => {
    const start = new Date(2026, 2, 26, 12, 0);
    const end = new Date(2026, 2, 5, 12, 0);
    expect(getCalendarDaySpanInclusive(start, end)).toBe(1);
  });
});
