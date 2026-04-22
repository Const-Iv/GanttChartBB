import { describe, expect, it } from "vitest";

import { resolveTeamPlanRange, selectPreferredPeriodPlanVersion } from "@/lib/periodPlans";
import type { PeriodPlanVersionSummary, ReportingPeriod } from "@/lib/types";

const reportingPeriods: ReportingPeriod[] = [
  {
    id: "week-1",
    kind: "week",
    label: "Week 1",
    startDate: new Date("2026-03-02T00:00:00.000Z"),
    endDate: new Date("2026-03-08T00:00:00.000Z"),
    order: 1,
    parentId: null,
  },
  {
    id: "cycle-1",
    kind: "cycle",
    label: "Cycle 1",
    startDate: new Date("2026-03-02T00:00:00.000Z"),
    endDate: new Date("2026-03-15T00:00:00.000Z"),
    order: 1,
    parentId: null,
  },
];

const buildSummary = (overrides: Partial<PeriodPlanVersionSummary>): PeriodPlanVersionSummary => ({
  id: overrides.id || "plan-1",
  kind: overrides.kind || "week",
  rangeId: overrides.rangeId || "week-1",
  label: overrides.label || "Week 1",
  status: overrides.status || "draft",
  baselineId: overrides.baselineId || "baseline-1",
  source: overrides.source || "generated",
  startDate: overrides.startDate || new Date("2026-03-02T00:00:00.000Z"),
  endDate: overrides.endDate || new Date("2026-03-08T00:00:00.000Z"),
  createdAt: overrides.createdAt || new Date("2026-03-01T10:00:00.000Z"),
  updatedAt: overrides.updatedAt || new Date("2026-03-01T10:00:00.000Z"),
  publishedAt: overrides.publishedAt ?? null,
});

describe("selectPreferredPeriodPlanVersion", () => {
  it("prefers latest published version over newer drafts", () => {
    const result = selectPreferredPeriodPlanVersion([
      buildSummary({
        id: "draft-new",
        status: "draft",
        createdAt: new Date("2026-03-05T10:00:00.000Z"),
      }),
      buildSummary({
        id: "published",
        status: "published",
        createdAt: new Date("2026-03-04T10:00:00.000Z"),
        publishedAt: new Date("2026-03-04T11:00:00.000Z"),
      }),
    ]);

    expect(result?.id).toBe("published");
  });

  it("falls back to latest draft when there is no published version", () => {
    const result = selectPreferredPeriodPlanVersion([
      buildSummary({
        id: "draft-old",
        status: "draft",
        createdAt: new Date("2026-03-01T10:00:00.000Z"),
      }),
      buildSummary({
        id: "draft-new",
        status: "draft",
        createdAt: new Date("2026-03-05T10:00:00.000Z"),
      }),
    ]);

    expect(result?.id).toBe("draft-new");
  });
});

describe("resolveTeamPlanRange", () => {
  it("builds daily team plan label from selected date", () => {
    const range = resolveTeamPlanRange({
      kind: "day",
      reportingPeriods,
      dayDate: new Date("2026-03-27T00:00:00.000Z"),
    });

    expect(range?.label).toBe("Daily План 27.03.26");
    expect(range?.startDate.getFullYear()).toBe(2026);
    expect(range?.startDate.getMonth()).toBe(2);
    expect(range?.startDate.getDate()).toBe(27);
    expect(range?.endDate.getFullYear()).toBe(2026);
    expect(range?.endDate.getMonth()).toBe(2);
    expect(range?.endDate.getDate()).toBe(27);
  });

  it("builds weekly team plan from any date inside the reporting week", () => {
    const range = resolveTeamPlanRange({
      kind: "week",
      reportingPeriods,
      dayDate: new Date("2026-03-27T00:00:00.000Z"),
    });

    expect(range?.id).toBe("reporting-week-2026-03-25");
    expect(range?.label).toBe("Weekly План ОГ 25/26 · 4.3.4");
    expect(range?.startDate.getFullYear()).toBe(2026);
    expect(range?.startDate.getMonth()).toBe(2);
    expect(range?.startDate.getDate()).toBe(25);
    expect(range?.endDate.getFullYear()).toBe(2026);
    expect(range?.endDate.getMonth()).toBe(2);
    expect(range?.endDate.getDate()).toBe(31);
  });

  it("builds quarter team plan from canonical period id", () => {
    const range = resolveTeamPlanRange({
      kind: "quarter",
      reportingPeriods: [],
      periodId: "reporting-quarter-2026-04-01",
    });

    expect(range?.id).toBe("reporting-quarter-2026-04-01");
    expect(range?.label).toBe("Quarter План ОГ 26/27 · Q1");
    expect(range?.startDate).toEqual(new Date(2026, 3, 1));
    expect(range?.endDate).toEqual(new Date(2026, 6, 21));
  });
});
