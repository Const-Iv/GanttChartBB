import { describe, expect, it } from "vitest";

import {
  createCustomPeriodPlanningRange,
  createPeriodPlanningBudgetRows,
  createPeriodPlanningRangeFromReportingPeriod,
  resolvePeriodPlanningReportingPeriods,
  updatePeriodPlanningBudgetRow,
} from "@/lib/period-planning/budgetBreakdown";
import type { ReportingPeriod } from "@/lib/types";

const period = (
  id: string,
  kind: ReportingPeriod["kind"],
  label: string,
  start: string,
  end: string,
  order: number,
  parentId: string | null = null,
): ReportingPeriod => ({
  id,
  kind,
  label,
  startDate: new Date(`${start}T00:00:00.000Z`),
  endDate: new Date(`${end}T00:00:00.000Z`),
  order,
  parentId,
});

const reportingPeriods: ReportingPeriod[] = [
  period("quarter-1", "quarter", "Q1", "2026-01-01", "2026-03-31", 1),
  period("cycle-1", "cycle", "Cycle 1", "2026-01-01", "2026-01-28", 1, "quarter-1"),
  period("cycle-2", "cycle", "Cycle 2", "2026-01-29", "2026-02-25", 2, "quarter-1"),
  period("week-1", "week", "Week 1", "2026-01-01", "2026-01-07", 1, "cycle-1"),
  period("week-2", "week", "Week 2", "2026-01-08", "2026-01-14", 2, "cycle-1"),
];

describe("period planning budget breakdown", () => {
  it("creates one budget row for week", () => {
    const rows = createPeriodPlanningBudgetRows({
      kind: "week",
      selectedPeriod: reportingPeriods[3],
      reportingPeriods,
      totalBudget: 1200,
    });

    expect(rows).toEqual([
      {
        id: "week-1",
        label: "Week 1",
        startDate: "2026-01-01",
        endDate: "2026-01-07",
        budget: 1200,
      },
    ]);
  });

  it("creates week rows for cycle without synthetic periods", () => {
    const rows = createPeriodPlanningBudgetRows({
      kind: "cycle",
      selectedPeriod: reportingPeriods[1],
      reportingPeriods,
      totalBudget: 1000,
    });

    expect(rows.map((row) => row.id)).toEqual(["week-1", "week-2"]);
    expect(rows.map((row) => row.budget)).toEqual([500, 500]);
  });

  it("creates cycle rows for quarter", () => {
    const rows = createPeriodPlanningBudgetRows({
      kind: "quarter",
      selectedPeriod: reportingPeriods[0],
      reportingPeriods,
      totalBudget: 1000.01,
    });

    expect(rows.map((row) => row.id)).toEqual(["cycle-1", "cycle-2"]);
    expect(rows.map((row) => row.budget)).toEqual([500.01, 500]);
  });

  it("returns empty state when reporting periods are absent for selected kind", () => {
    const state = resolvePeriodPlanningReportingPeriods({
      kind: "quarter",
      reportingPeriods: reportingPeriods.filter((item) => item.kind !== "quarter"),
      selectedPeriodId: "missing",
    });

    expect(state.availablePeriods).toEqual([]);
    expect(state.selectedPeriodId).toBe("");
    expect(state.emptyStateReason).toContain("Настройте отчетные периоды");
  });

  it("keeps custom range available and defaults start date to injected today", () => {
    const range = createCustomPeriodPlanningRange({
      clock: () => new Date(2026, 4, 18),
    });
    const rows = createPeriodPlanningBudgetRows({
      kind: "custom",
      reportingPeriods: [],
      totalBudget: 350,
      customRange: range,
    });

    expect(range.startDate).toBe("2026-05-18");
    expect(rows).toEqual([
      {
        id: "custom",
        label: "Произвольный диапазон",
        startDate: "2026-05-18",
        endDate: "2026-05-18",
        budget: 350,
      },
    ]);
  });

  it("manual sub-period budget edits recalculate parent total", () => {
    const rows = createPeriodPlanningBudgetRows({
      kind: "cycle",
      selectedPeriod: reportingPeriods[1],
      reportingPeriods,
      totalBudget: 1000,
    });

    const updated = updatePeriodPlanningBudgetRow(rows, "week-2", 777.77);

    expect(updated.rows.map((row) => row.budget)).toEqual([500, 777.77]);
    expect(updated.totalBudget).toBe(1277.77);
  });

  it("builds ranges only from reporting periods", () => {
    const range = createPeriodPlanningRangeFromReportingPeriod("cycle", reportingPeriods[1]);

    expect(range).toEqual({
      kind: "cycle",
      id: "cycle-1",
      label: "Cycle 1",
      startDate: "2026-01-01",
      endDate: "2026-01-28",
    });
  });
});
