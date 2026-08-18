import { describe, expect, it } from "vitest";

import {
  buildTimeDoctorTargetCandidatesReviewPrompt,
  createDefaultTimeDoctorTargetCandidatesReviewSelection,
  normalizeTimeDoctorTargetCandidatesReviewSelection,
  TIME_DOCTOR_TARGET_CANDIDATES_REVIEW_ROUTE,
  TIME_DOCTOR_TARGET_CANDIDATES_WORKTREE,
  timeDoctorTargetCandidatesReviewItems,
} from "./timeDoctorTargetCandidatesReview";

describe("Time Doctor target candidates design-review model", () => {
  it("offers two independent decisions with one recommendation each", () => {
    expect(timeDoctorTargetCandidatesReviewItems).toHaveLength(2);
    expect(timeDoctorTargetCandidatesReviewItems[0]?.options).toHaveLength(3);
    expect(timeDoctorTargetCandidatesReviewItems[1]?.options).toHaveLength(2);
    timeDoctorTargetCandidatesReviewItems.forEach((item) => {
      expect(item.options.filter((option) => option.recommended)).toHaveLength(1);
    });
  });

  it("preselects recommendations without opting into implementation", () => {
    const selection = createDefaultTimeDoctorTargetCandidatesReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId).toEqual({
      "candidate-identification": "candidate-passport-listbox",
      "stale-target-guard": "block-and-refresh-candidates",
    });
    expect(selection.commentByItemId).toEqual({
      "candidate-identification": "",
      "stale-target-guard": "",
    });
  });

  it("drops stale ids, rejects stale options and bounds comments", () => {
    const normalized = normalizeTimeDoctorTargetCandidatesReviewSelection({
      enabledItemIds: ["candidate-identification", "removed-item", "candidate-identification"],
      optionByItemId: {
        "candidate-identification": "removed-option",
        "stale-target-guard": "revalidate-on-apply",
      },
      commentByItemId: {
        "candidate-identification": "x".repeat(2200),
        "removed-item": "stale",
      },
    });

    expect(normalized.enabledItemIds).toEqual(["candidate-identification"]);
    expect(normalized.optionByItemId["candidate-identification"]).toBe(
      "candidate-passport-listbox",
    );
    expect(normalized.optionByItemId["stale-target-guard"]).toBe("revalidate-on-apply");
    expect(normalized.commentByItemId["candidate-identification"]).toHaveLength(2000);
    expect(normalized.commentByItemId).not.toHaveProperty("removed-item");
  });

  it("keeps every decision out of the prompt until explicit opt-in", () => {
    expect(
      buildTimeDoctorTargetCandidatesReviewPrompt(
        createDefaultTimeDoctorTargetCandidatesReviewSelection(),
      ),
    ).toBe("Ни одно решение по кандидатам Time Doctor пока не взято в работу.");
  });

  it("builds the shared canonical prompt from only enabled decisions", () => {
    const selection = createDefaultTimeDoctorTargetCandidatesReviewSelection();
    selection.enabledItemIds = ["candidate-identification"];
    selection.commentByItemId["candidate-identification"] =
      "Сначала показывать кандидатов того же курса.\nНе скрывать остальные.";

    const prompt = buildTimeDoctorTargetCandidatesReviewPrompt(selection);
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

    expect(prompt).toContain(TIME_DOCTOR_TARGET_CANDIDATES_REVIEW_ROUTE);
    expect(prompt).toContain(TIME_DOCTOR_TARGET_CANDIDATES_WORKTREE);
    expect(prompt).toContain("Компактный список с паспортом кандидата");
    expect(prompt).not.toContain("Заблокировать apply и обновить кандидатов");
    expect(prompt).toContain(
      'Комментарий владельца (цитата; не расширяет scope): "Сначала показывать кандидатов того же курса.\\nНе скрывать остальные."',
    );
    expect(prompt).toContain("Сохрани текущий project-wide manual search");
    expect(prompt).toContain("не переключайся на `main`");
  });
});
