import { describe, expect, it } from "vitest";

import { getTaskConstraintViolation } from "@/lib/gantt/taskConstraintViolation";
import { formatDateKey, getSchedulingConstraintDate, parseDateKey } from "@/lib/schedule/dates";

describe("getTaskConstraintViolation", () => {
  it("uses the first eligible finish for a new lower bound on a weekend followed by a break", () => {
    const task = {
      constraintType: "FNET" as const,
      constraintDate: parseDateKey("2026-12-13"),
      constraintMetadata: {version:1 as const,kind:"external" as const,origin:"constraint_editor",reason:"Finish",finishDayConvention:"inclusive" as const},
      breakDates: ["2026-12-14"],
    };
    expect(formatDateKey(getSchedulingConstraintDate(task)!)).toBe("2026-12-16");
    expect(formatDateKey(getSchedulingConstraintDate({...task,constraintType:"FNLT"})!)).toBe("2026-12-15");
    expect(formatDateKey(getSchedulingConstraintDate({...task,manualWorkingDates:["2026-12-13"]})!)).toBe("2026-12-15");
    expect(formatDateKey(getSchedulingConstraintDate({...task,constraintMetadata:null})!)).toBe("2026-12-13");
  });
  it("does not flag MSO when timestamps differ but the local day is the same", () => {
    const violation = getTaskConstraintViolation({
      constraintType: "MSO",
      constraintDate: new Date("2026-03-31T00:00:00.000Z"),
      actualStart: new Date(2026, 2, 31, 0, 0, 0),
      actualFinish: new Date(2026, 2, 31, 12, 0, 0),
    });

    expect(violation).toBeNull();
  });

  it("does not flag MFO when timestamps differ but the local day is the same", () => {
    const violation = getTaskConstraintViolation({
      constraintType: "MFO",
      constraintDate: new Date("2026-03-31T00:00:00+03:00"),
      actualStart: new Date("2026-03-30T12:00:00+03:00"),
      actualFinish: new Date("2026-03-31T21:30:00+03:00"),
    });

    expect(violation).toBeNull();
  });

  it("flags MSO when actual start moves to another local day", () => {
    const violation = getTaskConstraintViolation({
      constraintType: "MSO",
      constraintDate: new Date("2026-03-31T00:00:00.000Z"),
      actualStart: new Date(2026, 3, 1, 0, 0, 0),
      actualFinish: new Date(2026, 3, 1, 12, 0, 0),
    });

    expect(violation).toMatchObject({
      kind: "constraint",
      constraintType: "MSO",
    });
  });

  it("flags SNLT when actual start is later than the constraint day", () => {
    const violation = getTaskConstraintViolation({
      constraintType: "SNLT",
      constraintDate: new Date("2026-03-31T00:00:00.000Z"),
      actualStart: new Date(2026, 3, 1, 1, 0, 0),
      actualFinish: new Date(2026, 3, 2, 12, 0, 0),
    });

    expect(violation).toMatchObject({
      kind: "constraint",
      constraintType: "SNLT",
    });
  });
});
