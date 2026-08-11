import { describe, expect, it } from "vitest";

import {
  buildPeriodPlanningPreviewFollowupPrompt,
  createDefaultPeriodPlanningPreviewFollowupSelection,
  normalizePeriodPlanningPreviewFollowupSelection,
  periodPlanningPreviewFollowupItems,
} from "./periodPlanningPreviewFollowupReview";

describe("period planning Preview follow-up design review", () => {
  it("preselects recommendations without opting any decision in", () => {
    const selection = createDefaultPeriodPlanningPreviewFollowupSelection();

    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId).toEqual({
      "preview-height": "stretch-work-area",
      "gantt-more-row": "flat-secondary-row",
      "preview-exit": "return-to-settings",
    });
  });

  it("keeps only known decisions, valid variants and owner comments", () => {
    const selection = normalizePeriodPlanningPreviewFollowupSelection({
      enabledItemIds: ["preview-exit", "unknown", "preview-exit"],
      optionByItemId: {
        "preview-exit": "return-to-planning",
        unknown: "anything",
      },
      commentByItemId: {
        "preview-exit": "Сохранить стрелку назад",
        unknown: "drop",
      },
    });

    expect(selection.enabledItemIds).toEqual(["preview-exit"]);
    expect(selection.optionByItemId["preview-exit"]).toBe("return-to-planning");
    expect(selection.commentByItemId).toEqual({
      "preview-exit": "Сохранить стрелку назад",
    });
  });

  it("builds the canonical implementation prompt from opted-in decisions only", () => {
    const prompt = buildPeriodPlanningPreviewFollowupPrompt({
      ...createDefaultPeriodPlanningPreviewFollowupSelection(),
      enabledItemIds: ["gantt-more-row", "preview-exit"],
      commentByItemId: {
        "gantt-more-row": "Убрать пустую строку полностью",
      },
    });

    expect(periodPlanningPreviewFollowupItems).toHaveLength(3);
    expect(prompt).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(prompt).toContain("Review-источник: /gant/design-review/period-planning-preview-followup/");
    expect(prompt).toContain("Компактная строка без «Ещё»");
    expect(prompt).toContain("Вернуться к настройкам периода");
    expect(prompt).toContain("Комментарий владельца: Убрать пустую строку полностью");
    expect(prompt).toContain("7b0ae57e");
    expect(prompt).not.toContain("Рабочая область на всю высоту");
    expect(prompt).toContain("Это сообщение является явной командой на реализацию");
  });
});
