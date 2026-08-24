import { describe, expect, it } from "vitest";

import {
  buildUnifiedAdaptiveOptimizerReviewPrompt,
  createDefaultUnifiedAdaptiveOptimizerReviewSelection,
  normalizeUnifiedAdaptiveOptimizerReviewSelection,
  UNIFIED_ADAPTIVE_OPTIMIZER_REVIEW_ROUTE,
  unifiedAdaptiveOptimizerReviewItems,
} from "./unifiedAdaptiveOptimizerReview";

describe("unified adaptive optimizer human design-review model", () => {
  it("groups the approved UI scope into five owner-readable decisions", () => {
    expect(unifiedAdaptiveOptimizerReviewItems.map((item) => item.id)).toEqual([
      "calculation-place",
      "progress-and-pause",
      "no-better-result",
      "compare-results",
      "draft-and-apply",
    ]);

    for (const item of unifiedAdaptiveOptimizerReviewItems) {
      expect(item.question.endsWith("?")).toBe(true);
      expect(item.problem.length).toBeGreaterThan(80);
      expect(item.desiredOutcome.length).toBeGreaterThan(80);
      expect(item.options).toHaveLength(2);
      expect(item.options.filter((option) => option.recommended)).toHaveLength(1);
      expect(item.options.every((option) => option.benefit.length > 20)).toBe(true);
      expect(item.options.every((option) => option.tradeoff.length > 20)).toBe(true);
    }
  });

  it("keeps agent terminology out of owner-facing questions", () => {
    const questions = unifiedAdaptiveOptimizerReviewItems.map((item) => item.question).join(" ");
    expect(questions).not.toMatch(/frontier|receipt|partial_valid|runId|checkpoint|scope/i);
  });

  it("preselects recommendations without opting into implementation", () => {
    const selection = createDefaultUnifiedAdaptiveOptimizerReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    for (const item of unifiedAdaptiveOptimizerReviewItems) {
      expect(selection.optionByItemId[item.id]).toBe(
        item.options.find((option) => option.recommended)?.id,
      );
      expect(selection.commentByItemId[item.id]).toBe("");
    }
  });

  it("normalizes stale ids and options and bounds comments", () => {
    const firstItem = unifiedAdaptiveOptimizerReviewItems[0];
    const normalized = normalizeUnifiedAdaptiveOptimizerReviewSelection({
      enabledItemIds: [firstItem.id, firstItem.id, "removed"],
      optionByItemId: { [firstItem.id]: "removed-option" },
      commentByItemId: { [firstItem.id]: "x".repeat(2500), removed: "stale" },
    });

    expect(normalized.enabledItemIds).toEqual([firstItem.id]);
    expect(normalized.optionByItemId[firstItem.id]).toBe(
      firstItem.options.find((option) => option.recommended)?.id,
    );
    expect(normalized.commentByItemId[firstItem.id]).toHaveLength(2000);
    expect(normalized.commentByItemId).not.toHaveProperty("removed");
  });

  it("builds the canonical full-plan prompt from explicit human decisions", () => {
    const selection = createDefaultUnifiedAdaptiveOptimizerReviewSelection();
    selection.enabledItemIds = ["progress-and-pause", "draft-and-apply"];
    selection.commentByItemId["draft-and-apply"] =
      "Причина недоступности применения должна быть видна.";

    const prompt = buildUnifiedAdaptiveOptimizerReviewPrompt(selection);

    expect(prompt).toContain(UNIFIED_ADAPTIVE_OPTIMIZER_REVIEW_ROUTE);
    expect(prompt).toContain("Реализуй полностью согласованный продуктовый план");
    expect(prompt).toContain("Понятный статус, две полосы прогресса и действия рядом");
    expect(prompt).toContain("Постоянная нижняя панель с объяснением каждого действия");
    expect(prompt).toContain(
      "Комментарий владельца: Причина недоступности применения должна быть видна.",
    );
    expect(prompt).toContain("Полный функциональный scope задаёт согласованный план");
    expect(prompt).toContain("Не создавай новый worktree");
    expect(prompt).toContain("recheck `origin/main` drift");
    expect(prompt).toContain("явной командой на реализацию");
  });

  it("keeps all decisions out of the prompt until they are approved", () => {
    expect(
      buildUnifiedAdaptiveOptimizerReviewPrompt(
        createDefaultUnifiedAdaptiveOptimizerReviewSelection(),
      ),
    ).toBe("По design-review пока не выбрано ни одного решения.");
  });
});
