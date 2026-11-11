import { describe, expect, it } from "vitest";
import { buildStorageWarningReviewPrompt, defaultStorageWarningChoice, normalizeStorageWarningChoice, STORAGE_WARNING_EXAMPLE_REPORT, STORAGE_WARNING_PLAN } from "./storageWarningReview";

describe("storage warning review", () => {
  it("requires explicit opt-in and rejects stale or invalid decisions", () => {
    expect(buildStorageWarningReviewPrompt(defaultStorageWarningChoice())).not.toContain("явной командой");
    expect(normalizeStorageWarningChoice({ optedIn: true, optionId: "old", comment: "keep" })).toEqual({ optedIn: false, optionId: "dialog-copy", comment: "keep" });
    expect(normalizeStorageWarningChoice(null)).toEqual(defaultStorageWarningChoice());
  });
  it("preserves the approved scenario and comment through the shared generator", () => {
    const prompt = buildStorageWarningReviewPrompt({ optedIn: true, optionId: "dialog-copy", comment: "Согласовано" });
    expect(prompt.startsWith("Реализуй выбранные решения design-review в проекте GanttBB.")).toBe(true);
    for (const text of [STORAGE_WARNING_PLAN, "12 часов", "24 часа", "10 000 000 000", "на аккаунт", "перезапуск", "заполненный диск", "Комментарий владельца: Согласовано", "codex/20261110-152133-0651-seyvbag", "Cmd/Ctrl+C", "Escape", "Публикация, production activation и cleanup не входят"]) expect(prompt).toContain(text);
    const headings = ["Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения — точный scope", "Границы", "Definition of Done", "Порядок работы", "Это сообщение является явной командой"];
    headings.slice(1).forEach((heading, i) => expect(prompt.indexOf(heading)).toBeGreaterThan(prompt.indexOf(headings[i])));
  });
  it("labels fixture data as a demo rather than a production alert", () => {
    expect(STORAGE_WARNING_EXAMPLE_REPORT).toContain("не инцидент рабочего сервера");
    expect(STORAGE_WARNING_EXAMPLE_REPORT).toContain("SERVER_DISK_LOW");
    expect(STORAGE_WARNING_EXAMPLE_REPORT).toContain("резервного копирования");
  });
});
