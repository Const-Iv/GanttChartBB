import { describe, expect, it } from "vitest";

import {
  buildManualPmPlanReviewPrompt,
  createDefaultManualPmPlanReviewSelection,
  manualPmPlanReviewItems,
  normalizeManualPmPlanReviewSelection,
} from "./manualPmPlanReview";

describe("manual PM plan design review", () => {
  it("preselects exactly one recommended option without opting in", () => {
    const selection = createDefaultManualPmPlanReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    expect(selection.optionByItemId["entry-action"]).toBe("bottom-action");
    for (const item of manualPmPlanReviewItems) {
      expect(item.options.filter((option) => option.recommended)).toHaveLength(1);
      expect(
        item.options.some(
          (option) => option.id === selection.optionByItemId[item.id],
        ),
      ).toBe(true);
    }
  });

  it("drops stale ids and preserves valid owner comments", () => {
    const selection = normalizeManualPmPlanReviewSelection({
      enabledItemIds: ["entry-action", "unknown", "entry-action"],
      optionByItemId: {
        "entry-action": "planning-method",
        unknown: "anything",
      },
      commentByItemId: {
        "entry-action": "Кнопка должна быть видна сразу после выбора периода",
        unknown: "drop",
      },
    });

    expect(selection.enabledItemIds).toEqual(["entry-action"]);
    expect(selection.optionByItemId["entry-action"]).toBe("planning-method");
    expect(selection.commentByItemId).toEqual({
      "entry-action": "Кнопка должна быть видна сразу после выбора периода",
    });
  });

  it("builds the canonical implementation prompt from opted-in decisions only", () => {
    const prompt = buildManualPmPlanReviewPrompt({
      ...createDefaultManualPmPlanReviewSelection(),
      enabledItemIds: ["entry-action", "confirmation-density"],
      optionByItemId: {
        "entry-action": "bottom-action",
        "confirmation-density": "compact-summary",
        "period-coverage": "all-owner-scopes",
      },
      commentByItemId: {
        "confirmation-density": "Сначала показывать три самых загруженных сотрудника",
      },
    });

    expect(prompt).toContain(
      "Реализуй выбранные решения design-review в проекте GanttBB.",
    );
    expect(prompt).toContain(
      "Где и как запускать ручную фиксацию — Два действия внизу формы",
    );
    expect(prompt).toContain(
      "Как проверить план перед неизменяемой фиксацией — Короткая сводка + сотрудники",
    );
    expect(prompt).not.toContain(
      "Какие периоды поддержать в ручном плане и KPI —",
    );
    expect(prompt).toContain(
      "Комментарий владельца: Сначала показывать три самых загруженных сотрудника",
    );
    expect(prompt).toContain(
      "Review-источник: /gant/design-review/manual-pm-plan/",
    );
    expect(prompt).toContain(
      "Точный worktree: /Users/constantine.ivshin/.codex/worktrees/20260818-091745-2613/gantt-bb-plan-kpi",
    );
    expect(prompt.indexOf("Контекст выполнения")).toBeLessThan(
      prompt.indexOf("Связь с charter"),
    );
    expect(prompt.indexOf("Связь с charter")).toBeLessThan(
      prompt.indexOf("Цель"),
    );
    expect(prompt).toContain("одном immutable `pm_plan_versions` lifecycle");
    expect(prompt).toContain(
      "не добавляй повторный выбор или отдельное подтверждение периода/дат",
    );
    expect(prompt).toContain(
      "конфликт задачи с отсутствием или превышение бюджета являются блокерами",
    );
    expect(prompt).toContain(
      "Это сообщение является явной командой на реализацию",
    );
  });
});
