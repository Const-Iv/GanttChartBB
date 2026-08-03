import { describe, expect, it } from "vitest";

import {
  buildInterfaceReviewBrief,
  createDefaultInterfaceReviewSelection,
  interfaceReviewItems,
  normalizeInterfaceReviewSelection,
} from "./interfaceReview";

describe("interface review decision model", () => {
  it("keeps every decision id unique and provides one recommended option", () => {
    const ids = interfaceReviewItems.map((item) => item.id);

    expect(new Set(ids).size).toBe(ids.length);
    for (const item of interfaceReviewItems) {
      expect(item.options.filter((option) => option.recommended)).toHaveLength(1);
    }
  });

  it("preselects recommendations without opting the owner into implementation", () => {
    const selection = createDefaultInterfaceReviewSelection();

    expect(selection.enabledItemIds).toEqual([]);
    for (const item of interfaceReviewItems) {
      expect(item.options.some((option) => option.id === selection.optionByItemId[item.id])).toBe(true);
    }
  });

  it("drops stale item and option ids from persisted browser state", () => {
    const normalized = normalizeInterfaceReviewSelection({
      enabledItemIds: ["focus-ring", "focus-ring", "removed-item"],
      optionByItemId: {
        "focus-ring": "removed-option",
        "removed-item": "anything",
      },
    });

    expect(normalized.enabledItemIds).toEqual(["focus-ring"]);
    expect(normalized.optionByItemId["focus-ring"]).toBe("ink-outline");
    expect(normalized.optionByItemId).not.toHaveProperty("removed-item");
  });

  it("builds a handoff brief from enabled decisions only", () => {
    const selection = createDefaultInterfaceReviewSelection();
    selection.enabledItemIds = ["focus-ring", "interface-language"];
    selection.optionByItemId["focus-ring"] = "dual-ring";

    const brief = buildInterfaceReviewBrief(selection);

    expect(brief).toContain("Видимый клавиатурный фокус — Двойное кольцо");
    expect(brief).toContain("Единый язык действий — Русские действия");
    expect(brief).not.toContain("Предсказуемая модалка");
    expect(brief).toContain("Реализуй выбранные решения design-review в проекте GanttBB.");
    expect(brief).toContain("текущий managed `codex/*` worktree этого чата");
    expect(brief).toContain("`AGENTS.md`, `.memory-bank/index.md`, `.memory-bank/ui-design-code.md`, `CODEX_MEMORY.md`");
    expect(brief).toContain("Definition of Done");
    expect(brief).toContain("явной командой на реализацию указанного scope");
  });
});
