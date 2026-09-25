import type { ProjectSnapshot, Task } from "@/lib/types";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { calculatePeriodPlanScenarioSchedule } from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";
import type { PlanningOptimizationCard } from "@/lib/planning-optimization/cardPresentation";
import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const trustworthyReviewRoute = "/gant/design-review/trustworthy-period-replanning/";
export const trustworthyReviewStorageKey = "ganttbb:review:trustworthy-period:20260903:v1";
export const trustworthyPlan = "plans/2026-09-03-1200-trustworthy-period-replanning.md";
export type TrustworthyReviewSelection = { enabled: boolean; option: "ready-result"; comment: string };
export const normalizeTrustworthySelection = (value: unknown): TrustworthyReviewSelection => {
  const input = value && typeof value === "object" ? value as Partial<TrustworthyReviewSelection> : {};
  return { enabled: input.enabled === true, option: "ready-result", comment: typeof input.comment === "string" ? input.comment : "" };
};

// Synthetic review data. The production calculation supplies every displayed result.
export const buildTrustworthyReviewExample = () => {
  const task = (id: string, order: number, work: number, resource: string, parentId: string | null, isParent = false): Task => ({
    id, name: isParent ? `Этап ${order}` : id === "prepare" ? "Подготовить материалы" : id === "check" ? "Проверить материалы" : "Согласовать результат",
    startDate: parseProjectDateKey("2026-09-07"), duration: 1, work, dependencies: [], status: "todo", progress: 0,
    groupId: "review", parentId, isParent, isCollapsed: false, level: parentId ? 1 : 0, order,
    assignedResources: isParent ? [] : [resource],
  });
  const tasks = [task("phase-a", 1, 0, "", null, true), task("prepare", 2, 4, "editor", "phase-a"),
    task("phase-b", 3, 0, "", null, true), task("check", 4, 4, "editor", "phase-b"), task("approve", 5, 8, "owner", "phase-b")];
  const source: ProjectSnapshot = { tasksData: tasks, groups: [], roles: [], taskTypes: [], workNorms: [], epicTemplates: [],
    resources: ["editor", "owner"].map(id => ({ id, firstName: id === "editor" ? "Редактор" : "Руководитель", lastName: "", roleId: null,
      color: "#333", maxUnits: 40, hourlyRate: 10, isActive: true })),
    assignments: tasks.filter(task => !task.isParent).map(task => ({ taskId: task.id, resourceId: task.assignedResources![0], units: 100, actualHours: 0 })),
    resourceRates: [], resourceLoads: [], resourcePayments: [], resourceCalendars: [], serviceExpenses: [], reportingPeriods: [],
    weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [],
    projectName: "Пример для проверки интерфейса", projectStartDate: parseProjectDateKey("2026-09-07"),
    planningPolicy: { activeBlockLimitPerResource: 3, source: "project_default", sourceScenarioId: null, deadlineBufferMode: "none", deadlineBufferValue: 0 } };
  const request: PeriodPlanningRequest = { kind: "custom", range: { kind: "custom", id: "review", label: "7–11 сентября",
    startDate: "2026-09-07", endDate: "2026-09-11" }, freezeMode: "status", freezeBoundary: "2026-09-07", activeBlockLimitPerResource: 3,
    budgetRows: [], availabilityDrafts: [{ id: "review-leave", resourceId: "editor", startDate: "2026-09-07", endDate: "2026-09-07", type: "vacation", description: "Отпуск редактора 7 сентября" }] };
  let result = calculatePeriodPlanScenarioSchedule({ snapshot: source, request });
  for (let block = 0; block < 64 && result.optimizationReceipt?.executionState === "paused_progress"; block += 1) {
    result = calculatePeriodPlanScenarioSchedule({ snapshot: source, request, checkpoint: result.optimizationReceipt.checkpoint });
  }
  const receipt = result.optimizationReceipt!;
  const cache = receipt.periodExplanations!;
  const explanations = Object.entries(cache.candidates).map(([candidateId, key]) => ({ candidateId, explanation: cache.explanations[key] }));
  const published = receipt.comparisonBaselines!.publishedBaseline.financials;
  const baseCost = published.planned?.totalCost ?? null;
  const baseline: PlanningOptimizationCard = { id: "baseline", sourceCandidateIds: ["baseline"], roles: ["current"], label: "Текущий план",
    summary: "Будущая часть проекта без нового пересчёта. Используется как основа для всех сравнений.",
    finishDate: published.deadline, finishDeltaDays: 0, status: "baseline",
    money: { projectPlannedCost: baseCost, projectPlannedCostDelta: 0, remainingScopeCost: null, periodBudgetLimit: null },
    details: { durationDays: 1, hardErrorCount: 0, wipValues: [], changeCount: 0 }, risk: [], contribution: [] };
  const cards: PlanningOptimizationCard[] = [baseline, ...receipt.checkpoint.evaluations.filter(item => item.candidateId !== "baseline").map((evaluation): PlanningOptimizationCard => ({
    id: evaluation.candidateId, sourceCandidateIds: [evaluation.candidateId], roles: evaluation.candidateId === "baseline" ? ["current"] : [],
    label: evaluation.candidateId === "baseline" ? "Текущий план" : `План с WIP ${evaluation.result.activeBlockLimitPerResource}`,
    summary: "Пересчитываются три существующие работы. Исходный пример содержит 16 часов.",
    finishDate: evaluation.metrics.finishDate, finishDeltaDays: evaluation.candidateId === "baseline" ? 0
      : explanations.find(item => item.candidateId === evaluation.candidateId)?.explanation.reconciliation.total.calendarDays ?? null,
    money: { projectPlannedCost: evaluation.metrics.projectPlannedCost ?? null, projectPlannedCostDelta: baseCost == null || evaluation.metrics.projectPlannedCost == null
      ? null : Math.round((evaluation.metrics.projectPlannedCost - baseCost) * 100) / 100,
      remainingScopeCost: evaluation.metrics.totalBudget ?? null, periodBudgetLimit: null },
    status: evaluation.candidateId === "baseline" ? "baseline" : !evaluation.valid ? "invalid" : receipt.executionState === "complete" ? "ready" : "partial",
    details: { durationDays: evaluation.metrics.durationDays, hardErrorCount: evaluation.result.unfixableErrors.length,
      wipValues: [evaluation.result.activeBlockLimitPerResource ?? 3], changeCount: null }, risk: evaluation.risk, contribution: evaluation.contribution,
  }))];
  return { source, request, result, receipt, cache, explanations, cards };
};

