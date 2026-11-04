import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const pageSource = () => readFileSync(path.resolve(process.cwd(), "src/app/page.tsx"), "utf8");
const weeklyPanelSource = () =>
  readFileSync(path.resolve(process.cwd(), "src/app/_components/WeeklyReportPanel.tsx"), "utf8");
const responsiveInputSource = () =>
  readFileSync(path.resolve(process.cwd(), "src/app/_components/ResponsiveInput.tsx"), "utf8");
const savedStatesDialogControllerSource = () => {
  const filePath = path.resolve(process.cwd(), "src/app/_components/SavedStatesDialogController.tsx");
  return existsSync(filePath) ? readFileSync(filePath, "utf8") : "";
};
const expectSourceToInclude = (source: string, snippet: string) => {
  expect(source.includes(snippet), `missing source snippet: ${snippet}`).toBe(true);
};

describe("app page performance contracts", () => {
  it("loads feature-only panels through dynamic chunks", () => {
    const source = pageSource();
    const deferredComponents = [
      "SavedStatesDialogController",
      "CrossProjectWorkload",
      "ScenarioComparisonCharts",
      "TeamPlansPanel",
      "WeeklyReportPanel",
      "TimeDoctorConnectDialog",
      "PeriodPlanningPanel",
      "PmKpiPanel",
      "PmPlanGovernancePanel",
    ];

    expectSourceToInclude(source, 'import dynamic from "next/dynamic";');
    deferredComponents.forEach((componentName) => {
      expectSourceToInclude(source, `const ${componentName} = dynamic(`);
      expect(source).not.toContain(`import ${componentName} from`);
    });
  });

  it("does not request the saved-state chunk before the first save/load action", () => {
    const source = pageSource();

    expectSourceToInclude(source, 'const [savedStatesEntryPoint, setSavedStatesEntryPointState] = useState<"save" | "load" | null>(null);');
    expectSourceToInclude(source, "{savedStatesEntryPoint ? (");
    expectSourceToInclude(source, 'setSavedStatesEntryPoint("save");');
    expectSourceToInclude(source, 'setSavedStatesEntryPoint("load");');
    expectSourceToInclude(source, "initialDialog={savedStatesEntryPoint}");
    expectSourceToInclude(source, '{ loading: () => <SavedStatesDialogLoadingShell dialog="save" /> }');
    expectSourceToInclude(source, '{ loading: () => <SavedStatesDialogLoadingShell dialog="load" /> }');
  });

  it("gates heavy budget models behind the active Budget tab", () => {
    const source = pageSource();

    expectSourceToInclude(source, 'const isBudgetTabActive = activeTab === "budget";');
    expectSourceToInclude(source, "if (!isBudgetTabActive) return [];");
    expectSourceToInclude(source, "if (!isBudgetTabActive) return createEmptyBudgetSummary();");
    expectSourceToInclude(source, "if (!isBudgetTabActive) return createEmptyPaymentReconciliationSummary();");
  });

  it("memoizes Budget assignment sort and filter work", () => {
    const source = pageSource();

    expectSourceToInclude(source, "const budgetDetailRows = useMemo(");
    expectSourceToInclude(source, "applyTableSortAndFilter(");
  });

  it("renders Budget assignment details in bounded batches", () => {
    const source = pageSource();

    expectSourceToInclude(source, "BUDGET_DETAIL_ROW_RENDER_BATCH_SIZE");
    expectSourceToInclude(source, "const visibleBudgetDetailRows = useMemo(");
    expectSourceToInclude(source, "budgetDetailHasMoreRows");
  });

  it("virtualizes large Gantt task lists with stable spacers", () => {
    const source = pageSource();

    expectSourceToInclude(source, "computeGroupedGanttVirtualGroups");
    expectSourceToInclude(source, "computeGanttVirtualWindow");
    expectSourceToInclude(source, "data-gantt-top-spacer");
    expectSourceToInclude(source, "data-gantt-bottom-spacer");
    expectSourceToInclude(source, "const renderedTimelineTasks = useMemo(");
    expectSourceToInclude(source, "const renderedGanttTaskIds = useMemo(");
    expectSourceToInclude(source, "Готовим строки…");
    expectSourceToInclude(source, "Связи за экраном:");
    expect(source).not.toContain("GANTT_GROUPED_ROW_RENDER_INITIAL_LIMIT");
    expect(source).not.toContain("GANTT_FLAT_ROW_RENDER_INITIAL_LIMIT");
  });

  it("does not rebuild full history snapshots for view-only changes", () => {
    const source = pageSource();

    expectSourceToInclude(source, "workspaceDomainRevision");
    expectSourceToInclude(source, "createSnapshotRef.current()");
    expectSourceToInclude(source, "[activeHistoryScope, workspaceDomainRevision]");
  });

  it("keeps full project calculation behind the initial/manual revision gate", () => {
    const source = pageSource();

    expect(source).not.toContain("const schedulePreview = useMemo<RecalculateProjectResult>");
    expectSourceToInclude(source, "const runProjectCalculation = useCallback");
    expectSourceToInclude(source, "startProjectCalculation(previous, requestId)");
    expectSourceToInclude(source, "completeProjectCalculation({");
    expectSourceToInclude(source, "requestId,");
    expectSourceToInclude(source, "sourceRevision,");
    expectSourceToInclude(source, "new Worker(new URL(\"../workers/projectCalculation.worker.ts\", import.meta.url))");
    expectSourceToInclude(source, "shouldUseProjectCalculationWorker(calculationInput)");
    expectSourceToInclude(source, "if (!worker) {");
    expectSourceToInclude(source, "invalidateProjectCalculation(previous)");
    expectSourceToInclude(source, "viewOnlyCalculationChangeRef.current = true;");
    expectSourceToInclude(source, "const applyLiveCollapseState = useCallback");
    expectSourceToInclude(source, "isCollapsed: liveTask.isCollapsed");
    expectSourceToInclude(source, "if (!targetTask || targetTask.name === nextName) return prevTasks;");
  });

  it("keeps project navigation visible while the critical bundle is loading", () => {
    const source = pageSource();

    expectSourceToInclude(source, 'data-testid="project-loading-tabs"');
    expectSourceToInclude(source, 'data-testid={`project-loading-tab-${tab.id}`}');
    expectSourceToInclude(source, "Не удалось загрузить расписание");
    expectSourceToInclude(source, "Загружаем расписание…");
  });

  it("renders execution and hours separately while keeping financial Plan and Fact pairs", () => {
    const source = pageSource();

    expectSourceToInclude(source, '>План выполнения</th>');
    expectSourceToInclude(source, '>Факт выполнения</th>');
    expectSourceToInclude(source, '>План часов</th>');
    expectSourceToInclude(source, '>Затрачено часов</th>');
    expectSourceToInclude(source, '>Средняя ставка</th>');
    expectSourceToInclude(source, "row.actualProgressDelta");
    expectSourceToInclude(source, "row.actualCostPer1Percent");
    expectSourceToInclude(source, "row.actualAverageRate");
  });

  it("fits all key metrics columns inside the panel without horizontal scrolling", () => {
    const source = pageSource();
    const keyMetricsBlock = source.slice(
      source.indexOf('data-testid="key-metrics-analysis"'),
      source.indexOf("<WeeklyReportPanel")
    );

    expectSourceToInclude(keyMetricsBlock, 'data-testid="key-metrics-table-container"');
    expectSourceToInclude(keyMetricsBlock, "table-fixed");
    expect(keyMetricsBlock).not.toContain("overflow-x-auto");
    expect(keyMetricsBlock).not.toContain("min-w-[1360px]");
  });

  it("keeps high-frequency text entry local while parent updates run as transitions", () => {
    const page = pageSource();
    const weeklyPanel = weeklyPanelSource();

    expectSourceToInclude(page, 'import ResponsiveInput from "@/app/_components/ResponsiveInput";');
    expectSourceToInclude(page, "<ResponsiveInput");
    expectSourceToInclude(weeklyPanel, 'import ResponsiveInput, { ResponsiveTextarea } from "@/app/_components/ResponsiveInput";');
    expectSourceToInclude(weeklyPanel, "<ResponsiveInput");
    expectSourceToInclude(weeklyPanel, "<ResponsiveTextarea");
  });

  it("routes project text editors across tabs through the responsive input seam", () => {
    const source = pageSource();
    const teamEditorSource = source.slice(
      source.indexOf('data-testid="team-editor-row"'),
      source.indexOf("{isActionMenuOpen && (")
    );

    expectSourceToInclude(source, '<ResponsiveInput\n                  data-gantt-task-name-editor="true"');
    expectSourceToInclude(source, '<ResponsiveInput\n                        type="text"\n                        value={role.name}');
    expect(teamEditorSource).toMatch(/<ResponsiveInput\s+type="text"\s+value=\{resource\.firstName\}/);
    expectSourceToInclude(source, '<ResponsiveInput\n                type="text"\n                value={projectName}');
    expectSourceToInclude(source, '<ResponsiveInput\n                      type="text"\n                      value={scenarioNameDraft}');
    expectSourceToInclude(source, '<ResponsiveInput\n                            type="text"\n                            value={group.name}');
    expectSourceToInclude(source, "commitTaskName(task.id, event.currentTarget.value);");
    expectSourceToInclude(source, "const nextProjectName = event.currentTarget.value.trim()");
    expectSourceToInclude(source, "updateGroupName(group.id, event.currentTarget.value);");
  });

  it("routes controlled numeric editors through the same responsive seam", () => {
    const source = pageSource();

    expectSourceToInclude(source, '<ResponsiveInput\n                                  type="number"\n                                  min="1"\n                                  step="1"\n                                  title="Длительность сегмента"');
    expectSourceToInclude(source, '<ResponsiveInput\n                              type="text"\n                              inputMode="decimal"\n                              value={formatDecimalInput(expense.amount, 2)}');
    expectSourceToInclude(source, '<ResponsiveInput\n                        type="number"\n                        min="0"\n                        step="1000"');
  });

  it("coalesces parent updates and flushes the latest draft at lifecycle boundaries", () => {
    const source = responsiveInputSource();

    expectSourceToInclude(source, "RESPONSIVE_INPUT_COMMIT_DELAY_MS = 300");
    expectSourceToInclude(source, "const scheduleChange = useCallback");
    expectSourceToInclude(source, "const flushPendingChange = useCallback");
    expectSourceToInclude(source, "const flushPendingChangeImmediately = useCallback");
    expectSourceToInclude(source, 'window.addEventListener("pagehide", flushPendingChangeImmediately);');
    expectSourceToInclude(source, 'document.addEventListener("visibilitychange", flushWhenHidden);');
  });

  it("isolates saved-state dialogs from the root workspace render path", () => {
    const page = pageSource();
    const controller = savedStatesDialogControllerSource();

    expectSourceToInclude(
      page,
      'const SavedStatesDialogController = dynamic('
    );
    expectSourceToInclude(page, "<SavedStatesDialogController");
    expectSourceToInclude(page, 'key={`${projectId}:${savedStatesEntryPoint}`}');
    expectSourceToInclude(controller, 'initialDialog?: "save" | "load" | null;');
    expectSourceToInclude(controller, "setSaveDialogOpen(initialDialog === \"save\")");
    expectSourceToInclude(controller, "setLoadDialogOpen(initialDialog === \"load\")");
    expect(page).not.toContain("const [saveDialogOpen, setSaveDialogOpen]");
    expect(page).not.toContain("const [savedStates, setSavedStates]");
    expect(page).not.toContain("const [pendingLoadAction, setPendingLoadAction]");
    expect(page).not.toContain('data-testid="pending-load-dialog"');
    expectSourceToInclude(controller, "const [saveDialogOpen, setSaveDialogOpen]");
    expectSourceToInclude(controller, "const [savedStates, setSavedStates]");
    expectSourceToInclude(controller, "const [pendingLoadAction, setPendingLoadAction]");
    expectSourceToInclude(controller, 'data-testid="pending-load-dialog"');
    expectSourceToInclude(controller, "onRestoreComplete?.();");
    expectSourceToInclude(controller, "await prepareConfirmedProjectRevision()");
    expectSourceToInclude(controller, "await createCurrentSavedState({");
    expectSourceToInclude(controller, "captureId: intent.captureId");
    expectSourceToInclude(controller, "previousIntent.expectedProjectRevision === expectedProjectRevision");
    expect(controller).not.toContain("captureSavedState(");
    expectSourceToInclude(controller, "await preflightSavedStateDownload(item.id, projectId)");
    expectSourceToInclude(controller, "downloadAnchor.click()");
    expect(controller).not.toContain("<a\n                  href={buildSavedStateDownloadUrl");
    expect(controller).not.toContain("new Blob(");
    expect(controller).not.toContain("JSON.stringify(payload");
  });

  it("keeps a compact last-good calculation surface and an initial retry surface", () => {
    const source = pageSource();

    expectSourceToInclude(source, "hasLastGoodProjectCalculation");
    expectSourceToInclude(source, "Обновляем расчёт · показан предыдущий результат");
    expectSourceToInclude(source, "Рассчитываем проект…");
    expectSourceToInclude(source, 'data-testid="gantt-initial-calculation-error"');
    expectSourceToInclude(source, "Повторить расчёт");
    expectSourceToInclude(source, 'ganttTimelineScale === "day" && !calculationBlocksScheduleActions');
  });

  it("renders a revision-aware shell while project sections load or retry locally", () => {
    const source = pageSource();

    expectSourceToInclude(source, "loadProjectStateStaged(projectId");
    expectSourceToInclude(source, "workspaceLoadRequestIdRef.current");
    expectSourceToInclude(source, 'workspaceBackgroundLoadStatus !== "ready"');
    expectSourceToInclude(source, 'data-testid="project-background-section-state"');
    expectSourceToInclude(source, "retryWorkspaceBackgroundLoad");
    expectSourceToInclude(source, 'mergeProjectStateBackgroundBundle(critical, background)');
    expectSourceToInclude(source, 'data-testid="project-section-loading"');
    expectSourceToInclude(source, 'data-testid="project-section-load-error"');
    expectSourceToInclude(source, "Обновляем данные до одной ревизии…");
    expectSourceToInclude(source, "Повторить загрузку раздела");
  });

});
