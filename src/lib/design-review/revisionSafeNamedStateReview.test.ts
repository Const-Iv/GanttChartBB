import { describe, expect, it } from "vitest";

import {
  buildRevisionSafeNamedStateReviewPrompt,
  createDefaultRevisionSafeNamedStateReviewSelection,
  normalizeRevisionSafeNamedStateReviewSelection,
  REVISION_SAFE_NAMED_STATE_PLAN,
  REVISION_SAFE_NAMED_STATE_REVIEW_ROUTE,
  revisionSafeNamedStateReviewItem,
} from "./revisionSafeNamedStateReview";

describe("revision-safe named-state review model", () => {
  it("offers the owner-proposed two-stage flow as the only recommendation", () => {
    expect(revisionSafeNamedStateReviewItem.options).toHaveLength(1);
    expect(revisionSafeNamedStateReviewItem.options.filter((option) => option.recommended)).toHaveLength(1);
  });

  it("preselects the corrected flow without opting into implementation", () => {
    const selection = createDefaultRevisionSafeNamedStateReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId[revisionSafeNamedStateReviewItem.id]).toBe("two-stage-import-preflight");
  });

  it("drops stale persisted values and clamps the owner comment", () => {
    const selection = normalizeRevisionSafeNamedStateReviewSelection({
      enabledItemIds: ["removed-item"],
      optionByItemId: { [revisionSafeNamedStateReviewItem.id]: "removed-option" },
      commentByItemId: { [revisionSafeNamedStateReviewItem.id]: "x".repeat(2100) },
    });

    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId[revisionSafeNamedStateReviewItem.id]).toBe("two-stage-import-preflight");
    expect(selection.commentByItemId[revisionSafeNamedStateReviewItem.id]).toHaveLength(2000);
  });

  it("uses the shared canonical prompt only after explicit opt-in", () => {
    const selection = createDefaultRevisionSafeNamedStateReviewSelection();
    expect(buildRevisionSafeNamedStateReviewPrompt(selection)).toBe(
      "По design-review пока не выбрано ни одного решения.",
    );

    selection.enabledItemIds = [revisionSafeNamedStateReviewItem.id];
    selection.commentByItemId[revisionSafeNamedStateReviewItem.id] = "Импорт повторно запускать вручную.";
    const prompt = buildRevisionSafeNamedStateReviewPrompt(selection);

    expect(prompt).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(prompt).toContain("Два этапа: проверка → обычный импорт");
    expect(prompt).toContain("Импорт повторно запускать вручную.");
    expect(prompt).toContain("до успешной сверки file picker");
    expect(prompt).toContain("Скачивание локальной копии не снимает конфликт");
    expect(prompt).toContain(REVISION_SAFE_NAMED_STATE_REVIEW_ROUTE);
    expect(prompt).toContain(REVISION_SAFE_NAMED_STATE_PLAN);
    expect(prompt).toContain("явной командой на реализацию указанного scope");
  });
});
