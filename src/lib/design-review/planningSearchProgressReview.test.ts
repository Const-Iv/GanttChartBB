import { describe, expect, it } from "vitest";
import { buildSearchProgressReviewPrompt, getSearchProgressReviewFrame, searchProgressEvidence, searchProgressWorktree } from "./planningSearchProgressReview";

describe("planning search progress decision preview", () => {
  it("uses the actual candidate list, including the last control candidate", () => {
    const total = searchProgressEvidence.candidates.length;
    expect(getSearchProgressReviewFrame(0)).toMatchObject({ checked: 0, total, completeWip: 0, valid: 0, percent: 0, complete: false });
    expect(getSearchProgressReviewFrame(total - 2)).toMatchObject({ checked: total - 2, completeWip: 13, valid: total - 2, complete: false });
    expect(getSearchProgressReviewFrame(total - 1)).toMatchObject({ checked: total - 1, completeWip: 14, complete: false });
    expect(getSearchProgressReviewFrame(total)).toMatchObject({ checked: total, completeWip: 15, valid: total - 1, percent: 100, complete: true });
  });
  it("never treats a candidate awaiting continuation as completed", () => {
    const total = searchProgressEvidence.candidates.length;
    expect(getSearchProgressReviewFrame(total, true)).toMatchObject({ checked: total - 1, completeWip: 14, complete: false });
    expect(getSearchProgressReviewFrame(total, true).percent).toBeLessThan(100);
  });
  it("preserves scope and owner comments through the shared implementation prompt", () => {
    const prompt = buildSearchProgressReviewPrompt("Сохранить компактный блок");
    expect(prompt).toContain(searchProgressWorktree);
    expect(prompt).toContain("Сохранить компактный блок");
    expect(prompt).toContain("Не применяй расписание");
    expect(prompt).toContain("Не фиксируй число вариантов");
    const sections = ["Реализуй", "Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения", "Границы", "Definition of Done", "Порядок работы", "Это сообщение является явной командой"];
    expect(sections.map(section => prompt.indexOf(section))).toEqual(sections.map(section => prompt.indexOf(section)).sort((a, b) => a - b));
  });
});
