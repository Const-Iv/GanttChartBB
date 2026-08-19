import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("PM plan save visibility review page", () => {
  const source = readFileSync(
    resolve(process.cwd(), "src/app/design-review/pm-plan-save-visibility/page.tsx"),
    "utf8",
  );

  it("keeps the mandatory interactive review and prompt contracts", () => {
    expect(source).toContain("Сейчас");
    expect(source).toContain("Взять в работу");
    expect(source).toContain("Комментарий владельца к решению");
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("textarea.focus();");
    expect(source).toContain("textarea.select();");
    expect(source).toContain("text-base leading-6 text-black");
    expect(source).toContain("overflow-x-clip");
  });

  it("shows faithful current and proposed saved-plan and KPI states", () => {
    expect(source).toContain("История replan пока пуста.");
    expect(source).toContain("Показать сохранённую версию");
    expect(source).toContain("Ручной план · ОГ 26/27 · 2.2.1");
    expect(source).toContain("Весь проект");
    expect(source).toContain("Текущая отчётная неделя");
    expect(source).toContain("Неделя · ОГ 26/27 · 2.2.1");
  });
});
