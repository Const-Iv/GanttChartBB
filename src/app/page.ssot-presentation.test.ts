import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const readSource = (relativePath: string) =>
  readFileSync(path.resolve(process.cwd(), relativePath), "utf8");

const sliceBetween = (source: string, startMarker: string, endMarker: string) => {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
};

describe("owner-facing SSOT presentation contract", () => {
  it("keeps employee deletion behind server preflight and offers guarded merge", () => {
    const source = readSource("src/app/page.tsx");
    const dialog = sliceBetween(
      source,
      "{resourceDeletePrompt && (() => {",
      "{/* Модальное окно удаления сотрудника из сценария удалено"
    );

    expect(source).toContain("loadResourceSafetyPreflight");
    expect(source).toContain("commitProjectResourceOperation");
    expect(source).not.toContain("const deleteResource = (resourceId: string) =>");
    expect(dialog).toContain("Проверено: сотрудника можно удалить");
    expect(dialog).toContain("Удаление запрещено");
    expect(dialog).toContain("Основная карточка");
    expect(dialog).toContain("Проверено: можно объединить");
    expect(dialog).toContain("isDeleteAllowed && (");
    expect(dialog).toContain("mergePreflight?.canApply");
    expect(source).toContain("resourceSafetyCancelButtonRef.current?.focus()");
    expect(dialog).toContain("ref={resourceSafetyCancelButtonRef}");
  });

  it("keeps calculation and save as independent segments without a transient layout block", () => {
    const source = readSource("src/app/page.tsx");
    const statusCluster = sliceBetween(
      source,
      'data-testid="project-header-status-cluster"',
      '<div className="relative shrink-0">',
    );

    expect(statusCluster).toContain('data-testid="project-header-recalculate"');
    expect(statusCluster).toContain('data-testid="workspace-save-status-segment"');
    expect(statusCluster).toContain("workspaceSavePresentation.label");
    expect(statusCluster).toContain("data-save-status={workspaceSaveStatus}");
    expect(statusCluster).toContain("data-save-tone={workspaceSavePresentation.tone}");
    expect(statusCluster).not.toContain("aria-busy={workspaceSavePresentation.busy}");
    expect(statusCluster).toContain("ref={workspaceSaveStatusSegmentRef}");
    expect(statusCluster).toContain("tabIndex={-1}");
    expect(source).toContain("workspaceSaveStatusSegmentRef.current?.focus()");
    expect(statusCluster).toContain('workspaceSaveStatus === "conflict"');
    expect(statusCluster).toContain('? "off"');
    expect(source).not.toContain('data-testid="workspace-save-status"');
    expect(source).toContain("<StaleProjectDataBanner");
    expect(statusCluster).toContain("Повторить");
    expect(source).not.toContain("Конфликт версии");
  });

  it("keeps the header business wording without revision details", () => {
    const source = readSource("src/app/page.tsx");
    const progressBlock = sliceBetween(
      source,
      'data-testid="project-header-progress-summary"',
      "{isProjectArchived && ("
    );

    expect(progressBlock).toContain(">Выполнение проекта<");
    expect(progressBlock).not.toContain(">Прогресс<");
    expect(progressBlock).not.toContain("projectRevision");
    expect(progressBlock).not.toContain("scheduleRevision");
    expect(progressBlock).toContain("Процент выполнения задач взвешивается по их плановым часам");
    expect(progressBlock).toContain("projectDataFreshness.progressFresh");
    expect(progressBlock).toContain('data-testid="project-header-progress-value"');
  });

  it("derives current header progress and delta from the fresh calculation snapshot", () => {
    const source = readSource("src/app/page.tsx");
    const calculationBlock = sliceBetween(
      source,
      "const projectProgressResolver = useMemo(",
      "const groupProgressById = useMemo(",
    );

    expect(calculationBlock).toContain("createProjectProgressResolver(currentSnapshotForAnalytics)");
    expect(calculationBlock).toContain("projectProgressResolver.project()");
    expect(calculationBlock).toContain(
      "buildProjectProgressDelta(projectWorkProgressRollup.progressPercent, projectElapsedProgressPercent)",
    );
    expect(calculationBlock).toContain("progressAvailable: projectWorkProgressRollup.hasPlannedHours");
  });

  it("fails closed on every dependent report surface while server data is stale", () => {
    const source = readSource("src/app/page.tsx");

    expect(source).toContain('data-testid="budget-stale-state"');
    expect(source).toContain('data-testid="analytics-stale-state"');
    expect(source).toContain('data-testid="project-panel-analytics"');
    expect(source).toContain(
      'projectDataFreshness.serverRevisionFresh ? "space-y-4 p-4 xl:p-6" : "hidden"',
    );
    expect(source).toContain("показатели бюджета временно скрыты");
    expect(source).toContain("Источник недоступен до загрузки актуальной версии");
    expect(source).toContain('["План выполнения", "Факт выполнения", "Затрачено часов"]');
  });

  it("keeps both header rows on one shared leading rail", () => {
    const source = readSource("src/app/page.tsx");
    const primaryRow = sliceBetween(
      source,
      'data-testid="project-header-primary-row"',
      'data-testid="project-header-secondary-row"'
    );
    const secondaryRow = sliceBetween(
      source,
      'data-testid="project-header-secondary-row"',
      "</header>"
    );

    expect(primaryRow).toContain("grid-cols-[216px_minmax(0,1fr)]");
    expect(primaryRow.indexOf('data-testid="project-header-logo-slot"')).toBeLessThan(
      primaryRow.indexOf('data-testid="project-header-tabs"')
    );
    expect(primaryRow.indexOf('data-testid="project-header-tabs"')).toBeLessThan(
      primaryRow.indexOf('data-testid="project-header-control-group"')
    );
    expect(primaryRow).toContain('data-testid="project-header-projects-link"');
    expect(primaryRow).toContain('aria-label="Все проекты"');
    expect(primaryRow).not.toContain('data-testid="project-header-date-group"');
    expect(primaryRow).not.toContain('data-testid="project-header-progress-summary"');
    expect(primaryRow).not.toContain('data-testid="project-header-project-identity"');

    expect(source.match(/grid-cols-\[216px_minmax\(0,1fr\)\]/g)).toHaveLength(2);
    expect(secondaryRow.indexOf('data-testid="project-header-project-identity"')).toBeLessThan(
      secondaryRow.indexOf('data-testid="project-header-date-group"')
    );
    expect(secondaryRow.indexOf('data-testid="project-header-date-group"')).toBeLessThan(
      secondaryRow.indexOf('data-testid="project-header-progress-summary"')
    );
    expect(secondaryRow).not.toContain('aria-label="Все проекты"');
    expect(secondaryRow).not.toContain('data-testid="project-header-tabs"');
    expect(secondaryRow).not.toContain('data-testid="project-header-control-group"');
    expect(secondaryRow).not.toContain('data-testid="project-header-logo-slot"');

    const logoSlot = sliceBetween(
      primaryRow,
      'data-testid="project-header-logo-slot"',
      'data-testid="project-header-navigation-group"'
    );
    expect(primaryRow).toContain("grid-cols-[28px_minmax(0,1fr)_28px]");
    expect(logoSlot).toContain("lg:w-[100px]");
    expect(secondaryRow).toContain("w-full min-w-0 truncate");
    expect(secondaryRow.match(/text-center/g)).toHaveLength(2);
    expect(secondaryRow).not.toContain("text-left");
    expect(source.match(/lg:grid-cols-\[minmax\(0,1fr\)_260px\]/g)).toHaveLength(2);
    expect(primaryRow).toContain("flex-nowrap overflow-x-auto lg:h-[38px]");
    expect(secondaryRow).toContain("grid h-[38px] w-full");
  });

  it("keeps the complete progress delta visible without ellipsis", () => {
    const source = readSource("src/app/page.tsx");
    const deltaValue = sliceBetween(
      source,
      'data-testid="project-header-progress-delta-value"',
      'projectProgressDelta.status !== "unknown"'
    );

    expect(deltaValue).toContain("whitespace-nowrap");
    expect(deltaValue).toContain("tabular-nums");
    expect(deltaValue).not.toContain("truncate");
    expect(source).toContain("grid-cols-[minmax(0,1fr)_minmax(0,1fr)_84px]");
    expect(source).toContain("lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_110px]");
  });

  it("removes passive provenance UI while preserving the approved Analytics headings", () => {
    const source = readSource("src/app/page.tsx");
    const keyMetricsBlock = sliceBetween(
      source,
      'data-testid="key-metrics-analysis"',
      "<WeeklyReportPanel"
    );

    expect(source).not.toContain("<MetricProvenancePanel");
    expect(keyMetricsBlock).not.toContain("Охват: весь проект");
    expect(keyMetricsBlock).not.toContain("Baseline:");
    expect(keyMetricsBlock).not.toContain("Данные: complete");
    expect(keyMetricsBlock).not.toContain("Данные: partial");
    expect(keyMetricsBlock).toContain(">План выполнения</th>");
    expect(keyMetricsBlock).toContain(">Факт выполнения</th>");
    expect(keyMetricsBlock).toContain(">План часов</th>");
    expect(keyMetricsBlock).toContain(">Затрачено часов</th>");
    expect(keyMetricsBlock).not.toContain(">Доля объёма</th>");
    expect(keyMetricsBlock).toContain(">Бюджет</th>");
    expect(keyMetricsBlock).toContain(">Стоимость 1%</th>");
    expect(keyMetricsBlock).toContain(">Средняя ставка</th>");
    expect(keyMetricsBlock).toContain(">План</th>");
    expect(keyMetricsBlock).toContain(">Факт</th>");
  });

  it("keeps import actions but removes technical manifests and jargon", () => {
    const pageSource = readSource("src/app/page.tsx");
    const timeDoctorBlock = sliceBetween(
      pageSource,
      "const timeDoctorEffectSummaryPanel",
      "if (workspaceLoadError)"
    );
    const paymentBlock = sliceBetween(
      pageSource,
      "Импорт выплат CSV",
      '{activeTab === "dict" &&'
    );
    const paymentPlannerSource = readSource("src/lib/import/paymentImportPlanner.ts");
    const timeDoctorPlannerSource = readSource("src/lib/import/timeDoctorImportPlanner.ts");

    expect(timeDoctorBlock).not.toContain("Режим: только часы");
    expect(timeDoctorBlock).not.toContain("SHA-256");
    expect(timeDoctorBlock).toContain("<TimeDoctorEffectSummaryPanel");
    expect(paymentBlock).not.toContain('data-testid="payment-effect-manifest"');
    expect(paymentBlock).not.toContain("Manifest PaymentFact");
    expect(paymentBlock).not.toContain("Payment-only");
    expect(paymentBlock).not.toContain("RateFact");
    expect(paymentBlock).not.toContain("Master-data");
    expect(paymentBlock).not.toContain("master-data effect");
    expect(paymentBlock).not.toContain("capacity");
    expect(paymentBlock).toContain(
      "Сначала примените справочники и ставки. Этот же файл останется открыт для подтверждения выплат."
    );
    expect(paymentBlock).toContain(
      "Справочники и ставки применяются отдельно; выплаты записываются только после подтверждения."
    );
    expect(paymentBlock).toContain("Применить справочники и продолжить");
    expect(paymentPlannerSource).toContain("buildPaymentImportEffectManifest");
    expect(timeDoctorPlannerSource).toContain("sourceHash");
  });

  it("removes passive budget and Weekly evidence cards while retaining their core ledgers", () => {
    const pageSource = readSource("src/app/page.tsx");
    const weeklyPanelSource = readSource("src/app/_components/WeeklyReportPanel.tsx");
    const weeklyCoreSource = readSource("src/lib/reports/weeklyReports.ts");
    const budgetCoreSource = readSource("src/lib/budget/paymentReconciliation.ts");

    expect(pageSource).not.toContain('data-testid="budget-ssot-restatement"');
    expect(weeklyPanelSource).not.toContain('data-testid="weekly-actual-ledger-evidence"');
    expect(weeklyPanelSource).not.toContain("ActualWorkLedger v1");
    expect(weeklyCoreSource).toContain("actualLedger");
    expect(budgetCoreSource).toContain("buildCanonicalPaymentReconciliation");
    expect(pageSource).toContain('data-testid="budget-unbudgeted-actual-warning"');
  });

  it("uses plain plan names without reporting-mode suffixes", () => {
    const pageSource = readSource("src/app/page.tsx");

    expect(pageSource).toContain("{plan.name}");
    expect(pageSource).not.toContain('{plan.name} · {plan.reportingMode === "restated"');
    expect(pageSource).not.toContain('plan.reportingMode === "as-reported" ? "As reported"');
    expect(pageSource).not.toContain('"Legacy read-only"');
  });

  it("uses user-facing scenario comparison text while retaining the core scope guard", () => {
    const pageSource = readSource("src/app/page.tsx");
    const scenarioBlock = sliceBetween(
      pageSource,
      "comparisonScopeStatus.excludedCount > 0",
      "comparisonRows.length > 0"
    );
    const scenarioCoreSource = readSource("src/lib/scenarios/comparisonAnalysis.ts");

    expect(pageSource).not.toContain("ForecastLedger v1 · scope");
    expect(scenarioBlock).not.toContain("scopeHash");
    expect(scenarioBlock).not.toContain("delta");
    expect(scenarioBlock).not.toContain("score");
    expect(scenarioBlock).toContain("Сценарии нельзя сравнить: отличается состав работ.");
    expect(scenarioCoreSource).toContain("forecastLedger");
    expect(scenarioCoreSource).toContain("scopeHash");
  });

  it("uses a real link for navigation back to the projects list", () => {
    const pageSource = readSource("src/app/page.tsx");
    const projectsLinkIndex = pageSource.indexOf('href={withBasePath("/")}');
    const projectsLinkEnd = pageSource.indexOf("</a>", projectsLinkIndex);
    const projectsLink = pageSource.slice(projectsLinkIndex, projectsLinkEnd);

    expect(projectsLinkIndex).toBeGreaterThanOrEqual(0);
    expect(projectsLink).toContain('aria-label="Все проекты"');
    expect(projectsLink).not.toContain("window.location.href");
  });

  it("invalidates a completed scenario optimization after local or server project drift", () => {
    const pageSource = readSource("src/app/page.tsx");

    expect(pageSource).toContain("const scenarioOptimizerHasProjectDrift = Boolean(receipt && (");
    expect(pageSource).toContain('workspaceSaveStatus !== "saved" ||');
    expect(pageSource).toContain("receipt.projectRevision !== projectRevisionRef.current");
    expect(pageSource).toContain("stale={scenarioOptimizerIsStale}");
    expect(pageSource).toContain("externalApplyBlockedReason={scenarioOptimizerIsStale");
  });
});
