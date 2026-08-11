import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const pagePath = path.resolve(
  process.cwd(),
  "src/app/design-review/data-consistency/page.tsx",
);
const pageSource = existsSync(pagePath) ? readFileSync(pagePath, "utf8") : "";

describe("data consistency design-review page contract", () => {
  it("shows real current evidence and rendered variants for every decision", () => {
    expect(pageSource).toContain("05.08–11.08");
    expect(pageSource).toContain("04.08–10.08");
    expect(pageSource).toContain("Конфликт версии");
    expect(pageSource).toContain("Расчёт актуален");
    expect(pageSource).toContain("69,14%");
    expect(pageSource).toContain("73,88% → 78,93%");
    expect(pageSource).toContain("Взять в работу");
    expect(pageSource).toContain("Рекомендация");
    expect(pageSource).toContain("Компромисс");
    expect(pageSource).toContain("Источник");
  });

  it("persists editable selection and keeps exactly one option per opted-in decision", () => {
    expect(pageSource).toContain("localStorage.getItem");
    expect(pageSource).toContain("localStorage.setItem");
    expect(pageSource).toContain('type="radio"');
    expect(pageSource).toContain("commentByItemId");
    expect(pageSource).toContain("Сбросить выбор");
  });

  it("uses the canonical prompt labels and safe copy-selection fallback", () => {
    expect(pageSource).toContain("Готовый prompt для нового чата");
    expect(pageSource).toContain("Prompt для реализации");
    expect(pageSource).toContain("Скопировать prompt");
    expect(pageSource).toContain("textarea.select()");
    expect(pageSource).toContain("setSelectionRange(0, textarea.value.length)");
    expect(pageSource).toContain("navigator.clipboard.writeText");
    expect(pageSource).toContain("Cmd/Ctrl+C");
  });

  it("keeps the prompt readable and the page safe at 390px", () => {
    expect(pageSource).toContain("overflow-x-hidden");
    expect(pageSource).toContain("max-w-full");
    expect(pageSource).toContain("bg-white");
    expect(pageSource).toContain("text-[14px]");
    expect(pageSource).toContain("leading-6");
    expect(pageSource).toContain("text-black");
    expect(pageSource).toContain("focus-visible:outline-2");
    expect(pageSource).toContain('role="status"');
  });
});
