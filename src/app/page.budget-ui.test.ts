import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const pageSource = () => readFileSync(path.resolve(process.cwd(), "src/app/page.tsx"), "utf8");

describe("Budget tab UI contracts", () => {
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
    const analyticsTabIndex = source.indexOf('{activeTab === "analytics" && (', planningTabIndex);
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
    const timeDoctorImportIndex = source.indexOf("Импорт Time Doctor", budgetTabIndex);

    expect(paymentImportIndex).toBeGreaterThan(budgetTabIndex);
    expect(timeDoctorImportIndex).toBeGreaterThan(paymentImportIndex);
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

    expect(source).toContain("const runProjectCalculation = useCallback");
    expect(source).toContain("calculatePlannedResourceAllocationFromSnapshot(");
    expect(source).toContain("plannedResourceLoad,");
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
});
