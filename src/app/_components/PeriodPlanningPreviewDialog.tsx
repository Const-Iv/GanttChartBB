"use client";

import { AlertTriangle, ArrowLeft, Check, Loader2 } from "lucide-react";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import PlanningDataIssues, { defaultPlanningDataListState, type PlanningDataListState } from "./PlanningDataIssues";
import type { PlanningDataTarget } from "@/lib/period-planning/dataIssueNavigation";

import PeriodPlanningDecisionCockpit, {
  type PeriodPlanningDecisionUiState,
} from "@/app/_components/PeriodPlanningDecisionCockpit";
import PlanningOptimizationWorkspace, {
  type PlanningOptimizationCard,
  type PlanningOptimizationIssueRow,
  type PlanningOptimizationLimitNotice,
} from "@/app/_components/PlanningOptimizationWorkspace";
import type {
  PlanningOptimizationMode,
  PlanningOptimizationReceipt,
} from "@/lib/planning-optimization/types";
import type { PeriodPlanApprovalPreview } from "@/lib/api";
import {
  buildPeriodPlanningGanttComparison,
  type PeriodPlanningGanttComparison,
} from "@/lib/period-planning/decisionCockpit";
import { PERIOD_PLANNING_AUTOMATIC_WIP_MAX } from "@/lib/planning-optimization/limits";
import { buildPreparedPeriodGanttComparison } from "@/lib/period-planning/preparedPeriodSelection";
import { roundProjectPlanMoney } from "@/lib/period-planning/projectPlanComparison";
import type { PeriodPlanningPreview, PeriodPlanningRequest } from "@/lib/period-planning/types";
import {
  getProjectCalendarDayDiff,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";
import type { ProjectSnapshot } from "@/lib/types";

type PeriodPlanningPreviewDialogProps = {
  onOpenDataIssue?: (target: PlanningDataTarget) => void;
  onRecheckData?: () => void;
  dataRecheckDisabled?: boolean;
  dataRecheckStatus?: string;
  open: boolean;
  suspended?: boolean;
  snapshot: ProjectSnapshot;
  explanationSourceSnapshot?: ProjectSnapshot;
  preview: PeriodPlanningPreview;
  approvalPreview: PeriodPlanApprovalPreview | null;
  request: PeriodPlanningRequest;
  previewIsStale?: boolean;
  isApproving?: boolean;
  onClose: () => void;
  onApprove: (name: string, reason: string) => Promise<string | null>;
  onOpenGanttComparison?: (comparison: PeriodPlanningGanttComparison) => void;
  uiState?: PeriodPlanningPreviewUiState;
  onUiStateChange?: (patch: Partial<PeriodPlanningPreviewUiState>) => void;
  optimizationBusy?: boolean;
  optimizationAutoContinue?: boolean;
  optimizationDraftSaved?: boolean;
  onOptimizationContinue?: () => void;
  onOptimizationAutoContinueChange?: (enabled: boolean) => void;
  onOptimizationCandidateSelect?: (candidateId: string) => void;
  onOptimizationStop?: () => void;
};

import { getPeriodSearchProgress } from "@/lib/planning-optimization/periodSearchProgress";

export const countCheckedAutomaticWip = (
  receipt: PeriodPlanningPreview["optimizationReceipt"],
  automaticWipTotal: number,
): number => getPeriodSearchProgress(receipt, automaticWipTotal).completeWip;

export type PeriodPlanningPreviewUiState = PeriodPlanningDecisionUiState & {
  previewDialogOpen: boolean;
  comparisonMode: boolean;
  versionName: string;
  approvalReason: string;
  dataList?: PlanningDataListState;
  previewBodyScrollTop: number;
};

export const createDefaultPeriodPlanningPreviewUiState = (
  request: PeriodPlanningRequest,
): PeriodPlanningPreviewUiState => ({
  previewDialogOpen: true,
  comparisonMode: false,
  versionName: `План: ${request.range.label}`,
  approvalReason: "",
  selectedGroupId: null,
  selectedTaskId: null,
  visibleRowLimits: { inside_period: 20, after_period: 20 },
  previewBodyScrollTop: 0,
  registryScrollTop: 0,
  detailScrollTop: 0,
});

type ApprovalStatus = "ready" | "warning" | "blocked";
const USE_UNIFIED_OPTIMIZATION_WORKSPACE = true;

const formatDateLabel = (value: string): string => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
};

