import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(process.cwd(), "src/app/design-review/revision-safe-named-state/page.tsx"),
  "utf8",
);

describe("revision-safe named-state design-review page contracts", () => {
  it("renders the real current contour and the corrected two-stage flow", () => {
    expect(source).toContain("Сейчас → {item.options.length} новый сценарий");
    expect(source).toContain("<CurrentVisual />");
    expect(source).toContain("<OptionVisual />");
    expect(source).toContain("1. Проверить состояние");
    expect(source).toContain("2. Открыть обычный импорт");
    expect(source).toContain("Проверяю состояние…");
    expect(source).toContain("Взять в работу");
    expect(source).toContain("Комментарий владельца");
    expect(source).toContain("Затронутый scope:");
    expect(source).toContain("Evidence:");
    expect(source).toContain("Компромисс:");
  });

  it("keeps both safe recovery actions and fail-closed continuation visible", () => {
    expect(source).toContain("Данные изменились на сервере");
    expect(source).toContain("Выбор CSV и импорт пока не открываются");
    expect(source).toContain("Скачать локальную копию");
    expect(source).toContain("Загрузить актуальную версию");
    expect(source).toContain("Скачивание локальной копии само по себе импорт не разблокирует");
  });

  it("persists the decision and preserves full-selection copy evidence", () => {
    expect(source).toContain("REVISION_SAFE_NAMED_STATE_REVIEW_STORAGE_KEY");
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("textarea.setSelectionRange(0, textarea.value.length)");
    expect(source).toContain("navigator.clipboard.writeText(promptSnapshot)");
    expect(source).toContain("Cmd/Ctrl+C");
    expect(source).toContain("Prompt скопирован и оставлен выделенным целиком.");
  });

  it("uses the canonical labels and narrow-safe readable prompt styles", () => {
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
});
