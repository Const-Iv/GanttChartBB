import { describe, expect, it } from "vitest";

import {
  buildPlanningOptimizationProgressReviewPrompt,
  createDefaultPlanningOptimizationProgressReviewSelection,
  normalizePlanningOptimizationProgressReviewSelection,
  planningOptimizationProgressReviewItems,
} from "./planningOptimizationProgressReview";

describe("planning optimization progress review", () => {
  it("keeps one recommended option for every exact owner decision", () => {
    expect(planningOptimizationProgressReviewItems.map((item) => item.id)).toEqual([
      "wip-progress",
      "candidate-checks",
      "confirmed-limitations",
    ]);
    planningOptimizationProgressReviewItems.forEach((item) => {
      expect(item.options.filter((option) => option.recommended)).toHaveLength(1);
    });
  });

  it("normalizes persisted choice and removes stale ids", () => {
    const normalized = normalizePlanningOptimizationProgressReviewSelection({
      enabledItemIds: ["wip-progress", "wip-progress", "removed"],
      optionByItemId: { "wip-progress": "automatic-wip-1-15", removed: "x" },
      commentByItemId: { "wip-progress": "Сохранения оставить внутри." },
    });

    expect(normalized.enabledItemIds).toEqual(["wip-progress"]);
    expect(normalized.optionByItemId).not.toHaveProperty("removed");
    expect(normalized.commentByItemId["wip-progress"]).toBe("Сохранения оставить внутри.");
  });

  it("builds the canonical prompt from opted-in decisions only", () => {
    const selection = createDefaultPlanningOptimizationProgressReviewSelection();
    selection.enabledItemIds = ["wip-progress", "candidate-checks"];
    const prompt = buildPlanningOptimizationProgressReviewPrompt(selection);

    expect(prompt).toContain("Один запуск: автоматически проверить WIP 1–15");
    expect(prompt).toContain("Показывать этапы");
    expect(prompt).not.toContain("Свёрнутый блок только с подтверждёнными причинами");
    expect(prompt).toContain("Контекст выполнения");
    expect(prompt).toContain("Связь с charter");
    expect(prompt).toContain("Definition of Done");
    expect(prompt).toContain("текущий managed `codex/*` worktree");
    expect(prompt).toContain("attemptsUsed=1");
    expect(prompt).toContain("не называй это одним исправлением");
    expect(prompt).toContain("10 проходов");
    expect(prompt).toContain("явной командой на реализацию указанного scope");
  });
});
