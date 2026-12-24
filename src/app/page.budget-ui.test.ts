import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const pageSource = () => readFileSync(path.resolve(process.cwd(), "src/app/page.tsx"), "utf8");
const timeDoctorTargetCandidatePickerSource = () =>
  readFileSync(
    path.resolve(process.cwd(), "src/app/_components/TimeDoctorTargetCandidatePicker.tsx"),
    "utf8",
  );
const projectCalculationSource = () =>
  readFileSync(
    path.resolve(process.cwd(), "src/lib/calculation/projectCalculation.ts"),
    "utf8",
  );
const savedStatesDialogControllerSource = () =>
  readFileSync(
    path.resolve(process.cwd(), "src/app/_components/SavedStatesDialogController.tsx"),
    "utf8",
  );

describe("Budget tab UI contracts", () => {
  it("bounds project administrative totals by the business deadline, not timeline padding", () => {
    const source = pageSource();
    const start = source.indexOf("const budgetSummary = useMemo");
    const end = source.indexOf("const budgetSummaryHoursDelta", start);
    const summary = source.slice(start, end);

    expect(start).toBeGreaterThanOrEqual(0);
    expect(summary).toContain("endDate: projectDeadline,");
    expect(summary).not.toContain("totalProjectDays");
  });

  it("checks the current project revision before opening the Time Doctor file picker", () => {
    const source = pageSource();
    const preflightStart = source.indexOf("const openTimeDoctorFileImport = useCallback");
    const preflightEnd = source.indexOf("const scheduleFlush", preflightStart);
    const preflightBlock = source.slice(preflightStart, preflightEnd);

    expect(preflightStart).toBeGreaterThanOrEqual(0);
    expect(preflightBlock.indexOf("await prepareConfirmedProjectRevision()")).toBeLessThan(
      preflightBlock.indexOf("timeDoctorFileInputRef.current?.click()"),
    );
    expect(source).toContain("Проверяю актуальность проекта перед импортом.");
    expect(source).toContain("onClick={() => void openTimeDoctorFileImport()}");
    expect(source).not.toContain("onClick={() => timeDoctorFileInputRef.current?.click()}");
  });

  it("refreshes the saved-state catalog after a replay and reveals global conflict recovery", () => {
    const source = savedStatesDialogControllerSource();

    expect(source).toContain(
      "if (result.capture.replayed) {\n          const refreshed = await refreshSavedStates();\n          if (!refreshed) return;\n        } else {",
    );
    expect(source).toContain(
      '(error instanceof SavedStateClientError || error instanceof ProjectWriteError) &&\n          error.code === "PROJECT_REVISION_CONFLICT"',
    );
    expect(source).toContain("onProjectRevisionConflict(error.message);\n          setSaveDialogOpen(false);");
  });

  it("propagates a pending business-write conflict through the shared revision preflight", () => {
    const source = pageSource();
    const flushStart = source.indexOf("const flushChanges = useCallback");
    const preflightEnd = source.indexOf("const scheduleFlush", flushStart);
    const block = source.slice(flushStart, preflightEnd);

    expect(block).toContain("projectRevisionConflictRef.current = error");
    expect(block).toContain("if (projectRevisionConflictRef.current) return;");
    expect(block).toContain("const latchedConflictAfterSave = projectRevisionConflictRef.current");
    expect(block).toContain("throw projectRevisionConflictRef.current");
    expect(block).not.toContain("projectRevisionConflictRef.current = null");
    expect(block).toContain("if (projectRevisionConflictRef.current) {");
    expect(block).toContain("const latchedConflict = projectRevisionConflictRef.current");
    expect(source.match(/if \(!projectRevisionConflictRef\.current\) \{/g)?.length).toBeGreaterThanOrEqual(3);
    expect(source).toContain("markProjectRevisionConflict(message);");
    expect(source).toContain("!isSavingRef.current &&");
    expect(block.indexOf("throw projectRevisionConflictRef.current")).toBeLessThan(
      block.indexOf('"PENDING_PROJECT_WRITE_FAILED"'),
    );
  });

  it("does not adopt a newer business revision from a stale view-only autosave", () => {
    const source = pageSource();
    const flushStart = source.indexOf("const flushChanges = useCallback");
    const flushEnd = source.indexOf("const retryWorkspaceSave", flushStart);
    const flushBlock = source.slice(flushStart, flushEnd);

    expect(source).toContain("businessTouched: boolean;");
    expect(source).toContain("const queueProjectMetaSave = useCallback((businessTouched = false)");
    expect(source).toContain("pendingChangesRef.current.businessTouched ||= businessTouched;");
    expect(source).toContain("pendingChangesRef.current.businessTouched = true;");
    expect(flushBlock).toContain("pending.payload.write.businessTouched = pending.businessTouched;");
    expect(source.match(/queueProjectMetaSave\(true\)/g)?.length).toBe(2);
    expect(flushBlock).toContain("const staleBusinessWorkspaceAfterViewSave =");
    expect(flushBlock).toContain("!pending.businessTouched");
    expect(flushBlock).toContain("acknowledgment.projectRevision !== sentProjectRevision");
    expect(flushBlock.indexOf("if (staleBusinessWorkspaceAfterViewSave)")).toBeLessThan(
      flushBlock.indexOf("projectRevisionRef.current = acknowledgment.projectRevision"),
    );
    expect(flushBlock).toContain('"PROJECT_REVISION_CONFLICT"');
  });

  it("places import history after KPI cards and before the unbudgeted warning", () => {
    const source = pageSource();
    const summaryIndex = source.indexOf('data-testid="budget-domain-summary"');
    const historyIndex = source.indexOf("<BudgetImportHistoryPanel");
    const warningIndex = source.indexOf('data-testid="budget-unbudgeted-actual-warning"');

    expect(summaryIndex).toBeGreaterThanOrEqual(0);
    expect(historyIndex).toBeGreaterThan(summaryIndex);
    expect(warningIndex).toBeGreaterThan(historyIndex);
  });

  it("commits both imports server-first and reloads before closing their previews", () => {
    const source = pageSource();
    const tdStart = source.indexOf("const finalizeTimeDoctorImport = async");
    const tdEnd = source.indexOf("const confirmTimeDoctorTasks", tdStart);
    const paymentStart = source.indexOf("const confirmPaymentImport = () =>");
    const paymentEnd = source.indexOf("const confirmPaymentMasterDataImport", paymentStart);
    const transactionStart = source.indexOf("const commitProjectImportTransaction");
    const transactionEnd = source.indexOf("useEffect(() =>", transactionStart);

    const tdBlock = source.slice(tdStart, tdEnd);
    const paymentBlock = source.slice(paymentStart, paymentEnd);
    const transactionBlock = source.slice(transactionStart, transactionEnd);

    const applyStart = source.indexOf("const applyReviewedHoursImport = useCallback");
    const applyEnd = source.indexOf("const commitProjectResourceOperation", applyStart);
    const applyBlock = source.slice(applyStart, applyEnd);
    expect(tdBlock).toContain("await previewHoursImport(");
    expect(tdBlock).toContain("setHoursProposal({ ...review, changes, entry: historyEntry, changeId, expectedRevision: hoursRevision })");
    const confirmation = tdBlock.slice(tdBlock.indexOf("const confirmHoursReview = async"));
    expect(confirmation).toContain("await applyReviewedHoursImport(hoursProposal)");
    expect(confirmation.indexOf("setTimeDoctorPreview(null)")).toBeGreaterThan(confirmation.indexOf("await applyReviewedHoursImport(hoursProposal)"));
    expect(applyBlock).toContain("await commitProjectImportTransaction(input.changes");
    expect(applyBlock).toContain("reviewDigest: input.digest");
    expect(applyBlock).toContain("input.changeId, input.expectedRevision");
    expect(applyBlock).toContain("matchesHoursReview(input, loaded.state, loaded.revision.projectRevision)");
    expect(applyBlock).not.toContain("updateWorkspaceDomain(previous");
    expect(transactionBlock).toContain("await loadProjectState(projectId)");
    expect(tdBlock).not.toContain("updateWorkspaceDomain(previous");
    expect(paymentBlock).toContain("await commitProjectImportTransaction");
    expect(paymentBlock).not.toContain("updateWorkspaceDomain(previous");
    expect(transactionBlock).toContain("await drainPendingProjectWrites()");
    expect(transactionBlock).toContain("await reloadWorkspaceFromServer()");
    expect(transactionBlock).toContain("changeId: string");
    expect(transactionBlock).not.toContain("randomUUID");
    expect(tdBlock).toContain("projectImportApplyAttemptsRef.current.get(preview)");
    expect(tdBlock).toContain("importAttempt.changeId");
    expect(paymentBlock).toContain("projectImportApplyAttemptsRef.current.get(paymentImportPreview)");
    expect(paymentBlock).toContain("importAttempt.changeId");
  });

  it("keeps the same payment import open after applying master data", () => {
    const source = pageSource();
    const masterDataStart = source.indexOf("const confirmPaymentMasterDataImport = () =>");
    const masterDataEnd = source.indexOf("const cancelPaymentImport", masterDataStart);
    const masterDataBlock = source.slice(masterDataStart, masterDataEnd);

    expect(masterDataStart).toBeGreaterThanOrEqual(0);
    expect(masterDataEnd).toBeGreaterThan(masterDataStart);
    expect(masterDataBlock).toContain("rebuildPaymentImportPreviewAfterMasterData");
    expect(masterDataBlock).toContain('setPaymentImportStep("summary")');
    expect(masterDataBlock).toContain("paymentApplyButtonRef.current?.focus()");
    expect(masterDataBlock).not.toContain("setPaymentImportPreview(null)");
    expect(masterDataBlock).not.toContain('setPaymentImportMode("append")');
  });

  it("routes the history delete action through the two-step rollback dialog", () => {
    const source = pageSource();

    expect(source).toContain("onRollbackLatest={openImportRollbackDialog}");
    expect(source).toContain("<ImportRollbackDialog");
    expect(source).toContain('type: "rollback"');
    expect(source).toContain('runWithBusy("project-import-rollback"');
    expect(source).toContain("projectImportRollbackChangeIdsRef.current.get(target.id)");
  });

  it("groups summary metrics by hours, budget, then payments", () => {
    const source = pageSource();

    const summaryIndex = source.indexOf('data-testid="budget-domain-summary"');
    const headerIndex = source.indexOf('"budget-comparison-date"');
    const hoursIndex = source.indexOf('data-testid="budget-summary-hours"', summaryIndex);
    const budgetIndex = source.indexOf('data-testid="budget-summary-budget"', summaryIndex);
    const paymentsIndex = source.indexOf('data-testid="budget-summary-payments"', summaryIndex);
    const groupSummaryIndex = source.indexOf("Свод по группам", summaryIndex);

    expect(summaryIndex).toBeGreaterThanOrEqual(0);
    expect(headerIndex).toBeGreaterThanOrEqual(0);
    expect(headerIndex).toBeLessThan(summaryIndex);
    expect(hoursIndex).toBeGreaterThan(summaryIndex);
    expect(budgetIndex).toBeGreaterThan(hoursIndex);
    expect(paymentsIndex).toBeGreaterThan(budgetIndex);
    expect(paymentsIndex).toBeLessThan(groupSummaryIndex);
    expect(source.indexOf(">План всего проекта<", hoursIndex)).toBeLessThan(budgetIndex);
    expect(source.indexOf(">План на дату<", hoursIndex)).toBeLessThan(budgetIndex);
    expect(source.indexOf(">Факт на дату<", hoursIndex)).toBeLessThan(budgetIndex);
    expect(source.indexOf(">Дельта<", hoursIndex)).toBeLessThan(budgetIndex);
    expect(source.indexOf(">План всего проекта<", budgetIndex)).toBeLessThan(paymentsIndex);
    expect(source.indexOf(">План на дату<", budgetIndex)).toBeLessThan(paymentsIndex);
    expect(source.indexOf(">Начислено на дату<", budgetIndex)).toBeLessThan(paymentsIndex);
    expect(source.indexOf(">Дельта<", budgetIndex)).toBeLessThan(paymentsIndex);
    expect(source.indexOf(">К выплате<", paymentsIndex)).toBeGreaterThan(paymentsIndex);
    expect(source.indexOf(">Выплачено<", paymentsIndex)).toBeGreaterThan(paymentsIndex);
    expect(source.indexOf(">Сальдо<", paymentsIndex)).toBeGreaterThan(paymentsIndex);
  });

  it("keeps team plans in the planning tab instead of the budget tab", () => {
    const source = pageSource();

    const budgetTabIndex = source.indexOf('data-project-panel="budget"');
    const planningTabIndex = source.indexOf('data-project-panel="planning"');
    const analyticsTabIndex = source.indexOf(
      '{activeTab === "analytics" && !workspaceBackgroundTabBlocked && (',
      planningTabIndex,
    );
    const teamPlansIndex = source.indexOf("<TeamPlansPanel");

    expect(budgetTabIndex).toBeGreaterThanOrEqual(0);
    expect(planningTabIndex).toBeGreaterThan(budgetTabIndex);
    expect(analyticsTabIndex).toBeGreaterThan(planningTabIndex);
    expect(teamPlansIndex).toBeGreaterThan(planningTabIndex);
    expect(teamPlansIndex).toBeLessThan(analyticsTabIndex);
  });

  it("shows payment import before Time Doctor import in the budget header", () => {
    const source = pageSource();
    const budgetTabIndex = source.indexOf('data-project-panel="budget"');
    const paymentImportIndex = source.indexOf("Импорт выплат", budgetTabIndex);
    const timeDoctorImportIndex = source.indexOf("Load file TD", budgetTabIndex);

    expect(paymentImportIndex).toBeGreaterThan(budgetTabIndex);
    expect(timeDoctorImportIndex).toBeGreaterThan(paymentImportIndex);
  });

  it("keeps Time Doctor blocking warnings inside the tasks-step footer next to its actions", () => {
    const source = pageSource();
    const modalIndex = source.indexOf('{timeDoctorImportStep === "tasks" && (');
    const tableIndex = source.indexOf("<TimeDoctorImportDecisionTable", modalIndex);
    const footerIndex = source.indexOf('data-testid="time-doctor-task-footer"', tableIndex);
    const collisionBannerIndex = source.indexOf('data-testid="time-doctor-collision-blocking-banner"', modalIndex);
    const reviewBannerIndex = source.indexOf('data-testid="time-doctor-review-blocking-banner"', modalIndex);
    const confirmIndex = source.indexOf("<span>Подтвердить задачи</span>", modalIndex);

    expect(modalIndex).toBeGreaterThanOrEqual(0);
    expect(tableIndex).toBeGreaterThan(modalIndex);
    expect(footerIndex).toBeGreaterThan(tableIndex);
    expect(collisionBannerIndex).toBeGreaterThan(footerIndex);
    expect(reviewBannerIndex).toBeGreaterThan(footerIndex);
    expect(confirmIndex).toBeGreaterThan(reviewBannerIndex);
    expect(source.slice(footerIndex, confirmIndex)).toContain("timeDoctorBlockingReviewFooterText");
  });

  it("keeps the Time Doctor file name inline with the modal title", () => {
    const source = pageSource();
    const headerIndex = source.indexOf('<div className="flex min-w-0 items-baseline gap-2">');
    const titleIndex = source.indexOf('Импорт {timeDoctorPreview?.timeTracker ? "Time Tracker" : "Time Doctor"}</h3>', headerIndex);
    const fileIndex = source.indexOf('data-testid="time-doctor-import-file-name"', titleIndex);
    const headerEndIndex = source.indexOf("</div>", fileIndex);

    expect(headerIndex).toBeGreaterThan(0);
    expect(titleIndex).toBeGreaterThan(headerIndex);
    expect(fileIndex).toBeGreaterThan(titleIndex);
    expect(fileIndex).toBeLessThan(headerEndIndex);
    expect(source.slice(headerIndex, headerEndIndex)).not.toContain("<p");
    expect(source).not.toContain("Добавится: {timeDoctorIncludedDecisions.length}");
  });

  it("hides stale review reasons after choosing create new", () => {
    const source = pageSource();

    expect(source).toContain(
      "column === \"review\" && assessment && !decision.createNewTaskConfirmed && !decision.selectedCatalogTaskTypeId"
    );
  });

  it("keeps completion controls in the top-right metadata stack and removes the lower duplicate", () => {
    const source = pageSource();

    expect(source).toContain("const showTopRightMetadata = decision.dateKeys.length > 0;");
    expect(source).toContain("const completionControl = shouldShowTargetControls && assessment ? (() => {");
    expect(source).not.toContain("Completion checkbox for new tasks (no targetTask)");
    expect(source).not.toContain("shouldShowTargetControls && assessment && decision.include && !assessment.targetTask");
  });

  it("uses one Time Doctor input for candidate search and a future new-task name", () => {
    const source = pageSource();
    const controlsStart = source.indexOf("{shouldShowTargetControls && (");
    const controlsEnd = source.indexOf("{assessment && decision.selectedTargetTaskId", controlsStart);
    const controlsSource = source.slice(controlsStart, controlsEnd);
    const inputChangeStart = controlsSource.indexOf("onChange={(event) => {");
    const inputChangeEnd = controlsSource.indexOf("placeholder=", inputChangeStart);
    const inputChangeSource = controlsSource.slice(inputChangeStart, inputChangeEnd);

    expect(controlsStart).toBeGreaterThanOrEqual(0);
    expect(controlsEnd).toBeGreaterThan(controlsStart);
    expect(controlsSource.match(/<input/g)).toHaveLength(1);
    expect(controlsSource).not.toContain("<ResponsiveInput");
    expect(controlsSource).not.toContain("Название новой задачи");
    expect(source).toContain(
      "timeDoctorDecisionSearch[decision.id] ?? decision.newTaskName ?? decision.effectiveTaskName"
    );
    expect(source).toContain("setTimeDoctorDecisionSearch(prev => ({ ...prev, [decision.id]: nextValue }))");
    expect(inputChangeSource).toContain("newTaskName: nextValue");
    expect(inputChangeSource).not.toContain("selectedTargetTaskId");
    expect(inputChangeSource).not.toContain("selectedCatalogTaskTypeId");
    expect(inputChangeSource).not.toContain("createNewTaskConfirmed");
  });

  it("renders Time Doctor review cards with the dense A layout without removing controls", () => {
    const source = pageSource();
    const pickerSource = timeDoctorTargetCandidatePickerSource();
    const cardStart = source.indexOf('data-time-doctor-card-layout={hasDenseTargetLayout ? "dense-a" : "compact"}');
    const cardEnd = source.indexOf("{column === \"excluded\" && skipReason", cardStart);
    const reviewCardSource = source.slice(cardStart, cardEnd);

    expect(cardStart).toBeGreaterThanOrEqual(0);
    expect(cardEnd).toBeGreaterThan(cardStart);
    expect(reviewCardSource).toContain('grid-cols-[minmax(0,1fr)_auto]');
    expect(source).toContain('grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]');
    expect(source).toContain("<TimeDoctorTargetCandidatePicker");
    expect(pickerSource).toContain('role="combobox"');
    expect(pickerSource).toContain('aria-label="Склеить с задачей"');
    expect(source).toContain('aria-label="Завершить задачу"');
    expect(source).toContain("overflow-x-auto whitespace-nowrap");
    expect(source).toContain('title={reviewReason || undefined}');
    expect(source).toContain("assessment.newDateKeys.length > 0");
    expect(source).toContain("assessment.conflictDateKeys.length > 0");
  });

  it("fail-closes Time Doctor apply when a selected target passport is stale", () => {
    const source = pageSource();
    const finalizeStart = source.indexOf("const finalizeTimeDoctorImport = async");
    const importAttemptStart = source.indexOf("let importAttempt =", finalizeStart);
    const preflightSource = source.slice(finalizeStart, importAttemptStart);

    expect(finalizeStart).toBeGreaterThanOrEqual(0);
    expect(importAttemptStart).toBeGreaterThan(finalizeStart);
    expect(preflightSource).toContain("buildTimeDoctorTargetDriftMap");
    expect(preflightSource).toContain("decision.include && targetDrifts.has(decision.id)");
    expect(preflightSource).toContain("Задача была изменена или удалена");
    expect(source).toContain('data-testid={`time-doctor-target-drift-${decision.id}`}');
    expect(source).toContain("Обновить кандидатов");
    expect(source).toContain("refreshTimeDoctorTargetCandidates");
    expect(source).toContain("timeDoctorHasStaleTargets ||");
    expect(source.match(/\{timeDoctorTargetDriftRecoveryPanel\}/g)).toHaveLength(2);
    expect(source).toContain('data-testid="time-doctor-target-drift-recovery"');
    expect(source).toContain('setTimeDoctorImportStep("tasks")');
  });

  it("keeps a manually selected target passport visible after the row becomes matched", () => {
    const source = pageSource();

    expect(source).toContain("resolveTimeDoctorTargetSelectionUpdate");
    expect(source).toContain(
      "targetSelectionUpdate?.taskPassportsSnapshot ?? prev.taskPassportsSnapshot"
    );
    expect(source).toContain("const isPinnedTargetDecision = timeDoctorPinnedTargetDecisionIdSet.has(decision.id)");
    expect(source).toContain('const hasDenseTargetLayout = column === "review" || isPinnedTargetDecision');
    expect(source).toContain("setTimeDoctorPinnedTargetDecisionIdSet(previous => new Set(previous).add(decision.id))");
    expect(source).toContain('focusOnMount={column === "exact" && isPinnedTargetDecision}');
  });

  it("applies the selected Time Doctor employee as the only current assignee", () => {
    const source = pageSource();
    const finalizeStart = source.indexOf("const finalizeTimeDoctorImport = async");
    const finalizeEnd = source.indexOf("const confirmTimeDoctorTasks", finalizeStart);
    const finalizeSource = source.slice(finalizeStart, finalizeEnd);

    expect(finalizeStart).toBeGreaterThanOrEqual(0);
    expect(finalizeEnd).toBeGreaterThan(finalizeStart);
    expect(finalizeSource).toContain("const currentResourceIdByTaskId = new Map<string, string>()");
    expect(finalizeSource).toContain(
      "registerManualCurrentResource(decision.id, targetTask.id, resolvedResourceId)"
    );
    expect(finalizeSource).toContain("timeDoctorPinnedTargetDecisionIdSet.has(decisionId)");
    expect(finalizeSource).toContain("applyTimeDoctorCurrentAssigneePolicy({");
    expect(finalizeSource).toContain("assignmentsNext = currentAssigneeResult.assignments");
    expect(source).toContain("if (!isPlannedTaskAssignment(assignment)) return;");
    expect(source).toContain("if (existing && !isPlannedTaskAssignment(existing)) {");
  });

  it("keeps exact Time Doctor cards to two truncated left rows without a right-side title row", () => {
    const source = pageSource();
    const cardStart = source.indexOf('data-time-doctor-review-blocking={isBlockingReview ? "true" : "false"}');
    const cardEnd = source.indexOf('{column === "excluded" && skipReason', cardStart);
    const cardHeaderSource = source.slice(cardStart, cardEnd);

    expect(cardStart).toBeGreaterThanOrEqual(0);
    expect(cardEnd).toBeGreaterThan(cardStart);
    expect(cardHeaderSource).toContain(
      'data-testid={column === "exact" ? `time-doctor-exact-card-title-${decision.id}` : undefined}'
    );
    expect(cardHeaderSource).toContain('data-testid={`time-doctor-exact-card-names-${decision.id}`}');
    expect(cardHeaderSource).toContain('title={`${decision.sourceTaskName} → ${decision.effectiveTaskName}`}');
    expect(cardHeaderSource).toContain('{timeDoctorPreview?.timeTracker ? "Time Tracker" : "TD"}: {decision.sourceTaskName} → Импорт: {decision.effectiveTaskName}');
    expect(cardHeaderSource).toContain("truncate");
    expect(cardHeaderSource.match(/data-testid={`time-doctor-exact-card-names-/g)).toHaveLength(1);
  });

  it("keeps Time Doctor column mapping available after automatic resolution", () => {
    const source = pageSource();
    const modalIndex = source.indexOf('{timeDoctorImportStep === "tasks" && (');
    const mappingIndex = source.indexOf('title: `Сопоставление колонок ${timeDoctorPreview?.timeTracker ? "Time Tracker" : "Time Doctor"}`', modalIndex);
    const conditionalIndex = source.lastIndexOf("timeDoctorPreview.columnIssues.length > 0", mappingIndex);

    expect(mappingIndex).toBeGreaterThan(modalIndex);
    expect(conditionalIndex).toBeLessThan(modalIndex);
  });

  it("uses the shared daily replacement for drafts and history while keeping backdate confirmation", () => {
    const source = pageSource();
    const applyStart = source.indexOf("const applyRateDraft = (resourceId: string) => {");
    const applyEnd = source.indexOf("const applyLoadDraft", applyStart);
    const confirmStart = source.indexOf("const confirmCrewHistoryChange = () => {");
    const confirmEnd = source.indexOf("const describeResourceOperationError", confirmStart);

    expect(source.slice(applyStart, applyEnd)).toContain("upsertResourceRate(resourceId, rate, effectiveDate)");
    expect(source.slice(applyStart, applyEnd)).not.toContain("findResourceRateDayConflict({");
    expect(source.slice(confirmStart, confirmEnd)).toContain("upsertResourceRate(resourceId, next.hourlyRate, next.effectiveDate)");
    expect(source.slice(confirmStart, confirmEnd)).not.toContain("findResourceRateDayConflict({");
    expect(source.slice(confirmStart, confirmEnd)).toContain("setCrewHistoryConfirm(null)");

    const historyStart = source.indexOf("const updateResourceRateEntry =");
    const historyEnd = source.indexOf("const updateResourceLoadEntry", historyStart);
    expect(source.slice(historyStart, historyEnd)).toContain("upsertResourceRateForDay({");
    expect(source.slice(historyStart, historyEnd)).toContain("sourceEntryId: entryId");
    const updateRequest = source.slice(source.indexOf("const requestCrewEntryUpdate ="), source.indexOf("const requestCrewEntryDelete ="));
    expect(updateRequest).not.toContain("findResourceRateDayConflict");
    expect(updateRequest).toContain("if (isBackdated)");
    expect(updateRequest).toContain('setCrewHistoryConfirm({ kind, mode: "update"');
  });

  it("keeps Time Doctor decisions in source-row order while preserving match statuses", () => {
    const source = pageSource();

    expect(source).toContain("const timeDoctorDecisionTableRows = useMemo<TimeDoctorImportDecisionTableRow[]>");
    expect(source).toContain(".sort((left, right) => left.rowNumber - right.rowNumber)");
    expect(source).toContain('bucket === "exact-match"');
    expect(source).toContain('bucket === "matched-except-date"');
    expect(source).toContain('data-time-doctor-review-blocking={isBlockingReview ? "true" : "false"}');
    expect(source).toContain("renderDetails={(decision) => {");
    expect(source).toContain("assessment.conflictDateKeys.length > 0 ||");
  });

  it("shows a budget warning and repair action for facts outside budget rows", () => {
    const source = pageSource();
    const budgetTabIndex = source.indexOf('data-project-panel="budget"');
    const warningIndex = source.indexOf('data-testid="budget-unbudgeted-actual-warning"', budgetTabIndex);
    const repairActionIndex = source.indexOf('data-testid="budget-repair-parent-actuals"', warningIndex);

    expect(warningIndex).toBeGreaterThan(budgetTabIndex);
    expect(source.indexOf("Есть факты вне бюджета", warningIndex)).toBeGreaterThan(warningIndex);
    expect(repairActionIndex).toBeGreaterThan(warningIndex);
  });

  it("keeps payment import to project selection and compact employee summary steps", () => {
    const source = pageSource();
    const paymentModalIndex = source.indexOf("Импорт выплат CSV");
    const paymentModalEndIndex = source.indexOf('{activeTab === "dict" &&', paymentModalIndex);
    const paymentModalSource = source.slice(paymentModalIndex, paymentModalEndIndex);
    const employeeTableIndex = source.indexOf("ФИО сотрудника", paymentModalIndex);
    const repeatModeIndex = source.indexOf("Режим повторного импорта", paymentModalIndex);
    const resultPreviewIndex = source.indexOf("Что будет применено", paymentModalIndex);

    expect(paymentModalIndex).toBeGreaterThanOrEqual(0);
    expect(source).toContain('paymentImportStep === "projects" ? "1/2" : "2/2"');
    expect(source).not.toContain('paymentImportStep === "staff"');
    expect(paymentModalEndIndex).toBeGreaterThan(paymentModalIndex);
    expect(paymentModalSource).not.toContain("Подтвердить сотрудников");
    expect(paymentModalSource).toContain("ref={paymentApplyButtonRef}");
    expect(source.indexOf("Общее время", paymentModalIndex)).toBeGreaterThan(
      source.indexOf("Проектных групп выбрано", paymentModalIndex)
    );
    expect(source.indexOf("Общее время", paymentModalIndex)).toBeLessThan(
      source.indexOf("Сумма оплаты", paymentModalIndex)
    );
    expect(employeeTableIndex).toBeGreaterThan(paymentModalIndex);
    expect(source.indexOf("Должность", employeeTableIndex)).toBeGreaterThan(employeeTableIndex);
    expect(source.indexOf("Ставка в час", employeeTableIndex)).toBeGreaterThan(employeeTableIndex);
    expect(source.indexOf("Время", employeeTableIndex)).toBeGreaterThan(employeeTableIndex);
    expect(source.indexOf("Сумма в дол", employeeTableIndex)).toBeGreaterThan(employeeTableIndex);
    expect(repeatModeIndex).toBeGreaterThan(employeeTableIndex);
    expect(resultPreviewIndex).toBeGreaterThan(repeatModeIndex);
  });

  it("uses a date-range filter and multi-value filters in the budget detail table", () => {
    const source = pageSource();
    const columnsStart = source.indexOf("const budgetDetailColumns");
    const rowsStart = source.indexOf("const budgetDetailRows", columnsStart);
    const columnsBlock = source.slice(columnsStart, rowsStart);

    expect(columnsBlock).toContain('filterVariant: "dateRange"');
    expect(columnsBlock.match(/filterVariant: "multi"/g)?.length ?? 0).toBeGreaterThanOrEqual(8);
    expect(source).toContain('"budget-date-range-filter"');
    expect(source).toContain('"budget-multi-value-filter"');
  });

  it("shows explicit planned-load status states in the budget summary instead of silent approximate fallback", () => {
    const source = pageSource();
    const budgetTabIndex = source.indexOf('data-project-panel="budget"');
    const summaryIndex = source.indexOf('data-testid="budget-domain-summary"', budgetTabIndex);

    expect(summaryIndex).toBeGreaterThan(budgetTabIndex);
    expect(source.indexOf('data-testid="budget-planned-load-status-pending"', budgetTabIndex)).toBeGreaterThan(
      budgetTabIndex
    );
    expect(source.indexOf('data-testid="budget-planned-load-status-refreshing"', budgetTabIndex)).toBeGreaterThan(
      budgetTabIndex
    );
    expect(source.indexOf('data-testid="budget-planned-load-status-error"', budgetTabIndex)).toBeGreaterThan(
      budgetTabIndex
    );
    expect(source.indexOf("Канонический план на дату пересчитывается", budgetTabIndex)).toBeGreaterThan(
      budgetTabIndex
    );
    expect(source.indexOf("Показаны последние точные значения", budgetTabIndex)).toBeGreaterThan(budgetTabIndex);
    expect(source.indexOf("Точный план на дату недоступен", budgetTabIndex)).toBeGreaterThan(budgetTabIndex);
    expect(source).toContain("resolvePlannedResourceLoadPresentationState({");
    expect(source).not.toContain("return isOnOrBeforeCutoff(row.date) ? row.plannedHours : 0;");
    expect(source).not.toContain("return isOnOrBeforeCutoff(row.date) ? row.plannedCost : 0;");
  });

  it("keeps actual group accrual visible while exact group plan and delta are unavailable", () => {
    const source = pageSource();
    const groupSummaryIndex = source.indexOf("Свод по группам (план на дату / начислено)");

    expect(groupSummaryIndex).toBeGreaterThanOrEqual(0);
    expect(source.indexOf('План: {budgetHasExactPlannedLoad ? formatMoney(row.plan) : "—"}', groupSummaryIndex)).toBeGreaterThan(
      groupSummaryIndex
    );
    expect(source.indexOf("Начислено: {formatMoney(row.actual)}", groupSummaryIndex)).toBeGreaterThan(groupSummaryIndex);
    expect(source.indexOf('Δ {budgetHasExactPlannedLoad ? formatMoney(row.variance) : "—"}', groupSummaryIndex)).toBeGreaterThan(
      groupSummaryIndex
    );
  });

  it("publishes planned load through the shared manual project calculation gate", () => {
    const source = pageSource();
    const calculationSource = projectCalculationSource();

    expect(source).toContain("const runProjectCalculation = useCallback");
    expect(source).toContain("processProjectCalculationRequest(request)");
    expect(source).toContain("deserializeProjectCalculationResult(response, resources)");
    expect(source).toContain("autoRecalcRevisionRef.current === projectCalculationState.inputRevision");
    expect(source).not.toContain("autoRecalcRevisionRef.current === snapshotRevision");
    expect(calculationSource).toContain("calculatePlannedResourceAllocationFromSnapshot({");
    expect(calculationSource).toContain("return { schedule, plannedResourceLoad }");
    expect(source).not.toContain("shouldTabComputePlannedResourceLoad(activeTab)");
    expect(source).not.toContain('activeTab !== "gantt" && activeTab !== "timeline" && activeTab !== "analytics"');
  });

  it("keeps canonical Budget calculations without a passive restatement card", () => {
    const source = pageSource();

    expect(source).not.toContain('data-testid="budget-ssot-restatement"');
    expect(source).not.toContain("Canonical Budget v2 активен с");
    expect(source).toContain("buildCanonicalBudgetActualSummary({");
    expect(source).toContain("const paymentReconciliation = useMemo");
    expect(source).toContain("return buildCanonicalPaymentReconciliation({");
    expect(source).toContain('data-testid="budget-unbudgeted-actual-warning"');
  });

  it("keeps blocking Time Doctor task warnings in the footer beside the actions", () => {
    const source = pageSource();
    const tasksStepIndex = source.indexOf('{timeDoctorImportStep === "tasks" && (');
    const staffStepIndex = source.indexOf('{timeDoctorImportStep === "staff" && (', tasksStepIndex);
    const tasksStepSource = source.slice(tasksStepIndex, staffStepIndex);
    const effectSummaryIndex = tasksStepSource.indexOf("{timeDoctorEffectSummaryPanel}");
    const footerIndex = tasksStepSource.indexOf('data-testid="time-doctor-task-footer"');
    const footerWarningIndex = tasksStepSource.indexOf('data-testid="time-doctor-task-footer-warning"');
    const cancelIndex = tasksStepSource.indexOf("Отменить", footerIndex);
    const confirmIndex = tasksStepSource.indexOf("Подтвердить задачи", footerIndex);
    const collisionWarning = "Для включенных конфликтных задач выберите политику";
    const reviewWarning = "Для включенных задач на проверке выберите задачу для склейки";

    expect(tasksStepIndex).toBeGreaterThanOrEqual(0);
    expect(staffStepIndex).toBeGreaterThan(tasksStepIndex);
    expect(effectSummaryIndex).toBeGreaterThanOrEqual(0);
    expect(footerIndex).toBeGreaterThan(effectSummaryIndex);
    expect(footerWarningIndex).toBeGreaterThan(footerIndex);
    expect(cancelIndex).toBeGreaterThan(footerWarningIndex);
    expect(confirmIndex).toBeGreaterThan(cancelIndex);
    expect(tasksStepSource.indexOf(collisionWarning)).toBeGreaterThan(footerWarningIndex);
    expect(tasksStepSource.indexOf(reviewWarning)).toBeGreaterThan(footerWarningIndex);
    expect(tasksStepSource.slice(0, effectSummaryIndex)).not.toContain(collisionWarning);
    expect(tasksStepSource.slice(0, effectSummaryIndex)).not.toContain(reviewWarning);
    expect(tasksStepSource.match(new RegExp(collisionWarning, "g"))).toHaveLength(1);
    expect(tasksStepSource.match(new RegExp(reviewWarning, "g"))).toHaveLength(1);
  });

  it("stacks the Budget toolbar on narrow screens and restores one row at xl", () => {
    const source = pageSource();
    const toolbarIndex = source.indexOf('data-testid="budget-toolbar"');
    const headingIndex = source.indexOf(">Бюджет</h3>", toolbarIndex);
    const actionsIndex = source.indexOf('data-testid="budget-toolbar-actions"', toolbarIndex);
    const helperIndex = source.indexOf('data-testid="budget-toolbar-helper"', toolbarIndex);

    expect(toolbarIndex).toBeGreaterThanOrEqual(0);
    expect(source.slice(toolbarIndex - 160, toolbarIndex)).toContain("grid-cols-1");
    expect(source.slice(toolbarIndex - 160, toolbarIndex)).toContain("xl:grid-cols-[auto_auto_minmax(0,1fr)]");
    expect(headingIndex).toBeGreaterThan(toolbarIndex);
    expect(actionsIndex).toBeGreaterThan(headingIndex);
    expect(helperIndex).toBeGreaterThan(actionsIndex);
    expect(source.slice(helperIndex - 160, helperIndex)).toContain("w-full");
    expect(source.slice(helperIndex - 160, helperIndex)).toContain("xl:whitespace-nowrap");
  });

  it("provides a heading, explanation and contextual action in Budget empty states", () => {
    const source = pageSource();

    expect(source).toContain('data-testid="payment-reconciliation-empty-state"');
    expect(source).toContain("Сверять пока нечего");
    expect(source).toContain("Импортировать Time Doctor");
    expect(source).toContain('data-testid="budget-assignments-empty-state"');
    expect(source).toContain("Нет назначений для расчёта бюджета");
    expect(source).toContain("Перейти в Гант");
  });

  it("portals every saved-state overlay above Gantt stacking contexts", () => {
    const source = savedStatesDialogControllerSource();

    expect(source).toContain('import { createPortal } from "react-dom";');
    expect(source.match(/createPortal\(/g)).toHaveLength(4);
    expect(source.match(/document\.body/g)).toHaveLength(4);
  });

  it("uses the approved labels for the selected project actions", () => {
    const source = pageSource();
    const savedStatesSource = savedStatesDialogControllerSource();

    expect(source).toContain("Connect TD API");
    expect(source).toContain("<SavedStatesDialogController");
    expect(savedStatesSource).toContain("<span>Сохранить</span>");
    expect(savedStatesSource).toContain("<span>Загрузить</span>");
    expect(source).toContain("Сценарии");
    expect(source).not.toContain("Connect Time Doctor");
    expect(savedStatesSource).not.toContain("<span>Save</span>");
    expect(savedStatesSource).not.toContain("<span>Load</span>");
  });
});
