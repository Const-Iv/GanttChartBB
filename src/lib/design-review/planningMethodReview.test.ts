import { describe, expect, it } from "vitest";
import {
  buildPlanningMethodReviewPrompt,
  createDefaultPlanningMethodReviewSelection,
  normalizePlanningMethodReviewSelection,
} from "./planningMethodReview";

describe("planning method design review", () => {
  it("preselects recommendations without opting in", () => {
    const selection = createDefaultPlanningMethodReviewSelection();
    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId).toEqual({
      "project-wip": "flow-policy-card",
      "causal-summary": "summary-first-causal",
    });
  });

  it("keeps exactly one valid option and owner comment per opted-in decision", () => {
    expect(normalizePlanningMethodReviewSelection({
      enabledItemIds: ["project-wip", "project-wip", "unknown"],
      optionByItemId: { "project-wip": "inline-freeze-row" },
      commentByItemId: { "project-wip": "Сохранить плотность формы", unknown: "drop" },
    })).toEqual({
      enabledItemIds: ["project-wip"],
      optionByItemId: {
        "project-wip": "inline-freeze-row",
        "causal-summary": "summary-first-causal",
      },
      commentByItemId: { "project-wip": "Сохранить плотность формы" },
    });
  });

  it("uses the shared canonical implementation prompt", () => {
    const prompt = buildPlanningMethodReviewPrompt({
      ...createDefaultPlanningMethodReviewSelection(),
      enabledItemIds: ["project-wip", "causal-summary"],
      commentByItemId: { "causal-summary": "Сначала показывать вклад отпуска" },
    });
    expect(prompt).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(prompt).toContain("Карточка правила потока");
    expect(prompt).toContain("Короткий вывод + раскрытие");
    expect(prompt).toContain("Комментарий владельца: Сначала показывать вклад отпуска");
    expect(prompt).toContain("Review-источник: /gant/design-review/planning-method/");
    expect(prompt.indexOf("Контекст выполнения")).toBeLessThan(prompt.indexOf("Связь с charter"));
    expect(prompt).toContain("Это сообщение является явной командой на реализацию");
  });
});
