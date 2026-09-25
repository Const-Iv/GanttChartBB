import { describe, expect, it } from "vitest";
import {
  buildExplanationReviewPrompt,
  explanationCandidates,
  normalizeExplanationSelection,
} from "./planningExplanationReview";

describe("planning explanation review approval", () => {
  it("requires an explicit boolean opt-in and safely normalizes stored state", () => {
    const value = normalizeExplanationSelection({ enabled: "yes", option: "unknown", comment: 123 });
    expect(value).toEqual({ enabled: false, option: "per-plan-explanations", comment: "" });
    expect(buildExplanationReviewPrompt(value)).not.toContain("Реализуй");
  });

  it("keeps exact comments, scope and shared authorization ordering", () => {
    const prompt = buildExplanationReviewPrompt(normalizeExplanationSelection({ enabled: true, comment: "Причины нужны для каждого плана." }));
    expect(prompt).toContain("Комментарий владельца: Причины нужны для каждого плана.");
    expect(prompt).toContain("включая нерекомендованные и любой WIP");
    expect(prompt).toContain("необъяснённый остаток не распределять произвольно");
  });

  it("uses the canonical generator header and ordered sections", () => {
    const prompt = buildExplanationReviewPrompt(normalizeExplanationSelection({ enabled: true }));
    const headings = ["Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения", "Границы", "Definition of Done", "Порядок работы", "Это сообщение является явной командой"];
    expect(prompt.startsWith("Реализуй выбранные решения design-review в проекте GanttBB.")).toBe(true);
    headings.forEach((heading, index) => {
      expect(prompt.indexOf(heading)).toBeGreaterThan(index ? prompt.indexOf(headings[index - 1]) : -1);
    });
    expect(prompt).toContain("Не создавай новый worktree");
  });

  it("covers baseline and every WIP without inventing a winning candidate", () => {
    expect(explanationCandidates).toHaveLength(16);
    expect(new Set(explanationCandidates.map(item => item.wip)).size).toBe(16);
    expect(explanationCandidates.filter(item => item.id !== "baseline").every(item => item.days > 0)).toBe(true);
    expect(explanationCandidates.find(item => item.wip === 5)?.days).toBe(7);
  });
});
