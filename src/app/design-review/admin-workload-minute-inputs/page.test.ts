import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("admin workload minute inputs review page", () => {
  const source = readFileSync(
    resolve(process.cwd(), "src/app/design-review/admin-workload-minute-inputs/page.tsx"),
    "utf8",
  );

  it("shows a faithful current-to-proposed unit conversion", () => {
    expect(source).toContain("Daily, ч/раб. день");
    expect(source).toContain("Weekly, ч/нед.");
    expect(source).toContain("Daily, мин/раб. день");
    expect(source).toContain("Weekly, мин/нед.");
    expect(source).toContain("Прочая, ч/нед.");
    expect(source).toContain("UI сохранит 30 мин как 0,5 ч и 90 мин как 1,5 ч");
  });

  it("keeps the mandatory persisted review and copy contracts", () => {
    expect(source).toContain("Взять в работу");
    expect(source).toContain("Комментарий владельца");
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("textarea.setSelectionRange(0, textarea.value.length)");
    expect(source).toContain("bg-white p-4 font-mono text-[14px] leading-6 text-black");
    expect(source).toContain("overflow-x-hidden");
  });
});
