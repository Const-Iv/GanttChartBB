import { describe, expect, it } from "vitest";
import { buildTrustworthyReviewExample, buildTrustworthyReviewPrompt, normalizeTrustworthySelection } from "./trustworthyPeriodReview";

describe("trustworthy period review", () => {
  it("uses completed real calculations and reconciled explanations for the synthetic review", () => {
    const { receipt, explanations, cache } = buildTrustworthyReviewExample();
    expect(receipt.executionState).toBe("complete");
    expect(explanations.length).toBeGreaterThan(3);
    for (const { explanation } of explanations) {
      expect(explanation.status).toBe("ready");
      expect(explanation.work.remainingHours).toBe(16);
      expect(explanation.reconciliation.matches).toBe(true);
      expect(cache.states[explanation.candidateKey].validation.valid).toBe(true);
      expect(cache.states[explanation.candidateKey].outcome.forecastAtCompletion).toBe(160);
    }
  });
  it("requires an explicit selection and preserves the full approved goal in the shared prompt", () => {
    expect(buildTrustworthyReviewPrompt(normalizeTrustworthySelection({ comment: "Не выбрано" }))).not.toContain("Не выбрано");
    const prompt = buildTrustworthyReviewPrompt(normalizeTrustworthySelection({ enabled: true, comment: "Сохранить выбранный план." }));
    expect(prompt).toContain("Сохранить выбранный план.");
    const headings = ["Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения", "Границы", "Definition of Done", "Порядок работы", "Это сообщение является явной командой"];
    headings.forEach((heading, index) => expect(prompt.indexOf(heading)).toBeGreaterThan(index ? prompt.indexOf(headings[index - 1]) : -1));
    expect(prompt).toContain("не означает завершение T0–T8");
    expect(prompt).toContain("Не создавай новый worktree");
    expect(prompt).toContain("без публикации");
  });
});
