import { describe, expect, it } from "vitest";

import {
  buildPmPlanSaveVisibilityReviewPrompt,
  createDefaultPmPlanSaveVisibilityReviewSelection,
  normalizePmPlanSaveVisibilityReviewSelection,
  PM_PLAN_SAVE_VISIBILITY_REVIEW_ROUTE,
} from "./pmPlanSaveVisibilityReview";

describe("PM plan save visibility design review", () => {
  it("preselects recommendations without opting them in", () => {
    const selection = createDefaultPmPlanSaveVisibilityReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId).toEqual({
      "saved-plan-discovery": "receipt-and-exact-focus",
      "current-week-kpi-default": "canonical-current-week-with-project-fallback",
    });
  });

  it("drops unknown decisions and keeps owner comments", () => {
    const selection = normalizePmPlanSaveVisibilityReviewSelection({
      enabledItemIds: ["saved-plan-discovery", "unknown", "saved-plan-discovery"],
      optionByItemId: { "saved-plan-discovery": "receipt-and-exact-focus" },
      commentByItemId: {
        "saved-plan-discovery": "Покажите имя версии",
        unknown: "drop",
      },
    });

    expect(selection.enabledItemIds).toEqual(["saved-plan-discovery"]);
    expect(selection.commentByItemId).toEqual({
      "saved-plan-discovery": "Покажите имя версии",
    });
  });

  it("uses the shared implementation prompt and exact opted-in scope", () => {
    const prompt = buildPmPlanSaveVisibilityReviewPrompt({
      ...createDefaultPmPlanSaveVisibilityReviewSelection(),
      enabledItemIds: ["saved-plan-discovery", "current-week-kpi-default"],
      commentByItemId: {
        "current-week-kpi-default": "Не выбирать соседнюю неделю",
      },
    });

    expect(prompt).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(prompt).toContain("Адресный receipt и точная карточка версии");
    expect(prompt).toContain("Текущая каноническая неделя, иначе весь проект");
    expect(prompt).toContain("Комментарий владельца: Не выбирать соседнюю неделю");
    expect(prompt).toContain(`Review-источник: ${PM_PLAN_SAVE_VISIBILITY_REVIEW_ROUTE}`);
    expect(prompt.indexOf("Контекст выполнения")).toBeLessThan(
      prompt.indexOf("Связь с charter"),
    );
    expect(prompt).toContain("Не создавай новый worktree");
    expect(prompt).toContain("сохрани все посторонние изменения");
    expect(prompt).toContain("Это сообщение является явной командой на реализацию");
  });
});
