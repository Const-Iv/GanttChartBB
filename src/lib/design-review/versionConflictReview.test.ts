import { describe, expect, it } from "vitest";
import {
  buildVersionConflictReviewPrompt,
  createDefaultVersionConflictReviewSelection,
  normalizeVersionConflictReviewSelection,
} from "./versionConflictReview";

describe("version conflict design review", () => {
  it("preselects the recommended user-scoped option without opting it in", () => {
    const selection = createDefaultVersionConflictReviewSelection();
    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId["view-preference-ownership"]).toBe(
      "user-scoped-server",
    );
  });

  it("drops unknown choices and preserves an editable owner comment", () => {
    const selection = normalizeVersionConflictReviewSelection({
      enabledItemIds: ["view-preference-ownership", "unknown"],
      optionByItemId: { "view-preference-ownership": "browser-local" },
      commentByItemId: {
        "view-preference-ownership": "Синхронизация между устройствами не обязательна",
        unknown: "drop",
      },
    });

    expect(selection.enabledItemIds).toEqual(["view-preference-ownership"]);
    expect(selection.optionByItemId["view-preference-ownership"]).toBe("browser-local");
    expect(selection.commentByItemId).toEqual({
      "view-preference-ownership": "Синхронизация между устройствами не обязательна",
    });
  });

  it("builds the canonical implementation prompt from the opted-in choice", () => {
    const prompt = buildVersionConflictReviewPrompt({
      ...createDefaultVersionConflictReviewSelection(),
      enabledItemIds: ["view-preference-ownership"],
      commentByItemId: {
        "view-preference-ownership": "Сохранить строгую защиту ставок",
      },
    });

    expect(prompt).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(prompt).toContain("Отдельно для каждого сотрудника");
    expect(prompt).toContain("Комментарий владельца: Сохранить строгую защиту ставок");
    expect(prompt).not.toContain("Общее состояние без блокировки");
    expect(prompt.indexOf("Контекст выполнения")).toBeLessThan(
      prompt.indexOf("Связь с charter"),
    );
    expect(prompt.indexOf("Связь с charter")).toBeLessThan(prompt.indexOf("Цель"));
    expect(prompt).toContain("Это сообщение является явной командой на реализацию");
  });
});

