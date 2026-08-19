import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(process.cwd(), "src/app/design-review/save-calculation-status/page.tsx"),
  "utf8",
);

describe("save/calculation status design-review page contracts", () => {
  it("renders a faithful current state and three concrete options with opt-in", () => {
    expect(source).toContain("Сейчас → {item.options.length} варианта");
    expect(source).toContain("<CurrentVisual />");
    expect(source).toContain("<OptionVisual optionId={option.id} />");
    expect(source).toContain("Взять в работу");
    expect(source).toContain("Комментарий владельца");
    expect(source).toContain("Затронутый scope:");
    expect(source).toContain("Evidence:");
    expect(source).toContain("Компромисс:");
  });

  it("persists the selection and preserves full-selection copy evidence", () => {
    expect(source).toContain("SAVE_CALCULATION_STATUS_REVIEW_STORAGE_KEY");
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("textarea.setSelectionRange(0, textarea.value.length)");
    expect(source).toContain("navigator.clipboard.writeText(promptSnapshot)");
    expect(source).toContain("Cmd/Ctrl+C");
    expect(source).toContain("Prompt скопирован и оставлен выделенным целиком.");
  });

  it("keeps canonical prompt labels and narrow-safe readable styles", () => {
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

  it("states the safety boundary and leaves production untouched", () => {
    expect(source).toContain("Ошибка сохранения и конфликт версии не становятся «тихими»");
    expect(source).toContain("Production data untouched");
    expect(source).toContain("SAVE_CALCULATION_STATUS_PLAN");
  });
});
