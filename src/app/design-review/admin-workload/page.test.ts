import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(process.cwd(), "src/app/design-review/admin-workload/page.tsx"),
  "utf8",
);

describe("admin workload design-review page contracts", () => {
  it("renders the current task pattern and the two owner-directed variants", () => {
    expect(source).toContain("Gantt · группа «Админка»");
    expect(source).toContain("Daily · 01.09");
    expect(source).toContain('variantId === "catalog-admin-tab"');
    expect(source).toContain('variantId === "analytics-admin-overview"');
  });

  it("shows the catalog, effective-date and progress boundaries explicitly", () => {
    expect(source).toContain("Каталог → Админка");
    expect(source).toContain("Действует с 18.08.2026 → до конца проекта");
    expect(source).toContain("Прошлые недели не пересчитываются");
    expect(source).toContain("Только текущий проект");
    expect(source).toContain("Без влияния на прогресс курсов");
  });

  it("shows all three input modes and expandable analytics detail", () => {
    expect(source).toContain("Процент");
    expect(source).toContain("Часы / нед");
    expect(source).toContain("Подробно");
    expect(source).toContain("Daily");
    expect(source).toContain("Weekly");
    expect(source).toContain("Прочая админка");
    expect(source).toContain("Общая сводка проекта с раскрытием до сотрудника и категории");
  });

  it("keeps explicit opt-in, one option per item and a persisted owner comment", () => {
    expect(source).toContain("Взять в работу");
    expect(source).toContain('type="radio"');
    expect(source).toContain("Комментарий владельца");
    expect(source).toContain("maxLength={2000}");
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
  });

  it("uses canonical prompt labels and a readable narrow-safe textarea", () => {
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("overflow-x-hidden");
    expect(source).toContain("max-w-full");
    expect(source).toContain("bg-white p-4 font-mono text-[14px] leading-6 text-black");
  });

  it("selects the entire prompt before clipboard access and preserves fallback selection", () => {
    const snapshotIndex = source.indexOf("const promptSnapshot = textarea.value");
    const clipboardIndex = source.indexOf("navigator.clipboard.writeText(promptSnapshot)");
    const successIndex = source.indexOf("Prompt скопирован и оставлен выделенным целиком.");
    const fallbackIndex = source.indexOf("Prompt выделен целиком. Нажмите Cmd/Ctrl+C");

    expect(source).toContain("textarea.focus()");
    expect(source).toContain("textarea.select()");
    expect(source).toContain("textarea.setSelectionRange(0, textarea.value.length)");
    expect(snapshotIndex).toBeGreaterThanOrEqual(0);
    expect(clipboardIndex).toBeGreaterThan(snapshotIndex);
    expect(successIndex).toBeGreaterThan(clipboardIndex);
    expect(fallbackIndex).toBeGreaterThan(successIndex);
    expect(source.match(/selectEntirePrompt\(\)/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it("keeps every interactive control keyboard-visible and application data untouched", () => {
    expect(source).toContain("focus-visible:outline");
    expect(source).toContain("Перейти к содержанию");
    expect(source).toContain('aria-label="Prompt для реализации"');
    expect(source).toContain("Данные проекта не меняются");
    expect(source).toContain("Working UI and project data untouched");
  });
});
