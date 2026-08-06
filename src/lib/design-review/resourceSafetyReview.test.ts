import { describe, expect, it } from "vitest";

import {
  buildResourceSafetyReviewPrompt,
  createDefaultResourceSafetyReviewSelection,
  normalizeResourceSafetyReviewSelection,
  resourceSafetyReviewItems,
} from "./resourceSafetyReview";

describe("resource safety review decision model", () => {
  it("keeps ids unique and provides exactly one recommendation per decision", () => {
    const ids = resourceSafetyReviewItems.map((item) => item.id);

    expect(new Set(ids).size).toBe(ids.length);
    for (const item of resourceSafetyReviewItems) {
      expect(item.options.filter((option) => option.recommended)).toHaveLength(1);
    }
  });

  it("preselects recommendations without opting the owner into implementation", () => {
    const selection = createDefaultResourceSafetyReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    expect(Object.values(selection.commentByItemId).every((comment) => comment === "")).toBe(true);
    for (const item of resourceSafetyReviewItems) {
      expect(item.options.some((option) => option.id === selection.optionByItemId[item.id])).toBe(true);
    }
  });

  it("drops stale ids and bounds persisted owner comments", () => {
    const normalized = normalizeResourceSafetyReviewSelection({
      enabledItemIds: ["empty-resource-preflight", "empty-resource-preflight", "removed-item"],
      optionByItemId: {
        "empty-resource-preflight": "removed-option",
        "removed-item": "anything",
      },
      commentByItemId: {
        "empty-resource-preflight": "x".repeat(2500),
        "removed-item": "stale",
      },
    });

    expect(normalized.enabledItemIds).toEqual(["empty-resource-preflight"]);
    expect(normalized.optionByItemId["empty-resource-preflight"]).toBe("verified-safe-delete");
    expect(normalized.commentByItemId["empty-resource-preflight"]).toHaveLength(2000);
    expect(normalized.commentByItemId).not.toHaveProperty("removed-item");
  });

  it("builds the implementation prompt only from enabled decisions and keeps comments", () => {
    const selection = createDefaultResourceSafetyReviewSelection();
    selection.enabledItemIds = ["order-independent-identity", "linked-resource-block-and-merge"];
    selection.commentByItemId["linked-resource-block-and-merge"] = "Основная карточка только Гудзовский Игорь.";

    const prompt = buildResourceSafetyReviewPrompt(selection);

    expect(prompt).toContain("ФИО сопоставляется без учёта порядка слов — Общий order-independent resolver");
    expect(prompt).toContain("Связанные данные блокируют удаление и ведут к объединению");
    expect(prompt).toContain("Комментарий владельца: Основная карточка только Гудзовский Игорь.");
    expect(prompt).not.toContain("Выключенные строки не создают сотрудников");
    expect(prompt).toContain("/gant/design-review/resource-safety/");
    expect(prompt).toContain("остановись перед production apply");
  });

  it("captures payment interval and sticky table choices without changing data scope", () => {
    const selection = createDefaultResourceSafetyReviewSelection();
    selection.enabledItemIds = ["team-payment-interval-clarity", "team-table-sticky-header"];
    selection.optionByItemId["team-payment-interval-clarity"] = "project-start-through-today";
    selection.optionByItemId["team-table-sticky-header"] = "sticky-table-head";

    const prompt = buildResourceSafetyReviewPrompt(selection);

    expect(prompt).toContain("Выплаты за интервал не выглядят потерянными — С начала проекта по сегодня");
    expect(prompt).toContain("Заголовки команды остаются видимыми при прокрутке — Sticky-шапка в текущем скролле");
    expect(prompt).toContain("Не изменяй production-данные");
    expect(prompt).not.toContain("Выключенные строки не создают сотрудников");
  });
});
