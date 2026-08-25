import { describe, expect, it } from "vitest";

import {
  canRemoveAssignment,
  deriveActualHoursFromDaily,
  hasAssignmentActualFact,
  isPlannedTaskAssignment,
  normalizeActualDaily,
} from "@/lib/assignments/assignmentFactSafety";

describe("assignment fact safety", () => {
  it("protects dated, legacy and provenance-backed facts from removal", () => {
    expect(hasAssignmentActualFact({ actualHours: 2 })).toBe(true);
    expect(hasAssignmentActualFact({ actualHours: 0, actualDaily: { "2026-08-01": 1 } })).toBe(true);
    expect(hasAssignmentActualFact({ actualHours: 0, actualProvenance: { "2026-08-01": [{ sourceRowId: "r" }] as never } })).toBe(true);
    expect(canRemoveAssignment({ taskId: "t", resourceId: "r", units: 100, actualHours: 2 })).toBe(false);
    expect(canRemoveAssignment({ taskId: "t", resourceId: "r", units: 100, actualHours: 0 })).toBe(true);
  });

  it("derives and normalizes dated hours at second precision", () => {
    expect(deriveActualHoursFromDaily({ "2026-08-01": 1, "2026-08-02": 0.5 })).toBe(1.5);
    expect(normalizeActualDaily({ "2026-08-01": 1.234567, bad: 3, "2026-08-02": 0 })).toEqual({
      "2026-08-01": 1.2344444444444445,
    });
  });

  it("distinguishes a current plan assignment from a historical fact record", () => {
    expect(isPlannedTaskAssignment({ units: 100 })).toBe(true);
    expect(isPlannedTaskAssignment({ units: 0 })).toBe(false);
  });
});
