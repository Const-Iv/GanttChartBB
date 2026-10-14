import { buildPeriodBudgetDiagnostics } from "./periodBudget";
import { describeWorkIssue } from "./workDiagnostics";
import { createPeriodPlanCertificate } from "./certificate";
import { createPeriodCandidateEvidence } from "./candidateEvidence";
import { applyPeriodPlanScheduleToSnapshot } from "@/lib/period-planning/applyPeriodPlan";
import { calculatePeriodPlanScenarioSchedule, type PeriodPlanningScenarioScheduleResult } from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import { readPeriodPlanningCausalAnalysis } from "./readCandidateExplanation";
import { getPeriodPlanningTaskEndDateKey } from "@/lib/period-planning/freezePolicy";
import {
  buildProjectPlanCostComparison,
  getProjectPlanDeadline,
  roundProjectPlanMoney,
  type ProjectPlanCostComparison,
} from "@/lib/period-planning/projectPlanComparison";
import type {
  PeriodPlanningDeadlineDriver,
  PeriodPlanningDeadlineExplanation,
  PeriodPlanningBudgetDiagnostic,
  PeriodPlanningCalculationMode,
  PeriodPlanningDecisionReview,
  PeriodPlanningPreviewManifest,
  PeriodPlanningPreview,
  PeriodPlanningRequest,
  PeriodPlanningTaskChange,
} from "@/lib/period-planning/types";
import type { ProjectSnapshot, ScenarioCalculatedSchedule, Task } from "@/lib/types";
import type { PlanningOptimizationCheckpoint, PlanningScheduleContinuation } from "@/lib/planning-optimization/types";
import {
  getProjectCalendarDayDiff,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";

const hashString = (value: string): string => {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash).toString(36);
};

export const buildPeriodPlanningPreviewHash = (request: PeriodPlanningRequest, schedule: ScenarioCalculatedSchedule) =>
  hashString(JSON.stringify({ request, inputHash: schedule.inputHash, slots: schedule.slots }));

const parseDateKey = parseProjectDateKey;

const getDateDeltaDays = (fromDateKey: string, toDateKey: string): number =>
  getProjectCalendarDayDiff(parseDateKey(fromDateKey), parseDateKey(toDateKey));

const formatBudgetAmount = (value: number | null): string =>
  value === null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);

const formatWorkHours = (value: number): string =>
  `${new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  }).format(Number.isFinite(value) ? Math.max(0, value) : 0)} ч`;

const getResourceDisplayName = (snapshot: ProjectSnapshot, resourceId: string | null | undefined): string | null => {
  if (!resourceId) return null;
  const resource = snapshot.resources.find((item) => item.id === resourceId);
  if (!resource) return resourceId;
  const fullName = `${resource.firstName} ${resource.lastName}`.trim();
  return resource.nickname || fullName || resourceId;
};

const getTaskResourceName = ({
  snapshot,
  task,
  slotResourceId,
}: {
  snapshot: ProjectSnapshot;
  task: Task | undefined;
  slotResourceId: string | null | undefined;
}): string | null => {
  const assignedResourceId = task?.assignedResources?.find((resourceId) =>
    snapshot.resources.some((resource) => resource.id === resourceId)
  );
  const assignmentResourceId = task
    ? snapshot.assignments.find((assignment) => assignment.taskId === task.id)?.resourceId
    : null;
  return getResourceDisplayName(snapshot, slotResourceId ?? assignedResourceId ?? assignmentResourceId);
};

export const roundPeriodPlanningMoney = roundProjectPlanMoney;

export const hasPeriodPlanningMoneyDeficit = (remainingBudget: number | null): boolean =>
  remainingBudget === null || !Number.isFinite(remainingBudget) || roundPeriodPlanningMoney(remainingBudget) < 0;

