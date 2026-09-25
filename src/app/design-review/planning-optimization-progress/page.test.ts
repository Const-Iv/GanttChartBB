import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(process.cwd(), "src/app/design-review/planning-optimization-progress/page.tsx"),
  "utf8",
);

describe("planning optimization progress design-review page contract", () => {
  it("starts from the real current screen and renders faithful proposed states", () => {
    expect(source).toContain('href="/gant/p/project-demo/?tab=planning&planningOptimization=period"');
    expect(source).not.toContain("optimizationRunId=");
    expect(source).toContain("Пауза: достигнут лимит текущего блока");
    expect(source).toContain("Проверено WIP: 8 из 15");
    expect(source).toContain("Сейчас проверяется WIP 9. Ничего нажимать не нужно.");
    expect(source).toContain("Если план сразу корректный, исправлений было 0.");
    expect(source).toContain("В обычном состоянии счётчики проверок и проходов не показываются.");
    expect(source).toContain("WIP 7: конфликт не устранён после 50 проверок");
    expect(source).toContain("WIP 7: уплотнение остановлено после 10 проходов");
    expect(source).toContain("Подтверждённые ограничения — 0");
    expect(source).toContain("Требует решения");
  });

  it("requires opt-in, exactly one option and an editable persisted comment", () => {
    expect(source).toContain("Взять в работу");
    expect(source).toContain('type="radio"');
    expect(source).toContain("Комментарий владельца к решению");
    expect(source).toContain("maxLength={2000}");
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).not.toContain("fetch(");
  });

  it("uses canonical prompt labels and safe copy selection", () => {
    const snapshotIndex = source.indexOf("const promptSnapshot = textarea.value");
    const clipboardIndex = source.indexOf("navigator.clipboard.writeText(promptSnapshot)");
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("textarea.focus()");
    expect(source).toContain("textarea.select()");
    expect(source).toContain("textarea.setSelectionRange(0, textarea.value.length)");
    expect(clipboardIndex).toBeGreaterThan(snapshotIndex);
    expect(source).toContain("Prompt скопирован и оставлен выделенным целиком.");
    expect(source).toContain("Нажмите Cmd/Ctrl+C");
  });

  it("keeps the prompt readable and the page narrow-safe", () => {
    expect(source).toContain("overflow-x-clip");
    expect(source).toContain("bg-white p-4 font-mono text-[14px] leading-6 text-black");
    expect(source).toContain("focus-visible:outline");
    expect(source).toContain("Перейти к содержанию");
    expect(source).toContain('role="status"');
    expect(source).toContain('aria-label="Решения для согласования"');
  });
});
