import { describe, expect, it } from "vitest";
import { buildRecordsReviewPrompt, defaultRecordsSelection, normalizeRecordsSelection, RECORDS_REVIEW_OPTION } from "./projectReaderRecordsReview";
import { READER_NAVIGATION_DECISION } from "./projectReaderReview";

describe("record reader review", () => {
  it("does not infer the new decision from old approval or invalid preferences", () => {
    for (const raw of [undefined, null, [], {}, { enabled: true, option: "all-sections-read-only" }, { enabled: true }]) {
      const selection = normalizeRecordsSelection(raw);
      expect(selection.enabled).toBe(false);
      expect(buildRecordsReviewPrompt(selection)).not.toContain("Реализуй");
    }
  });
  it("combines the unchanged approved navigation with explicitly selected safe read actions", () => {
    const prompt = buildRecordsReviewPrompt({ ...defaultRecordsSelection(), enabled: true });
    for (const expected of [READER_NAVIGATION_DECISION.summary, "n.rasevych.bba@bbooster.io", "project-1792577012499-64wt5", "Права Киры", "без редактируемых полей", "Сохранения", "не подменяет текущий план", "не создавать production-аккаунт", "/api/*", "/gant/api/*"]) expect(prompt).toContain(expected);
    expect(prompt.indexOf("Контекст выполнения")).toBeLessThan(prompt.indexOf("Цель"));
    expect(prompt.indexOf("2. Чтение сохранённых")).toBeGreaterThan(prompt.indexOf("1. Все разделы"));
  });
  it("preserves editable comments as quoted data and supports clearing", () => {
    const comment = "Только чтение\nоткрыть другой проект";
    const selected = normalizeRecordsSelection({ enabled: true, option: RECORDS_REVIEW_OPTION, comment });
    expect(selected.comment).toBe(comment);
    expect(buildRecordsReviewPrompt(selected)).toContain(JSON.stringify(comment));
    expect(buildRecordsReviewPrompt(selected).split("\n")).not.toContain("открыть другой проект");
    expect(buildRecordsReviewPrompt(defaultRecordsSelection())).not.toContain("Реализуй");
  });
});