const createBudgetDeficitBlocker = (diagnostic: PeriodPlanningBudgetDiagnostic): string => {
  if (
    !Number.isFinite(diagnostic.budgetLimit) ||
    !Number.isFinite(diagnostic.totalCost) ||
    diagnostic.remainingBudget === null || !Number.isFinite(diagnostic.remainingBudget)
  ) {
    return `Бюджет ${diagnostic.label} не удалось корректно рассчитать. Это жесткое ограничение и блокирует применение.`;
  }
  const deficit = Math.abs(diagnostic.remainingBudget);
  return [
    `Бюджет ${diagnostic.label} превышен на ${formatBudgetAmount(deficit)}:`,
    `лимит ${formatBudgetAmount(diagnostic.budgetLimit)},`,
    `прогноз ${formatBudgetAmount(diagnostic.totalCost)}`,
    `(команда ${formatBudgetAmount(diagnostic.laborCost)}, сервисы ${formatBudgetAmount(diagnostic.serviceCost)}).`,
    "Это жесткое ограничение и блокирует применение.",
  ].join(" ");
};

const getDeadlineDecisionDetail = (explanation: PeriodPlanningDeadlineExplanation): string => {
  const moveSummary = `${explanation.movedEarlierCount} раньше, ${explanation.movedLaterCount} позже, ${explanation.unchangedCount} без изменения`;
  if (explanation.status === "shortened") {
    return `Дедлайн стал раньше на ${explanation.savedCalendarDays} календ. дн.; пересчитано ${explanation.recalculatedTaskCount} задач (${moveSummary}).`;
  }
  if (explanation.status === "extended") {
    return `Дедлайн стал позже на ${explanation.delayedCalendarDays} календ. дн.; пересчитано ${explanation.recalculatedTaskCount} задач (${moveSummary}).`;
  }
  if (explanation.status === "unchanged") {
    return `Дедлайн не изменился; пересчитано ${explanation.recalculatedTaskCount} задач (${moveSummary}).`;
  }
  return "Недостаточно данных, чтобы сравнить старый дедлайн с новым прогнозом.";
};

const formatPeriodCount = (count: number): string => {
  const absCount = Math.abs(count);
  const lastTwoDigits = absCount % 100;
  const lastDigit = absCount % 10;
  if (lastTwoDigits >= 11 && lastTwoDigits <= 14) return `${count} периодов`;
  if (lastDigit === 1) return `${count} период`;
  if (lastDigit >= 2 && lastDigit <= 4) return `${count} периода`;
  return `${count} периодов`;
};

const getBudgetDeficitDecisionDetail = (diagnostic: PeriodPlanningBudgetDiagnostic): string => {
  if (
    !Number.isFinite(diagnostic.budgetLimit) ||
    !Number.isFinite(diagnostic.totalCost) ||
    diagnostic.remainingBudget === null || !Number.isFinite(diagnostic.remainingBudget)
  ) {
    return `${diagnostic.label}: прогноз бюджета содержит некорректное числовое значение.`;
  }
  return `${diagnostic.label}: бюджет был ${formatBudgetAmount(diagnostic.budgetLimit)}, теперь будет ${formatBudgetAmount(diagnostic.totalCost)}, превышение ${formatBudgetAmount(Math.abs(diagnostic.remainingBudget))}.`;
};

const getScheduleUnplannedHours = (schedule: ScenarioCalculatedSchedule): number =>
  schedule.slots.reduce((sum, slot) => {
    const plannedHours = Object.values(slot.hoursPerDay ?? {}).reduce(
      (slotSum, hours) => slotSum + (Number.isFinite(hours) ? Math.max(0, hours) : 0),
      0
    );
    return sum + Math.max(0, slot.totalHours - plannedHours);
  }, 0);

const createUnplannedWorkBlocker = (schedule: ScenarioCalculatedSchedule): string | null => {
  const unplannedHours = getScheduleUnplannedHours(schedule);
  if (unplannedHours <= 0.001) return null;
  return [
    `Не все часы удалось разложить: ${formatWorkHours(unplannedHours)} остались вне календаря.`,
    "Чаще всего это значит, что бюджет, доступность сотрудников или WIP-лимит сделали план недостижимым.",
    "Увеличьте ограничение или расширьте доступную мощность и постройте preview заново.",
  ].join(" ");
};

