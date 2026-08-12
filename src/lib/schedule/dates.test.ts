import { describe, expect, it } from "vitest";

import {
  addCalendarDays,
  countWorkingDaysBetween,
  formatDateKey,
  isWorkingDay,
  parseDateKey,
  shiftWorkingDays,
} from "@/lib/schedule/dates";
import { createProjectDate } from "@/lib/schedule/projectTimeZone";

describe("project scheduling dates", () => {
  it("keeps date keys and calendar arithmetic on the fixed project calendar", () => {
    const wednesday = parseDateKey("2026-08-05");

    expect(wednesday.toISOString()).toBe("2026-08-05T12:00:00.000Z");
    expect(formatDateKey(wednesday)).toBe("2026-08-05");
    expect(formatDateKey(addCalendarDays(wednesday, 1))).toBe("2026-08-06");
    expect(formatDateKey(shiftWorkingDays(wednesday, 3))).toBe("2026-08-10");
    expect(countWorkingDaysBetween(wednesday, parseDateKey("2026-08-12"))).toBe(5);
  });

  it("uses the project day of week rather than the host timezone", () => {
    expect(isWorkingDay(createProjectDate(2026, 7, 8))).toBe(false);
    expect(isWorkingDay(createProjectDate(2026, 7, 10))).toBe(true);
  });

  it("normalizes real instants once before project-calendar iteration", () => {
    const projectSaturday = new Date("2026-08-07T21:30:00.000Z");

    expect(formatDateKey(projectSaturday)).toBe("2026-08-08");
    expect(isWorkingDay(projectSaturday)).toBe(false);
    expect(shiftWorkingDays(projectSaturday, 1).toISOString()).toBe("2026-08-10T12:00:00.000Z");
  });

  it("fails closed instead of moving invalid dates to the Unix epoch", () => {
    const invalidDate = new Date(Number.NaN);

    expect(() => addCalendarDays(invalidDate, 1)).toThrow("Invalid project date");
    expect(() => shiftWorkingDays(invalidDate, 1)).toThrow("Invalid project date");
    expect(() => countWorkingDaysBetween(invalidDate, createProjectDate(2026, 7, 10))).toThrow(
      "Invalid project date"
    );
  });
});
