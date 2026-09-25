import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import PlanningOptimizationWorkspace, {
  type PlanningOptimizationCard,
} from "@/app/_components/PlanningOptimizationWorkspace";
import type {
  PlanningOptimizationReceipt,
  PlanningStopDiagnostic,
} from "@/lib/planning-optimization/types";

const makeCard = (
  overrides: Partial<PlanningOptimizationCard> = {},
): PlanningOptimizationCard => ({
  id: "baseline",
  sourceCandidateIds: ["baseline"],
  roles: ["current"],
  label: "Текущий план",
  summary: "До изменений",
  finishDate: "2026-09-01",
  finishDeltaDays: 0,
  money: {
    projectPlannedCost: 100,
    projectPlannedCostDelta: 0,
    remainingScopeCost: null,
    periodBudgetLimit: null,
  },
  status: "baseline",
  details: {
    durationDays: 10,
    hardErrorCount: 0,
    wipValues: [],
    changeCount: 0,
  },
  risk: [],
  contribution: [],
  ...overrides,
});

describe("PlanningOptimizationWorkspace", () => {
  it.each([false, true])("offers explicit automatic resume only while idle (busy=%s)", loading => {
    const receipt = { executionState: "paused_progress", checkpoint: { evaluations: [] },
      runCounters: { uniqueCandidates: 0 } } as unknown as PlanningOptimizationReceipt;
    const html = renderToStaticMarkup(<PlanningOptimizationWorkspace title="Период" sourceLabel="Планирование периода"
      periodPlanning mode="balance" cards={[makeCard()]} selectedCardId="baseline" issues={[]} diagnostics={[]}
      receipt={receipt} loading={loading} continuationMode="automatic" autoContinue
      onClose={() => undefined} onModeChange={() => undefined} onSelectCard={() => undefined}
      onStart={() => undefined} onContinue={() => undefined} onAutoContinueChange={() => undefined}
      onStop={() => undefined} onSaveDraft={() => undefined} onApply={() => undefined} />);
    expect(html.includes("Продолжить</button>")).toBe(!loading);
  });
  it.each(["complete", "paused_progress"])("separates period counters while execution is %s", (executionState) => {
    const receipt = {
      executionState, activeCandidateId: null, runCounters: { uniqueCandidates: 15 },
      searchQuality: { plannedCandidateCount: 3, complete: false, plannedCandidates: [
        { candidateId: "a", activeBlockLimitPerResource: 1 },
        { candidateId: "b", activeBlockLimitPerResource: 2 },
        { candidateId: "control", activeBlockLimitPerResource: 1 },
      ] },
      checkpoint: { evaluations: [
        { candidateId: "a", valid: true, needsContinuation: false, semanticStateHash: "a" },
        { candidateId: "b", valid: true, needsContinuation: false, semanticStateHash: "b" },
      ] },
      periodExplanations: { candidates: { a: "a", b: "b" }, explanations: {
        a: { status: "ready", candidateSemanticHash: "a" }, b: { status: "blocked", candidateSemanticHash: "b" },
      } },
    } as unknown as PlanningOptimizationReceipt;
    const html = renderToStaticMarkup(<PlanningOptimizationWorkspace title="Период" sourceLabel="Планирование периода"
      periodPlanning mode="balance" cards={[makeCard()]} selectedCardId="baseline" issues={[]} diagnostics={[]}
      receipt={receipt} loading={false} automaticWipMax={2} continuationMode="automatic" autoContinue
      onClose={() => undefined} onModeChange={() => undefined} onSelectCard={() => undefined}
      onStart={() => undefined} onContinue={() => undefined} onAutoContinueChange={() => undefined}
      onStop={() => undefined} onSaveDraft={() => undefined} onApply={() => undefined} />);
    expect(html).toContain("Проверено вариантов: 2 из 3");
    expect(html).toContain("Допустимых результатов: 1");
    expect(html).toContain("Полностью проверено WIP: 1 из 2");
    expect(html).toContain("Поиск остановлен. Результаты сохранены");
    expect(html).toContain('aria-valuenow="66"');
    expect(html).not.toContain("Расчёт завершён");
    expect(html).not.toContain("Следующий WIP запускается автоматически");
  });
  it("renders the real fullscreen decision flow with current plan first and safe apply", () => {
    const html = renderToStaticMarkup(
      <PlanningOptimizationWorkspace
        title="MBA"
        sourceLabel="Сценарий"
        mode="balance"
        cards={[
          makeCard(),
          makeCard({
            id: "candidate",
            sourceCandidateIds: ["candidate"],
            roles: [],
            label: "Вариант",
            summary: "Проверенный вариант",
            finishDate: "2026-08-31",
            finishDeltaDays: -1,
            money: {
              projectPlannedCost: 110,
              projectPlannedCostDelta: 10,
              remainingScopeCost: 30,
              periodBudgetLimit: null,
            },
            status: "partial",
            details: {
              durationDays: 9,
              hardErrorCount: 0,
              wipValues: [3],
              changeCount: 1,
            },
          }),
        ]}
        selectedCardId="baseline"
        issues={[]}
        diagnostics={[]}
        receipt={null}
        loading={false}
        completedBlocks={5}
        automaticWipMax={15}
        continuationMode="automatic"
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
    expect(html).toContain("Проверено WIP: 5 из 15");
    expect(html).not.toContain("Попытки перестроения");
    expect(html).not.toContain("Проходы уплотнения");
    expect(html).not.toContain("Продолжения расчёта");
    expect(html).toContain("1. Строит план");
    expect(html).toContain("2. Устраняет конфликты");
    expect(html).toContain("3. Уплотняет корректный план");
    expect(html).toContain("4. Сохраняет результат");
    expect(html).toContain("Подтверждённые ограничения — 0");
    expect(html).toContain("По стоимости");
    expect(html).not.toContain("По бюджету");
    expect(html).toContain('data-testid="planning-optimization-progress-line"');
    expect(html).toContain("Проект не изменён");
    expect(html).toContain("Сохранить черновик");
    expect(html).not.toContain("Продолжать автоматически");
    expect(html).toContain("Применить вариант");
    expect(html).toContain("disabled=\"\"");
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="planning-optimization-title"');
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
        cards={[makeCard()]}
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

    expect(html).toContain("Подтверждённые ограничения — 1");
    expect(html).not.toContain("WIP 1 блокирует строку");
    expect(html).not.toContain("Изменить ограничения");
    expect(html).toContain('aria-expanded="false"');
  });

  it("keeps unknown comparison values explicit and separates selection from details", () => {
    const html = renderToStaticMarkup(
      <PlanningOptimizationWorkspace
        title="Период"
        sourceLabel="Планирование периода"
        mode="balance"
        cards={[
          makeCard({
            finishDate: null,
            finishDeltaDays: null,
            money: {
              projectPlannedCost: null,
              projectPlannedCostDelta: null,
              remainingScopeCost: null,
              periodBudgetLimit: null,
            },
          }),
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
      />,
    );

    expect(html.match(/Нет данных сравнения/g)?.length).toBeGreaterThanOrEqual(4);
    expect(html).not.toContain("$0.00");
    expect(html).toContain('aria-label="Выбрать вариант: Текущий план"');
    expect(html).toContain('aria-controls="planning-card-details-baseline"');
    expect(html).toContain('aria-pressed="true"');
  });

  it("shows a plan-wide diagnostic even when it does not match a task row", () => {
    const html = renderToStaticMarkup(
      <PlanningOptimizationWorkspace
        title="Период"
        sourceLabel="Планирование периода"
        mode="balance"
        cards={[makeCard()]}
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

    expect(html).toContain("Подтверждённые ограничения — 1");
    expect(html).not.toContain("Расчёт выходит за период на 1 день");
    expect(html).not.toContain("Нет локального ограничения");
  });

  it("does not count a diagnostic without concrete evidence", () => {
    const html = renderToStaticMarkup(
      <PlanningOptimizationWorkspace
        title="Период"
        sourceLabel="Планирование периода"
        mode="balance"
        cards={[makeCard()]}
        selectedCardId="baseline"
        issues={[{ id: "task-1", label: "Задача", scope: "Команда", reason: "Неподтверждённая причина", diagnosticCode: "wip_too_low", blocked: true }]}
        diagnostics={[{
          code: "wip_too_low",
          affectedObjectIds: ["task-1"],
          currentValue: 1,
          requiredChange: 2,
          direction: "increase",
          provenRange: { min: 2, max: 4 },
          expectedEffect: "Изменить WIP.",
          risk: "Изменится поток работ.",
          targetControl: "wip",
          evidence: [],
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
        onApply={() => undefined}
      />,
    );

    expect(html).toContain("Подтверждённые ограничения — 0");
    expect(html).not.toContain("Неподтверждённая причина");
  });

  it("shows technical limits only when a concrete WIP reaches its safeguard", () => {
    const receipt = {
      executionState: "paused_progress",
      validity: "partial_valid",
      completeness: "partial",
      capWasPauseReason: true,
      activeCandidateId: "period-wip-7",
      activeCandidateCounters: {
        repairAttemptsUsed: 50,
        repairAttemptsLimit: 50,
        compactionPassesUsed: 10,
        compactionPassesLimit: 10,
      },
      runCounters: {
        uniqueCandidates: 6,
        totalRepairAttempts: 50,
        totalCompactionPasses: 10,
        continuationCount: 0,
      },
    } as unknown as PlanningOptimizationReceipt;
    const html = renderToStaticMarkup(
      <PlanningOptimizationWorkspace
        title="Период"
        sourceLabel="Планирование периода"
        mode="balance"
        cards={[makeCard()]}
        selectedCardId="baseline"
        issues={[]}
        diagnostics={[]}
        receipt={receipt}
        loading={false}
        automaticWipMax={15}
        continuationMode="automatic"
        limitNotice={{
          candidateLabel: "WIP 7",
          repair: {
            checksUsed: 50,
            checksLimit: 50,
            evidence: "Задача пересекается с отсутствием исполнителя.",
          },
          compaction: null,
        }}
        autoContinue
        onClose={() => undefined}
        onModeChange={() => undefined}
        onSelectCard={() => undefined}
        onStart={() => undefined}
        onContinue={() => undefined}
        onAutoContinueChange={() => undefined}
        onStop={() => undefined}
        onSaveDraft={() => undefined}
        onApply={() => undefined}
      />,
    );

    expect(html).toContain("Расчёт остановлен на WIP 7");
    expect(html).toContain("Промежуточный результат сохранён, но применить его нельзя.");
    expect(html).toContain("Проверено WIP: 6 из 15");
    expect(html).toContain("WIP 7: конфликт не устранён после 50 проверок. Защитный предел — 50.");
    expect(html).toContain("Причина: Задача пересекается с отсутствием исполнителя.");
    expect(html).not.toContain("проверок и исправлений");
    expect(html).not.toContain("уплотнение остановлено");
    expect(html).toContain("Расчёт остановлен на текущем WIP.");
    expect(html).not.toContain("Следующий WIP запускается автоматически.");
    expect(html).not.toContain("Продолжить</button>");
  });

  it("names the compaction safeguard without presenting a repair total", () => {
    const html = renderToStaticMarkup(
      <PlanningOptimizationWorkspace
        title="Период"
        sourceLabel="Планирование периода"
        mode="balance"
        cards={[makeCard()]}
        selectedCardId="baseline"
        issues={[]}
        diagnostics={[]}
        receipt={null}
        loading={false}
        automaticWipMax={15}
        continuationMode="automatic"
        limitNotice={{
          candidateLabel: "WIP 4",
          repair: null,
          compaction: { passesUsed: 10, passesLimit: 10 },
        }}
        autoContinue
        onClose={() => undefined}
        onModeChange={() => undefined}
        onSelectCard={() => undefined}
        onStart={() => undefined}
        onContinue={() => undefined}
        onAutoContinueChange={() => undefined}
        onStop={() => undefined}
        onSaveDraft={() => undefined}
        onApply={() => undefined}
      />,
    );

    expect(html).toContain("WIP 4: уплотнение остановлено после 10 проходов. Защитный предел — 10.");
    expect(html).not.toContain("конфликт не устранён");
  });

  it("hides ordinary repair and compaction totals when no safeguard was reached", () => {
    const receipt = {
      executionState: "complete",
      validity: "complete_valid",
      completeness: "complete",
      capWasPauseReason: false,
      activeCandidateId: null,
      activeCandidateCounters: null,
      selectedByMode: { balance: null },
      runCounters: {
        uniqueCandidates: 15,
        totalRepairAttempts: 37,
        totalCompactionPasses: 62,
        continuationCount: 1,
      },
    } as unknown as PlanningOptimizationReceipt;
    const html = renderToStaticMarkup(
      <PlanningOptimizationWorkspace
        title="Период"
        sourceLabel="Планирование периода"
        mode="balance"
        cards={[makeCard()]}
        selectedCardId="baseline"
        issues={[]}
        diagnostics={[]}
        receipt={receipt}
        loading={false}
        automaticWipMax={15}
        continuationMode="automatic"
        autoContinue
        onClose={() => undefined}
        onModeChange={() => undefined}
        onSelectCard={() => undefined}
        onStart={() => undefined}
        onContinue={() => undefined}
        onAutoContinueChange={() => undefined}
        onStop={() => undefined}
        onSaveDraft={() => undefined}
        onApply={() => undefined}
      />,
    );

    expect(html).toContain("Проверено WIP: 15 из 15");
    expect(html).not.toContain("37");
    expect(html).not.toContain("62");
    expect(html).not.toContain("Защитный предел достигнут");
  });

  it("blocks apply when a complete receipt points at a non-ready card", () => {
    const receipt = {
      executionState: "complete",
      validity: "complete_valid",
      completeness: "complete",
      selectedByMode: { duration: "invalid", budget: "invalid", balance: "invalid" },
      runCounters: {
        uniqueCandidates: 1,
        totalRepairAttempts: 1,
        totalCompactionPasses: 1,
        continuationCount: 0,
      },
    } as unknown as PlanningOptimizationReceipt;
    const html = renderToStaticMarkup(
      <PlanningOptimizationWorkspace
        title="План"
        sourceLabel="Сценарий"
        mode="balance"
        cards={[
          makeCard(),
          makeCard({
            id: "invalid",
            sourceCandidateIds: ["invalid"],
            roles: [],
            label: "Неприменимый вариант",
            status: "invalid",
          }),
        ]}
        selectedCardId="invalid"
        issues={[]}
        diagnostics={[]}
        receipt={receipt}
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
      />,
    );

    expect(html).toContain("Выбранный вариант нельзя применить.");
    expect(html).toContain('title="Выбранный вариант нельзя применить."');
  });

  it("does not continue or apply a stale paused checkpoint", () => {
    const receipt = {
      executionState: "paused_progress",
      validity: "stale",
      completeness: "partial",
      selectedByMode: { duration: "candidate", budget: "candidate", balance: "candidate" },
      runCounters: {
        uniqueCandidates: 1,
        totalRepairAttempts: 1,
        totalCompactionPasses: 1,
        continuationCount: 0,
      },
    } as unknown as PlanningOptimizationReceipt;
    const html = renderToStaticMarkup(
      <PlanningOptimizationWorkspace
        title="План"
        sourceLabel="Сценарий"
        mode="balance"
        cards={[
          makeCard(),
          makeCard({
            id: "candidate",
            sourceCandidateIds: ["candidate"],
            roles: [],
            label: "Устаревший вариант",
            status: "stale",
          }),
        ]}
        selectedCardId="candidate"
        issues={[]}
        diagnostics={[]}
        receipt={receipt}
        loading={false}
        automaticWipMax={15}
        limitNotice={{
          candidateLabel: "WIP 7",
          repair: { checksUsed: 50, checksLimit: 50, evidence: "Старое доказательство" },
          compaction: null,
        }}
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
      />,
    );

    expect(html).toContain("Расчёт устарел");
    expect(html).not.toContain("Расчёт остановлен на WIP 7");
    expect(html).toContain("Этот расчёт нельзя продолжить: входные данные изменились.");
    expect(html).not.toContain("Следующий WIP запускается автоматически.");
    expect(html).not.toContain("Старое доказательство");
    expect(html).not.toContain("Продолжить</button>");
    expect(html).toContain('title="Расчёт устарел. Перестройте его перед применением."');
  });
});
