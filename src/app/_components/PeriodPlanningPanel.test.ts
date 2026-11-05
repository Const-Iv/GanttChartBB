import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import PeriodPlanningPanel, {
  getPeriodReplanApprovalRecoveryMessage,
  hasReachedPeriodPlanningCandidateSafeguard,
} from "@/app/_components/PeriodPlanningPanel";
import { PeriodReplanClientError } from "@/lib/api";
import type { PeriodPlanningPreview } from "@/lib/period-planning/types";
import type { ProjectSnapshot, ReportingPeriod } from "@/lib/types";

const buildSnapshot = (): ProjectSnapshot => ({
  projectName: "QA Period Planning",
  projectStartDate: new Date(2026, 4, 18),
  groups: [],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [
    {
      id: "res-1",
      firstName: "Ivan",
      lastName: "Ivanov",
      roleId: null,
      color: "#000000",
      maxUnits: 40,
      hourlyRate: 100,
      isActive: true,
    },
  ],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  planningPolicy: {
    activeBlockLimitPerResource: 5,
    source: "scenario",
    sourceScenarioId: "scenario-5",
    deadlineBufferMode: "none",
    deadlineBufferValue: 0,
  },
  tasksData: [],
});

describe("PeriodPlanningPanel availability layout", () => {
  it("keeps period filters readable while locking every write entry for a reader", () => {
    const markup = renderToStaticMarkup(React.createElement(PeriodPlanningPanel, {
      snapshot: buildSnapshot(), readOnly: true, onSnapshotApplied: () => undefined,
    }));
    expect(markup).toContain('aria-label="Добавить отсутствие: нет доступа"');
    expect(markup).toContain('data-testid="period-planning-preview"');
    expect(markup).toContain('data-testid="period-planning-manual-approve"');
    expect(markup).toContain('data-testid="period-planning-period-select"');
    expect(markup).toContain('inert=""');
    expect(markup).not.toContain('role="dialog"');
  });
  it("explains a rejected oversized request without promising an empty history or suggesting a retry", () => {
    const message = getPeriodReplanApprovalRecoveryMessage(
      new PeriodReplanClientError("<html>413 Request Entity Too Large</html>", 413, "PERIOD_REPLAN_REQUEST_TOO_LARGE"),
      "planning-large-42",
    );
    expect(message).toBe("Запрос применения превышает допустимый размер и отклонён сервером (HTTP 413). Повторное применение не устранит ошибку. Передайте администратору ID расчёта: planning-large-42.");
    expect(message).not.toContain("Вариант не применён");
    expect(message).not.toContain("Проект не изменён");
    expect(message).not.toContain("<html>");
    expect(getPeriodReplanApprovalRecoveryMessage(new PeriodReplanClientError("Too large", 413), null))
      .toBe("Запрос применения превышает допустимый размер и отклонён сервером (HTTP 413). Повторное применение не устранит ошибку. Обратитесь к администратору.");
  });

  it("maps protected import conflicts to a concrete Russian recovery message", () => {
    const rawMessage = "Reversible import history cannot be changed by a full project save.";
    const message = getPeriodReplanApprovalRecoveryMessage(
      new PeriodReplanClientError(rawMessage, 409, "IMPORT_HISTORY_PROTECTED"),
      "planning-protected-import-42",
    );

    expect(message).toContain("Вариант не применён");
    expect(message.toLowerCase()).toContain("история обратимого импорта");
    expect(message).toContain("возможность отменить импорт сохранены без изменений");
    expect(message).toContain("Обновите страницу и запустите расчёт заново");
    expect(message).toContain("ID расчёта: planning-protected-import-42");
    expect(message).not.toContain(rawMessage);
  });

  it("explains a stale project without exposing the backend text", () => {
    const rawMessage = "Period planning source is stale. Save or reload the project and build preview again.";
    const message = getPeriodReplanApprovalRecoveryMessage(
      new PeriodReplanClientError(rawMessage, 409, "PERIOD_REPLAN_STALE"),
      "planning-stale-7",
    );

    expect(message).toContain("Проект изменился после расчёта");
    expect(message).toContain("Текущее состояние проекта сохранено без изменений");
    expect(message).toContain("ID расчёта: planning-stale-7");
    expect(message).not.toContain(rawMessage);
  });

  it.each([
    ["network failure", new TypeError("Failed to fetch")],
    ["unknown server response", new PeriodReplanClientError("Bad Gateway", 502)],
    ["failure after application", new Error("Could not refresh history")],
  ])("keeps an unknown apply outcome explicit for %s", (_name, error) => {
    const message = getPeriodReplanApprovalRecoveryMessage(error, null);

    expect(message).toContain("Не удалось подтвердить, применён ли вариант");
    expect(message).toContain("проверьте текущий план перед повторным применением");
    expect(message).toContain("обратитесь к администратору");
    expect(message).not.toContain("Вариант не применён");
    expect(message).not.toContain("сохранён без изменений");
    expect(message).not.toContain(error.message);
    expect(message).not.toContain("undefined");
    expect(message).not.toContain("<ID>");
  });

  it("starts from the safe freeze mode and keeps the planning flow compact", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPanel, {
        snapshot: buildSnapshot(),
        onSnapshotApplied: () => undefined,
      })
    );

    expect(markup).toContain('data-testid="period-planning-absence-form"');
    expect(markup).toContain("xl:grid-cols-[minmax(180px,1.5fr)_minmax(120px,0.8fr)_minmax(132px,0.7fr)_minmax(132px,0.7fr)_auto]");
    expect(markup).toContain('data-testid="period-planning-absence-empty-row"');
    expect(markup).toContain("Пока нет draft-отсутствий.");
    expect(markup).toMatch(/data-testid="period-planning-freeze-boundary"[^>]*checked=""/);
    expect(markup).toContain("Оставьте включённой, если планируете будущий период заранее.");
    expect(markup).toContain("Все задачи строго до");
    expect(markup).toContain("Проверка и утверждение плана");
    expect(markup).not.toContain("Сохранить текущий план");
    expect(markup).not.toContain("Версия плана для сравнения");
  });

  it("publishes the canonical comparison to the main Gantt and persists only a local draft session", () => {
    const source = readFileSync(path.resolve(process.cwd(), "src/app/_components/PeriodPlanningPanel.tsx"), "utf8");

    expect(source).toContain("buildPeriodPlanningGanttComparison");
    expect(source).toContain("comparison?.taskDeltas.length ? comparison : null");
    expect(source).toContain("if (previewDialogOpen && !previewIsStale) return;");
    expect(source).toContain("readPeriodPlanningDraft");
    expect(source).toContain("writePeriodPlanningDraft");
    expect(source).toContain("removePeriodPlanningDraft");
    expect(source).toContain("restoredPreviewFreshness");
    expect(source).toContain("restoredPreviewSession.request");
    expect(source).toContain("const [restorationSourceSnapshot, setRestorationSourceSnapshot] = useState<ProjectSnapshot | null>");
    expect(source).toContain("setRestorationSourceSnapshot(bundle.state)");
    expect(source).toContain("const canonicalCurrentSnapshot = restorationSourceSnapshot;");
    expect(source).toContain("const bundle = await loadProjectState(projectId)");
    expect(source).not.toContain("sourceSnapshot:");
    expect(source).toContain("if (suspended || previewUiState.comparisonMode) {");
    expect(source).toContain('if (restoredPreviewSession && restoredPreviewFreshness === "pending") {');
    expect(source).toContain("if (!budgetStructureUserChangedRef.current) {");
    expect(source).toContain("if (suspended && previewUiState.comparisonMode) return;");
    expect(source).toContain("const wasSuspended = wasSuspendedRef.current");
    expect(source).toContain("if (!wasSuspended || suspended || !previewUiState.comparisonMode) return;");
    expect(source).toContain('if (calculationStatus === "stale" || calculationStatus === "computing") return;');
    expect(source).toContain('workspaceSaveStatus !== "saved"');
    expect(source).not.toContain("savePeriodPlanningGanttComparison");
  });

  it("continues internal WIP batches automatically after one user launch", () => {
    const source = readFileSync(path.resolve(process.cwd(), "src/app/_components/PeriodPlanningPanel.tsx"), "utf8");

    expect(source).toContain("const [periodOptimizationAutoContinue, setPeriodOptimizationAutoContinue] = useState(true)");
    expect(source).toContain("periodOptimizationAutoContinue &&");
    expect(source).toContain('nextPreview.optimizationReceipt?.executionState === "paused_progress"');
    expect(source).toContain("checkpoint: nextPreview.optimizationReceipt.checkpoint");
    expect(source).toContain("!hasReachedPeriodPlanningCandidateSafeguard(nextPreview.optimizationReceipt)");
  });

  it("distinguishes an internal candidate batch from a reached WIP safeguard", () => {
    const makeReceipt = ({ active, repairCap, compactionCap }: {
      active: boolean;
      repairCap: boolean;
      compactionCap: boolean;
    }) => ({
      activeCandidateId: active ? "period-wip-7" : null,
      checkpoint: {
        evaluations: [{
          candidateId: "period-wip-7",
          result: {
            schedule: {
              repairDiagnostics: { capWasPauseReason: repairCap },
              iterationDiagnostics: { capWasPauseReason: compactionCap },
            },
          },
        }],
      },
    }) as unknown as NonNullable<PeriodPlanningPreview["optimizationReceipt"]>;

    expect(hasReachedPeriodPlanningCandidateSafeguard(makeReceipt({ active: false, repairCap: true, compactionCap: false }))).toBe(false);
    expect(hasReachedPeriodPlanningCandidateSafeguard(makeReceipt({ active: true, repairCap: true, compactionCap: false }))).toBe(true);
    expect(hasReachedPeriodPlanningCandidateSafeguard(makeReceipt({ active: true, repairCap: false, compactionCap: true }))).toBe(true);
  });

  it("renders a compact non-overlapping WIP policy card and sends only the draft value to Preview", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPanel, {
        snapshot: buildSnapshot(),
        onSnapshotApplied: () => undefined,
      })
    );
    const source = readFileSync(path.resolve(process.cwd(), "src/app/_components/PeriodPlanningPanel.tsx"), "utf8");

    expect(markup).toContain('data-testid="period-planning-wip-policy"');
    expect(markup).toContain("Текущий WIP: 5");
    expect(markup).toContain('data-testid="period-planning-wip-input"');
    expect(markup).toMatch(/data-testid="period-planning-wip-input"[^>]*value="5"/);
    expect(markup).toContain('data-testid="period-planning-wip-reset"');
    expect(markup).toContain("sm:grid-cols-[minmax(0,10rem)_auto_minmax(0,1fr)]");
    expect(markup).toContain("WIP 5 сохраняется только вместе с утверждённым планом.");
    expect(source).toContain("activeBlockLimitPerResource: draftActiveBlockLimit");
    expect(source).toContain("activeBlockLimitPerResource: draftActiveBlockLimit,");
  });

  it("renders canonical reporting dates independently of the browser timezone", () => {
    const snapshot = buildSnapshot();
    snapshot.reportingPeriods = [{
      id: "stale-cycle-2026-04-01",
      kind: "cycle",
      label: "Устаревший цикл",
      startDate: new Date("2026-03-31T21:00:00.000Z"),
      endDate: new Date("2026-04-13T21:00:00.000Z"),
      order: 1,
      parentId: "stale-quarter",
    }];
    const canonicalReportingPeriods: ReportingPeriod[] = [{
      id: "reporting-cycle-2026-04-01",
      kind: "cycle",
      label: "ОГ 26/27 · 1.1",
      startDate: new Date("2026-03-31T21:00:00.000Z"),
      endDate: new Date("2026-04-27T21:00:00.000Z"),
      order: 1,
      parentId: "reporting-quarter-2026-04-01",
    }];

    const markup = renderToStaticMarkup(
      React.createElement(PeriodPlanningPanel, {
        snapshot,
        reportingPeriods: canonicalReportingPeriods,
        onSnapshotApplied: () => undefined,
      })
    );

    expect(markup).toContain("ОГ 26/27 · 1.1 · 01.04.2026-28.04.2026");
    expect(markup).not.toContain("Устаревший цикл");
    expect(markup).not.toContain("31.03.2026-27.04.2026");
  });

  it("shows an addressable receipt and publishes the exact saved version scope", () => {
    const source = readFileSync(path.resolve(process.cwd(), "src/app/_components/PeriodPlanningPanel.tsx"), "utf8");

    expect(source).toContain('data-testid="manual-pm-plan-receipt"');
    expect(source).toContain("Ручной план сохранён");
    expect(source).toContain("Показать сохранённую версию");
    expect(source).toContain("dispatchPmPlanUpdated(savedPlanAddress)");
    expect(source).toContain("versionId: result.item.id");
    expect(source).toContain("scopeKind: result.item.scopeKind");
    expect(source).toContain("scopeKey: result.item.scopeKey");
    expect(source).toMatch(/setNoticeMessage\(null\);\s+setManualPlanReceipt\(null\);\s+setManualError\(null\);/);
  });
});
