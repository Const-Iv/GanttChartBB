import { describe, expect, it } from "vitest";
import { buildWorkloadWhitePrompt, defaultWorkloadWhiteSelection, normalizeWorkloadWhiteSelection } from "./workloadWhiteReview";

describe("workload white review", () => {
  it("requires explicit opt-in and rejects malformed saved selections", () => {
    expect(buildWorkloadWhitePrompt(defaultWorkloadWhiteSelection)).toBe("");
    expect(normalizeWorkloadWhiteSelection(null)).toEqual(defaultWorkloadWhiteSelection);
    expect(normalizeWorkloadWhiteSelection({ enabled: "true", option: "other", comment: 123 })).toEqual(defaultWorkloadWhiteSelection);
  });
  it("preserves owner comments and the single supported variant after reload", () => {
    const selection = normalizeWorkloadWhiteSelection(JSON.parse(JSON.stringify({ enabled: true, option: "white", comment: "Белый фон" })));
    const prompt = buildWorkloadWhitePrompt(selection);
    expect(prompt).toContain("Комментарий владельца: Белый фон");
    expect(prompt).toContain("#FFFFFF");
    expect(prompt).toContain("приоритет особых календарных маркеров");
    expect(prompt).toContain("Не создавай новый worktree");
    const sections = ["Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения", "Границы", "Definition of Done", "Порядок работы", "Это сообщение является явной командой"];
    const indices = sections.map(section => prompt.indexOf(section));
    expect(indices.every((index, i) => index >= 0 && (!i || index > indices[i - 1]))).toBe(true);
  });
});
