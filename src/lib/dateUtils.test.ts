import { describe, it, expect } from "vitest";
import {
  findEffectiveEntry,
  createEffectiveEntryResolver,
  getCalendarDaySpanInclusive,
  isSameLocalDay,
  normalizeToProjectDate,
  normalizeToLocalMidnight,
  normalizeToUTCMidnight,
} from "@/lib/dateUtils";
import { formatProjectDateKey, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";

const formatBusinessKey = (date: Date) => formatProjectDateKey(normalizeToLocalMidnight(date));

describe("dateUtils", () => {
  it("prepares dated history once and keeps stable same-day ties without changing the input", () => {
    const rows = [
      { value: 3, date: new Date("2026-03-20T12:00:00Z") },
      { value: 1, date: new Date("2026-03-16T01:00:00Z") },
      { value: 2, date: new Date("2026-03-16T02:00:00Z") },
      { value: 4, date: new Date("2026-03-16T02:00:00Z") },
    ];
    const before = structuredClone(rows);
    let reads = 0;
    const resolve = createEffectiveEntryResolver(rows, row => { reads += 1; return row.date; });
    for (let day = 14; day < 24; day += 1) {
      const date = new Date(Date.UTC(2026, 2, day, 12));
      expect(resolve(date)).toBe(findEffectiveEntry(rows, date, row => row.date));
    }
    expect(reads).toBe(rows.length);
    expect(rows).toEqual(before);
    expect(createEffectiveEntryResolver([], row => row)(new Date())).toBeNull();
    expect(() => resolve(new Date(Number.NaN))).toThrow(RangeError);
    expect(() => createEffectiveEntryResolver([new Date(Number.NaN)], row => row)(new Date())).toThrow(RangeError);
  });

  it("normalizes business dates to the stable UTC+3 calendar anchor", () => {
    const date = new Date("2026-01-05T21:30:45.123Z");
    const normalized = normalizeToProjectDate(date);

    expect(normalized.toISOString()).toBe("2026-01-06T12:00:00.000Z");
    expect(normalizeToLocalMidnight(date)).toEqual(normalized);
  });

  it("keeps the compatibility normalizer on the same project day", () => {
    const date = new Date("2026-01-05T10:30:45.123Z");
    const normalized = normalizeToLocalMidnight(date);
    expect(normalized.toISOString()).toBe("2026-01-05T12:00:00.000Z");
    expect(formatBusinessKey(normalized)).toBe(formatBusinessKey(date));
  });

  it("rejects invalid business dates instead of silently mapping them to the Unix epoch", () => {
    const invalid = new Date(Number.NaN);

    expect(() => normalizeToProjectDate(invalid)).toThrowError("Invalid project date.");
    expect(isSameLocalDay(invalid, invalid)).toBe(false);
    expect(() => getCalendarDaySpanInclusive(invalid, parseProjectDateKey("2026-01-05")))
      .toThrowError("Invalid project date.");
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

  it("isSameLocalDay compares by the fixed project calendar day", () => {
    const morning = new Date("2026-01-05T00:00:00.000Z");
    const evening = new Date("2026-01-05T20:59:59.000Z");
    const nextDay = new Date("2026-01-05T21:00:00.000Z");
    expect(isSameLocalDay(morning, evening)).toBe(true);
    expect(isSameLocalDay(morning, nextDay)).toBe(false);
  });

  it("findEffectiveEntry returns the last entry by project day", () => {
    const entries = [
      { id: "e1", effectiveDate: new Date("2026-01-05T20:59:00.000Z") },
      { id: "e2", effectiveDate: new Date("2026-01-05T21:00:00.000Z") },
      { id: "e3", effectiveDate: new Date("2026-01-06T21:00:00.000Z") },
    ];
    const target = new Date("2026-01-06T12:00:00.000Z");
    const matched = findEffectiveEntry(entries, target, entry => entry.effectiveDate);
    expect(matched?.id).toBe("e2");
  });

  it("findEffectiveEntry uses the latest timestamp when entries share a project day", () => {
    const entries = [
      { id: "later", effectiveDate: new Date("2026-04-23T19:00:00.000Z") },
      { id: "earlier", effectiveDate: new Date("2026-04-23T11:29:00.000Z") },
    ];
    const target = parseProjectDateKey("2026-04-27");
    const matched = findEffectiveEntry(entries, target, entry => entry.effectiveDate);
    expect(matched?.id).toBe("later");
  });

  it("findEffectiveEntry returns null when no entries apply", () => {
    const entries = [{ id: "e1", effectiveDate: parseProjectDateKey("2026-01-10") }];
    const target = parseProjectDateKey("2026-01-05");
    const matched = findEffectiveEntry(entries, target, entry => entry.effectiveDate);
    expect(matched).toBeNull();
  });

  it("getCalendarDaySpanInclusive counts both boundary days", () => {
    const start = new Date("2026-03-05T20:30:00.000Z");
    const end = new Date("2026-03-25T22:10:00.000Z");
    expect(getCalendarDaySpanInclusive(start, end)).toBe(22);
  });

  it("getCalendarDaySpanInclusive keeps minimum span for inverse range", () => {
    const start = parseProjectDateKey("2026-03-26");
    const end = parseProjectDateKey("2026-03-05");
    expect(getCalendarDaySpanInclusive(start, end)).toBe(1);
  });
});
