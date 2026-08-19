import { describe, expect, it } from "vitest";

import {
  buildSaveCalculationStatusReviewPrompt,
  createDefaultSaveCalculationStatusReviewSelection,
  normalizeSaveCalculationStatusReviewSelection,
  saveCalculationStatusReviewItem,
} from "./saveCalculationStatusReview";

describe("save/calculation status review model", () => {
  it("offers three options with exactly one recommendation", () => {
    expect(saveCalculationStatusReviewItem.options).toHaveLength(3);
    expect(saveCalculationStatusReviewItem.options.filter((option) => option.recommended)).toHaveLength(1);
  });

  it("preselects the recommendation without opting into implementation", () => {
    const selection = createDefaultSaveCalculationStatusReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId[saveCalculationStatusReviewItem.id]).toBe("compound-status");
  });

  it("drops stale persisted ids and clamps comments", () => {
    const normalized = normalizeSaveCalculationStatusReviewSelection({
      enabledItemIds: ["removed-item"],
      optionByItemId: { [saveCalculationStatusReviewItem.id]: "removed-option" },
      commentByItemId: { [saveCalculationStatusReviewItem.id]: "x".repeat(2100) },
    });

    expect(normalized.enabledItemIds).toEqual([]);
    expect(normalized.optionByItemId[saveCalculationStatusReviewItem.id]).toBe("compound-status");
    expect(normalized.commentByItemId[saveCalculationStatusReviewItem.id]).toHaveLength(2000);
  });

  it("builds the canonical implementation prompt only after explicit opt-in", () => {
    const selection = createDefaultSaveCalculationStatusReviewSelection();
    expect(buildSaveCalculationStatusReviewPrompt(selection)).toBe(
      "По design-review пока не выбрано ни одного решения.",
    );

    selection.enabledItemIds = [saveCalculationStatusReviewItem.id];
    selection.commentByItemId[saveCalculationStatusReviewItem.id] = "Ошибку оставить отдельной строкой.";
    const prompt = buildSaveCalculationStatusReviewPrompt(selection);

    expect(prompt).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(prompt).toContain("Составной статус из двух сегментов");
    expect(prompt).toContain("Ошибку оставить отдельной строкой.");
    expect(prompt).toContain("текущий managed `codex/*` worktree этого чата");
    expect(prompt).toContain("Definition of Done");
    expect(prompt).toContain("явной командой на реализацию указанного scope");
  });
});
