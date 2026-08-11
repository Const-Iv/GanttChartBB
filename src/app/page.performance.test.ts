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

  it("renders large Gantt task lists progressively", () => {
    const source = pageSource();

    expectSourceToInclude(source, "GANTT_GROUPED_ROW_RENDER_INITIAL_LIMIT");
    expectSourceToInclude(source, "GANTT_GROUPED_ROOT_RENDER_INITIAL_LIMIT");
    expectSourceToInclude(source, "GANTT_FLAT_ROW_RENDER_INITIAL_LIMIT");
    expectSourceToInclude(source, "childrenByParentId: renderedChildrenByParentId");
    expectSourceToInclude(source, "rootTasksByGroupId: renderedRootTasksByGroupId");
    expectSourceToInclude(source, "const renderedTimelineTasks = useMemo(");
    expectSourceToInclude(source, "ganttGroupedRenderedRowCount");
    expectSourceToInclude(source, "ganttGroupedRenderComplete");
    expectSourceToInclude(source, "ganttGroupedHasMoreRows");
    expectSourceToInclude(source, "ganttFlatHasMoreRows");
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
    expectSourceToInclude(source, "startProjectCalculation(previous)");
    expectSourceToInclude(source, "completeProjectCalculation({ state: current, sourceRevision, snapshot })");
    expectSourceToInclude(source, "invalidateProjectCalculation(previous)");
    expectSourceToInclude(source, "viewOnlyCalculationChangeRef.current = true;");
    expectSourceToInclude(source, "const applyLiveCollapseState = useCallback");
    expectSourceToInclude(source, "isCollapsed: liveTask.isCollapsed");
    expectSourceToInclude(source, "if (!targetTask || targetTask.name === nextName) return prevTasks;");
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
      'import SavedStatesDialogController from "@/app/_components/SavedStatesDialogController";'
    );
    expectSourceToInclude(page, '<SavedStatesDialogController\n                  key={projectId}');
    expect(page).not.toContain("const [saveDialogOpen, setSaveDialogOpen]");
    expect(page).not.toContain("const [savedStates, setSavedStates]");
    expect(page).not.toContain("const [pendingLoadAction, setPendingLoadAction]");
    expect(page).not.toContain('data-testid="pending-load-dialog"');
    expectSourceToInclude(controller, "const [saveDialogOpen, setSaveDialogOpen]");
    expectSourceToInclude(controller, "const [savedStates, setSavedStates]");
    expectSourceToInclude(controller, "const [pendingLoadAction, setPendingLoadAction]");
    expectSourceToInclude(controller, 'data-testid="pending-load-dialog"');
    expectSourceToInclude(controller, "await captureSavedState(");
    expectSourceToInclude(controller, "startTransition(() => onWriteAcknowledged(acknowledgment));");
    expectSourceToInclude(controller, "await preflightSavedStateDownload(item.id, projectId)");
    expectSourceToInclude(controller, "downloadAnchor.click()");
    expect(controller).not.toContain("<a\n                  href={buildSavedStateDownloadUrl");
    expect(controller).not.toContain("new Blob(");
    expect(controller).not.toContain("JSON.stringify(payload");
  });

});
