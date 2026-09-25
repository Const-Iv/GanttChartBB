import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { planningCounterHelpItems } from "@/app/_components/MetricHelpTooltip";

const source = readFileSync(
  path.resolve(process.cwd(), "src/app/design-review/planning-optimization-cards/page.tsx"),
  "utf8",
);

describe("planning optimization cards design-review page contract", () => {
  it("shows the verified scopes, exact pause reason and correct balance winner", () => {
    expect(source).toContain("Проверка цифр");
    expect(source).toContain("$20 670,72");
    expect(source).toContain("$20 538,76");
    expect(source).toContain("−$131,96");
    expect(source).toContain("Пауза: достигнут лимит текущего блока");
    expect(source).toContain("Причина паузы: лимит 8 вариантов");
    expect(planningCounterHelpItems.map((item) => item.label)).toContain("Попытки перестроения");
    expect(planningCounterHelpItems.map((item) => item.label)).toContain("Проходы уплотнения");
    expect(source).toContain("MetricHelpTooltip");
    expect(source).toContain("planningCounterHelpItems.map");
    expect(source).toContain("activeCounterHelpId === item.id");
    expect(source).toContain("WIP 13–15 · 1,683");
    expect(source).toContain("Текущая политика · 1,816");
    expect(source).toContain("31 день");
    expect(source).toContain("37 расчётных дней");
    expect(source).not.toContain("23 дня");
    expect(source).not.toContain("27 расчётных дней");
    expect(source).toContain("477 задач");
    expect(source).toContain("это не длительность");
  });

  it("shows the full realistic preview and the concrete recommended card", () => {
    expect(source).toContain('data-preview-mockup="full"');
    expect(source).toContain('data-preview-mockup="card"');
    expect(source).toContain("Так будет выглядеть весь экран расчёта");
    expect(source).toContain("Так будет выглядеть выбранный вариант крупно");
    expect(source).toContain("Показано 3 уникальных результата");
    expect(source).toContain("План с WIP 13–15");
    expect(source).toContain("План с WIP 1");
    expect(source).toContain("$20 528,76");
    expect(source).toContain("Лучший по балансу · самый быстрый");
    expect(source).not.toContain("Проект не обязан завершиться внутри этой недели");
    expect(source).not.toContain("После выбранной недели проект не заканчивается");
    expect(source).not.toContain("После выбранной недели работы продолжаются");
  });

  it("anonymizes the historical screen and renders every proposed card decision", () => {
    expect(source).toContain("Обезличенный исторический пример");
    expect(source).not.toContain("optimizationRunId=");
    expect(source).toContain("План по выбранным ограничениям");
    expect(source).toContain("Сейчас");
    expect(source).toContain("Вариант {optionIndex + 1}");
    expect(source).toContain("CurrentLargeCard");
    expect(source).toContain("DecisionFirstCard");
    expect(source).toContain("SelectedCardCountVisual");
    expect(source).toContain("ExactCalculationStatusVisual");
    expect(source).toContain("ModeRecommendationVisual");
    expect(source).toContain("HideRedundantPeriodVisual");
    expect(source).toContain("Показать все 8 вариантов");
  });

  it("requires explicit opt-in, one option per decision and optional comments", () => {
    expect(source).toContain("Взять в работу");
    expect(source).toContain('type="radio"');
    expect(source).toContain("name={`planning-optimization-cards-${item.id}`}");
    expect(source).toContain("Комментарий владельца к решению");
    expect(source).toContain("maxLength={2000}");
  });

  it("persists locally without application API or project writes", () => {
    expect(source).toContain("window.localStorage.getItem");
    expect(source).toContain("window.localStorage.setItem");
    expect(source).toContain("createDefaultPlanningOptimizationCardsReviewSelection()");
    expect(source).toContain("Проект, SQLite, расчёт и production не меняются");
    expect(source).not.toContain("fetch(");
  });

  it("keeps the canonical prompt labels and readable narrow-safe textarea", () => {
    expect(source).toContain("Готовый prompt для нового чата");
    expect(source).toContain("Prompt для реализации");
    expect(source).toContain("Скопировать prompt");
    expect(source).toContain("overflow-x-clip");
    expect(source).toContain("bg-white p-4 font-mono text-[14px] leading-6 text-black");
  });

  it("selects the whole prompt before copy and preserves selection", () => {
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

  it("keeps focus visible and the page structurally accessible", () => {
    expect(source).toContain("focus-visible:outline");
    expect(source).toContain("Перейти к содержанию");
    expect(source).toContain('aria-hidden="true"');
    expect(source).toContain('aria-label="Prompt для реализации"');
    expect(source).toContain('role="status"');
    expect(source).toContain('aria-label="Решения для согласования"');
  });
});
