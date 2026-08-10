import { describe, expect, it } from "vitest";

import {
  buildGroupDeleteLayerReviewPrompt,
  createDefaultGroupDeleteLayerReviewSelection,
  GROUP_DELETE_LAYER_REVIEW_ROUTE,
  GROUP_DELETE_LAYER_WORKTREE,
  groupDeleteLayerReviewItems,
  normalizeGroupDeleteLayerReviewSelection,
} from "./groupDeleteLayerReview";

describe("group delete layer design-review model", () => {
  it("keeps one focused decision with one recommendation and two variants", () => {
    expect(groupDeleteLayerReviewItems).toHaveLength(1);
    expect(groupDeleteLayerReviewItems[0]?.options).toHaveLength(2);
    expect(
      groupDeleteLayerReviewItems[0]?.options.filter(
        (option) => option.recommended,
      ),
    ).toHaveLength(1);
  });

  it("preselects the recommendation without opting into implementation", () => {
    const selection = createDefaultGroupDeleteLayerReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId["group-delete-modal-layer"]).toBe(
      "canonical-modal-layer",
    );
    expect(selection.commentByItemId["group-delete-modal-layer"]).toBe("");
  });

  it("drops stale values and bounds owner comments", () => {
    const normalized = normalizeGroupDeleteLayerReviewSelection({
      enabledItemIds: [
        "group-delete-modal-layer",
        "group-delete-modal-layer",
        "removed-item",
      ],
      optionByItemId: { "group-delete-modal-layer": "removed-option" },
      commentByItemId: {
        "group-delete-modal-layer": "x".repeat(2500),
        "removed-item": "stale",
      },
    });

    expect(normalized.enabledItemIds).toEqual(["group-delete-modal-layer"]);
    expect(normalized.optionByItemId["group-delete-modal-layer"]).toBe(
      "canonical-modal-layer",
    );
    expect(normalized.commentByItemId["group-delete-modal-layer"]).toHaveLength(
      2000,
    );
    expect(normalized.commentByItemId).not.toHaveProperty("removed-item");
  });

  it("builds the canonical exact-worktree implementation prompt", () => {
    const selection = createDefaultGroupDeleteLayerReviewSelection();
    selection.enabledItemIds = ["group-delete-modal-layer"];
    selection.commentByItemId["group-delete-modal-layer"] =
      "Сохрани текущие тексты.";

    const prompt = buildGroupDeleteLayerReviewPrompt(selection);

    expect(prompt).toContain(GROUP_DELETE_LAYER_REVIEW_ROUTE);
    expect(prompt).toContain(GROUP_DELETE_LAYER_WORKTREE);
    expect(prompt).toContain("Общий modal-layer");
    expect(prompt).toContain("Комментарий владельца: Сохрани текущие тексты.");
    expect(prompt).toContain("Не создавай новый worktree");
    expect(prompt).toContain("desktop и 390 px");
    expect(prompt).toContain("явной командой на реализацию");
  });
});
