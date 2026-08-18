import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const pageSource = () =>
  readFileSync(
    resolve(process.cwd(), "src/app/design-review/manual-pm-plan-kpi-details/page.tsx"),
    "utf8",
  );

describe("manual PM plan KPI details design review page", () => {
  it("shows current evidence and rendered options for both decisions", () => {
    const source = pageSource();

    expect(source).toContain("manualPmPlanKpiDetailsReviewItems.map");
    expect(source).toContain("CurrentPeriodSelector");
    expect(source).toContain("CurrentMetricSummary");
    expect(source).toContain("InclusivePeriodSelector");
    expect(source).toContain("MetricSummaryOption");
    expect(source).toContain("ОГ 26/27 · 2.2.1 · 19.08.2026–25.08.2026");
    expect(source).toContain("Даты «с» и «по» входят в отчётный период");
    expect(source).toContain("basis-full");
    expect(source).toContain("Плановый прогресс проекта");
    expect(source).toContain("Плановый бюджет");
    expect(source).toContain("Стоимость 1% проекта");
    expect(source).toContain("Тот же расчёт, что в Аналитике");
    expect(source).toContain("Взять в работу");
    expect(source).toContain("Комментарий владельца к решению");
  });

  it("persists decisions and implements the canonical prompt copy fallback", () => {
    const source = pageSource();

    expect(source).toContain("MANUAL_PM_PLAN_KPI_DETAILS_REVIEW_STORAGE_KEY");
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("promptRef.current.focus()");
    expect(source).toContain("promptRef.current.select()");
    expect(source).toContain("Cmd/Ctrl+C");
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("bg-white");
    expect(source).toContain("text-sm leading-6 text-black");
    expect(source).toContain("overflow-x-clip");
  });
});
