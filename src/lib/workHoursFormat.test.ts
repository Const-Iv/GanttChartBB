import { describe, expect, it } from "vitest";

import { formatWorkHours, parseWorkHours, parseWorkHoursInput } from "@/lib/workHoursFormat";

describe("formatWorkHours", () => {
  it("formats fractional hours as H:MM with seconds rounded to the nearest minute", () => {
    expect(formatWorkHours(7 / 60)).toBe("0:07");
    expect(formatWorkHours((7 * 60 + 29) / 3600)).toBe("0:07");
    expect(formatWorkHours((7 * 60 + 30) / 3600)).toBe("0:08");
    expect(formatWorkHours(1.5)).toBe("1:30");
    expect(formatWorkHours(-7 / 60)).toBe("-0:07");
  });

  it("parses both H:MM display values and legacy decimal hour values", () => {
    expect(parseWorkHours("0:07")).toBeCloseTo(7 / 60);
    expect(parseWorkHours("0:07:29")).toBeCloseTo(7 / 60);
    expect(parseWorkHours("0:07:30")).toBeCloseTo(8 / 60);
    expect(parseWorkHours("-1:30")).toBeCloseTo(-1.5);
    expect(parseWorkHours("1,5")).toBeCloseTo(1.5);
  });

  it("parses editable inputs without treating malformed text as zero", () => {
    expect(parseWorkHoursInput("0:07")).toBeCloseTo(7 / 60);
    expect(parseWorkHoursInput("0:07:30")).toBeCloseTo(8 / 60);
    expect(parseWorkHoursInput("0,1")).toBeCloseTo(0.1);
    expect(parseWorkHoursInput("")).toBeNull();
    expect(parseWorkHoursInput("abc")).toBeNull();
  });
});
