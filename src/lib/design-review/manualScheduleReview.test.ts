import { describe, expect, it } from "vitest";
import { buildManualSchedulePrompt, readManualScheduleChoices } from "./manualScheduleReview";

describe("manual schedule review", () => {
  it("restores recognized choices and retains a comment on a deselected decision", () => {
    expect(
      readManualScheduleChoices(
        JSON.stringify({
          chain: { enabled: true, comment: "Проверить даты" },
          ignored: { enabled: true },
          date: { enabled: false, comment: "Вернуться позже" },
          trial: { enabled: "yes", comment: 32 },
        }),
      ),
    ).toEqual({
      chain: { enabled: true, comment: "Проверить даты" },
      date: { enabled: false, comment: "Вернуться позже" },
      trial: { enabled: false, comment: "" },
    });
  });
  it("produces a command for exactly the selected decision in this worktree", () => {
    const prompt = buildManualSchedulePrompt({
      date: { enabled: true, comment: "Моя оговорка" },
      catalog: { enabled: false, comment: "Не включать" },
    });
    expect(prompt).toContain("codex/20261130-111840-8129-hand-plan");
    expect(prompt).toContain("/design-review/manual-schedule/");
    expect(prompt).toContain("Плановая дата и условие — Сохранить обе даты");
    expect(prompt).toContain("Комментарий владельца: Моя оговорка");
    expect(prompt).not.toContain("Постоянная норма каталога");
    expect(prompt).not.toContain("Не включать");
    expect(buildManualSchedulePrompt({})).toBe("");
  });
});
