import { describe, expect, it } from "vitest";

import {
  buildScenarioDependencyPickerReviewPrompt,
  createDefaultScenarioDependencyPickerReviewSelection,
  normalizeScenarioDependencyPickerReviewSelection,
  SCENARIO_DEPENDENCY_PICKER_REVIEW_ROUTE,
  scenarioDependencyPickerReviewItems,
} from "./scenarioDependencyPickerReview";

describe("scenario dependency picker design-review model", () => {
  it("offers one focused decision with three strategies and one recommendation", () => {
    expect(scenarioDependencyPickerReviewItems).toHaveLength(1);
    expect(scenarioDependencyPickerReviewItems[0]?.options).toHaveLength(3);
    expect(
      scenarioDependencyPickerReviewItems[0]?.options.filter((option) => option.recommended),
    ).toHaveLength(1);
  });

  it("preselects the recommendation without opting into implementation", () => {
    const selection = createDefaultScenarioDependencyPickerReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId["scenario-dependency-context"]).toBe(
      "current-course-first-disclosure",
    );
    expect(selection.commentByItemId["scenario-dependency-context"]).toBe("");
  });

  it("drops stale ids, rejects stale options and bounds comments", () => {
    const normalized = normalizeScenarioDependencyPickerReviewSelection({
      enabledItemIds: [
        "scenario-dependency-context",
        "scenario-dependency-context",
        "removed-item",
      ],
      optionByItemId: {
        "scenario-dependency-context": "removed-option",
      },
      commentByItemId: {
        "scenario-dependency-context": "x".repeat(2500),
        "removed-item": "stale",
      },
    });

    expect(normalized.enabledItemIds).toEqual(["scenario-dependency-context"]);
    expect(normalized.optionByItemId["scenario-dependency-context"]).toBe(
      "current-course-first-disclosure",
    );
    expect(normalized.commentByItemId["scenario-dependency-context"]).toHaveLength(2000);
    expect(normalized.commentByItemId).not.toHaveProperty("removed-item");
  });

  it("builds the shared canonical prompt from the selected strategy", () => {
    const selection = createDefaultScenarioDependencyPickerReviewSelection();
    selection.enabledItemIds = ["scenario-dependency-context"];
    selection.commentByItemId["scenario-dependency-context"] =
      "Другие курсы должны быть закрыты по умолчанию.";

    const prompt = buildScenarioDependencyPickerReviewPrompt(selection);

    expect(prompt).toContain(SCENARIO_DEPENDENCY_PICKER_REVIEW_ROUTE);
    expect(prompt).toContain("Текущий курс первым + «Другие курсы» по запросу");
    expect(prompt).toContain(
      "Комментарий владельца: Другие курсы должны быть закрыты по умолчанию.",
    );
    expect(prompt).toContain("Не создавай новый worktree");
    expect(prompt).toContain("явной командой на реализацию");
    expect(prompt).toContain("Не удаляй возможность межкурсовой связи");
    expect(prompt).toContain("guard от циклов");
  });

  it("keeps the decision out of the prompt until it is explicitly enabled", () => {
    const prompt = buildScenarioDependencyPickerReviewPrompt(
      createDefaultScenarioDependencyPickerReviewSelection(),
    );

    expect(prompt).toBe("По design-review пока не выбрано ни одного решения.");
  });
});
