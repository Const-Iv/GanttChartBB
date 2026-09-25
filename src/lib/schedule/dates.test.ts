import { describe, expect, it } from "vitest";

import {
  addCalendarDays,
  countWorkingDaysBetween,
  formatDateKey,
  getTaskWorkingDates,
  isWorkingDay,
  parseDateKey,
  shiftWorkingDays,
} from "@/lib/schedule/dates";
import { createProjectDate } from "@/lib/schedule/projectTimeZone";
import backendPlans from "../../../backend/src/periodPlans";
import type { Task } from "@/lib/types";

describe("project scheduling dates", () => {
  it("keeps frontend and backend working days identical across boundaries and explicit calendar exceptions", () => {
    for (const start of ["2026-08-07T21:30:00Z", "2028-02-28T12:00:00Z", "2026-12-31T12:00:00Z"]) {
      for (const duration of [1, 9, 366]) {
        const task = { startDate: new Date(start), duration,
          breakDates: ["2026-08-10", "2028-02-29"], manualWorkingDates: ["2026-08-08", "2027-01-02"] } as Task;
        expect(backendPlans.getTaskWorkingDateKeys(task)).toEqual(getTaskWorkingDates(task).map(formatDateKey));
      }
    }
  });
  it("keeps date keys and calendar arithmetic on the fixed project calendar", () => {
    const wednesday = parseDateKey("2026-08-05");

    expect(wednesday.toISOString()).toBe("2026-08-05T12:00:00.000Z");
    expect(formatDateKey(wednesday)).toBe("2026-08-05");
    expect(formatDateKey(addCalendarDays(wednesday, 1))).toBe("2026-08-06");
    expect(formatDateKey(shiftWorkingDays(wednesday, 3))).toBe("2026-08-10");
    expect(countWorkingDaysBetween(wednesday, parseDateKey("2026-08-12"))).toBe(5);
  });

  it("refreshes every calendar input and protects cached dates from caller edits", () => {
    const task = { startDate: parseDateKey("2026-09-04"), duration: 2, breakDates: [], manualWorkingDates: [] } as unknown as Task;
    const collect = () => backendPlans.getTaskWorkingDateKeys(task);
    expect(collect()).toEqual(["2026-09-04", "2026-09-07"]);
    collect().push("2099-01-01");
    expect(collect()).toEqual(["2026-09-04", "2026-09-07"]);
    task.manualWorkingDates!.push("2026-09-05");
    expect(collect()).toEqual(["2026-09-04", "2026-09-05"]);
    task.breakDates!.push("2026-09-04");
    expect(collect()).toEqual(["2026-09-05", "2026-09-07"]);
    task.duration = 3;
    expect(collect()).toEqual(["2026-09-05", "2026-09-07", "2026-09-08"]);
    task.startDate.setUTCDate(7);
    expect(collect()).toEqual(["2026-09-07", "2026-09-08", "2026-09-09"]);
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
