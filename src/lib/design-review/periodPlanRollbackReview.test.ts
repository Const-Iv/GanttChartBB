import { describe, expect, it } from "vitest";
import {
  buildPeriodPlanRollbackReviewPrompt,
  normalizePeriodPlanRollbackSelection,
  periodPlanRollbackPlanPath,
  periodPlanRollbackReviewRoute,
} from "./periodPlanRollbackReview";

describe("period plan rollback review authorization", () => {
  it.each([null, undefined, false, [], { enabled: "true" }, { enabled: 1 }])("requires explicit opt-in for %j", (stored) => {
    const selection = normalizePeriodPlanRollbackSelection(stored);
    expect(selection.enabled).toBe(false);
    expect(buildPeriodPlanRollbackReviewPrompt(selection)).not.toContain("Реализуй");
    expect(buildPeriodPlanRollbackReviewPrompt(selection)).not.toContain("явной командой");
  });

  it("normalizes obsolete options to the only reviewed option without losing a comment", () => {
    const comment = "Сначала вернуть состояние.\nНе затронуть импорт!";
    expect(normalizePeriodPlanRollbackSelection({ enabled: true, option: "old-card", comment })).toEqual({
      enabled: true,
      option: "last-application-rollback",
      comment,
    });
    expect(normalizePeriodPlanRollbackSelection({ comment: 7 }).comment).toBe("");
  });

  it("excludes the decision and comment after opting out, while keeping the editable selection", () => {
    const selection = normalizePeriodPlanRollbackSelection({ enabled: false, comment: "Мой комментарий" });
    const prompt = buildPeriodPlanRollbackReviewPrompt(selection);
    expect(selection.comment).toBe("Мой комментарий");
    expect(prompt).not.toContain("Мой комментарий");
    expect(prompt).not.toContain("Выбранные решения");
  });

  it("uses the shared prompt contract in canonical order and preserves the owner comment", () => {
    const prompt = buildPeriodPlanRollbackReviewPrompt(normalizePeriodPlanRollbackSelection({
      enabled: true,
      comment: "Вернуть прежние ограничения.\nИмпорт сохранить.",
    }));
    const headings = ["Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения", "Границы", "Definition of Done", "Порядок работы", "Это сообщение является явной командой"];
    expect(prompt.startsWith("Реализуй выбранные решения design-review в проекте GanttBB.")).toBe(true);
    headings.forEach((heading, index) => {
      expect(prompt.indexOf(heading)).toBeGreaterThan(index ? prompt.indexOf(headings[index - 1]) : -1);
    });
    expect(prompt).toContain("Комментарий владельца: Вернуть прежние ограничения.\nИмпорт сохранить.");
    expect(prompt).toContain(periodPlanRollbackReviewRoute);
    expect(prompt).toContain(periodPlanRollbackPlanPath);
    expect(prompt).toContain("Не создавай новый worktree");
    expect(prompt).toContain("сохрани все посторонние изменения");
  });

  it("bounds authorization to guarded rollback development and isolated verification", () => {
    const prompt = buildPeriodPlanRollbackReviewPrompt(normalizePeriodPlanRollbackSelection({ enabled: true }));
    for (const boundary of [
      "это не разрешение реализовать весь masterplan",
      "dedicated period-replan rollback",
      "beforeSnapshot",
      "projectRevision",
      "correct assignment",
      "IMPORT_HISTORY_PROTECTED не обходится",
      "идемпотентность повторного запроса с тем же operation ID",
      "при неизвестном исходе сначала прочитай статус операции",
      "не разрешает реальное применение/откат планов Учебный проект",
      "production-данных, commit, publish, runtime activation или deploy",
      "не обещай дату возврата, пока источник не проверен",
    ]) expect(prompt).toContain(boundary);
    expect(prompt.match(/1\. Возврат последнего применённого плана/g)).toHaveLength(1);
  });
});
