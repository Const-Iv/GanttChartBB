import { describe, expect, it } from "vitest";

import { resolveResourceLoadMetric } from "@/lib/resources/resourceLoadMetric";

describe("resource load metric modes", () => {
  it("keeps plan independent from imported actual hours", () => {
    expect(resolveResourceLoadMetric({
      mode: "plan",
      dateKey: "2026-07-20",
      plannedHours: 6,
      actualHours: 3,
    })).toMatchObject({ hours: 6, source: "plan", completeness: "complete" });
  });

  it("does not substitute plan when actual data is missing", () => {
    expect(resolveResourceLoadMetric({
      mode: "actual",
      dateKey: "2026-07-20",
      plannedHours: 6,
    })).toMatchObject({ hours: null, source: "actual", completeness: "missing" });
  });

  it("switches hybrid strictly at the explicit boundary", () => {
    expect(resolveResourceLoadMetric({
      mode: "hybrid",
      dateKey: "2026-07-20",
      dataBoundaryKey: "2026-07-20",
      plannedHours: 6,
      actualHours: 3,
    })).toMatchObject({ hours: 3, source: "actual", formulaVersion: "load-hybrid/v2-boundary" });
    expect(resolveResourceLoadMetric({
      mode: "hybrid",
      dateKey: "2026-07-21",
      dataBoundaryKey: "2026-07-20",
      plannedHours: 6,
      actualHours: 3,
    })).toMatchObject({ hours: 6, source: "plan", formulaVersion: "load-hybrid/v2-boundary" });
  });

  it("rejects a hybrid calculation without a boundary", () => {
    expect(() => resolveResourceLoadMetric({
      mode: "hybrid",
      dateKey: "2026-07-20",
      plannedHours: 6,
      actualHours: 3,
    })).toThrow(/explicit data boundary/);
  });
});