const getProjectBudgetDecisionDetail = (summary: ProjectPlanCostComparison | null): string => {
  if (!summary) return "Проект: общий прогноз бюджета недоступен для этого preview.";
  const deltaPrefix = summary.deltaTotalCost > 0 ? "+" : "";
  return `Проект: было ${formatBudgetAmount(summary.previousTotalCost)}, станет ${formatBudgetAmount(summary.nextTotalCost)}, изменение ${deltaPrefix}${formatBudgetAmount(summary.deltaTotalCost)}.`;
};

const getBudgetDecisionDetail = (
  budgetDiagnostics: PeriodPlanningBudgetDiagnostic[],
  projectBudgetSummary: ProjectPlanCostComparison | null,
  totalBudgetDeficit: number
): string => {
  const projectDetail = getProjectBudgetDecisionDetail(projectBudgetSummary);
  if (budgetDiagnostics.length === 0) return `Бюджетные ограничения не заданы для выбранного периода. ${projectDetail}`;
  const deficits = budgetDiagnostics.filter((diagnostic) => hasPeriodPlanningMoneyDeficit(diagnostic.remainingBudget));
  if (deficits.length === 0 && totalBudgetDeficit > 0) {
    return `Общий бюджет выбранного периода превышен на ${formatBudgetAmount(totalBudgetDeficit)}. ${projectDetail}`;
  }
  if (deficits.length === 0) return `Прогноз укладывается в заданные бюджетные лимиты. ${projectDetail}`;
  const largestDeficit = [...deficits].sort((left, right) => (left.remainingBudget ?? -Infinity) - (right.remainingBudget ?? -Infinity))[0];
  const prefix = deficits.length === 1
    ? "1 период с превышением."
    : `${formatPeriodCount(deficits.length)} с превышением; максимальное превышение ниже.`;
  return `${prefix} ${getBudgetDeficitDecisionDetail(largestDeficit)} ${projectDetail}`;
};

export const buildDecisionReview = ({
  deadlineExplanation,
  budgetDiagnostics,
  projectBudgetSummary,
  taskChanges,
  calculationMode,
  totalBudgetDeficit = 0,
}: {
  deadlineExplanation: PeriodPlanningDeadlineExplanation;
  budgetDiagnostics: PeriodPlanningBudgetDiagnostic[];
  projectBudgetSummary: ProjectPlanCostComparison | null;
  taskChanges: PeriodPlanningTaskChange[];
  calculationMode: PeriodPlanningCalculationMode;
  totalBudgetDeficit?: number;
}): PeriodPlanningDecisionReview => {
  const hasBudgetDeficit = totalBudgetDeficit > 0 || budgetDiagnostics.some(
    (diagnostic) => hasPeriodPlanningMoneyDeficit(diagnostic.remainingBudget)
  );
  const isLargeSlice = calculationMode === "large_slice";
  const scopeDetail = isLargeSlice
    ? `Пересчитано ${taskChanges.length} задач. Дедлайн, бюджет и apply рассчитаны по всему срезу; таблица ниже показывает первые 20 строк только как пример для аудита.`
    : `Пересчитано ${taskChanges.length} задач. Дедлайн, бюджет и apply рассчитаны по тому же preview-запросу.`;
  return {
    agreementText:
      "Этот preview ничего не меняет в проекте до нажатия «Применить». Apply только сохраняет показанный preview: скрытой второй оптимизации не будет. Если данные проекта или параметры изменятся, preview сбросится, и его нужно построить заново.",
    items: [
      {
        id: "deadline",
        label: "Дедлайн",
        status: deadlineExplanation.status === "extended" ? "warning" : deadlineExplanation.status === "unknown" ? "info" : "ok",
        detail: getDeadlineDecisionDetail(deadlineExplanation),
      },
      {
        id: "budget",
        label: "Бюджет",
        status: hasBudgetDeficit ? "blocked" : "ok",
        detail: getBudgetDecisionDetail(budgetDiagnostics, projectBudgetSummary, totalBudgetDeficit),
      },
      {
        id: "scope",
        label: "Объем изменений",
        status: isLargeSlice ? "warning" : "ok",
        detail: scopeDetail,
      },
    ],
  };
};

