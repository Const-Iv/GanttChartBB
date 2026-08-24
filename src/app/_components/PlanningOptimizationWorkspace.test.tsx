import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import PlanningOptimizationWorkspace from "@/app/_components/PlanningOptimizationWorkspace";
import type { PlanningStopDiagnostic } from "@/lib/planning-optimization/types";

describe("PlanningOptimizationWorkspace", () => {
  it("renders the real fullscreen decision flow with current plan first and safe apply", () => {
    const html = renderToStaticMarkup(
      <PlanningOptimizationWorkspace
        title="MBA"
        sourceLabel="Сценарий"
        mode="balance"
        cards={[
          { id: "baseline", label: "Текущий план", summary: "До изменений", durationDays: 10, totalBudget: 100, finishDate: "2026-09-01", changeCount: 0, isCurrent: true, isPareto: true, risk: [] },
          { id: "candidate", label: "Вариант", summary: "Проверенный вариант", durationDays: 9, totalBudget: 110, finishDate: "2026-08-31", changeCount: 1, isCurrent: false, isPareto: true, risk: [] },
        ]}
        selectedCardId="baseline"
        issues={[]}
        diagnostics={[]}
        receipt={null}
        loading={false}
        autoContinue={false}
        onClose={() => undefined}
        onModeChange={() => undefined}
        onSelectCard={() => undefined}
        onStart={() => undefined}
        onContinue={() => undefined}
        onAutoContinueChange={() => undefined}
        onStop={() => undefined}
        onSaveDraft={() => undefined}
        onApply={() => undefined}
      />
    );
    expect(html).toContain("Расчёт плана — MBA");
    expect(html.indexOf("Текущий план")).toBeLessThan(html.indexOf("Проверенный вариант"));
    expect(html).toContain("Текущий блок");
    expect(html).toContain("Весь расчёт");
    expect(html).toContain("Проект не изменён");
    expect(html).toContain("Сохранить черновик");
    expect(html).toContain("Продолжать автоматически");
    expect(html).toContain("Применить вариант");
    expect(html).toContain("disabled=\"\"");
  });

  it("renders the control action only for an evidence-backed diagnostic", () => {
    const diagnostic: PlanningStopDiagnostic = {
      code: "wip_too_low",
      affectedObjectIds: ["line-1"],
      currentValue: 1,
      requiredChange: 2,
      direction: "increase",
      provenRange: { min: 2, max: 4 },
      expectedEffect: "Повысить WIP до доказанного минимума.",
      risk: "Может вырасти незавершённость.",
      targetControl: "wip",
      evidence: ["WIP 1 блокирует строку"],
    };

    const html = renderToStaticMarkup(
      <PlanningOptimizationWorkspace
        title="План"
        sourceLabel="Сценарий"
        mode="balance"
        cards={[{ id: "baseline", label: "Текущий план", summary: "До изменений", durationDays: 10, totalBudget: 100, finishDate: "2026-09-01", changeCount: 0, isCurrent: true, isPareto: true, risk: [] }]}
        selectedCardId="baseline"
        issues={[{ id: "line-1", label: "Задача", scope: "Команда", reason: "Причина", diagnosticCode: diagnostic.code, blocked: true }]}
        diagnostics={[diagnostic]}
        receipt={null}
        loading={false}
        autoContinue={false}
        onClose={() => undefined}
        onModeChange={() => undefined}
        onSelectCard={() => undefined}
        onStart={() => undefined}
        onContinue={() => undefined}
        onAutoContinueChange={() => undefined}
        onStop={() => undefined}
        onSaveDraft={() => undefined}
        onOpenDiagnosticControl={() => undefined}
        onApply={() => undefined}
      />,
    );

    expect(html).toContain("WIP 1 блокирует строку");
    expect(html).toContain("Изменить ограничения");
  });

  it("shows a plan-wide diagnostic even when it does not match a task row", () => {
    const html = renderToStaticMarkup(
      <PlanningOptimizationWorkspace
        title="Период"
        sourceLabel="Планирование периода"
        mode="balance"
        cards={[{ id: "baseline", label: "Текущий план", summary: "До изменений", durationDays: 10, totalBudget: 100, finishDate: "2026-09-01", changeCount: 0, isCurrent: true, isPareto: true, risk: [] }]}
        selectedCardId="baseline"
        issues={[{ id: "task-1", label: "Задача", scope: "Команда", reason: "Нет локального ограничения", diagnosticCode: null, blocked: false }]}
        diagnostics={[{
          code: "deadline_unreachable_in_checked_space",
          affectedObjectIds: ["planning-range"],
          currentValue: "2026-09-02",
          requiredChange: 1,
          direction: "increase",
          provenRange: { min: 1, max: null },
          expectedEffect: "Изменить срок.",
          risk: "Изменится обещание проекта.",
          targetControl: "deadline",
          evidence: ["Расчёт выходит за период на 1 день"],
        }]}
        receipt={null}
        loading={false}
        autoContinue={false}
        onClose={() => undefined}
        onModeChange={() => undefined}
        onSelectCard={() => undefined}
        onStart={() => undefined}
        onContinue={() => undefined}
        onAutoContinueChange={() => undefined}
        onStop={() => undefined}
        onSaveDraft={() => undefined}
        onOpenDiagnosticControl={() => undefined}
        onApply={() => undefined}
      />,
    );

    expect(html).toContain("Ограничения периода");
    expect(html).toContain("Расчёт выходит за период на 1 день");
    expect(html).not.toContain("Нет локального ограничения");
  });
});
