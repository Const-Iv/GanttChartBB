import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const pageSource = () =>
  readFileSync(
    resolve(
      process.cwd(),
      "src/app/design-review/period-planning-preview-followup/page.tsx",
    ),
    "utf8",
  );

describe("period planning Preview follow-up review page", () => {
  it("shows all three current-state decisions and their rendered variants", () => {
    const source = pageSource();

    expect(source).toContain("periodPlanningPreviewFollowupItems.map");
    expect(source).toContain("CurrentPreviewHeight");
    expect(source).toContain("CurrentGanttMoreRow");
    expect(source).toContain("CurrentPreviewExit");
    expect(source).toContain("OptionVisual");
    expect(source).toContain('src="/gant/logo-bb.png"');
    expect(source).toContain("Взять в работу");
    expect(source).toContain("Комментарий владельца к решению");
  });

  it("persists the choice and keeps the canonical prompt copy fallback", () => {
    const source = pageSource();

    expect(source).toContain("PERIOD_PLANNING_PREVIEW_FOLLOWUP_STORAGE_KEY");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("promptRef.current.focus()");
    expect(source).toContain("promptRef.current.select()");
    expect(source).toContain("Cmd/Ctrl+C");
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("bg-white");
    expect(source).toContain("text-sm leading-6 text-black");
  });
});
