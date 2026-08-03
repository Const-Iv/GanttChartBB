import { describe, expect, it } from "vitest";

import {
  buildSystemReviewBrief,
  createDefaultSystemReviewSelection,
  normalizeSystemReviewSelection,
  systemReviewItems,
} from "./systemReview";

describe("system design review decision model", () => {
  it("keeps the full review within the orchestrator cap and one recommendation per item", () => {
    const ids = systemReviewItems.map((item) => item.id);

    expect(systemReviewItems.length).toBeLessThanOrEqual(15);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of systemReviewItems) {
      expect(item.options.filter((option) => option.recommended)).toHaveLength(1);
      expect(item.source).not.toHaveLength(0);
      expect(item.evidence).not.toHaveLength(0);
      expect(item.reassessment).not.toHaveLength(0);
    }
  });

  it("records the post-polish reassessment without treating partial work as closed", () => {
    expect(systemReviewItems.filter((item) => item.status === "partial")).toHaveLength(6);
    expect(systemReviewItems.filter((item) => item.status === "open")).toHaveLength(7);
    expect(systemReviewItems.some((item) => !["open", "partial"].includes(item.status))).toBe(false);
  });

  it("preselects recommendations without enabling implementation scope", () => {
    const selection = createDefaultSystemReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    for (const item of systemReviewItems) {
      expect(item.options.some((option) => option.id === selection.optionByItemId[item.id])).toBe(true);
    }
  });

  it("drops stale persisted ids and restores the recommended option", () => {
    const normalized = normalizeSystemReviewSelection({
      enabledItemIds: ["adaptive-navigation", "adaptive-navigation", "removed-item"],
      optionByItemId: {
        "adaptive-navigation": "removed-option",
        "removed-item": "anything",
      },
    });

    expect(normalized.enabledItemIds).toEqual(["adaptive-navigation"]);
    expect(normalized.optionByItemId["adaptive-navigation"]).toBe("two-tier-shell");
    expect(normalized.optionByItemId).not.toHaveProperty("removed-item");
  });

  it("builds a handoff brief from explicitly enabled system decisions only", () => {
    const selection = createDefaultSystemReviewSelection();
    selection.enabledItemIds = ["compact-type-system", "analytics-decision-first"];
    selection.optionByItemId["compact-type-system"] = "system-compact";

    const brief = buildSystemReviewBrief(selection);

    expect(brief).toContain("Одна шрифтовая система и роли плотности — System Compact");
    expect(brief).toContain("Аналитика сначала отвечает, потом показывает таблицу — Summary → исключения → данные");
    expect(brief).not.toContain("Gantt как canvas");
    expect(brief).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(brief).toContain("Review-источник: /gant/design-review/system/");
    expect(brief).toContain("Definition of Done");
    expect(brief).toContain("явной командой на реализацию указанного scope");
  });
});
