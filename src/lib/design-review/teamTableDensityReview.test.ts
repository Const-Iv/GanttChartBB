import { describe, expect, it } from "vitest";

import {
  buildTeamTableDensityReviewPrompt,
  createDefaultTeamTableDensityReviewSelection,
  normalizeTeamTableDensityReviewSelection,
  TEAM_TABLE_DENSITY_REVIEW_ROUTE,
  teamTableDensityReviewItems,
} from "./teamTableDensityReview";

describe("team table density design-review model", () => {
  it("offers one focused decision with three strategies and one recommendation", () => {
    expect(teamTableDensityReviewItems).toHaveLength(1);
    expect(teamTableDensityReviewItems[0]?.options).toHaveLength(3);
    expect(
      teamTableDensityReviewItems[0]?.options.filter((option) => option.recommended),
    ).toHaveLength(1);
  });

  it("preselects the recommendation without opting into implementation", () => {
    const selection = createDefaultTeamTableDensityReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId["team-row-density-strategy"]).toBe(
      "summary-row-with-disclosure",
    );
    expect(selection.commentByItemId["team-row-density-strategy"]).toBe("");
  });

  it("drops stale ids, rejects stale options and bounds comments", () => {
    const normalized = normalizeTeamTableDensityReviewSelection({
      enabledItemIds: [
        "team-row-density-strategy",
        "team-row-density-strategy",
        "removed-item",
      ],
      optionByItemId: {
        "team-row-density-strategy": "removed-option",
      },
      commentByItemId: {
        "team-row-density-strategy": "x".repeat(2500),
        "removed-item": "stale",
      },
    });

    expect(normalized.enabledItemIds).toEqual(["team-row-density-strategy"]);
    expect(normalized.optionByItemId["team-row-density-strategy"]).toBe(
      "summary-row-with-disclosure",
    );
    expect(normalized.commentByItemId["team-row-density-strategy"]).toHaveLength(2000);
    expect(normalized.commentByItemId).not.toHaveProperty("removed-item");
  });

  it("builds the shared canonical prompt from the selected strategy", () => {
    const selection = createDefaultTeamTableDensityReviewSelection();
    selection.enabledItemIds = ["team-row-density-strategy"];
    selection.commentByItemId["team-row-density-strategy"] =
      "Оставить быстрый доступ к истории выплат.";

    const prompt = buildTeamTableDensityReviewPrompt(selection);

    expect(prompt).toContain(TEAM_TABLE_DENSITY_REVIEW_ROUTE);
    expect(prompt).toContain("Сводная строка + раскрываемое редактирование");
    expect(prompt).toContain("Комментарий владельца: Оставить быстрый доступ к истории выплат.");
    expect(prompt).toContain("Не создавай новый worktree");
    expect(prompt).toContain("явной командой на реализацию");
    expect(prompt).toContain("Не меняй сотрудников, выплаты, ставки");
  });

  it("keeps the decision out of the prompt until it is explicitly enabled", () => {
    const prompt = buildTeamTableDensityReviewPrompt(
      createDefaultTeamTableDensityReviewSelection(),
    );

    expect(prompt).toBe("По design-review пока не выбрано ни одного решения.");
  });
});