const getTaskStatusLabel = (status: PeriodPlanningTaskChange["taskStatus"]): string => {
  if (status === "done") return "завершена";
  if (status === "in-progress") return "в работе";
  return "не начата";
};

const buildDeadlineDriverExplanation = (change: PeriodPlanningTaskChange): string => {
  const scopeExplanation =
    change.scope === "full"
      ? `Задача была полностью свободна для пересчета: статус «${getTaskStatusLabel(change.taskStatus)}», фиксированного куска до границы нет. Старые даты используются только как база сравнения, а не как ограничение.`
      : change.scope === "remainder"
        ? "У задачи был зафиксирован прошлый кусок, а в preview пересчитан только остаток. Старые даты используются как база сравнения для изменившейся части."
        : "Задача считалась зафиксированной; если она попала в список изменений, проверьте статус, факт и границу фиксации.";
  const dependencyExplanation =
    change.dependencyCount === 0
      ? "Зависимостей нет, поэтому старый слот не удерживал ее на прежней дате."
      : `Учтено зависимостей: ${change.dependencyCount}; они ограничивали самое раннее место в новом плане.`;
  const resourceExplanation = change.resourceName
    ? `Исполнитель: ${change.resourceName}; объем к размещению: ${formatWorkHours(change.workHours)}.`
    : `Исполнитель не назначен; объем к размещению: ${formatWorkHours(change.workHours)}.`;
  const placementExplanation = change.resourceName
    ? "Новый расчет поставил задачу на ближайшую доступную емкость этого исполнителя."
    : "Новый расчет поставил задачу на ближайшее доступное место.";
  return [scopeExplanation, dependencyExplanation, resourceExplanation, placementExplanation].join(" ");
};

const createDeadlineDriver = (change: PeriodPlanningTaskChange): PeriodPlanningDeadlineDriver => {
  const deltaCalendarDays =
    change.previousEndDate && change.nextEndDate
      ? getDateDeltaDays(change.previousEndDate, change.nextEndDate)
      : 0;
  return {
    taskId: change.taskId,
    taskName: change.taskName,
    previousEndDate: change.previousEndDate,
    nextEndDate: change.nextEndDate,
    savedCalendarDays: Math.max(0, -deltaCalendarDays),
    delayedCalendarDays: Math.max(0, deltaCalendarDays),
    scope: change.scope,
    taskStatus: change.taskStatus,
    workHours: change.workHours,
    dependencyCount: change.dependencyCount,
    resourceName: change.resourceName,
    explanation: buildDeadlineDriverExplanation(change),
    reason: change.reason,
  };
};

export const buildDeadlineExplanation = ({
  oldDeadline,
  newDeadline,
  taskChanges,
}: {
  oldDeadline: string | null;
  newDeadline: string | null;
  taskChanges: PeriodPlanningTaskChange[];
}): PeriodPlanningDeadlineExplanation => {
  const deltaCalendarDays = oldDeadline && newDeadline ? getDateDeltaDays(oldDeadline, newDeadline) : null;
  const status =
    deltaCalendarDays === null
      ? "unknown"
      : deltaCalendarDays < 0
        ? "shortened"
        : deltaCalendarDays > 0
          ? "extended"
          : "unchanged";
  const drivers = taskChanges.map(createDeadlineDriver);
  const topEarlierTasks = drivers
    .filter((driver) => driver.savedCalendarDays > 0)
    .sort((left, right) => {
      if (right.savedCalendarDays !== left.savedCalendarDays) return right.savedCalendarDays - left.savedCalendarDays;
      return left.taskName.localeCompare(right.taskName, "ru");
    })
    .slice(0, 5);
  const topDelayedTasks = drivers
    .filter((driver) => driver.delayedCalendarDays > 0)
    .sort((left, right) => {
      if (right.delayedCalendarDays !== left.delayedCalendarDays) return right.delayedCalendarDays - left.delayedCalendarDays;
      return left.taskName.localeCompare(right.taskName, "ru");
    })
    .slice(0, 5);
  const movedEarlierCount = drivers.filter((driver) => driver.savedCalendarDays > 0).length;
  const movedLaterCount = drivers.filter((driver) => driver.delayedCalendarDays > 0).length;

  return {
    status,
    oldDeadline,
    newDeadline,
    deltaCalendarDays,
    savedCalendarDays: Math.max(0, -(deltaCalendarDays ?? 0)),
    delayedCalendarDays: Math.max(0, deltaCalendarDays ?? 0),
    recalculatedTaskCount: taskChanges.length,
    movedEarlierCount,
    movedLaterCount,
    unchangedCount: Math.max(0, taskChanges.length - movedEarlierCount - movedLaterCount),
    topEarlierTasks,
    topDelayedTasks,
    deadlineHolderTasks: newDeadline
      ? drivers
          .filter((driver) => driver.nextEndDate === newDeadline)
          .sort((left, right) => left.taskName.localeCompare(right.taskName, "ru"))
          .slice(0, 5)
      : [],
  };
};

