import { describe, expect, it } from "vitest";

import {
  adminWorkloadReviewItems,
  buildAdminWorkloadReviewPrompt,
  createDefaultAdminWorkloadReviewSelection,
  normalizeAdminWorkloadReviewSelection,
} from "./adminWorkloadReview";

describe("admin workload design-review model", () => {
  it("keeps both decisions opt-in with one recommended variant each", () => {
    const defaults = createDefaultAdminWorkloadReviewSelection();

    expect(defaults.enabledItemIds).toEqual([]);
    expect(adminWorkloadReviewItems).toHaveLength(2);
    for (const item of adminWorkloadReviewItems) {
      expect(item.options.filter((option) => option.recommended)).toHaveLength(1);
      expect(defaults.optionByItemId[item.id]).toBe(
        item.options.find((option) => option.recommended)?.id,
      );
      expect(defaults.commentByItemId[item.id]).toBe("");
    }
  });

  it("drops unknown state and bounds owner comments", () => {
    const first = adminWorkloadReviewItems[0];
    const second = adminWorkloadReviewItems[1];
    const normalized = normalizeAdminWorkloadReviewSelection({
      enabledItemIds: [first.id, first.id, "unknown"],
      optionByItemId: {
        [first.id]: first.options[0].id,
        [second.id]: "unknown",
      },
      commentByItemId: {
        [first.id]: "x".repeat(2200),
        [second.id]: 42,
      },
    });

    expect(normalized.enabledItemIds).toEqual([first.id]);
    expect(normalized.optionByItemId[first.id]).toBe(first.options[0].id);
    expect(normalized.optionByItemId[second.id]).toBe(
      second.options.find((option) => option.recommended)?.id,
    );
    expect(normalized.commentByItemId[first.id]).toHaveLength(2000);
    expect(normalized.commentByItemId[second.id]).toBe("");
  });

  it("builds the canonical implementation prompt with approved boundaries", () => {
    const selection = createDefaultAdminWorkloadReviewSelection();
    selection.enabledItemIds = adminWorkloadReviewItems.map((item) => item.id);
    selection.commentByItemId[adminWorkloadReviewItems[0].id] =
      "Сразу показать пересчёт в часах.";

    const prompt = buildAdminWorkloadReviewPrompt(selection);

    expect(prompt).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(prompt).toContain("Контекст выполнения");
    expect(prompt).toContain("Связь с charter");
    expect(prompt).toContain("Цель");
    expect(prompt).toContain("Каталог → Админка");
    expect(prompt).toContain("применяется только с выбранной даты до конца проекта");
    expect(prompt).toContain("не пересчитывает прошлые планы/факт");
    expect(prompt).toContain("Daily / Weekly / прочая админка");
    expect(prompt).toContain("не создают Task/Assignment на Ганте");
    expect(prompt).toContain("Time Doctor Daily/Weekly");
    expect(prompt).toContain("Комментарий владельца: Сразу показать пересчёт в часах.");
    expect(prompt).toContain("Это сообщение является явной командой на реализацию");
  });

  it("does not create an implementation command before explicit opt-in", () => {
    expect(
      buildAdminWorkloadReviewPrompt(createDefaultAdminWorkloadReviewSelection()),
    ).toBe("По design-review пока не выбрано ни одного решения.");
  });
});
