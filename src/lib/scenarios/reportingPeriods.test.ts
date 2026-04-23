import { describe, expect, it } from "vitest";

import { resolveScenarioPlanningReportingPeriods } from "@/lib/scenarios/reportingPeriods";
import type { ReportingPeriod } from "@/lib/types";

const storedPeriods: ReportingPeriod[] = [
  {
    id: "stored-cycle-1",
    kind: "cycle",
    label: "Stored cycle 1",
    startDate: new Date(2026, 4, 4),
    endDate: new Date(2026, 4, 17),
    order: 1,
  },
];

const canonicalPeriods: ReportingPeriod[] = [
  {
    id: "canonical-cycle-1",
    kind: "cycle",
    label: "Canonical cycle 1",
    startDate: new Date(2026, 3, 29),
    endDate: new Date(2026, 4, 26),
    order: 1,
  },
];

describe("resolveScenarioPlanningReportingPeriods", () => {
  it("prefers canonical cycles when they are available", () => {
    const result = resolveScenarioPlanningReportingPeriods({
      reportingPeriods: storedPeriods,
      canonicalReportingPeriods: canonicalPeriods,
    });

    expect(result).toBe(canonicalPeriods);
  });

  it("falls back to stored periods when canonical cycles are unavailable", () => {
    const result = resolveScenarioPlanningReportingPeriods({
      reportingPeriods: storedPeriods,
      canonicalReportingPeriods: [],
    });

    expect(result).toBe(storedPeriods);
  });
});
