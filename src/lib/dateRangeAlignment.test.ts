import { describe, expect, it } from "vitest";

import { alignDateRangeOnBoundaryChange } from "@/lib/dateUtils";
import { createProjectDate } from "@/lib/schedule/projectTimeZone";

const projectDate = (day: number) => createProjectDate(2026, 7, day);

describe("alignDateRangeOnBoundaryChange", () => {
  it("moves the end to a newly selected later start", () => {
    const selected = projectDate(11);

    const result = alignDateRangeOnBoundaryChange(
      { start: projectDate(9), end: projectDate(10) },
      "start",
      selected,
    );

    expect(result.start).toBe(selected);
    expect(result.end).toBe(selected);
  });

  it("moves the start to a newly selected earlier end", () => {
    const selected = projectDate(8);

    const result = alignDateRangeOnBoundaryChange(
      { start: projectDate(9), end: projectDate(10) },
      "end",
      selected,
    );

    expect(result.start).toBe(selected);
    expect(result.end).toBe(selected);
  });

  it("changes only the selected boundary while the range remains ordered", () => {
    const originalStart = projectDate(9);
    const originalEnd = projectDate(12);
    const nextStart = projectDate(10);
    const nextEnd = projectDate(11);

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
    const selectedStart = projectDate(11);
    const selectedEnd = projectDate(8);

    expect(alignDateRangeOnBoundaryChange({ start: null, end: null }, "start", selectedStart)).toEqual({
      start: selectedStart,
      end: null,
    });
    expect(alignDateRangeOnBoundaryChange({ start: null, end: null }, "end", selectedEnd)).toEqual({
      start: null,
      end: selectedEnd,
    });
  });

  it("compares by project calendar day instead of time of day", () => {
    const originalEnd = new Date(Date.UTC(2026, 7, 10, 2));
    const selectedStart = new Date(Date.UTC(2026, 7, 10, 18));

    const result = alignDateRangeOnBoundaryChange(
      { start: projectDate(9), end: originalEnd },
      "start",
      selectedStart,
    );

    expect(result).toEqual({ start: selectedStart, end: originalEnd });
  });

  it("clears only the selected boundary", () => {
    const originalStart = projectDate(9);
    const originalEnd = projectDate(10);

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
