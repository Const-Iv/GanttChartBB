import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import PeriodPlanningPanel from "@/app/_components/PeriodPlanningPanel";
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
    expect(source).toContain("nextGanttComparison?.taskDeltas.length ? nextGanttComparison : null");
    expect(source).toContain("readPeriodPlanningDraft");
    expect(source).toContain("writePeriodPlanningDraft");
    expect(source).toContain("removePeriodPlanningDraft");
    expect(source).toContain("restoredPreviewFreshness");
    expect(source).toContain("restoredPreviewSession.request");
    expect(source).toContain("const [restorationSourceSnapshot, setRestorationSourceSnapshot] = useState<ProjectSnapshot | null>");
    expect(source).toContain("setRestorationSourceSnapshot(deserializeSnapshot(serializeSnapshot(snapshot)))");
    expect(source).toContain("const canonicalCurrentSnapshot = restorationSourceSnapshot;");
    expect(source).toContain("deserializeSnapshot(serializeSnapshot(snapshot))");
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
