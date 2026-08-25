import { describe, expect, it } from "vitest";

import {
  buildTimeDoctorAssigneeReplacementReviewPrompt,
  createDefaultTimeDoctorAssigneeReplacementReviewSelection,
  normalizeTimeDoctorAssigneeReplacementReviewSelection,
  TIME_DOCTOR_ASSIGNEE_REPLACEMENT_REVIEW_ROUTE,
  TIME_DOCTOR_ASSIGNEE_REPLACEMENT_WORKTREE,
  timeDoctorAssigneeReplacementReviewItems,
} from "./timeDoctorAssigneeReplacementReview";

describe("Time Doctor assignee replacement design-review model", () => {
  it("keeps one safe recommended option without opting into implementation", () => {
    expect(timeDoctorAssigneeReplacementReviewItems).toHaveLength(1);
    expect(timeDoctorAssigneeReplacementReviewItems[0]?.options).toHaveLength(1);
    expect(
      timeDoctorAssigneeReplacementReviewItems[0]?.options.filter(
        (option) => option.recommended,
      ),
    ).toHaveLength(1);

    expect(createDefaultTimeDoctorAssigneeReplacementReviewSelection()).toEqual({
      enabledItemIds: [],
      optionByItemId: {
        "current-assignee-policy": "replace-current-keep-facts",
      },
      commentByItemId: { "current-assignee-policy": "" },
    });
  });

  it("drops stale ids and bounds owner comments", () => {
    const normalized = normalizeTimeDoctorAssigneeReplacementReviewSelection({
      enabledItemIds: ["current-assignee-policy", "removed", "current-assignee-policy"],
      optionByItemId: { "current-assignee-policy": "removed-option" },
      commentByItemId: {
        "current-assignee-policy": "x".repeat(2200),
        removed: "stale",
      },
    });

    expect(normalized.enabledItemIds).toEqual(["current-assignee-policy"]);
    expect(normalized.optionByItemId["current-assignee-policy"]).toBe(
      "replace-current-keep-facts",
    );
    expect(normalized.commentByItemId["current-assignee-policy"]).toHaveLength(2000);
    expect(normalized.commentByItemId).not.toHaveProperty("removed");
  });

  it("keeps the decision out of the prompt until explicit opt-in", () => {
    expect(
      buildTimeDoctorAssigneeReplacementReviewPrompt(
        createDefaultTimeDoctorAssigneeReplacementReviewSelection(),
      ),
    ).toBe("Решение по замене исполнителя Time Doctor пока не взято в работу.");
  });

  it("builds the canonical implementation prompt for the exact worktree", () => {
    const selection = createDefaultTimeDoctorAssigneeReplacementReviewSelection();
    selection.enabledItemIds = ["current-assignee-policy"];
    selection.commentByItemId["current-assignee-policy"] =
      "У прежнего исполнителя должны сохраниться начисления.";

    const prompt = buildTimeDoctorAssigneeReplacementReviewPrompt(selection);
    const orderedSections = [
      "Реализуй выбранные решения design-review в проекте GanttBB.",
      "Контекст выполнения",
      "Связь с charter",
      "Цель",
      "Выбранные решения — точный scope",
      "Границы",
      "Definition of Done",
      "Порядок работы",
      "Это сообщение является явной командой",
    ];
    let previousIndex = -1;
    for (const section of orderedSections) {
      const index = prompt.indexOf(section);
      expect(index).toBeGreaterThan(previousIndex);
      previousIndex = index;
    }

    expect(prompt).toContain(TIME_DOCTOR_ASSIGNEE_REPLACEMENT_REVIEW_ROUTE);
    expect(prompt).toContain(TIME_DOCTOR_ASSIGNEE_REPLACEMENT_WORKTREE);
    expect(prompt).toContain("Заменить текущий план, сохранить факты");
    expect(prompt).toContain("canonical target ID и его snapshot-паспорт");
    expect(prompt).toContain("не переключайся на `main`");
    expect(prompt).toContain(
      'Комментарий владельца: Цитата, не расширяет scope: "У прежнего исполнителя должны сохраниться начисления."',
    );
  });
});
