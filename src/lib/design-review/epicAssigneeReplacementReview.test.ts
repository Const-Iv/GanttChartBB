import { describe, expect, it } from "vitest";
import {
  buildEpicReplacementReviewPrompt,
  createDefaultEpicReplacementReviewSelection,
  normalizeEpicReplacementReviewSelection,
} from "./epicAssigneeReplacementReview";

describe("epic assignee replacement design review", () => {
  it("keeps one valid recommended option per decision without opting in", () => {
    const selection = createDefaultEpicReplacementReviewSelection();
    expect(selection.enabledItemIds).toEqual([]);
    expect(Object.keys(selection.optionByItemId)).toHaveLength(3);
  });

  it("drops unknown choices and preserves editable comments", () => {
    const selection = normalizeEpicReplacementReviewSelection({
      enabledItemIds: ["entry-point", "unknown", "entry-point"],
      optionByItemId: { "entry-point": "employees-link", "preview-flow": "unknown" },
      commentByItemId: { "entry-point": "Оставить короткую подпись", unknown: "drop" },
    });
    expect(selection.enabledItemIds).toEqual(["entry-point"]);
    expect(selection.optionByItemId["entry-point"]).toBe("employees-link");
    expect(selection.optionByItemId["preview-flow"]).toBe("full-preview");
    expect(selection.commentByItemId).toEqual({ "entry-point": "Оставить короткую подпись" });
  });

  it("builds the canonical prompt from opted-in decisions and owner comments", () => {
    const prompt = buildEpicReplacementReviewPrompt({
      ...createDefaultEpicReplacementReviewSelection(),
      enabledItemIds: ["entry-point"],
      commentByItemId: { "entry-point": "Не перегружать drawer" },
    });
    expect(prompt).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(prompt).toContain("Отдельное действие в блоке «Действия»");
    expect(prompt).toContain("Комментарий владельца: Не перегружать drawer");
    expect(prompt).not.toContain("Один modal с итогами");
    expect(prompt.indexOf("Контекст выполнения")).toBeLessThan(prompt.indexOf("Связь с charter"));
    expect(prompt.indexOf("Связь с charter")).toBeLessThan(prompt.indexOf("Цель"));
    expect(prompt).toContain("Это сообщение является явной командой на реализацию");
  });
});