export const buildTrustworthyReviewPrompt = (value: TrustworthyReviewSelection) => {
  const selection = normalizeTrustworthySelection(value);
  if (!selection.enabled) return "Пока не выбрано решение. Отметьте «Взять в работу».";
  return buildDesignReviewImplementationPrompt({ reviewRoute: trustworthyReviewRoute,
    worktreeContext: "/Users/constantine.ivshin/.codex/worktrees/20260821-111528-63a7/gantt-bb-avtoplan",
    goal: "Руководитель выбирает готовый проверенный вариант и сразу видит его срок, полную стоимость, причины и изменения существующих работ.",
    decisions: [{ title: "Итог расчёта, выбор и готовые подробности", optionTitle: "Один итог и сохранённые причины в подробностях карточки",
      summary: "Сохрани этапы и карточки текущего экрана. Покажи один верхний итог: число допустимых вариантов, наличие улучшения и смысл результата. У исходного плана укажи соответствие новым условиям. Раздели готовность каждой карточки и завершение поиска: готовую карточку можно выбрать при продолжающемся поиске, незавершённую применять нельзя. Выбор не перезапускает поиск; сворачивание оставляет лучшие и выбранный вариант без дублей, сохраняя применяемую политику. В существующих подробностях покажи разделы «Срок», «Стоимость», «Почему изменился результат», «Изменения работ» и «Что проверено» по сохранённому объяснению. Отдельно покажи итог последовательной цепочки и сравнения с/без одного условия, которые не суммируются. Нулевой эффект показывай числом. Коррекцию старого учёта выдели отдельно от изменения стоимости расписания. Полная стоимость = записанный факт + прогноз остатка; неизвестные суммы не равны нулю. Подробности включают все изменения работ и полный список проверок; технические hashes не входят в основной пользовательский текст. Применение получает точный выбранный результат, затем читает подтверждённый сервером снимок; собственное применение не вызывает ложного устаревания.",
      source: `${trustworthyPlan}, T6, AC-04,07–16,19–20; текущий PlanningOptimizationWorkspace и PeriodPlanningPreviewDialog. Числа макета рассчитаны настоящим calculatePeriodPlanScenarioSchedule на трёх обезличенных работах, 16 ч, двух ресурсах по $10/ч и отпуске редактора 07.09.2026.`, ownerComment: selection.comment }],
    selectedScopeBoundary: "- Это точное решение интерфейса для уже утверждённого полного плана. Сохрани весь оставшийся scope и DoD solve-loop; выбранный срез не означает завершение T0–T8. Кнопка возврата согласуется в отдельном review /gant/design-review/period-plan-rollback/.",
    additionalBoundary: "Продуктовый план уже утверждён прямой командой владельца. Не спрашивай повторного технического согласования. Макет изолирован от рабочих данных, его числа не зашивать в продукт. QA: реальный браузер desktop/390px, выбор и сворачивание, быстрые клики без solver, сохранение выбора после reload, корректный apply/read-back, отсутствие runtime-ошибок. Продолжить до READY_FOR_PUBLICATION без публикации, merge, deploy, activation, restart, cleanup worktree или изменения реальных пользовательских данных.",
  });
};
