import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(
    process.cwd(),
    "src/app/design-review/time-doctor-assignee-replacement/page.tsx",
  ),
  "utf8",
);

describe("Time Doctor assignee replacement design-review page contract", () => {
  it("shows the evidence-backed current state and the single safe variant", () => {
    expect(source).toContain("Сейчас → 1 вариант");
    expect(source).toContain("Задача была изменена или удалена");
    expect(source).toContain("Обход сейчас");
    expect(source).toContain("Элина остаётся только в сохранённом факте");
    expect(source).toContain("Рекомендация");
  });

  it("keeps explicit opt-in, one selected radio and an owner comment", () => {
    expect(source).toContain("Взять в работу");
    expect(source).toContain('type="radio"');
    expect(source).toContain('name={`time-doctor-assignee-${item.id}`}');
    expect(source).toContain("Комментарий владельца");
    expect(source).toContain("maxLength={2000}");
  });

  it("persists and clears preferences without mutating application data", () => {
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("createDefaultTimeDoctorAssigneeReplacementReviewSelection()");
    expect(source).toContain("Данные не меняются");
  });

  it("uses canonical prompt labels and narrow-safe readable styles", () => {
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source.match(/Prompt для реализации/g)?.length).toBeGreaterThanOrEqual(2);
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("overflow-x-hidden");
    expect(source).toContain("bg-white p-4 font-mono text-[14px] leading-6 text-black");
  });

  it("uses the public logo under the configured base path", () => {
    expect(source).toContain('src={`${basePath}/logo-bb.png`}');
  });

  it("selects the entire prompt before copy and preserves selection", () => {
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
    expect(source.match(/selectEntirePrompt\(\)/g)?.length).toBeGreaterThanOrEqual(4);
  });
});
