import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

describe("Time Doctor truthful import design-review page", () => {
  const source = readFileSync(path.join(process.cwd(), "src/app/design-review/time-doctor-import-truthful-preview/page.tsx"), "utf8");

  it("shows the required current-to-variants decision surface", () => {
    expect(source).toContain("Сейчас");
    expect(source).toContain("Вариант {optionIndex + 1}");
    expect(source).toContain("рекомендуемый");
    expect(source).toContain("Взять в работу");
    expect(source).toContain("Комментарий владельца");
    expect(source).toContain("Компромисс:");
    expect(source).toContain("Source/runtime evidence");
  });

  it("keeps selection persistent and copies only with full-selection evidence", () => {
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("setSelectionRange(0, textarea.value.length)");
    expect(source).toContain("Prompt скопирован и оставлен выделенным целиком.");
    expect(source).toContain("Нажмите Cmd/Ctrl+C");
  });

  it("uses the mandatory prompt labels and narrow-safe textarea styles", () => {
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("text-[14px] leading-6 text-black");
    expect(source).toContain("overflow-x-hidden");
  });
});
