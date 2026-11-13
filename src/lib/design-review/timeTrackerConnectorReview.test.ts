import { describe, expect, it } from "vitest";
import { buildTimeTrackerReviewPrompt, defaultTimeTrackerSelection, normalizeTimeTrackerSelection, TIME_TRACKER_REVIEW_ROUTE, TIME_TRACKER_WORKTREE } from "./timeTrackerConnectorReview";

describe("Time Tracker connector design review", () => {
  it("requires explicit valid opt-in, including restored state", () => {
    for (const raw of [null, {}, { optedIn: true }, { optedIn: true, optionId: "other" }]) {
      expect(normalizeTimeTrackerSelection(raw).optedIn).toBe(false);
      expect(buildTimeTrackerReviewPrompt(normalizeTimeTrackerSelection(raw))).not.toContain("явной командой");
    }
    expect(normalizeTimeTrackerSelection({ ...defaultTimeTrackerSelection(), optedIn: true, comment: 42 }).comment).toBe("");
  });

  it("round-trips preference and owner comment and uses the shared prompt order", () => {
    const selected = { ...defaultTimeTrackerSelection(), optedIn: true, comment: "Оставить TimeDoctor" };
    const restored = normalizeTimeTrackerSelection(JSON.parse(JSON.stringify(selected)));
    expect(restored).toEqual(selected);
    const prompt = buildTimeTrackerReviewPrompt(restored);
    const headings = ["Реализуй выбранные решения", "Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения", "Границы", "Definition of Done", "Порядок работы", "Это сообщение является явной командой"];
    const positions = headings.map(heading => prompt.indexOf(heading));
    expect(positions.every(position => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    for (const expected of [TIME_TRACKER_REVIEW_ROUTE, TIME_TRACKER_WORKTREE, "Комментарий владельца: Оставить TimeDoctor", "Connect Time Tracker API", "Keychain", "counted_seconds", "Повторный импорт", "11.11.2026"]) expect(prompt).toContain(expected);
  });

  it("revokes the implementation prompt when opt-in is cleared", () => {
    expect(buildTimeTrackerReviewPrompt({ ...defaultTimeTrackerSelection(), optedIn: false, comment: "Сохранить комментарий" })).toBe("Выберите вариант и включите «Взять в работу».");
  });
});
