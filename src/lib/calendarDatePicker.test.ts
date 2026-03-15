import { describe, expect, it } from "vitest";

import {
  buildCalendarRows,
  formatCalendarDate,
  isSameCalendarDay,
} from "@/lib/calendarDatePicker";

describe("calendarDatePicker", () => {
  it("builds month rows with shared week offset", () => {
    const rows = buildCalendarRows(new Date(2026, 2, 16));

    expect(rows).toHaveLength(5);
    expect(rows[0]?.cells).toEqual([null, null, null, null, 1, 2, 3]);
    expect(rows[2]?.cells).toEqual([11, 12, 13, 14, 15, 16, 17]);
  });

  it("applies external row labels without mutating dates", () => {
    const rows = buildCalendarRows(new Date(2026, 2, 16), (rowStartDate) =>
      `${rowStartDate.getFullYear()}-${rowStartDate.getMonth() + 1}-${rowStartDate.getDate()}`
    );

    expect(rows[0]?.label).toBe("2026-2-25");
    expect(rows[4]?.label).toBe("2026-3-25");
  });

  it("formats dates for compact and full triggers", () => {
    const sample = new Date(2026, 2, 16);

    expect(formatCalendarDate(sample, "short")).toBe("16.03.26");
    expect(formatCalendarDate(sample, "long")).toBe("16.03.2026");
    expect(formatCalendarDate(sample, "iso")).toBe("2026-03-16");
  });

  it("compares dates by local calendar day", () => {
    const left = new Date(2026, 2, 16, 8, 15);
    const right = new Date(2026, 2, 16, 23, 45);
    const other = new Date(2026, 2, 17, 0, 5);

    expect(isSameCalendarDay(left, right)).toBe(true);
    expect(isSameCalendarDay(left, other)).toBe(false);
    expect(isSameCalendarDay(left, null)).toBe(false);
  });
});