const finiteOrNull = (value: number | null | undefined): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const getDateDeltaDays = (
  baseline: string | null | undefined,
  candidate: string | null | undefined,
): number | null => {
  if (!baseline || !candidate) return null;
  const baselineDate = parseProjectDateKey(baseline);
  const candidateDate = parseProjectDateKey(candidate);
  if (Number.isNaN(baselineDate.getTime()) || Number.isNaN(candidateDate.getTime())) {
    return null;
  }
  return getProjectCalendarDayDiff(baselineDate, candidateDate);
};

const getMoneyDelta = (
  baseline: number | null,
  candidate: number | null,
): number | null => baseline === null || candidate === null
  ? null
  : roundProjectPlanMoney(candidate - baseline);

const getCandidateWipValues = (
  candidateId: string,
  activeBlockLimitPerResource?: number,
): number[] => {
  if (typeof activeBlockLimitPerResource === "number" && Number.isFinite(activeBlockLimitPerResource)) {
    return [activeBlockLimitPerResource];
  }
  const match = candidateId.match(/^period-wip-(\d+)$/);
  return match ? [Number(match[1])] : [];
};

type PeriodOptimizationManualSelection = {
  runId: string;
  checkpointRevision: number;
  mode: PlanningOptimizationMode;
  candidateId: string;
};

export const resolvePeriodOptimizationSelection = ({
  manualSelection,
  receipt,
  mode,
  materializedCandidateId,
}: {
  manualSelection: PeriodOptimizationManualSelection | null;
  receipt: PlanningOptimizationReceipt | null;
  mode: PlanningOptimizationMode;
  materializedCandidateId: string | null;
}): string => {
  const runId = receipt?.runId ?? "no-run";
  const checkpointRevision = receipt?.checkpoint.checkpointRevision ?? 0;
  const manualSelectionIsCurrent = Boolean(
    manualSelection &&
    manualSelection.runId === runId &&
    manualSelection.mode === mode &&
    (
      manualSelection.checkpointRevision === checkpointRevision ||
      manualSelection.candidateId === "baseline" ||
      manualSelection.candidateId === materializedCandidateId
    ),
  );
  if (manualSelectionIsCurrent && manualSelection) return manualSelection.candidateId;
  if (receipt?.periodExplanations && materializedCandidateId) return materializedCandidateId;
  return receipt?.selectedByMode?.[mode] ?? "baseline";
};

export const resolvePeriodPlanningApprovalStatus = ({
  preview,
  approvalPreview,
  previewIsStale,
}: {
  preview: PeriodPlanningPreview;
  approvalPreview: PeriodPlanApprovalPreview | null;
  previewIsStale: boolean;
}): ApprovalStatus => {
  if (previewIsStale || !preview.applyAllowed || !approvalPreview) return "blocked";
  if (
    preview.warnings.length > 0 ||
    preview.deadlineExplanation.status === "extended" ||
    approvalPreview.comparison.plannedCostDelta > 0
  ) {
    return "warning";
  }
  return "ready";
};

