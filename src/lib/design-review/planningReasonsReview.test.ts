import { describe, expect, it } from "vitest";
import { buildReasonsReviewPrompt } from "./planningReasonsReview";

describe("planning reasons decision scope", () => {
  it("does not authorize unchecked decisions or include their comments", () => {
    expect(buildReasonsReviewPrompt([false, false], ["", ""])).toBe("");
    const prompt = buildReasonsReviewPrompt([true, false], ["Сохранить выбранную карточку", "Не выбранный комментарий"]);
    expect(prompt).toContain("Сохранить выбранную карточку");
    expect(prompt).not.toContain("Не выбранный комментарий");
    expect(prompt).not.toContain("Конкретные причины изменения срока и стоимости —");
    expect(prompt).toContain("Не применяй расписание");
    expect(prompt).toContain("optimizationCandidateId");
  });
  it("requires causal evidence and preserves the shared authorization contract", () => {
    const prompt = buildReasonsReviewPrompt([false, true], ["", "Без общих слов"]);
    expect(prompt).toContain("Без общих слов");
    expect(prompt).toContain("Не складывать пересекающиеся задержки");
    expect(prompt).toContain("Старые расчёты без таких доказательств");
    expect(prompt).not.toContain("Продолжение остановленного поиска —");
    const sections = ["Реализуй", "Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения", "Границы", "Definition of Done", "Порядок работы", "Это сообщение является явной командой"];
    const positions = sections.map(section => prompt.indexOf(section));
    expect(positions.every(value => value >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });
});
