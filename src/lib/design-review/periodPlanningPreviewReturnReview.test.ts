import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const modelPath = path.resolve(
  process.cwd(),
  "src/lib/design-review/periodPlanningPreviewReturnReview.ts",
);
const pagePath = path.resolve(
  process.cwd(),
  "src/app/design-review/period-planning-preview-return/page.tsx",
);

describe("period planning Preview return design review", () => {
  it("defines the approved return and local-draft decisions through the shared prompt seam", () => {
    expect(existsSync(modelPath)).toBe(true);
    if (!existsSync(modelPath)) return;

    const source = readFileSync(modelPath, "utf8");

    expect(source).toContain("periodPlanningPreviewReturnItems");
    expect(source).toContain('id: "gantt-return"');
    expect(source).toContain('id: "comparison-session-bar"');
    expect(source).toContain('id: "draft-lifetime"');
    expect(source).toContain('id: "project-local-draft"');
    expect(source).toContain("recommended: true");
    expect(source).toContain("buildDesignReviewImplementationPrompt");
    expect(source).toContain("/gant/design-review/period-planning-preview-return/");
    expect(source).toContain("локальный черновик не является утверждённой версией");
    expect(source).toContain("revision/hash mismatch");
  });

  it("renders faithful current and option visuals with the canonical review controls", () => {
    expect(existsSync(pagePath)).toBe(true);
    if (!existsSync(pagePath)) return;

    const source = readFileSync(pagePath, "utf8");

    expect(source).toContain("CurrentGanttComparison");
    expect(source).toContain("ComparisonSessionBar");
    expect(source).toContain("ToolbarReturn");
    expect(source).toContain("PlanningTabReturn");
    expect(source).toContain("ProjectLocalDraft");
    expect(source).toContain("SessionOnlyDraft");
    expect(source).toContain("ServerDraft");
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("Взять в работу");
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("promptRef.current.focus()");
    expect(source).toContain("promptRef.current.select()");
    expect(source).toContain("navigator.clipboard.writeText(prompt)");
    expect(source).toContain("overflow-x-hidden");
    expect(source).toContain("bg-white");
    expect(source).toContain("text-black");
    expect(source).toContain("text-sm leading-6");
  });
});
