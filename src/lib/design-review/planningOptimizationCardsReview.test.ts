import { describe, expect, it } from "vitest";

import {
  buildPlanningOptimizationCardsReviewPrompt,
  createDefaultPlanningOptimizationCardsReviewSelection,
  normalizePlanningOptimizationCardsReviewSelection,
  planningOptimizationCardsReviewItems,
} from "./planningOptimizationCardsReview";

describe("planning optimization cards review", () => {
  it("keeps unique decisions with one recommendation each", () => {
    const ids = planningOptimizationCardsReviewItems.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    planningOptimizationCardsReviewItems.forEach((item) => {
      expect(item.options.filter((option) => option.recommended)).toHaveLength(1);
    });
  });

  it("captures all owner-approved decisions while card details and budget hierarchy await opt-in", () => {
    const selection = createDefaultPlanningOptimizationCardsReviewSelection();
    expect(selection.enabledItemIds).toEqual([
      "visible-card-count",
      "calculation-status",
      "recommendation-selection",
      "period-overrun",
    ]);
    planningOptimizationCardsReviewItems.forEach((item) => {
      expect(item.options.some((option) => option.id === selection.optionByItemId[item.id])).toBe(true);
    });
    expect(
      planningOptimizationCardsReviewItems.find((item) => item.id === "visible-card-count")
        ?.ownerApproved,
    ).toBe(true);
    expect(
      planningOptimizationCardsReviewItems.find((item) => item.id === "recommendation-selection")
        ?.ownerApproved,
    ).toBe(true);
  });

  it("drops stale persisted ids and preserves owner comments", () => {
    const normalized = normalizePlanningOptimizationCardsReviewSelection({
      enabledItemIds: ["card-structure", "card-structure", "removed"],
      optionByItemId: { "card-structure": "compact-metric-grid", removed: "anything" },
      commentByItemId: { "card-structure": "Показывать дельту первой." },
    });

    expect(normalized.enabledItemIds).toEqual(["card-structure"]);
    expect(normalized.optionByItemId["card-structure"]).toBe("compact-metric-grid");
    expect(normalized.optionByItemId).not.toHaveProperty("removed");
    expect(normalized.commentByItemId["card-structure"]).toBe("Показывать дельту первой.");
  });

  it("builds the canonical implementation prompt from opted-in decisions only", () => {
    const selection = createDefaultPlanningOptimizationCardsReviewSelection();
    selection.enabledItemIds = ["budget-hierarchy", "visible-card-count"];
    selection.optionByItemId["visible-card-count"] = "max-three-deduped";

    const prompt = buildPlanningOptimizationCardsReviewPrompt(selection);

    expect(prompt).toContain("Какие стоимости показывать на карточке");
    expect(prompt).toContain("До 3 карточек");
    expect(prompt).not.toContain("Что показывать о ходе и причине остановки");
    expect(prompt).not.toContain("Как определять рекомендованный вариант");
    expect(prompt).toContain("Контекст выполнения");
    expect(prompt).toContain("Связь с charter");
    expect(prompt).toContain("Definition of Done");
    expect(prompt).toContain("текущий managed `codex/*` worktree");
    expect(prompt).toContain("явной командой на реализацию указанного scope");
  });

  it("keeps the approved prompt explicit about pause evidence, recommendation and removed copy", () => {
    const prompt = buildPlanningOptimizationCardsReviewPrompt(
      createDefaultPlanningOptimizationCardsReviewSelection(),
    );

    expect(prompt).toContain("Пауза: достигнут лимит текущего блока");
    expect(prompt).toContain("Лучший по выбранному режиму");
    expect(prompt).toContain("Не показывать отдельное пояснение на карточках");
    expect(prompt).toContain("capWasPauseReason/stopCode");
    expect(prompt).toContain("totalBudget делится на самого себя");
    expect(prompt).toContain("Что означает «Проверено вариантов»");
    expect(prompt).toContain(
      "Сколько разных настроек плана система уже рассчитала и сравнила.",
    );
    expect(prompt).toContain("Что означает «Попытки перестроения»");
    expect(prompt).toContain(
      "Сколько раз система заново распределяла задачи, чтобы убрать найденные конфликты.",
    );
    expect(prompt).toContain("Что означает «Проходы уплотнения»");
    expect(prompt).toContain(
      "Сколько раз система сдвигала работы ближе друг к другу, чтобы сократить пустые промежутки.",
    );
    expect(prompt).toContain("Что означает «Продолжения расчёта»");
    expect(prompt).toContain(
      "Сколько раз расчёт запускали дальше с того места, где он остановился.",
    );
    expect(prompt).toContain("hover/focus/click/tap");
    expect(prompt).toContain("role=tooltip");
  });
});