export default function PeriodPlanningPreviewDialog({
  open,
  suspended = false,
  snapshot,
  explanationSourceSnapshot,
  preview,
  approvalPreview,
  request,
  previewIsStale = false,
  isApproving = false,
  onClose,
  onApprove,
  onOpenDataIssue, onRecheckData, dataRecheckDisabled = false, dataRecheckStatus,
  onOpenGanttComparison,
  uiState,
  onUiStateChange,
  optimizationBusy = false,
  optimizationAutoContinue = false,
  optimizationDraftSaved: externalOptimizationDraftSaved = false,
  onOptimizationContinue,
  onOptimizationAutoContinueChange,
  onOptimizationCandidateSelect,
  onOptimizationStop,
}: PeriodPlanningPreviewDialogProps) {
  const [fallbackUiState, setFallbackUiState] = useState<PeriodPlanningPreviewUiState>(
    () => createDefaultPeriodPlanningPreviewUiState(request),
  );
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [optimizationMode, setOptimizationMode] = useState<PlanningOptimizationMode>(() => {
    const saved = typeof window === "undefined" ? null : new URL(window.location.href).searchParams.get("optimizationMode");
    return saved === "duration" || saved === "budget" ? saved : "balance";
  });
  const [manualOptimizationSelection, setManualOptimizationSelection] =
    useState<PeriodOptimizationManualSelection | null>(() => {
      const candidateId = typeof window === "undefined" ? null : new URL(window.location.href).searchParams.get("optimizationCandidateId");
      return candidateId && preview.optimizationReceipt ? { candidateId, mode: optimizationMode,
        runId: preview.optimizationReceipt.runId, checkpointRevision: preview.optimizationReceipt.checkpoint.checkpointRevision } : null;
    });
  const [optimizationDraftSaved, setOptimizationDraftSaved] = useState(false);
  const resolvedUiState = uiState ?? fallbackUiState;
  const updateUiState = useCallback((patch: Partial<PeriodPlanningPreviewUiState>) => {
    if (uiState) {
      onUiStateChange?.(patch);
      return;
    }
    setFallbackUiState((current) => ({ ...current, ...patch }));
  }, [onUiStateChange, uiState]);
  const versionNameRef = useRef<HTMLInputElement>(null);
  const approvalReasonRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previewBodyRef = useRef<HTMLDivElement>(null);
  const previouslyFocusedElementRef = useRef<HTMLElement | null>(null);
  const isApprovingRef = useRef(isApproving);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    isApprovingRef.current = isApproving;
    onCloseRef.current = onClose;
  }, [isApproving, onClose]);

  useEffect(() => {
    if (!open || suspended || USE_UNIFIED_OPTIMIZATION_WORKSPACE) return undefined;
    if (!previouslyFocusedElementRef.current) {
      previouslyFocusedElementRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    const focusFrame = window.requestAnimationFrame(() => dialogRef.current?.focus());
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isApprovingRef.current) {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      ));
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;
      if (event.shiftKey && (activeElement === first || activeElement === dialogRef.current || !dialogRef.current.contains(activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, suspended]);

  useEffect(() => {
    if (open) return;
    if (previouslyFocusedElementRef.current?.isConnected) previouslyFocusedElementRef.current.focus();
    previouslyFocusedElementRef.current = null;
  }, [open]);

  useEffect(() => () => {
    if (previouslyFocusedElementRef.current?.isConnected) previouslyFocusedElementRef.current.focus();
    previouslyFocusedElementRef.current = null;
  }, []);

  useLayoutEffect(() => {
    if (!suspended && previewBodyRef.current) {
      previewBodyRef.current.scrollTop = resolvedUiState.previewBodyScrollTop;
    }
  }, [resolvedUiState.previewBodyScrollTop, suspended]);

  const approvalStatus = resolvePeriodPlanningApprovalStatus({ preview, approvalPreview, previewIsStale });
  const canApprove = approvalStatus !== "blocked";
  const statusLabel = approvalStatus === "ready" ? "Готов" : approvalStatus === "warning" ? "Есть риски" : "Заблокирован";
  const statusDetail = previewIsStale
    ? "Входные данные изменились. Перестройте preview."
    : preview.applyBlockedReason
      ? preview.applyBlockedReason
      : approvalStatus === "warning"
        ? "План можно утвердить, но сначала проверьте отмеченные риски."
        : approvalStatus === "ready"
          ? "Блокеров и критичных отклонений не найдено."
          : "Сравнение с основой недоступно. Перестройте preview.";

  const submitApproval = async () => {
    setApprovalError(null);
    if (!resolvedUiState.versionName.trim()) {
      setApprovalError("Введите название версии плана.");
      window.requestAnimationFrame(() => versionNameRef.current?.focus());
      return;
    }
    if (!resolvedUiState.approvalReason.trim()) {
      setApprovalError("Укажите, почему эта версия утверждается.");
      window.requestAnimationFrame(() => approvalReasonRef.current?.focus());
      return;
    }
    const error = await onApprove(resolvedUiState.versionName, resolvedUiState.approvalReason);
    if (error) setApprovalError(error);
  };

  if (!open) return null;

  const optimizationReceipt = preview.optimizationReceipt ?? null;
  const automaticWipTotal = Math.min(
    PERIOD_PLANNING_AUTOMATIC_WIP_MAX,
    Math.max(1, preview.calculationLineCount),
  );
  const activeOptimizationEvaluation = optimizationReceipt?.activeCandidateId
    ? optimizationReceipt.checkpoint.evaluations.find((evaluation) =>
        evaluation.candidateId === optimizationReceipt.activeCandidateId) ?? null
    : null;
  const activeRepairDiagnostics = activeOptimizationEvaluation?.result.schedule.repairDiagnostics ?? null;
  const activeCompactionDiagnostics = activeOptimizationEvaluation?.result.schedule.iterationDiagnostics ?? null;
  const activeWip = activeOptimizationEvaluation?.result.activeBlockLimitPerResource;
  const activeRepairEvidence = activeOptimizationEvaluation?.result.unfixableErrors
    .map((error) => error.message)
    .find((evidence) => evidence.trim().length > 0) ?? null;
  const optimizationLimitNotice: PlanningOptimizationLimitNotice | null =
    typeof activeWip === "number" && (
      activeRepairDiagnostics?.capWasPauseReason || activeCompactionDiagnostics?.capWasPauseReason
    )
      ? {
          candidateLabel: `WIP ${activeWip}`,
          repair: activeRepairDiagnostics?.capWasPauseReason
            ? {
                checksUsed: activeRepairDiagnostics.attemptsUsed,
                checksLimit: activeRepairDiagnostics.attemptsLimit,
                evidence: activeRepairEvidence,
              }
            : null,
          compaction: activeCompactionDiagnostics?.capWasPauseReason
            ? {
                passesUsed: activeCompactionDiagnostics.passesUsed,
                passesLimit: activeCompactionDiagnostics.passesLimit,
              }
            : null,
        }
      : null;
  const checkedAutomaticWipCount = countCheckedAutomaticWip(
    optimizationReceipt,
    automaticWipTotal,
  );
  const optimizationReceiptIsStale = Boolean(
    previewIsStale ||
    optimizationReceipt?.executionState === "stale" ||
    optimizationReceipt?.validity === "stale"
  );
  const optimizationEvaluations = optimizationReceipt?.checkpoint.evaluations ?? [];
  const baselineEvaluation = optimizationEvaluations.find(
    (evaluation) => evaluation.candidateId === "baseline",
  ) ?? null;
  const baselineDeadline = preview.oldDeadline;
  const baselineProjectPlannedCost = finiteOrNull(
    baselineEvaluation?.metrics.projectPlannedCost ??
      preview.projectCostComparison?.previousTotalCost,
  );
  const baselineFullCost = optimizationReceipt?.comparisonBaselines?.publishedBaseline.financials.forecastAtCompletion?.totalCost ?? null;
  const baselineDurationDelta = getDateDeltaDays(request.freezeBoundary, baselineDeadline);
  const periodBudgetLimit = request.budgetRows.length === 1 &&
    request.budgetRows.every((row) => Number.isFinite(row.budget))
    ? roundProjectPlanMoney(request.budgetRows.reduce((sum, row) => sum + row.budget, 0))
    : null;
  const getCandidateStatus = (valid: boolean, candidateId = preview.optimizationCandidateId): PlanningOptimizationCard["status"] => {
    if (optimizationReceiptIsStale) return "stale";
    if (!valid) return "invalid";
    const cache = optimizationReceipt?.periodExplanations;
    if (cache && candidateId) {
      const evaluation = optimizationEvaluations.find(item => item.candidateId === candidateId);
      return !evaluation?.needsContinuation && cache.explanations[cache.candidates[candidateId]]?.status === "ready" ? "ready" : "partial";
    }
    if (
      optimizationReceipt?.executionState === "complete" &&
      optimizationReceipt.validity === "complete_valid" &&
      optimizationReceipt.completeness === "complete"
    ) {
      return "ready";
    }
    return "partial";
  };
  const optimizationCards: PlanningOptimizationCard[] = [
    {
      id: "baseline",
      sourceCandidateIds: ["baseline"],
      roles: ["current"],
      label: "Текущий план",
      summary: optimizationReceipt?.comparisonBaselines
        ? optimizationReceipt.comparisonBaselines.publishedBaseline.validation.valid
          ? "Исходный план проходит проверку новых условий. Используется как основа сравнения."
          : "Исходный план не проходит проверку новых условий. Сохранён для сравнения."
        : "Будущая часть проекта без нового пересчёта. Используется как основа для всех сравнений.",
      finishDate: baselineDeadline ?? null,
      finishDeltaDays: baselineDeadline ? 0 : null,
      money: {
        forecastAtCompletion: baselineFullCost,
        forecastAtCompletionDelta: baselineFullCost == null ? null : 0,
        projectPlannedCost: baselineProjectPlannedCost,
        projectPlannedCostDelta: baselineProjectPlannedCost === null ? null : 0,
        remainingScopeCost: null,
        periodBudgetLimit,
      },
      status: "baseline",
      details: {
        durationDays: baselineDurationDelta === null
          ? null
          : Math.max(1, baselineDurationDelta + 1),
        hardErrorCount: 0,
        wipValues: [],
        changeCount: 0,
      },
      risk: [],
      contribution: [],
    },
    ...optimizationEvaluations
      .filter((evaluation) => evaluation.candidateId !== "baseline")
      .map((evaluation): PlanningOptimizationCard => {
        const projectPlannedCost = finiteOrNull(evaluation.metrics.projectPlannedCost);
        const wipValues = getCandidateWipValues(
          evaluation.candidateId,
          evaluation.result.activeBlockLimitPerResource,
        );
        return {
          id: evaluation.candidateId,
          semanticKey: evaluation.semanticStateHash || evaluation.candidateId,
          sourceCandidateIds: [evaluation.candidateId],
          roles: [],
          label: evaluation.candidateId === "period-current-policy"
            ? "План по выбранным ограничениям"
            : wipValues.length > 0
              ? `План с WIP ${wipValues.join(", ")}`
              : evaluation.candidateId,
          summary: `Прошлое до ${formatDateLabel(request.freezeBoundary)} не меняется. Пересчитаны ${preview.calculationLineCount} незавершённых задач.`,
          finishDate: evaluation.metrics.finishDate || null,
          finishDeltaDays: getDateDeltaDays(
            baselineDeadline,
            evaluation.metrics.finishDate,
          ),
          money: {
            forecastAtCompletion: evaluation.metrics.forecastAtCompletion ?? null,
            forecastAtCompletionDelta: getMoneyDelta(baselineFullCost, evaluation.metrics.forecastAtCompletion ?? null),
            projectPlannedCost,
            projectPlannedCostDelta: getMoneyDelta(
              baselineProjectPlannedCost,
              projectPlannedCost,
            ),
            remainingScopeCost: finiteOrNull(evaluation.metrics.totalBudget),
            periodBudgetLimit,
          },
          status: getCandidateStatus(evaluation.valid, evaluation.candidateId),
          details: {
            durationDays: finiteOrNull(evaluation.metrics.durationDays),
            hardErrorCount: evaluation.result.unfixableErrors.length,
            wipValues,
            changeCount: evaluation.candidateId === preview.optimizationCandidateId
              ? preview.taskChanges.length
              : null,
          },
          risk: evaluation.risk,
          contribution: evaluation.contribution,
        };
      }),
  ];
  if (optimizationCards.length === 1) {
    const fallbackProjectPlannedCost = finiteOrNull(
      preview.projectCostComparison?.nextTotalCost,
    );
    const fallbackId = preview.optimizationCandidateId ?? "period-preview-candidate";
    optimizationCards.push(
      {
        id: fallbackId,
        sourceCandidateIds: [fallbackId],
        roles: [],
        label: "План по выбранным ограничениям",
        summary: `Прошлое до ${formatDateLabel(request.freezeBoundary)} не меняется. Пересчитаны ${preview.calculationLineCount} незавершённых задач.`,
        finishDate: preview.newDeadline,
        finishDeltaDays: getDateDeltaDays(baselineDeadline, preview.newDeadline),
        money: {
          projectPlannedCost: fallbackProjectPlannedCost,
          projectPlannedCostDelta: getMoneyDelta(
            baselineProjectPlannedCost,
            fallbackProjectPlannedCost,
          ),
          remainingScopeCost: null,
          periodBudgetLimit,
        },
        status: getCandidateStatus(preview.blockingErrors.length === 0),
        details: {
          durationDays: null,
          hardErrorCount: preview.blockingErrors.length,
          wipValues: typeof request.activeBlockLimitPerResource === "number"
            ? [request.activeBlockLimitPerResource]
            : [],
          changeCount: preview.taskChanges.length,
        },
        risk: [],
        contribution: [],
      },
    );
  }
  const currentOptimizationRunId = optimizationReceipt?.runId ?? "no-run";
  const currentOptimizationCheckpointRevision =
    optimizationReceipt?.checkpoint.checkpointRevision ?? 0;
  const effectiveSelectedCardId = resolvePeriodOptimizationSelection({
    manualSelection: manualOptimizationSelection,
    receipt: optimizationReceipt,
    mode: optimizationMode,
    materializedCandidateId: preview.optimizationCandidateId ?? null,
  });
  const selectedOptimizationEvaluation = optimizationEvaluations.find(
    evaluation => evaluation.candidateId === effectiveSelectedCardId
  ) ?? null;
  const optimizationDiagnostics = selectedOptimizationEvaluation?.diagnostics ??
    optimizationEvaluations.flatMap(evaluation => evaluation.diagnostics);
  const diagnosticIds = new Set(optimizationDiagnostics.flatMap(item => item.affectedObjectIds));
  const optimizationIssues: PlanningOptimizationIssueRow[] = preview.taskChanges.map(change => {
    const lineId = `period-task-${change.taskId}`;
    return {
      id: lineId,
      label: change.taskName,
      scope: change.resourceName ?? change.scope,
      reason: change.reason,
      diagnosticCode: optimizationDiagnostics.find(item => item.affectedObjectIds.includes(lineId))?.code ?? null,
      blocked: diagnosticIds.has(lineId) || preview.blockingErrors.some(error => error.lineId === lineId),
    };
  });
  const externalApplyBlockedReason = optimizationReceiptIsStale
    ? "Входные данные изменились. Перестройте расчёт."
    : preview.applyBlockedReason
      ? preview.applyBlockedReason
      : !approvalPreview && !optimizationReceipt?.periodExplanations
        ? "Сравнение с baseline недоступно. Это не означает, что изменений нет."
        : effectiveSelectedCardId === "baseline"
          ? "Текущий план показан для сравнения. Выберите рассчитанный вариант."
        : effectiveSelectedCardId !== preview.optimizationCandidateId
          ? "Этот вариант ещё не подготовлен к применению."
        : isApproving
          ? "Применение уже выполняется."
          : null;
  if (USE_UNIFIED_OPTIMIZATION_WORKSPACE) {
    const dataIssueCount = preview.dataIssues?.filter(issue => issue.severity !== "warning").length ?? 0;
    const dataSummary = dataIssueCount ? `Нужно уточнить параметров: ${dataIssueCount}. Откройте запись в перечне.` : null;
    const ganttComparison = buildPreparedPeriodGanttComparison(preview, request) ?? buildPeriodPlanningGanttComparison({ approvalPreview, request });
    return (
      <div
        hidden={suspended}
        aria-hidden={suspended || undefined}
        data-testid="period-planning-preview-dialog"
      >
        <PlanningOptimizationWorkspace
          dataIssueContent={preview.dataIssues && preview.dataIssues.length > 0 ? <PlanningDataIssues
            active={!suspended} issues={preview.dataIssues} snapshot={snapshot} state={resolvedUiState.dataList ?? defaultPlanningDataListState}
            onChange={dataList => updateUiState({ dataList })} onOpen={onOpenDataIssue} onRecheck={onRecheckData}
            disabled={dataRecheckDisabled || optimizationBusy} status={dataRecheckStatus} /> : null}
          title={request.range.label}
          sourceLabel="Планирование периода"
          periodPlanning
          noRemainingWork={preview.calculationLineCount === 0 && preview.warnings.length === 0}
          mode={optimizationMode}
          cards={optimizationCards}
          selectedCardId={effectiveSelectedCardId}
          issues={optimizationIssues}
          diagnostics={optimizationDiagnostics}
          receipt={optimizationReceipt}
          periodSourceSnapshot={explanationSourceSnapshot ?? snapshot}
          loading={optimizationBusy}
          active={!suspended}
          stale={optimizationReceiptIsStale}
          contextSummary={`Пересчёт начинается ${formatDateLabel(request.freezeBoundary)}. Проверяются все ${snapshot.tasksData.filter(task => !task.isParent && task.status !== "done").length} незавершённых задач; для ${preview.calculationLineCount} определена работа для нового плана. Сравнение вариантов ниже — с текущим планом, а не с первоначальным обещанием.`}
          error={approvalError}
          dataNotices={preview.dataIssues ? (preview.otherWarnings ?? []) : preview.warnings}
          completedBlocks={checkedAutomaticWipCount}
          automaticWipMax={automaticWipTotal}
          continuationMode="automatic"
          limitNotice={optimizationLimitNotice}
          autoContinue={optimizationAutoContinue}
          draftSaved={externalOptimizationDraftSaved || optimizationDraftSaved}
          externalApplyBlockedReason={dataSummary && !optimizationReceiptIsStale ? dataSummary : externalApplyBlockedReason}
          secondaryAction={ganttComparison ? {
            label: "Открыть сравнение на Gantt",
            detail: optimizationReceiptIsStale ? "Preview устарел — перестройте его перед сравнением"
              : effectiveSelectedCardId === "baseline" ? "Выберите рассчитанный вариант для сравнения с текущим планом" : "Readonly-сравнение текущего и нового плана",
            disabled: optimizationReceiptIsStale || effectiveSelectedCardId === "baseline",
            testId: "period-planning-open-gantt-comparison",
            onClick: () => onOpenGanttComparison?.(ganttComparison),
          } : null}
          onClose={onClose}
          onModeChange={nextMode => {
            if (isApproving || nextMode === optimizationMode) return;
            setOptimizationMode(nextMode);
            const url = new URL(window.location.href);
            url.searchParams.set("optimizationMode", nextMode);
            window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
            setManualOptimizationSelection({
              runId: currentOptimizationRunId,
              checkpointRevision: currentOptimizationCheckpointRevision,
              mode: nextMode,
              candidateId: effectiveSelectedCardId,
            });
            onOptimizationCandidateSelect?.(effectiveSelectedCardId);
          }}
          onSelectCard={candidateId => {
            if (isApproving) return;
            if (candidateId === effectiveSelectedCardId) {
              onOptimizationCandidateSelect?.(candidateId);
              return;
            }
            setManualOptimizationSelection({
              runId: currentOptimizationRunId,
              checkpointRevision: currentOptimizationCheckpointRevision,
              mode: optimizationMode,
              candidateId,
            });
            onOptimizationCandidateSelect?.(candidateId);
          }}
          onStart={() => undefined}
          onContinue={() => onOptimizationContinue?.()}
          onAutoContinueChange={enabled => onOptimizationAutoContinueChange?.(enabled)}
          onStop={() => onOptimizationStop?.()}
          onSaveDraft={() => setOptimizationDraftSaved(true)}
          onOpenDiagnosticControl={diagnostic => {
            const sectionByControl: Record<string, string> = {
              wip: "constraints-wip",
              budget: "constraints-budget",
              availability: "constraints-availability",
              "team-capacity": "constraints-availability",
              "team-roles": "constraints-availability",
              deadline: "period",
              "freeze-boundary": "period",
              dependencies: "period",
              "optimization-goal": "period",
            };
            const sectionId = sectionByControl[diagnostic.targetControl] ?? "period";
            onClose();
            window.requestAnimationFrame(() => {
              const section = document.querySelector<HTMLElement>(`[data-planning-section="${sectionId}"]`);
              section?.scrollIntoView({ block: "center" });
              section?.querySelector<HTMLElement>("input, select, button")?.focus();
            });
          }}
          onApply={() => {
            setApprovalError(null);
            const versionName = resolvedUiState.versionName.trim() || `План: ${request.range.label}`;
            const reason = resolvedUiState.approvalReason.trim() || "План проверен и выбран в экране «Расчёт плана».";
            void onApprove(versionName, reason).then(error => {
              if (error) setApprovalError(error);
            });
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-brand-black/30 p-2 text-brand-black sm:p-4"
      hidden={suspended}
      aria-hidden={suspended || undefined}
      onMouseDown={(event) => {
        if (!suspended && event.target === event.currentTarget && !isApproving) onClose();
      }}
      data-testid="period-planning-preview-dialog"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="period-planning-preview-title"
        className="mx-auto flex h-[calc(100vh-1rem)] max-w-[1280px] flex-col overflow-hidden rounded-lg border border-brand-gray bg-white shadow-2xl outline-none sm:h-[calc(100vh-2rem)]"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-brand-gray/70 px-4 py-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="period-planning-preview-title" className="text-sm font-semibold">
                Проверка плана перед утверждением
              </h3>
              <span className="rounded border border-brand-gray bg-surface-muted px-2 py-0.5 text-[10px] font-semibold">
                Readonly до утверждения
              </span>
            </div>
            <div className="mt-1 text-[11px] text-brand-black/60">
              {request.range.label}: {formatDateLabel(request.range.startDate)} — {formatDateLabel(request.range.endDate)}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-10 items-center gap-1 rounded border border-brand-gray px-3 py-1.5 text-xs hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow"
            aria-label="Назад к планированию без применения плана"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Назад к планированию
          </button>
        </div>

        <div
          className={
            approvalStatus === "blocked"
              ? "border-b border-red-200 bg-red-50 px-4 py-3 text-red-800"
              : approvalStatus === "warning"
                ? "border-b border-amber-200 bg-amber-50 px-4 py-3 text-amber-900"
                : "border-b border-green-200 bg-green-50 px-4 py-3 text-green-800"
          }
          data-testid={"period-planning-approval-status-" + approvalStatus}
        >
          <div className="flex items-start gap-2">
            {approvalStatus === "ready" ? (
              <Check className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <div>
              <div className="text-xs font-semibold">{statusLabel}</div>
              <div className="mt-0.5 text-[11px]">{statusDetail}</div>
            </div>
          </div>
        </div>

        <div
          ref={previewBodyRef}
          className="flex min-h-0 flex-1 flex-col overflow-auto xl:overflow-hidden"
          onScroll={(event) => updateUiState({ previewBodyScrollTop: event.currentTarget.scrollTop })}
          data-testid="period-planning-preview-body"
        >
          <PeriodPlanningDecisionCockpit
            key={`${preview.previewHash}:${approvalPreview?.comparisonHash ?? "unavailable"}`}
            snapshot={snapshot}
            preview={preview}
            approvalPreview={approvalPreview}
            request={request}
            previewIsStale={previewIsStale}
            onOpenGanttComparison={onOpenGanttComparison}
            uiState={resolvedUiState}
            onUiStateChange={updateUiState}
          />
        </div>

        <div className="border-t border-brand-gray/70 bg-white p-3">
          <div className="grid gap-2 lg:grid-cols-[minmax(200px,0.8fr)_minmax(280px,1.4fr)_auto] lg:items-end">
            <label className="text-[10px] text-brand-black/60">
              Название версии
              <input
                ref={versionNameRef}
                value={resolvedUiState.versionName}
                onChange={(event) => {
                  updateUiState({ versionName: event.target.value });
                  setApprovalError(null);
                }}
                className={
                  approvalError?.includes("название")
                    ? "mt-1 h-9 w-full rounded border border-red-400 px-2 text-xs text-brand-black outline-red-400"
                    : "mt-1 h-9 w-full rounded border border-brand-gray px-2 text-xs text-brand-black"
                }
                data-testid="period-planning-version-name"
                aria-invalid={approvalError?.includes("название") || undefined}
              />
            </label>
            <label className="text-[10px] text-brand-black/60">
              Почему утверждаем
              <input
                ref={approvalReasonRef}
                value={resolvedUiState.approvalReason}
                onChange={(event) => {
                  updateUiState({ approvalReason: event.target.value });
                  setApprovalError(null);
                }}
                placeholder="Например: план проверен с командой"
                className={
                  approvalError?.includes("почему")
                    ? "mt-1 h-9 w-full rounded border border-red-400 px-2 text-xs text-brand-black outline-red-400"
                    : "mt-1 h-9 w-full rounded border border-brand-gray px-2 text-xs text-brand-black"
                }
                data-testid="period-planning-approval-reason"
                aria-invalid={approvalError?.includes("почему") || undefined}
              />
            </label>
            <button
              type="button"
              onClick={() => void submitApproval()}
              disabled={!canApprove || isApproving}
              className="inline-flex h-9 items-center justify-center gap-1 rounded bg-brand-yellow px-4 text-xs font-semibold text-brand-black hover:bg-brand-yellow/80 disabled:cursor-not-allowed disabled:opacity-50"
              data-testid="period-planning-approve"
            >
              {isApproving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              {isApproving ? "Утверждаю…" : "Утвердить план периода"}
            </button>
          </div>
          <div className="mt-1.5 flex flex-wrap items-start justify-between gap-2 text-[10px]">
            <span className="text-brand-black/50">
              Одно действие применит изменения и сохранит новую неизменяемую корректную версию.
            </span>
            {approvalError && (
              <span className="font-medium text-red-700" data-testid="period-planning-approval-error">
                {approvalError}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
