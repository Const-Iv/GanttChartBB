import { describe, expect, it } from "vitest";

import { formatWorkHours, formatWorkHoursInput, parseWorkHours, parseWorkHoursInput } from "@/lib/workHoursFormat";

describe("formatWorkHours", () => {
  it("distinguishes unknown, zero and positive subminute work", () => {
    expect(formatWorkHours(null)).toBe("Нет данных");
    expect(formatWorkHours(undefined)).toBe("Нет данных");
    expect(formatWorkHours(NaN)).toBe("Нет данных");
    expect(formatWorkHours(0)).toBe("0:00");
    expect(formatWorkHours(1 / 120)).toBe("<1 мин");
    expect(formatWorkHours(2 / 60)).toBe("0:02");
  });

  it("keeps exact editable values separate from display rounding", () => {
    for (const hours of [0, 0.7, 1 / 30, 1 / 3600, 1e-12, 2 / 7, -1 / 120]) {
      expect(parseWorkHoursInput(formatWorkHoursInput(hours))).toBe(hours);
    }
  });
  it("formats fractional hours as H:MM with seconds rounded to the nearest minute", () => {
    expect(formatWorkHours(7 / 60)).toBe("0:07");
    expect(formatWorkHours((7 * 60 + 29) / 3600)).toBe("0:07");
    expect(formatWorkHours((7 * 60 + 30) / 3600)).toBe("0:08");
    expect(formatWorkHours(1.5)).toBe("1:30");
    expect(formatWorkHours(-7 / 60)).toBe("-0:07");
  });

  it("parses both H:MM display values and legacy decimal hour values", () => {
    expect(parseWorkHours("0:07")).toBeCloseTo(7 / 60);
    expect(parseWorkHours("0:07:29")).toBe((7 * 60 + 29) / 3600);
    expect(parseWorkHours("0:07:30")).toBe(7.5 / 60);
    expect(parseWorkHours("-1:30")).toBeCloseTo(-1.5);
    expect(parseWorkHours("1,5")).toBeCloseTo(1.5);
  });

  it("parses editable inputs without treating malformed text as zero", () => {
    expect(parseWorkHoursInput("0:07")).toBeCloseTo(7 / 60);
    expect(parseWorkHoursInput("0:07:30")).toBe(7.5 / 60);
    expect(parseWorkHoursInput("0:00:01")).toBe(1 / 3600);
    expect(parseWorkHoursInput("0,1")).toBeCloseTo(0.1);
    expect(parseWorkHoursInput("")).toBeNull();
    expect(parseWorkHoursInput("abc")).toBeNull();
  });
});
