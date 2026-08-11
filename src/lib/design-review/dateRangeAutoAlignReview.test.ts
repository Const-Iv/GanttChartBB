import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  buildDateRangeAutoAlignReviewPrompt,
  createDefaultDateRangeAutoAlignReviewSelection,
  DATE_RANGE_AUTO_ALIGN_REVIEW_ROUTE,
  normalizeDateRangeAutoAlignReviewSelection,
} from "./dateRangeAutoAlignReview";

describe("date range auto-align design review", () => {
  it("preselects the requested same-day behavior without opting it in", () => {
    const selection = createDefaultDateRangeAutoAlignReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId["start-after-end-behavior"]).toBe(
      "clamp-end-to-start",
    );
  });

  it("drops unknown choices and preserves an editable owner comment", () => {
    const selection = normalizeDateRangeAutoAlignReviewSelection({
      enabledItemIds: ["start-after-end-behavior", "unknown", "start-after-end-behavior"],
      optionByItemId: { "start-after-end-behavior": "preserve-duration" },
      commentByItemId: {
        "start-after-end-behavior": "Проверить также интервалы аналитики",
        unknown: "drop",
      },
    });

    expect(selection.enabledItemIds).toEqual(["start-after-end-behavior"]);
    expect(selection.optionByItemId["start-after-end-behavior"]).toBe(
      "preserve-duration",
    );
    expect(selection.commentByItemId).toEqual({
      "start-after-end-behavior": "Проверить также интервалы аналитики",
    });
  });

  it("builds the canonical implementation prompt from the opted-in choice", () => {
    const prompt = buildDateRangeAutoAlignReviewPrompt({
      ...createDefaultDateRangeAutoAlignReviewSelection(),
      enabledItemIds: ["start-after-end-behavior"],
      commentByItemId: {
        "start-after-end-behavior": "Дата По должна измениться сразу",
      },
    });

    expect(prompt).toContain(
      "Реализуй выбранные решения design-review в проекте GanttBB.",
    );
    expect(prompt).toContain("Сделать «По» равной новой «С»");
    expect(prompt).not.toContain("Сдвинуть весь интервал —");
    expect(prompt).toContain("Комментарий владельца: Дата По должна измениться сразу");
    expect(prompt).toContain(`Review-источник: ${DATE_RANGE_AUTO_ALIGN_REVIEW_ROUTE}`);
    expect(prompt.indexOf("Контекст выполнения")).toBeLessThan(
      prompt.indexOf("Связь с charter"),
    );
    expect(prompt.indexOf("Связь с charter")).toBeLessThan(
      prompt.indexOf("Цель"),
    );
    expect(prompt).toContain("Не создавай новый worktree");
    expect(prompt).toContain("Это сообщение является явной командой на реализацию");
  });

  it("keeps the required prompt and narrow-viewport contracts on the page", () => {
    const source = readFileSync(
      path.resolve(
        process.cwd(),
        "src/app/design-review/date-range-auto-align/page.tsx",
      ),
      "utf8",
    );

    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("textarea.focus();");
    expect(source).toContain("textarea.select();");
    expect(source).toContain("text-base sm:text-sm leading-6 text-black");
    expect(source).toContain("overflow-x-clip");
  });
});
