import { describe, expect, it } from "vitest";

import { getTaskConstraintViolation } from "@/lib/gantt/taskConstraintViolation";

describe("getTaskConstraintViolation", () => {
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
