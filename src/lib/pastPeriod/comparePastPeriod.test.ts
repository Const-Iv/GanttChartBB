import { describe, expect, it } from "vitest";
import { __internal, buildAnalysisPlanDailyMap } from "@/lib/pastPeriod/comparePastPeriod";
import type { ReportingPeriod } from "@/lib/types";

describe("buildAnalysisPlanDailyMap", () => {
  it("extracts plan totals and distributes by cycle dates", () => {
    const analysisMarkdown = [
      "# План 5 цикл",
      "",
      "**5 цикл**",
      "**23.07-19.08**",
      "**Дата расчета 10.08**",
      "",
      "# **Общие расчеты:**",
      "",
      "Общее затраченное время за цикл - 580 ч 00 мин  ",
      "Общий затраченный бюджет за цикл -  $7018  ",
      "",
    ].join("\n");

    const reportingPeriods: ReportingPeriod[] = [
      {
        id: "cycle-5",
        kind: "cycle",
        label: "Цикл 5",
        startDate: new Date(2025, 6, 23), // 2025-07-23
        endDate: new Date(2025, 7, 19), // 2025-08-19
        order: 5,
        parentId: "quarter-2",
      },
    ];

    const result = buildAnalysisPlanDailyMap({ analysisMarkdown, reportingPeriods });
    const parsed = __internal.parseAnalysisCycles(analysisMarkdown);
    expect(parsed.length).toBeGreaterThan(0);
    const plan = parsed.find(c => c.kind === "plan" && c.cycleNumber === 5);
    expect(plan?.totals.totalHours).toBeGreaterThan(0);
    expect(plan?.totals.totalCost).toBeGreaterThan(0);
    expect(result.hasAnyPlan).toBe(true);
    expect(result.totals.hours).toBeGreaterThan(0);
    expect(result.totals.cost).toBeGreaterThan(0);
    expect(Object.keys(result.hoursByDateKey).length).toBe(28);
    expect(Object.keys(result.costByDateKey).length).toBe(28);
  });
});

