import { describe, expect, it } from "vitest";

import { alignDateRangeOnBoundaryChange } from "@/lib/dateUtils";

describe("alignDateRangeOnBoundaryChange", () => {
  it("moves the end to a newly selected later start", () => {
    const selected = new Date(2026, 7, 11);

    const result = alignDateRangeOnBoundaryChange(
      { start: new Date(2026, 7, 9), end: new Date(2026, 7, 10) },
      "start",
      selected,
    );

    expect(result.start).toBe(selected);
    expect(result.end).toBe(selected);
  });

  it("moves the start to a newly selected earlier end", () => {
    const selected = new Date(2026, 7, 8);

    const result = alignDateRangeOnBoundaryChange(
      { start: new Date(2026, 7, 9), end: new Date(2026, 7, 10) },
      "end",
      selected,
    );

    expect(result.start).toBe(selected);
    expect(result.end).toBe(selected);
  });

  it("changes only the selected boundary while the range remains ordered", () => {
    const originalStart = new Date(2026, 7, 9);
    const originalEnd = new Date(2026, 7, 12);
    const nextStart = new Date(2026, 7, 10);
    const nextEnd = new Date(2026, 7, 11);

    expect(alignDateRangeOnBoundaryChange({ start: originalStart, end: originalEnd }, "start", nextStart)).toEqual({
      start: nextStart,
      end: originalEnd,
    });
    expect(alignDateRangeOnBoundaryChange({ start: originalStart, end: originalEnd }, "end", nextEnd)).toEqual({
      start: originalStart,
      end: nextEnd,
    });
  });

  it("does not fill an empty opposite boundary", () => {
    const selectedStart = new Date(2026, 7, 11);
    const selectedEnd = new Date(2026, 7, 8);

    expect(alignDateRangeOnBoundaryChange({ start: null, end: null }, "start", selectedStart)).toEqual({
      start: selectedStart,
      end: null,
    });
    expect(alignDateRangeOnBoundaryChange({ start: null, end: null }, "end", selectedEnd)).toEqual({
      start: null,
      end: selectedEnd,
    });
  });

  it("compares by local calendar day instead of time of day", () => {
    const originalEnd = new Date(2026, 7, 10, 8, 0);
    const selectedStart = new Date(2026, 7, 10, 20, 0);

    const result = alignDateRangeOnBoundaryChange(
      { start: new Date(2026, 7, 9), end: originalEnd },
      "start",
      selectedStart,
    );

    expect(result).toEqual({ start: selectedStart, end: originalEnd });
  });

  it("clears only the selected boundary", () => {
    const originalStart = new Date(2026, 7, 9);
    const originalEnd = new Date(2026, 7, 10);

    expect(alignDateRangeOnBoundaryChange({ start: originalStart, end: originalEnd }, "start", null)).toEqual({
      start: null,
      end: originalEnd,
    });
    expect(alignDateRangeOnBoundaryChange({ start: originalStart, end: originalEnd }, "end", null)).toEqual({
      start: originalStart,
      end: null,
    });
  });
});
