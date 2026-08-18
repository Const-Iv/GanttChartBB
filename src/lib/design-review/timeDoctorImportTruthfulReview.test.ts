import { describe, expect, it } from "vitest";

import {
  buildTimeDoctorImportTruthfulImplementationPrompt,
  createDefaultTimeDoctorImportTruthfulReviewSelection,
  normalizeTimeDoctorImportTruthfulReviewSelection,
  TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_ITEMS,
} from "@/lib/design-review/timeDoctorImportTruthfulReview";

describe("Time Doctor truthful import design review", () => {
  it("fails closed until the owner explicitly opts in", () => {
    const selection = createDefaultTimeDoctorImportTruthfulReviewSelection();
    expect(buildTimeDoctorImportTruthfulImplementationPrompt(selection)).toContain(
      "Ни одно решение пока не взято в работу",
    );
    expect(Object.values(selection).every((item) => item.optedIn === false)).toBe(true);
  });

  it("normalizes invalid persisted options to each recommended variant", () => {
    const selection = normalizeTimeDoctorImportTruthfulReviewSelection({
      "source-rows": { optedIn: true, optionId: "missing", comment: "Сохранить даты" },
    });
    expect(selection["source-rows"]).toEqual({
      optedIn: true,
      optionId: "row-cards",
      comment: "Сохранить даты",
    });
    expect(selection["truthful-delta"].optionId).toBe("net-first");
  });

  it("builds the canonical implementation prompt from exact opted-in decisions", () => {
    const selection = createDefaultTimeDoctorImportTruthfulReviewSelection();
    selection["source-rows"] = { optedIn: true, optionId: "dated-table", comment: "Проверить 390px" };
    selection["rate-normalization"] = { optedIn: true, optionId: "inline-notice", comment: "Без сырой SQLite ошибки" };

    const prompt = buildTimeDoctorImportTruthfulImplementationPrompt(selection);
    expect(prompt).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(prompt).toContain("Плотная таблица строк");
    expect(prompt).toContain("Нормализовать и показать результат в сохранении");
    expect(prompt).toContain("Проверить 390px");
    expect(prompt).toContain("Не создавай новый worktree");
    expect(prompt).toContain("plans/2026-08-18-1218-time-doctor-import-truthful-preview-safe-save.md");
    expect(prompt).not.toContain(TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_ITEMS[1].title);
  });
});
