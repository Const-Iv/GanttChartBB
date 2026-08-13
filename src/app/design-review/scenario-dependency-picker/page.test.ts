import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(process.cwd(), "src/app/design-review/scenario-dependency-picker/page.tsx"),
  "utf8",
);

describe("scenario dependency picker design-review page contract", () => {
  it("renders the real current pattern and all three concrete strategies", () => {
    expect(source).toContain('<Preview variantId="current" />');
    expect(source).toContain('variantId === "current-course-first-disclosure"');
    expect(source).toContain('variantId === "native-optgroups"');
    expect(source).toContain('variantId === "two-step-course-task"');
    expect(source).toContain("Сам интерфейс не показывает ни курс, ни эпик");
    expect(source).toContain("Рекомендация:");
  });

  it("keeps explicit opt-in, one radio group and a free-form owner comment", () => {
    expect(source).toContain("Взять в работу");
    expect(source).toContain('type="radio"');
    expect(source).toContain("Комментарий владельца");
    expect(source).toContain("maxLength={2000}");
  });

  it("persists and resets preference without mutating application data", () => {
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("createDefaultScenarioDependencyPickerReviewSelection()");
    expect(source).toContain("Данные не меняются");
  });

  it("uses canonical prompt labels and a readable narrow-safe textarea", () => {
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("overflow-x-hidden");
    expect(source).toContain("bg-white p-4 font-mono text-[14px] leading-6 text-black");
  });

  it("selects the full prompt before copy and keeps it selected after success or fallback", () => {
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

  it("keeps controls keyboard-visible and labels decorative icons", () => {
    expect(source).toContain("focus-visible:outline");
    expect(source).toContain("Перейти к содержанию");
    expect(source).toContain('aria-hidden="true"');
    expect(source).toContain('aria-label="Prompt для реализации"');
  });
});
