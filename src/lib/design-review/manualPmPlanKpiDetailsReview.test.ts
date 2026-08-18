import { describe, expect, it } from "vitest";

import {
  buildManualPmPlanKpiDetailsReviewPrompt,
  createDefaultManualPmPlanKpiDetailsReviewSelection,
  manualPmPlanKpiDetailsReviewItems,
  normalizeManualPmPlanKpiDetailsReviewSelection,
} from "./manualPmPlanKpiDetailsReview";

describe("manual PM plan KPI details design review", () => {
  it("preselects one recommended option without opting in", () => {
    const selection = createDefaultManualPmPlanKpiDetailsReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId["period-date-labels"]).toBe("inline-inclusive-range");
    expect(selection.optionByItemId["preview-kpi-metrics"]).toBe("two-metric-bands");
    for (const item of manualPmPlanKpiDetailsReviewItems) {
      expect(item.options.filter((option) => option.recommended)).toHaveLength(1);
    }
  });

  it("drops stale ids and preserves valid comments", () => {
    const selection = normalizeManualPmPlanKpiDetailsReviewSelection({
      enabledItemIds: ["preview-kpi-metrics", "unknown", "preview-kpi-metrics"],
      optionByItemId: {
        "preview-kpi-metrics": "single-seven-metric-grid",
        unknown: "anything",
      },
      commentByItemId: {
        "preview-kpi-metrics": "Бюджет показывать в валюте проекта",
        unknown: "drop",
      },
    });

    expect(selection.enabledItemIds).toEqual(["preview-kpi-metrics"]);
    expect(selection.optionByItemId["preview-kpi-metrics"]).toBe("single-seven-metric-grid");
    expect(selection.commentByItemId).toEqual({
      "preview-kpi-metrics": "Бюджет показывать в валюте проекта",
    });
  });

  it("builds the canonical prompt from opted-in decisions only", () => {
    const prompt = buildManualPmPlanKpiDetailsReviewPrompt({
      ...createDefaultManualPmPlanKpiDetailsReviewSelection(),
      enabledItemIds: ["period-date-labels", "preview-kpi-metrics"],
      commentByItemId: {
        "period-date-labels": "Диапазон нужен прямо в option",
      },
    });

    expect(prompt).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(prompt).toContain(
      "Как показывать даты выбранного KPI-периода — Название + диапазон в одной строке",
    );
    expect(prompt).toContain(
      "Как добавить управленческие KPI в проверку ручного плана — Две компактные строки показателей",
    );
    expect(prompt).toContain("Комментарий владельца: Диапазон нужен прямо в option");
    expect(prompt).toContain(
      "Review-источник: /gant/design-review/manual-pm-plan-kpi-details/",
    );
    expect(prompt).toContain("из одного серверного расчёта/формулы");
    expect(prompt).toContain("обе границы включительно");
    expect(prompt.indexOf("Контекст выполнения")).toBeLessThan(
      prompt.indexOf("Связь с charter"),
    );
    expect(prompt).toContain("Это сообщение является явной командой на реализацию");
  });
});
