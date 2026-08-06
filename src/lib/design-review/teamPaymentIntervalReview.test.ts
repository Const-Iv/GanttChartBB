import { describe, expect, it } from "vitest";

import {
  buildTeamPaymentIntervalReviewPrompt,
  createDefaultTeamPaymentIntervalReviewSelection,
  normalizeTeamPaymentIntervalReviewSelection,
  TEAM_PAYMENT_INTERVAL_REVIEW_ROUTE,
  teamPaymentIntervalReviewItems,
} from "./teamPaymentIntervalReview";

describe("team payment interval design-review model", () => {
  it("keeps three focused decisions with exactly one recommendation each", () => {
    expect(teamPaymentIntervalReviewItems.map((item) => item.id)).toEqual([
      "project-start-through-today",
      "deletion-payment-total",
      "team-table-sticky-header",
    ]);

    for (const item of teamPaymentIntervalReviewItems) {
      expect(item.options.filter((option) => option.recommended)).toHaveLength(1);
      expect(item.options.length).toBeGreaterThanOrEqual(1);
      expect(item.options.length).toBeLessThanOrEqual(3);
    }
  });

  it("preselects recommendations without opting decisions into implementation", () => {
    const selection = createDefaultTeamPaymentIntervalReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    expect(Object.values(selection.commentByItemId).every((comment) => comment === "")).toBe(true);
    for (const item of teamPaymentIntervalReviewItems) {
      expect(item.options.some((option) => option.id === selection.optionByItemId[item.id])).toBe(true);
    }
  });

  it("drops stale ids, rejects stale options and bounds comments", () => {
    const normalized = normalizeTeamPaymentIntervalReviewSelection({
      enabledItemIds: [
        "deletion-payment-total",
        "deletion-payment-total",
        "removed-item",
      ],
      optionByItemId: {
        "deletion-payment-total": "removed-option",
      },
      commentByItemId: {
        "deletion-payment-total": "x".repeat(2500),
        "removed-item": "stale",
      },
    });

    expect(normalized.enabledItemIds).toEqual(["deletion-payment-total"]);
    expect(normalized.optionByItemId["deletion-payment-total"]).toBe("payment-total-only");
    expect(normalized.commentByItemId["deletion-payment-total"]).toHaveLength(2000);
    expect(normalized.commentByItemId).not.toHaveProperty("removed-item");
  });

  it("builds a canonical implementation prompt from enabled decisions only", () => {
    const selection = createDefaultTeamPaymentIntervalReviewSelection();
    selection.enabledItemIds = [
      "project-start-through-today",
      "deletion-payment-total",
      "team-table-sticky-header",
    ];
    selection.commentByItemId["deletion-payment-total"] =
      "Показывать сумму с одним знаком после запятой.";

    const prompt = buildTeamPaymentIntervalReviewPrompt(selection);

    expect(prompt).toContain(TEAM_PAYMENT_INTERVAL_REVIEW_ROUTE);
    expect(prompt).toContain("Старт проекта → сегодня включительно");
    expect(prompt).toContain("В модалке видна сумма выплат — Сумма выплат");
    expect(prompt).toContain("Sticky-шапка в текущей прокрутке");
    expect(prompt).toContain(
      "Комментарий владельца: Показывать сумму с одним знаком после запятой.",
    );
    expect(prompt).toContain("каноничную проектную отчётную дату UTC+3");
    expect(prompt).toContain("Не создавай новый worktree");
    expect(prompt).toContain("явной командой на реализацию");
  });

  it("keeps disabled decisions out of the prompt", () => {
    const selection = createDefaultTeamPaymentIntervalReviewSelection();
    selection.enabledItemIds = ["deletion-payment-total"];

    const prompt = buildTeamPaymentIntervalReviewPrompt(selection);

    expect(prompt).toContain("В модалке видна сумма выплат");
    expect(prompt).not.toContain("Кнопка выставляет полный период");
    expect(prompt).not.toContain("Заголовки остаются видимыми");
  });
});
