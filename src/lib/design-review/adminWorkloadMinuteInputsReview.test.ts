import { describe, expect, it } from "vitest";

import {
  ADMIN_WORKLOAD_MINUTE_INPUTS_REVIEW_ROUTE,
  buildAdminWorkloadMinuteInputsPrompt,
  createDefaultAdminWorkloadMinuteInputsSelection,
  normalizeAdminWorkloadMinuteInputsSelection,
} from "./adminWorkloadMinuteInputsReview";

describe("admin workload minute inputs review", () => {
  it("preselects the safe option without opting it in", () => {
    expect(createDefaultAdminWorkloadMinuteInputsSelection()).toEqual({
      enabled: false,
      optionId: "minutes-at-ui-boundary",
      comment: "",
    });
  });

  it("normalizes persisted state and limits the comment", () => {
    expect(normalizeAdminWorkloadMinuteInputsSelection({
      enabled: true,
      optionId: "unknown",
      comment: "x".repeat(2100),
    })).toEqual({
      enabled: true,
      optionId: "minutes-at-ui-boundary",
      comment: "x".repeat(2000),
    });
  });

  it("builds the shared exact-scope implementation prompt", () => {
    const prompt = buildAdminWorkloadMinuteInputsPrompt({
      enabled: true,
      optionId: "minutes-at-ui-boundary",
      comment: "Минуты вводим целыми",
    });

    expect(prompt).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(prompt).toContain("Минуты на UI-границе, часы внутри системы");
    expect(prompt).toContain("`Прочая, ч/нед.` и остальные режимы не менять");
    expect(prompt).toContain("Комментарий владельца: Минуты вводим целыми");
    expect(prompt).toContain(`Review-источник: ${ADMIN_WORKLOAD_MINUTE_INPUTS_REVIEW_ROUTE}`);
    expect(prompt).toContain("Не создавай новый worktree");
  });
});
