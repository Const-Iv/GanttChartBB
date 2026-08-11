import { describe, expect, it } from "vitest";
import {
  buildPeriodPlanningPreviewReviewPrompt,
  createDefaultPeriodPlanningPreviewReviewSelection,
  normalizePeriodPlanningPreviewReviewSelection,
  periodPlanningPreviewApprovedRequirements,
} from "./periodPlanningPreviewReview";

describe("period planning preview design review", () => {
  it("preselects the recommended variant without opting in", () => {
    const selection = createDefaultPeriodPlanningPreviewReviewSelection();
    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId["preview-architecture"]).toBe(
      "decision-cockpit",
    );
  });

  it("drops unknown ids and keeps a valid owner comment", () => {
    const selection = normalizePeriodPlanningPreviewReviewSelection({
      enabledItemIds: ["preview-architecture", "unknown", "preview-architecture"],
      optionByItemId: { "preview-architecture": "change-register" },
      commentByItemId: {
        "preview-architecture": "Сохранить быстрый фильтр по сотруднику",
        unknown: "drop",
      },
    });

    expect(selection.enabledItemIds).toEqual(["preview-architecture"]);
    expect(selection.optionByItemId["preview-architecture"]).toBe(
      "change-register",
    );
    expect(selection.commentByItemId).toEqual({
      "preview-architecture": "Сохранить быстрый фильтр по сотруднику",
    });
  });

  it("builds the canonical implementation prompt with approved requirements", () => {
    const prompt = buildPeriodPlanningPreviewReviewPrompt({
      ...createDefaultPeriodPlanningPreviewReviewSelection(),
      enabledItemIds: ["preview-architecture"],
      optionByItemId: { "preview-architecture": "summary-first" },
      commentByItemId: {
        "preview-architecture": "Gantt-сравнение должно быть выключено по умолчанию",
      },
    });

    expect(prompt).toContain(
      "Реализуй выбранные решения design-review в проекте GanttBB.",
    );
    expect(prompt).toContain("Сводка и последствия");
    expect(prompt).not.toContain("Реестр изменений —");
    for (const requirement of periodPlanningPreviewApprovedRequirements) {
      expect(prompt).toContain(requirement);
    }
    expect(prompt).toContain(
      "Комментарий владельца: Gantt-сравнение должно быть выключено по умолчанию",
    );
    expect(prompt.indexOf("Контекст выполнения")).toBeLessThan(
      prompt.indexOf("Связь с charter"),
    );
    expect(prompt.indexOf("Связь с charter")).toBeLessThan(
      prompt.indexOf("Цель"),
    );
    expect(prompt).toContain(
      "Review-источник: /gant/design-review/period-planning-preview/",
    );
    expect(prompt).toContain(
      "Это сообщение является явной командой на реализацию",
    );
  });
});
