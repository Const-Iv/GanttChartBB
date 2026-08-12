import { describe, expect, it } from "vitest";

import {
  buildTimeDoctorFactsImplementationPrompt,
  createDefaultTimeDoctorFactsReviewSelection,
  normalizeTimeDoctorFactsReviewSelection,
} from "@/lib/design-review/timeDoctorFactsReview";

describe("Time Doctor facts design review", () => {
  it("fails closed until the owner opts in and preserves the selected option", () => {
    expect(buildTimeDoctorFactsImplementationPrompt(createDefaultTimeDoctorFactsReviewSelection())).toContain("не взято в работу");
    const selection = normalizeTimeDoctorFactsReviewSelection({ optedIn: true, optionId: "dated-aggregate", comment: "Дата обязательна" });
    const prompt = buildTimeDoctorFactsImplementationPrompt(selection);
    expect(prompt).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(prompt).toContain("Дата обязательна");
    expect(prompt).toContain("/gant/design-review/time-doctor-facts/");
  });
});
