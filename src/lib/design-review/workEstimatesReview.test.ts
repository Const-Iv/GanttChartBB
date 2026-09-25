import { describe, expect, it } from "vitest";
import { buildWorkReviewPrompt, normalizeWorkReviewSelection, resolveWorkReviewExample, formatReviewHours,
  checkStoredReviewEstimate } from "./workEstimatesReview";

describe("work estimates review", () => {
  it("keeps selection explicit and only puts opted-in decisions and comments into the canonical prompt", () => {
    const state = normalizeWorkReviewSelection({ work: { enabled: true, comment: "Подпись плана" },
      diagnostics: { enabled: false, comment: "Не включать" } });
    const prompt = buildWorkReviewPrompt(state);
    expect(prompt).toContain("Подпись плана");
    expect(prompt).not.toContain("Не включать");
    expect(prompt).not.toContain("Автоматический Preview и причина остановки —");
    expect(prompt).toContain("AC-1–10");
    const headings = ["Контекст выполнения", "Связь с charter", "Цель", "Выбранные решения", "Границы", "Definition of Done", "Порядок работы", "Это сообщение является явной командой"];
    headings.forEach((heading, index) => expect(prompt.indexOf(heading)).toBeGreaterThan(index ? prompt.indexOf(headings[index - 1]) : -1));
    expect(buildWorkReviewPrompt(normalizeWorkReviewSelection(null))).not.toContain("Реализуй");
  });
  it("renders calculated work meaning and source rather than fixed proposed numbers", () => {
    expect(checkStoredReviewEstimate()).toMatchObject({ issue: null, source: "stored" });
    expect(resolveWorkReviewExample("norm", 42, 5, 2).estimate.hours).toBe(1 / 30);
    expect(resolveWorkReviewExample("manual", 42, 5, 2).estimate.hours).toBe(0.7);
    expect(formatReviewHours(resolveWorkReviewExample("manual", 60, 5, 2).remaining.forecastHours)).toBe("0:07");
    expect(formatReviewHours(1 / 30)).toBe("0:02");
    expect(formatReviewHours(0.00001)).toBe("<1 мин");
    expect(formatReviewHours(0)).toBe("0:00");
    expect(formatReviewHours(null)).toBe("Нет данных");
    expect(formatReviewHours(Number.NaN)).toBe("Нет данных");
    expect(formatReviewHours(-1)).toBe("Нет данных");
  });
});
