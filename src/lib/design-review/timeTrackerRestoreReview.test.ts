import { describe, expect, it } from "vitest";
import { buildTrackerRestorePrompt, defaultTrackerRestoreSelection, normalizeTrackerRestoreSelection, TRACKER_RESTORE_OPTION, TRACKER_RESTORE_ROUTE, TRACKER_RESTORE_WORKTREE } from "./timeTrackerRestoreReview";

describe("Time Tracker restoration review authorization", () => {
  it("requires valid explicit opt-in and rejects stale or malformed choices", () => {
    for (const raw of [null, {}, { optedIn: true }, { optedIn: true, optionId: "separate-button" }, { optedIn: "true", optionId: TRACKER_RESTORE_OPTION }]) {
      expect(normalizeTrackerRestoreSelection(raw).optedIn).toBe(false);
      expect(buildTrackerRestorePrompt(normalizeTrackerRestoreSelection(raw))).not.toContain("явной командой");
    }
    expect(normalizeTrackerRestoreSelection({ ...defaultTrackerRestoreSelection(), comment: 42 }).comment).toBe("");
  });

  it("preserves the exact restored preference and comment in the shared prompt", () => {
    const selected = { ...defaultTrackerRestoreSelection(), optedIn: true, comment: "Все прежние шаги, без нового дизайна" };
    const restored = normalizeTrackerRestoreSelection(JSON.parse(JSON.stringify(selected)));
    expect(restored).toEqual(selected);
    const prompt = buildTrackerRestorePrompt(restored);
    const headings = ["Реализуй выбранные решения", "Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения", "Границы", "Definition of Done", "Порядок работы", "Это сообщение является явной командой"];
    const positions = headings.map(heading => prompt.indexOf(heading));
    expect(positions.every(position => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    for (const required of [TRACKER_RESTORE_ROUTE, TRACKER_RESTORE_WORKTREE, selected.comment, "Не создавай новый worktree", "не переключайся на `main`", "сохрани все посторонние изменения", "таблицу решений", "завершённых задач", "историю и откат", "counted_seconds", "не заменять возможность молча блокировкой"]) expect(prompt).toContain(required);
  });

  it("revokes implementation scope when the owner clears opt-in", () => {
    expect(buildTrackerRestorePrompt({ ...defaultTrackerRestoreSelection(), comment: "Сохранённый комментарий" })).toBe("Выберите вариант и включите «Взять в работу».");
  });
});