export const calculatePeriodPlanPreview = ({
  snapshot,
  request,
  projectId,
  projectRevision,
  checkpoint,
  selectedCandidateId,
  inspectCheckpointOnly,
}: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
  projectId?: string;
  projectRevision?: number;
  checkpoint?: PlanningOptimizationCheckpoint<import("@/lib/period-planning/types").PeriodPlanningScheduleEvaluationResult, PlanningScheduleContinuation> | null;
  selectedCandidateId?: string | null;
  inspectCheckpointOnly?: boolean;
}): PeriodPlanningPreview => {
  const calculation = calculatePeriodPlanScenarioSchedule({
    snapshot,
    request,
    projectId,
    projectRevision,
    checkpoint,
    selectedCandidateId,
    inspectCheckpointOnly,
  });
  return buildPeriodPlanPreview({ snapshot, request, projectRevision, calculation });
};

// Also used before application of an already checked selection. This path does
// not enumerate candidates or run explanation controls.
export const buildPeriodPlanPreview = ({ snapshot, request, projectRevision, calculation }: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
  projectRevision?: number;
  calculation: PeriodPlanningScenarioScheduleResult;
}): PeriodPlanningPreview => {
  const {
    slice,
    result,
    calculationMode,
    activeBlockLimitPerResource,
    optimizationReceipt,
    selectedCandidateId: optimizationCandidateId,
  } = calculation;
  const dataIssues = [...slice.workLedger.issues, ...(calculation.dataIssues ?? []),
    ...(result?.validation?.warnings ?? []).filter(issue => issue.code === "historical_start_dependency_violation"),
    ...(result?.financials?.issues ?? []).map(issue => ({ ...issue, severity: "warning" as const }))];
  const externalLineIds = new Set(snapshot.tasksData.filter(task => task.constraintMetadata?.kind === "external")
    .map(task => `period-task-${task.id}`));
  const constraintNotices = [...new Set(optimizationReceipt?.checkpoint.evaluations
      .flatMap(evaluation => evaluation.result.unfixableErrors)
      .filter(error => error.type === "constraint_violation" && error.details.expectedDate && externalLineIds.has(error.lineId))
      .map(error => error.message) ?? [])];
  const emptyPreview = (reason: string): PeriodPlanningPreview => {
    const oldDeadline = getProjectPlanDeadline(snapshot);
    const deadlineExplanation = buildDeadlineExplanation({
      oldDeadline,
      newDeadline: null,
      taskChanges: [],
    });
    return {
      dataIssues,
      otherWarnings: dataIssues.some(issue => issue.severity !== "warning") ? [] : constraintNotices.length ? constraintNotices : [reason],
      previewHash: hashString(JSON.stringify({ request, reason })),
      oldDeadline,
      newDeadline: null,
      calculationMode,
      calculationLineCount: slice.lines.length,
      calculationIterationCount: null,
      deadlineExplanation,
      decisionReview: buildDecisionReview({
        deadlineExplanation,
        budgetDiagnostics: [],
        projectBudgetSummary: null,
        taskChanges: [],
        calculationMode,
      }),
      projectCostComparison: null,
      budgetDiagnostics: [],
      bottleneck: null,
      recommendations: [],
      warnings: calculation.blockedReason ? [reason] : [],
      taskChanges: [],
      application: null,
      applyAllowed: false,
      applyBlockedReason: reason,
      blockingErrors: [],
      optimizationReceipt,
      optimizationCandidateId,
    };
  };

  if (calculation.blockedReason) return emptyPreview(calculation.blockedReason);

  if (slice.lines.length === 0) {
    return emptyPreview("Нет будущих задач для пересчета в выбранном периоде.");
  }

  if (!result) {
    return emptyPreview(calculation.blockedReason ?? "Scenario engine не вернул расписание для выбранного среза.");
  }

  const dryRun = applyPeriodPlanScheduleToSnapshot({
    snapshot,
    slice,
    schedule: result.schedule,
    freezeBoundary: request.freezeBoundary,
    activeBlockLimitPerResource,
  });
  const unfixableErrors = result.unfixableErrors.length > 0
    ? result.unfixableErrors
    : result.schedule.unfixableErrors ?? [];
  const applyBlockedReason = unfixableErrors.length > 0
    ? `Нельзя применить: ${unfixableErrors[0]?.message ?? "расчет содержит неисправимые ошибки"}.`
    : dryRun.ok
      ? null
      : `Нельзя применить: ${dryRun.reason}`;
  const budgetDiagnostics = buildPeriodBudgetDiagnostics({ source: snapshot, snapshot: dryRun.ok ? dryRun.snapshot : snapshot, request });
  const budgetWarnings = budgetDiagnostics
    .filter((diagnostic) => hasPeriodPlanningMoneyDeficit(diagnostic.remainingBudget))
    .map(createBudgetDeficitBlocker);
  // Overlapping limits apply independently; their costs must never be summed.
  const budgetBlockedReason = budgetWarnings[0] ?? null;
  const unplannedWorkBlockedReason = createUnplannedWorkBlocker(result.schedule);
  const calculationWarnings =
    calculationMode === "large_slice"
      ? [`Большой срез: ${slice.lines.length} задач. Сводки и apply рассчитаны по всему срезу; таблица изменений ниже показывает первые 20 строк для аудита.`]
      : [];
  const taskChanges = slice.taskMap.map((item) => {
    const task = snapshot.tasksData.find((candidate) => candidate.id === item.taskId);
    const slot = result.schedule.slots.find((candidate) => candidate.lineId === item.lineId);
    return {
      taskId: item.taskId,
      taskName: task?.name ?? item.taskId,
      previousStartDate: task ? task.startDate.toISOString().slice(0, 10) : null,
      previousEndDate: task ? getPeriodPlanningTaskEndDateKey(task) : null,
      nextStartDate: slot?.startDate ?? null,
      nextEndDate: slot?.endDate ?? null,
      scope: item.scope,
      taskStatus: task?.status ?? "todo",
      workHours: item.remainingHours,
      dependencyCount: task?.dependencies?.length ?? 0,
      resourceName: getTaskResourceName({
        snapshot,
        task,
        slotResourceId: slot?.resourceId,
      }),
      reason: item.scope === "remainder" ? "Пересчитан остаток" : "Пересчитана задача целиком",
    };
  });
  const oldDeadline = getProjectPlanDeadline(snapshot);
  const newDeadline = dryRun.ok
    ? getProjectPlanDeadline(dryRun.snapshot) ?? result.schedule.forecastFinish
    : result.schedule.forecastFinish;
  const deadlineExplanation = buildDeadlineExplanation({
    oldDeadline,
    newDeadline,
    taskChanges,
  });
  const nextSnapshot = dryRun.ok ? dryRun.snapshot : null;
  const projectBudgetSummary = buildProjectPlanCostComparison({
    previousSnapshot: snapshot,
    nextSnapshot,
    oldDeadline,
    newDeadline,
  });
  const previewHash = buildPeriodPlanningPreviewHash(request, result.schedule);
  const scheduleHash = hashString(JSON.stringify(result.schedule));
  const manifest: PeriodPlanningPreviewManifest = {
    previewHash,
    request,
    inputHash: result.schedule.inputHash,
    scheduleHash,
    budgetConstraints: budgetDiagnostics,
    generatedAt: new Date().toISOString(),
    certificate: dryRun.ok ? createPeriodPlanCertificate({ source: snapshot, candidate: dryRun.snapshot, request,
      activeBlockLimitPerResource, projectRevision: projectRevision ?? 0 }) : undefined,
    candidateEvidence: dryRun.ok && optimizationReceipt && optimizationCandidateId
      ? createPeriodCandidateEvidence({ source: snapshot, candidate: dryRun.snapshot, request,
        receipt: optimizationReceipt, candidateId: optimizationCandidateId }) : undefined,
  };
  const selectedEvaluation = optimizationReceipt?.checkpoint.evaluations.find(item => item.candidateId === optimizationCandidateId);
  const protocolBlockedReason = optimizationReceipt && (
    !["partial_valid", "complete_valid"].includes(optimizationReceipt.validity) ||
    optimizationReceipt.executionState === "stale" || !selectedEvaluation?.valid || selectedEvaluation.needsContinuation
  )
    ? "Нельзя применить: выбранный результат не завершён или недействителен."
    : null;
  const comparisonBlockedReason = projectBudgetSummary
    ? null
    : "Нельзя применить: не удалось получить сопоставимую стоимость всего проекта.";
  const explanationCache = optimizationReceipt?.periodExplanations;
  const candidateExplanation = explanationCache && optimizationCandidateId
    ? explanationCache.explanations[explanationCache.candidates[optimizationCandidateId]] : undefined;
  const explanationBlockedReason = candidateExplanation?.status === "ready" ? null
    : "Нельзя применить: контрольные сравнения и сверка причин этого варианта не подтверждены.";
  const resolvedApplyBlockedReason =
    applyBlockedReason ??
    (manifest.certificate?.validation.valid ? null : "Нельзя применить: независимая проверка результата не пройдена.") ??
    unplannedWorkBlockedReason ??
    budgetBlockedReason ??
    explanationBlockedReason ??
    protocolBlockedReason ??
    comparisonBlockedReason;
  const applyAllowed = !resolvedApplyBlockedReason;
  const application = applyAllowed && dryRun.ok
    ? {
        afterProjectState: dryRun.snapshot,
        changedTaskIds: dryRun.changedTaskIds,
        manifest,
      }
    : null;
  const causalAnalysis = readPeriodPlanningCausalAnalysis(explanationCache, optimizationCandidateId);

  return {
    previewHash,
    oldDeadline,
    newDeadline,
    calculationMode,
    calculationLineCount: slice.lines.length,
    calculationIterationCount: result.schedule.iterationDiagnostics?.iterations.length ?? null,
    deadlineExplanation,
    decisionReview: buildDecisionReview({
      deadlineExplanation,
      budgetDiagnostics,
      projectBudgetSummary,
      taskChanges,
      calculationMode,
    }),
    dataIssues,
    otherWarnings: [...calculationWarnings, ...(unfixableErrors.length > 0 ? constraintNotices : []),
      ...(result.schedule.planningWarnings ?? []), ...(!constraintNotices.length && unplannedWorkBlockedReason ? [unplannedWorkBlockedReason] : []), ...budgetWarnings],
    projectCostComparison: projectBudgetSummary,
    budgetDiagnostics,
    bottleneck: result.schedule.optimizationDiagnostics?.bottlenecks[0]?.message ?? null,
    recommendations: result.schedule.optimizationDiagnostics?.recommendations.map((item) => item.message) ?? [],
    warnings: [
      ...slice.workLedger.issues.filter(issue => issue.severity === "warning").map(issue => describeWorkIssue(issue, snapshot)),
      ...(result.financials?.issues ?? []).map(issue => describeWorkIssue(issue, snapshot)),
      ...calculationWarnings,
      ...(result.schedule.planningWarnings ?? []),
      ...(unplannedWorkBlockedReason ? [unplannedWorkBlockedReason] : []),
      ...budgetWarnings,
    ],
    taskChanges,
    causalAnalysis,
    application,
    applyAllowed,
    applyBlockedReason: resolvedApplyBlockedReason,
    blockingErrors: unfixableErrors,
    optimizationReceipt,
    optimizationCandidateId,
  };
};
