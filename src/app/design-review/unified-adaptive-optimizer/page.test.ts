import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(process.cwd(), "src/app/design-review/unified-adaptive-optimizer/page.tsx"),
  "utf8",
);

describe("unified adaptive optimizer human design-review page contract", () => {
  it("starts from a human problem and outcome while hiding engineering evidence", () => {
    expect(source).toContain("Что сейчас мешает:");
    expect(source).toContain("Что должно стать понятнее");
    expect(source).toContain("Техническое основание");
    expect(source).toContain("Внутренние термины спрятаны");
  });

  it("renders faithful GanttBB scenario and period contexts instead of generic mini cards", () => {
    expect(source).toContain("function AppChrome");
    expect(source).toContain("function ScenarioBackdrop");
    expect(source).toContain("function PeriodBackdrop");
    expect(source).toContain("Сценарии оценки");
    expect(source).toContain("Планирование периода");
    expect(source).toContain("Проверка плана перед утверждением");
    expect(source).toContain("$10,297.86 → $12,703.20");
    expect(source).toContain("bg-[#ffd200]");
    expect(source).not.toContain("MiniRunPreview");
  });

  it("lets the owner compare current, both variants and both real entry contexts", () => {
    expect(source).toContain("Как сейчас");
    expect(source).toContain("Вариант {optionIndex + 1}");
    expect(source).toContain("Показать в сценариях");
    expect(source).toContain("Показать в планировании периода");
    expect(source).toContain("Показать этот макет");
  });

  it("keeps explicit approval, one radio group per decision and optional comments", () => {
    expect(source).toContain("Утвердить выбранный вариант");
    expect(source).toContain('type="radio"');
    expect(source).toContain("name={`unified-adaptive-optimizer-${item.id}`}");
    expect(source).toContain("Что уточнить для реализации");
    expect(source).toContain("maxLength={2000}");
  });

  it("persists and resets choices without application API or project writes", () => {
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("createDefaultUnifiedAdaptiveOptimizerReviewSelection()");
    expect(source).toContain("Данные проекта не меняются");
    expect(source).not.toContain("fetch(");
  });

  it("keeps the canonical prompt labels and readable textarea at the end", () => {
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("overflow-x-hidden");
    expect(source).toContain("bg-white p-4 font-mono text-[14px] leading-6 text-black");
  });

  it("selects the full prompt before copy and leaves it selected", () => {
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

  it("keeps keyboard focus visible and the page structurally accessible", () => {
    expect(source).toContain("focus-visible:outline");
    expect(source).toContain("Перейти к содержанию");
    expect(source).toContain('aria-hidden="true"');
    expect(source).toContain('aria-label="Prompt для реализации"');
    expect(source).toContain('role="status"');
    expect(source).toContain('aria-label="Решения для согласования"');
  });
});
