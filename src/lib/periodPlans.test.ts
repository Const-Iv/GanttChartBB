import { describe, expect, it } from "vitest";

import { selectPreferredPeriodPlanVersion } from "@/lib/periodPlans";
import type { PeriodPlanVersionSummary } from "@/lib/types";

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
