import { describe, expect, it } from "vitest";
import { buildPrompt, describeChange, describePermission, evidence, normalizeSelection, worktreePath } from "./periodCardExplanationReview";

describe("Cedar narrative review evidence", () => {
  it("covers every change with preserved remaining work and valid predecessor gates", () => {
    expect(evidence.changes).toHaveLength(48);
    expect(new Set(evidence.changes.map(row => row.id)).size).toBe(48);
    expect(evidence.unchanged).toHaveLength(4);
    expect(evidence.changes.filter(row => row.change === "resplit")).toHaveLength(3);
    expect(evidence.changes.reduce((sum, row) => sum + row.dependencies.length, 0)).toBe(69);
    for (const row of evidence.changes) {
      expect(Object.values(row.before).reduce((sum, h) => sum + h, 0)).toBeCloseTo(row.hours, 6);
      expect(Object.values(row.after).reduce((sum, h) => sum + h, 0)).toBeCloseTo(row.hours, 6);
      const start = Object.keys(row.after).sort()[0];
      for (const dependency of row.dependencies) {
        expect(start >= dependency.earliest).toBe(true);
        expect(describePermission(row)).toContain(dependency.name);
      }
    }
    expect(evidence.work.actualHours + evidence.work.remainingHours).toBe(evidence.work.estimateHours);
    expect(evidence.beforeCost - evidence.afterCost).toBeCloseTo(518.4, 2);
    expect(evidence.beforeAdminCost - evidence.afterAdminCost).toBeCloseTo(evidence.workingDaysSaved * evidence.dailyAdminCost, 2);
    expect(evidence.wipComparison.cost).toBe(evidence.afterCost);
    expect(evidence.wipComparison.finish).toBe(evidence.afterFinish);
  });

  it("explains compacted notifications and preserves the started task fact", () => {
    const notification = evidence.changes.find(row => row.name === "Уведомления о смене статуса")!;
    expect(describeChange(notification)).toContain("14–15 декабря");
    expect(describeChange(notification)).toContain("Работа начинается позже, но заканчивается раньше.");
    const started = evidence.changes.find(row => row.actualHours > 0)!;
    expect(describeChange(started)).toContain("Оставшиеся 2,9 ч");
    expect(describeChange(started)).toContain("Выполненные 5,1 ч сохранены");
    expect(describeChange(started)).not.toContain("12 октября");
  });
});

describe("review implementation authorization", () => {
  it("generates only opted-in decisions using current worktree and owner comments", () => {
    const selection = normalizeSelection(null);
    expect(buildPrompt(selection)).not.toContain("явной командой на реализацию");
    selection.summary.enabled = true;
    selection.summary.comment = "Без обещаний ускорения от WIP";
    const prompt = buildPrompt(selection);
    expect(prompt).toContain(worktreePath);
    expect(prompt).toContain("Короткий вывод в каждой карточке");
    expect(prompt).toContain(selection.summary.comment);
    expect(prompt).not.toContain("Все изменения обычным языком");
    expect(prompt).toContain("Не создавай новый worktree");
    const headers = ["Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения", "Границы", "Definition of Done", "Порядок работы", "Это сообщение является явной командой"];
    const positions = headers.map(header => prompt.indexOf(header));
    expect(positions.every(position => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    selection.details.enabled = true;
    expect(buildPrompt(selection)).toContain("Все изменения обычным языком");
  });
});
