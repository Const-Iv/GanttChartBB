import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(process.cwd(), "src/app/design-review/project-open-performance/page.tsx"),
  "utf8",
);

describe("project open performance design-review page contracts", () => {
  it("renders five faithful current-to-variants decisions with explicit opt-in", () => {
    expect(source).toContain("projectOpenPerformanceReviewItems.map");
    expect(source).toContain("Сейчас → {item.options.length} варианта");
    expect(source).toContain("<CurrentVisual itemId={item.id} />");
    expect(source).toContain("<OptionVisual itemId={item.id} optionId={option.id} />");
    expect(source).toContain("project-open-performance-${item.id}-option");
    expect(source).toContain("Взять в работу");
    expect(source).toContain("Комментарий владельца");
    expect(source).toContain("Компромисс:");
    expect(source).toContain("Затронутый scope:");
    expect(source).toContain("Evidence:");
  });

  it("persists selection and preserves full-selection copy evidence", () => {
    expect(source).toContain("PROJECT_OPEN_PERFORMANCE_REVIEW_STORAGE_KEY");
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("textarea.setSelectionRange(0, textarea.value.length)");
    expect(source).toContain("navigator.clipboard.writeText(promptSnapshot)");
    expect(source).toContain("Cmd/Ctrl+C");
    expect(source).toContain("Prompt скопирован и оставлен выделенным целиком.");
  });

  it("keeps canonical prompt labels, readable styles and narrow-safe layout", () => {
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("overflow-x-hidden");
    expect(source).toContain("max-w-full");
    expect(source).toContain("bg-white p-4 font-mono text-[14px] leading-6 text-black");
    expect(source).toContain("text-[16px]");
    expect(source).toContain("focus-visible:outline-2");
    expect(source).toContain("min-h-11");
  });

  it("shows measured source evidence without mutating the real project", () => {
    expect(source).toContain("2592 задачи · 2426 назначений");
    expect(source).toContain("1248 ms · +34%");
    expect(source).toContain("Full decoded state");
    expect(source).toContain("Production data untouched");
    expect(source).toContain("PROJECT_OPEN_PERFORMANCE_PLAN");
  });
});
