import { describe, expect, it } from "vitest";
import { buildWorkloadScarletPrompt, defaultWorkloadScarletSelection, normalizeWorkloadScarletSelection } from "./workloadScarletReview";

describe("workload scarlet review", () => {
  it("requires explicit opt-in and rejects malformed saved selections", () => {
    expect(buildWorkloadScarletPrompt(defaultWorkloadScarletSelection)).toBe("");
    expect(normalizeWorkloadScarletSelection(null)).toEqual(defaultWorkloadScarletSelection);
    expect(normalizeWorkloadScarletSelection({ enabled: "true", option: "other", comment: 123 })).toEqual(defaultWorkloadScarletSelection);
  });
  it("preserves owner comments and the single supported variant after reload", () => {
    const selection = normalizeWorkloadScarletSelection(JSON.parse(JSON.stringify({ enabled: true, option: "scarlet", comment: "Без розового" })));
    const prompt = buildWorkloadScarletPrompt(selection);
    expect(prompt).toContain("Комментарий владельца: Без розового");
    expect(prompt).toContain("#FF3B30");
    expect(prompt).toContain("общий danger-soft не менять");
    expect(prompt).toContain("Не создавай новый worktree");
    const sections = ["Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения", "Границы", "Definition of Done", "Порядок работы", "Это сообщение является явной командой"];
    const indices = sections.map(section => prompt.indexOf(section));
    expect(indices.every((index, i) => index >= 0 && (!i || index > indices[i - 1]))).toBe(true);
  });
});
