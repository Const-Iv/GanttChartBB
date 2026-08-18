import { describe, expect, it } from "vitest";

import {
  buildProjectOpenPerformanceReviewPrompt,
  createDefaultProjectOpenPerformanceReviewSelection,
  normalizeProjectOpenPerformanceReviewSelection,
  PROJECT_OPEN_PERFORMANCE_PLAN,
  PROJECT_OPEN_PERFORMANCE_REVIEW_ROUTE,
  PROJECT_OPEN_PERFORMANCE_WORKTREE,
  projectOpenPerformanceReviewItems,
} from "./projectOpenPerformanceReview";

describe("project open performance design-review model", () => {
  it("keeps five focused decisions with one recommendation each", () => {
    expect(projectOpenPerformanceReviewItems).toHaveLength(5);
    for (const item of projectOpenPerformanceReviewItems) {
      expect(item.options.length).toBeGreaterThanOrEqual(1);
      expect(item.options.length).toBeLessThanOrEqual(3);
      expect(item.options.filter((option) => option.recommended)).toHaveLength(1);
    }
  });

  it("preselects every recommendation without opting into implementation", () => {
    const selection = createDefaultProjectOpenPerformanceReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    for (const item of projectOpenPerformanceReviewItems) {
      expect(selection.optionByItemId[item.id]).toBe(
        item.options.find((option) => option.recommended)?.id,
      );
      expect(selection.commentByItemId[item.id]).toBe("");
    }
  });

  it("drops stale values, removes duplicate opt-ins and bounds comments", () => {
    const firstItem = projectOpenPerformanceReviewItems[0];
    const normalized = normalizeProjectOpenPerformanceReviewSelection({
      enabledItemIds: [firstItem.id, firstItem.id, "removed-item"],
      optionByItemId: { [firstItem.id]: "removed-option" },
      commentByItemId: {
        [firstItem.id]: "x".repeat(2500),
        "removed-item": "stale",
      },
    });

    expect(normalized.enabledItemIds).toEqual([firstItem.id]);
    expect(normalized.optionByItemId[firstItem.id]).toBe(
      firstItem.options.find((option) => option.recommended)?.id,
    );
    expect(normalized.commentByItemId[firstItem.id]).toHaveLength(2000);
    expect(normalized.commentByItemId).not.toHaveProperty("removed-item");
  });

  it("builds the canonical exact-worktree prompt for only opted-in decisions", () => {
    const selection = createDefaultProjectOpenPerformanceReviewSelection();
    const optedInItems = projectOpenPerformanceReviewItems.slice(0, 2);
    selection.enabledItemIds = optedInItems.map((item) => item.id);
    selection.commentByItemId[optedInItems[1].id] =
      "Сохрани last-good доступным для чтения.";

    const prompt = buildProjectOpenPerformanceReviewPrompt(selection);

    expect(prompt).toContain(PROJECT_OPEN_PERFORMANCE_REVIEW_ROUTE);
    expect(prompt).toContain(PROJECT_OPEN_PERFORMANCE_WORKTREE);
    expect(prompt).toContain(PROJECT_OPEN_PERFORMANCE_PLAN);
    expect(prompt).toContain("Компактная строка под header");
    expect(prompt).toContain("Янтарный статус над Gantt");
    expect(prompt).not.toContain("Непрерывное окно с edge-status");
    expect(prompt).toContain(
      "Комментарий владельца: Сохрани last-good доступным для чтения.",
    );
    expect(prompt).toContain("Не создавай новый worktree");
    expect(prompt).toContain("npm run qa:perf:critical");
    expect(prompt).toContain("5 cold runs");
    expect(prompt).toContain("явной командой на реализацию");
  });

  it("keeps implementation authorization absent until an item is opted in", () => {
    const prompt = buildProjectOpenPerformanceReviewPrompt(
      createDefaultProjectOpenPerformanceReviewSelection(),
    );

    expect(prompt).toBe("По design-review пока не выбрано ни одного решения.");
    expect(prompt).not.toContain("явной командой на реализацию");
  });
});
