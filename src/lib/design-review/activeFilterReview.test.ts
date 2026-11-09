import { describe, expect, it } from "vitest";
import { ACTIVE_FILTER_OPTIONS, buildActiveFilterPrompt, defaultActiveFilterSelection, normalizeActiveFilterSelection } from "./activeFilterReview";

describe("active filter review selection", () => {
  it("requires opt-in and rejects stale variants", () => {
    expect(buildActiveFilterPrompt(defaultActiveFilterSelection())).not.toContain("явной командой");
    expect(normalizeActiveFilterSelection({ optedIn: true, optionId: "old", comment: "keep" })).toEqual({ optedIn: false, optionId: "tile", comment: "keep" });
    expect(normalizeActiveFilterSelection(null)).toEqual(defaultActiveFilterSelection());
  });
  it.each(ACTIVE_FILTER_OPTIONS)("generates only the selected $id decision through the shared generator", option => {
    const prompt = buildActiveFilterPrompt({ optedIn: true, optionId: option.id, comment: "Мой выбор" });
    expect(prompt.startsWith("Реализуй выбранные решения design-review в проекте GanttBB.")).toBe(true);
    expect(prompt).toContain(`Индикатор применённого фильтра задач — ${option.title}`);
    expect(prompt).toContain("Комментарий владельца: Мой выбор");
    expect(prompt).toContain("codex/20261109-094903-0d65-filtr");
    expect(prompt).toContain("plans/2026-11-09-0955-active-filter-indicator.md");
    expect(prompt).toContain("planningDataTaskIds");
    const headings = ["Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения — точный scope", "Границы", "Definition of Done", "Порядок работы", "Это сообщение является явной командой"];
    headings.forEach((heading, i) => { expect(prompt).toContain(heading); if (i) expect(prompt.indexOf(heading)).toBeGreaterThan(prompt.indexOf(headings[i - 1])); });
    ACTIVE_FILTER_OPTIONS.filter(other => other.id !== option.id).forEach(other => expect(prompt).not.toContain(`— ${other.title}`));
  });
});
