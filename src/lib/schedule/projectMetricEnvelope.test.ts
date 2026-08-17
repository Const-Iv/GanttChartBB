import { describe, expect, it } from "vitest";
import { isProjectMetricEnvelopeFresh } from "@/lib/schedule/projectMetricEnvelope";
import type { ProjectRollup } from "@/lib/types";

const rollup = (overrides: Partial<ProjectRollup> = {}): ProjectRollup => ({
  startDate: new Date("2026-07-01T00:00:00.000Z"),
  deadlineDate: new Date("2026-07-31T00:00:00.000Z"),
  baseDeadlineDate: new Date("2026-07-31T00:00:00.000Z"),
  taskCountLeaf: 10,
  projectDaysCalendar: 31,
  criticalCountLeaf: 2,
  criticalPercentLeaf: 20,
  calculatedAt: new Date("2026-07-23T12:00:00.000Z"),
  isStale: false,
  projectRevision: 8,
  scheduleRevision: 12,
  ...overrides,
});

describe("project metric revision envelope", () => {
  it("accepts all header KPI only for the current schedule revision", () => {
    expect(isProjectMetricEnvelopeFresh({ rollup: rollup(), scheduleRevision: 12 })).toBe(true);
  });

  it("rejects a delayed old rollup and an explicitly stale rollup", () => {
    expect(isProjectMetricEnvelopeFresh({ rollup: rollup(), scheduleRevision: 13 })).toBe(false);
    expect(isProjectMetricEnvelopeFresh({ rollup: rollup({ isStale: true }), scheduleRevision: 12 })).toBe(false);
  });
});
