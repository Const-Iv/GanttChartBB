"use client";

import { Check, Loader2, Play, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import InlineDatePicker from "@/app/_components/InlineDatePicker";
import PeriodPlanningPreviewDialog from "@/app/_components/PeriodPlanningPreviewDialog";
import { StateBlock } from "@/app/_components/ui";
import {
  applyPeriodReplan,
  createPeriodPlanSnapshotVersion,
  listPeriodReplans,
  listPeriodPlanVersions,
  loadPeriodPlanVersion,
  type PeriodReplanSummary,
} from "@/lib/api";
import {
  createCustomPeriodPlanningRange,
  createPeriodPlanningBudgetRows,
  createPeriodPlanningRangeFromReportingPeriod,
  getPeriodPlanningRangeDurationDays,
  resolvePeriodPlanningReportingPeriods,
  updatePeriodPlanningBudgetRow,
  type PeriodPlanningBudgetSource,
} from "@/lib/period-planning/budgetBreakdown";
import { calculatePeriodPlanPreview } from "@/lib/period-planning/calculatePeriodPlanPreview";
import { compareCurrentPlanToVersion } from "@/lib/period-planning/planVersionComparison";
import type {
  PeriodPlanningAvailabilityDraft,
  PeriodPlanningAvailabilityType,
  PeriodPlanningBudgetRow,
  PeriodPlanningDecisionReviewItemStatus,
  PeriodPlanningDeadlineDriver,
  PeriodPlanningFreezeMode,
  PeriodPlanningKind,
  PeriodPlanningPreview,
  PeriodPlanningRequest,
} from "@/lib/period-planning/types";
import type { PeriodPlanKind, PeriodPlanVersion, PeriodPlanVersionSummary, ProjectSnapshot, ReportingPeriod } from "@/lib/types";

type PeriodPlanningPanelProps = {
  projectId?: string;
  snapshot: ProjectSnapshot;
  onSnapshotApplied: (snapshot: ProjectSnapshot) => void;
  disabled?: boolean;
};

const PERIOD_KIND_OPTIONS: Array<{ value: PeriodPlanningKind; label: string }> = [
  { value: "week", label: "Отчетная неделя" },
  { value: "cycle", label: "Отчетный цикл" },
  { value: "quarter", label: "Отчетный квартал" },
  { value: "custom", label: "Произвольные даты" },
];

const ABSENCE_TYPE_OPTIONS: Array<{ value: PeriodPlanningAvailabilityType; label: string }> = [
  { value: "vacation", label: "Отпуск" },
  { value: "sick", label: "Болезнь" },
  { value: "dayoff", label: "Выходной" },
];

const addDays = (date: Date, days: number): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const formatDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const parseDateKey = (value: string): Date => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const formatDateLabel = (value: string | null | undefined): string => {
  if (!value) return "—";
  return parseDateKey(value).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });
};

const formatMoney = (value: number): string =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Number.isFinite(value) ? value : 0);

const formatNumberInput = (value: number): string =>
  Number.isFinite(value) ? String(Number(value.toFixed(2))) : "0";

const formatCalendarDays = (value: number): string => `${Math.abs(value)} календ. дн.`;

const formatSignedCalendarDays = (value: number | null): string => {
  if (value === null) return "—";
  return `${value > 0 ? "+" : ""}${value} дн.`;
};

const formatSignedMoney = (value: number): string => {
  const formatted = formatMoney(Math.abs(value));
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `-${formatted}`;
  return formatted;
};

const formatWorkHours = (value: number): string =>
  `${new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  }).format(Number.isFinite(value) ? Math.max(0, value) : 0)} ч`;

const getDeadlineExplanationSummary = (preview: PeriodPlanningPreview): string => {
  const explanation = preview.deadlineExplanation;
  const moveSummary = `${explanation.movedEarlierCount} раньше, ${explanation.movedLaterCount} позже, ${explanation.unchangedCount} без изменения`;
  if (explanation.status === "shortened") {
    return `Дедлайн стал раньше на ${formatCalendarDays(explanation.savedCalendarDays)}: пересчитано ${explanation.recalculatedTaskCount} задач (${moveSummary}).`;
  }
  if (explanation.status === "extended") {
    return `Дедлайн стал позже на ${formatCalendarDays(explanation.delayedCalendarDays)}: пересчитано ${explanation.recalculatedTaskCount} задач (${moveSummary}).`;
  }
  if (explanation.status === "unchanged") {
    return `Дедлайн не изменился: пересчитано ${explanation.recalculatedTaskCount} задач (${moveSummary}).`;
  }
  return "Недостаточно данных, чтобы сравнить старый дедлайн с новым прогнозом.";
};

const getDeadlineDriverDeltaLabel = (driver: PeriodPlanningDeadlineDriver): string => {
  if (driver.savedCalendarDays > 0) return `сократило на ${formatCalendarDays(driver.savedCalendarDays)}`;
  if (driver.delayedCalendarDays > 0) return `увеличило на ${formatCalendarDays(driver.delayedCalendarDays)}`;
  return "без сдвига";
};

const getDeadlineDriverScopeLabel = (driver: PeriodPlanningDeadlineDriver): string => {
  if (driver.scope === "remainder") return "пересчитан остаток";
  if (driver.scope === "full") return "пересчитана целиком";
  return "зафиксирована";
};

const getDeadlineDriverStatusLabel = (driver: PeriodPlanningDeadlineDriver): string => {
  if (driver.taskStatus === "done") return "завершена";
  if (driver.taskStatus === "in-progress") return "в работе";
  return "не начата";
};

const getCalculationModeDetail = (preview: PeriodPlanningPreview): string => {
  if (preview.calculationMode === "large_slice") {
    return `Учтены все ${preview.calculationLineCount} задач. Сводки выше и apply строятся по полному срезу; таблица изменений ниже ограничена первыми 20 строками только для аудита.`;
  }
  if (preview.calculationMode === "standard") {
    const iterationText = preview.calculationIterationCount
      ? ` Итераций расчета: ${preview.calculationIterationCount}.`
      : "";
    return `Учтены все ${preview.calculationLineCount} задач.${iterationText}`;
  }
  return "В выбранном периоде не найдено будущих задач для пересчета.";
};

const getDecisionReviewItemClassName = (status: PeriodPlanningDecisionReviewItemStatus): string => {
  if (status === "blocked") return "border-red-200 bg-red-50 text-red-800";
  if (status === "warning") return "border-amber-200 bg-amber-50 text-amber-800";
  if (status === "ok") return "border-green-200 bg-green-50 text-green-800";
  return "border-brand-gray bg-white text-brand-black/70";
};

const getDecisionReviewStatusLabel = (status: PeriodPlanningDecisionReviewItemStatus): string => {
  if (status === "blocked") return "Блокер";
  if (status === "warning") return "Риск";
  if (status === "ok") return "OK";
  return "Инфо";
};

const normalizeBudgetInput = (value: string): number => {
  const parsed = Number(value);
  return Math.max(0, Number.isFinite(parsed) ? parsed : 0);
};

const getBudgetRowsTotal = (rows: PeriodPlanningBudgetRow[]): number =>
  Number(rows.reduce((sum, row) => sum + row.budget, 0).toFixed(2));

const getPreviewBudgetDeficit = (preview: PeriodPlanningPreview): number =>
  preview.budgetDiagnostics.reduce((sum, diagnostic) => sum + Math.max(0, -diagnostic.remainingBudget), 0);

const getVerifiedPreviewSummary = (preview: PeriodPlanningPreview): string => {
  const delta = formatSignedCalendarDays(preview.deadlineExplanation.deltaCalendarDays);
  const deficit = getPreviewBudgetDeficit(preview);
  const deficitText = deficit > 0 ? `дефицит ${formatMoney(deficit)}` : "дефицита бюджета нет";
  const driverCount = preview.deadlineExplanation.deadlineHolderTasks.length;
  return `Preview проверен: дедлайн ${formatDateLabel(preview.oldDeadline)} → ${formatDateLabel(preview.newDeadline)} (${delta}), ${deficitText}, ${driverCount} задач держат дедлайн.`;
};

const waitForUiPaint = () =>
  new Promise<void>((resolve) => {
    if (typeof window === "undefined") {
      resolve();
      return;
    }
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
  });

const getReportingPeriodLabel = (period: ReportingPeriod): string =>
  `${period.label} · ${formatDateLabel(formatDateKey(period.startDate))}-${formatDateLabel(formatDateKey(period.endDate))}`;

const getResourceLabel = (resource: ProjectSnapshot["resources"][number] | undefined, fallback: string): string => {
  if (!resource) return fallback;
  const fullName = `${resource.firstName} ${resource.lastName}`.trim();
  return resource.nickname || fullName || fallback;
};

const getPlanVersionKindLabel = (version: PeriodPlanVersionSummary): string => {
  if (version.source === "manual_snapshot") return "Слепок";
  if (version.source === "scenario_snapshot") return "Сценарий";
  if (version.source === "period_replan_before") return "До replan";
  if (version.source === "period_replan_after") return "После replan";
  return "План";
};

const toPeriodPlanKind = (kind: PeriodPlanningKind): PeriodPlanKind =>
  kind === "custom" ? "custom" : kind;

export default function PeriodPlanningPanel({
  projectId,
  snapshot,
  onSnapshotApplied,
  disabled = false,
}: PeriodPlanningPanelProps) {
  const todayRef = useRef(new Date());
  const [kind, setKind] = useState<PeriodPlanningKind>("cycle");
  const [selectedPeriodId, setSelectedPeriodId] = useState("");
  const [customStartDate, setCustomStartDate] = useState<Date | null>(() => todayRef.current);
  const [customEndDate, setCustomEndDate] = useState<Date | null>(() => addDays(todayRef.current, 6));
  const [budgetTotal, setBudgetTotal] = useState(0);
  const budgetTotalRef = useRef(budgetTotal);
  const [budgetRows, setBudgetRows] = useState<PeriodPlanningBudgetRow[]>([]);
  const [budgetSource, setBudgetSource] = useState<PeriodPlanningBudgetSource>("planned");
  const [freezeMode, setFreezeMode] = useState<PeriodPlanningFreezeMode>("boundary");
  const [availabilityDrafts, setAvailabilityDrafts] = useState<PeriodPlanningAvailabilityDraft[]>([]);
  const [draftResourceId, setDraftResourceId] = useState("");
  const [draftStartDate, setDraftStartDate] = useState<Date | null>(() => todayRef.current);
  const [draftEndDate, setDraftEndDate] = useState<Date | null>(() => todayRef.current);
  const [draftType, setDraftType] = useState<PeriodPlanningAvailabilityType>("vacation");
  const [preview, setPreview] = useState<PeriodPlanningPreview | null>(null);
  const [previewFingerprint, setPreviewFingerprint] = useState("");
  const [previewDialogOpen, setPreviewDialogOpen] = useState(false);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [history, setHistory] = useState<PeriodReplanSummary[]>([]);
  const [planVersions, setPlanVersions] = useState<PeriodPlanVersionSummary[]>([]);
  const [selectedBaselineVersionId, setSelectedBaselineVersionId] = useState("");
  const [selectedBaselineVersion, setSelectedBaselineVersion] = useState<PeriodPlanVersion | null>(null);
  const [isPreviewBusy, setIsPreviewBusy] = useState(false);
  const [isApplyBusy, setIsApplyBusy] = useState(false);
  const [isSnapshotBusy, setIsSnapshotBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  useEffect(() => {
    setPreview(null);
    setPreviewFingerprint("");
    setPreviewDialogOpen(false);
    setReviewConfirmed(false);
  }, [snapshot]);

  useEffect(() => {
    if (!preview) setPreviewDialogOpen(false);
  }, [preview]);

  const activeResources = useMemo(
    () => snapshot.resources.filter((resource) => resource.isActive !== false),
    [snapshot.resources],
  );

  useEffect(() => {
    if (draftResourceId && activeResources.some((resource) => resource.id === draftResourceId)) return;
    setDraftResourceId(activeResources[0]?.id ?? "");
  }, [activeResources, draftResourceId]);

  const reportingState = useMemo(
    () =>
      resolvePeriodPlanningReportingPeriods({
        kind,
        reportingPeriods: snapshot.reportingPeriods,
        selectedPeriodId,
      }),
    [kind, selectedPeriodId, snapshot.reportingPeriods],
  );

  useEffect(() => {
    if (kind === "custom") return;
    if (reportingState.selectedPeriodId !== selectedPeriodId) {
      setSelectedPeriodId(reportingState.selectedPeriodId);
    }
  }, [kind, reportingState.selectedPeriodId, selectedPeriodId]);

  const selectedPeriod = useMemo(() => {
    if (kind === "custom") return null;
    return reportingState.availablePeriods.find((period) => period.id === reportingState.selectedPeriodId) ?? null;
  }, [kind, reportingState.availablePeriods, reportingState.selectedPeriodId]);

  const currentRange = useMemo(() => {
    if (kind === "custom") {
      return createCustomPeriodPlanningRange({
        startDate: customStartDate ? formatDateKey(customStartDate) : undefined,
        endDate: customEndDate ? formatDateKey(customEndDate) : undefined,
      });
    }
    if (!selectedPeriod) return null;
    return createPeriodPlanningRangeFromReportingPeriod(kind, selectedPeriod);
  }, [customEndDate, customStartDate, kind, selectedPeriod]);

  const rangeIsValid = useMemo(() => {
    if (!currentRange) return false;
    return parseDateKey(currentRange.endDate).getTime() >= parseDateKey(currentRange.startDate).getTime();
  }, [currentRange]);

  const buildBudgetRows = useCallback(
    (totalBudget: number, source: PeriodPlanningBudgetSource) =>
      createPeriodPlanningBudgetRows({
        kind,
        selectedPeriod,
        reportingPeriods: snapshot.reportingPeriods,
        totalBudget,
        customRange: currentRange,
        budgetSource: source,
        snapshot,
      }),
    [currentRange, kind, selectedPeriod, snapshot],
  );

  const applyBudgetRows = useCallback(
    (rows: PeriodPlanningBudgetRow[], source: PeriodPlanningBudgetSource) => {
      const nextTotal = getBudgetRowsTotal(rows);
      budgetTotalRef.current = nextTotal;
      setBudgetRows(rows);
      setBudgetTotal(nextTotal);
      setBudgetSource(source);
      setPreview(null);
      setPreviewFingerprint("");
      setReviewConfirmed(false);
    },
    [],
  );

  const budgetStructureKey = `${kind}:${currentRange?.id ?? ""}:${currentRange?.startDate ?? ""}:${currentRange?.endDate ?? ""}:${selectedPeriod?.id ?? ""}:${snapshot.reportingPeriods.length}:${snapshot.tasksData.length}:${snapshot.serviceExpenses.length}:${snapshot.resourceRates.length}`;

  useEffect(() => {
    applyBudgetRows(buildBudgetRows(budgetTotalRef.current, "planned"), "planned");
  }, [budgetStructureKey, buildBudgetRows, applyBudgetRows]);

  const currentRequest = useMemo<PeriodPlanningRequest | null>(() => {
    if (!currentRange || !rangeIsValid) return null;
    return {
      kind,
      range: currentRange,
      freezeMode,
      freezeBoundary: currentRange.startDate,
      budgetRows,
      availabilityDrafts,
    };
  }, [availabilityDrafts, budgetRows, currentRange, freezeMode, kind, rangeIsValid]);

  const requestFingerprint = useMemo(
    () => (currentRequest ? JSON.stringify(currentRequest) : ""),
    [currentRequest],
  );
  const previewIsStale = Boolean(preview && previewFingerprint !== requestFingerprint);
  useEffect(() => {
    if (previewIsStale) setReviewConfirmed(false);
  }, [previewIsStale]);
  const freezeBoundaryLabel = currentRange ? formatDateLabel(currentRange.startDate) : "выбранной даты";
  const freezeModeTitle =
    freezeMode === "boundary" ? "Сейчас включена фиксация по дате." : "Сейчас включена фиксация по статусам.";
  const freezeModeExplanationItems =
    freezeMode === "boundary"
      ? [
          `Завершенные до ${freezeBoundaryLabel}: не меняются.`,
          `Запланированные до ${freezeBoundaryLabel}: факт и план до даты сохраняются.`,
          `Остаток с ${freezeBoundaryLabel}: пересчитывается с учетом бюджета и отсутствий сотрудников.`,
        ]
      : [
          "done: не меняются.",
          "in progress: прошлое сохраняется, пересчитывается остаток.",
          "todo: пересчитываются целиком.",
        ];
  const totalBudgetFromRows = useMemo(
    () => getBudgetRowsTotal(budgetRows),
    [budgetRows],
  );

  const refreshHistory = useCallback(async () => {
    const items = await listPeriodReplans(projectId);
    setHistory(items);
  }, [projectId]);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  const refreshPlanVersions = useCallback(
    async (preferredId?: string) => {
      const items = await listPeriodPlanVersions(undefined, projectId);
      setPlanVersions(items);
      const nextId =
        preferredId ||
        (selectedBaselineVersionId && items.some((item) => item.id === selectedBaselineVersionId)
          ? selectedBaselineVersionId
          : items[0]?.id ?? "");
      setSelectedBaselineVersionId(nextId);
      if (!nextId) {
        setSelectedBaselineVersion(null);
        return;
      }
      setSelectedBaselineVersion(await loadPeriodPlanVersion(nextId, projectId));
    },
    [projectId, selectedBaselineVersionId],
  );

  useEffect(() => {
    void refreshPlanVersions();
  }, [refreshPlanVersions]);

  const planComparison = useMemo(
    () =>
      selectedBaselineVersion
        ? compareCurrentPlanToVersion({
            baselineVersion: selectedBaselineVersion,
            currentSnapshot: snapshot,
          })
        : null,
    [selectedBaselineVersion, snapshot],
  );

  const handleBudgetTotalChange = (value: string) => {
    const nextTotal = normalizeBudgetInput(value);
    applyBudgetRows(buildBudgetRows(nextTotal, "manual"), "manual");
  };

  const handleBudgetRowChange = (rowId: string, value: string) => {
    const updated = updatePeriodPlanningBudgetRow(budgetRows, rowId, normalizeBudgetInput(value));
    applyBudgetRows(updated.rows, "manual");
  };

  const handleSelectBaselineVersion = async (id: string) => {
    setSelectedBaselineVersionId(id);
    setErrorMessage(null);
    if (!id) {
      setSelectedBaselineVersion(null);
      return;
    }
    setSelectedBaselineVersion(await loadPeriodPlanVersion(id, projectId));
  };

  const handleSavePlanVersion = async () => {
    if (!currentRange) {
      setErrorMessage("Выберите период перед сохранением версии плана.");
      return;
    }
    setIsSnapshotBusy(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      const item = await createPeriodPlanSnapshotVersion(
        {
          kind: toPeriodPlanKind(currentRange.kind),
          rangeId: currentRange.id,
          label: `Слепок: ${currentRange.label}`,
          startDate: currentRange.startDate,
          endDate: currentRange.endDate,
          baselineVersionId: selectedBaselineVersionId || null,
        },
        projectId,
      );
      if (!item) {
        setErrorMessage("Не удалось сохранить версию текущего плана.");
        return;
      }
      setNoticeMessage("Версия текущего плана сохранена для сравнения.");
      await refreshPlanVersions(item.id);
    } finally {
      setIsSnapshotBusy(false);
    }
  };

  const handleAddAvailabilityDraft = () => {
    if (!draftResourceId || !draftStartDate || !draftEndDate) return;
    const start = formatDateKey(draftStartDate);
    const end = formatDateKey(draftEndDate);
    if (parseDateKey(end).getTime() < parseDateKey(start).getTime()) {
      setErrorMessage("Дата окончания отсутствия должна быть не раньше даты начала.");
      return;
    }
    const resource = snapshot.resources.find((item) => item.id === draftResourceId);
    const typeLabel = ABSENCE_TYPE_OPTIONS.find((option) => option.value === draftType)?.label ?? draftType;
    setAvailabilityDrafts((drafts) => [
      ...drafts,
      {
        id: `period-absence-${Date.now()}-${drafts.length + 1}`,
        resourceId: draftResourceId,
        startDate: start,
        endDate: end,
        type: draftType,
        description: `${typeLabel}: ${getResourceLabel(resource, draftResourceId)}`,
      },
    ]);
    setErrorMessage(null);
    setNoticeMessage(null);
    setPreview(null);
    setPreviewFingerprint("");
    setReviewConfirmed(false);
  };

  const handleBuildPreview = async () => {
    if (!currentRequest) {
      setErrorMessage(rangeIsValid ? "Выберите период для preview." : "Дата окончания периода должна быть не раньше даты начала.");
      return;
    }
    setIsPreviewBusy(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      await waitForUiPaint();
      const nextPreview = calculatePeriodPlanPreview({ snapshot, request: currentRequest });
      setPreview(nextPreview);
      setPreviewFingerprint(requestFingerprint);
      setReviewConfirmed(false);
      setPreviewDialogOpen(true);
    } catch (error) {
      setPreview(null);
      setPreviewFingerprint("");
      setReviewConfirmed(false);
      setErrorMessage(error instanceof Error ? error.message : "Не удалось построить preview.");
    } finally {
      setIsPreviewBusy(false);
    }
  };

  const handleApply = async () => {
    if (!currentRequest || !preview) return;
    if (previewIsStale) {
      setErrorMessage("Preview устарел: пересчитайте его перед применением.");
      return;
    }
    if (!preview.applyAllowed) {
      setErrorMessage(preview.applyBlockedReason ?? "Этот preview нельзя применить.");
      return;
    }
    if (!reviewConfirmed) {
      setErrorMessage("Перед применением подтвердите PM-проверку preview.");
      return;
    }
    if (!preview.application) {
      setErrorMessage("Preview не содержит готового результата apply. Пересчитайте preview.");
      return;
    }
    setIsApplyBusy(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      await waitForUiPaint();
      await applyPeriodReplan(
        {
          baselineVersionId: selectedBaselineVersionId || null,
          periodKind: currentRequest.kind,
          periodLabel: currentRequest.range.label,
          startDate: currentRequest.range.startDate,
          endDate: currentRequest.range.endDate,
          freezeMode: currentRequest.freezeMode,
          freezeBoundary: currentRequest.freezeBoundary,
          budgetTotal: totalBudgetFromRows,
          oldDeadline: preview.oldDeadline,
          newDeadline: preview.newDeadline,
          previewHash: preview.previewHash,
          warnings: preview.warnings,
          summary: {
            changedTaskIds: preview.application.changedTaskIds,
            taskChanges: preview.taskChanges,
            budgetDiagnostics: preview.budgetDiagnostics,
            baselineVersionId: selectedBaselineVersionId || null,
            comparison: planComparison,
          },
          manifest: { ...preview.application.manifest },
          beforeSnapshot: snapshot,
          afterProjectState: preview.application.afterProjectState,
        },
        projectId,
      );
      onSnapshotApplied(preview.application.afterProjectState);
      setAvailabilityDrafts([]);
      setPreview(null);
      setPreviewFingerprint("");
      setReviewConfirmed(false);
      setNoticeMessage("Replan применен и сохранен.");
      await refreshHistory();
      await refreshPlanVersions();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Не удалось применить replan.");
    } finally {
      setIsApplyBusy(false);
    }
  };

  const handlePreviewConfirmed = () => {
    setReviewConfirmed(true);
    setPreviewDialogOpen(false);
    setNoticeMessage("Preview проверен. Теперь можно применить replan на основной панели.");
  };

  return (
    <div className="space-y-4 p-4 xl:p-6" data-testid="period-planning-panel">
      {preview && currentRequest && (
        <PeriodPlanningPreviewDialog
          open={previewDialogOpen}
          snapshot={snapshot}
          preview={preview}
          request={currentRequest}
          previewIsStale={previewIsStale}
          onClose={() => setPreviewDialogOpen(false)}
          onConfirm={handlePreviewConfirmed}
        />
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-brand-black">Планирование периода</h3>
        </div>
      </div>

      <ol className="grid grid-cols-2 gap-1 md:grid-cols-4" aria-label="Этапы планирования" data-testid="period-planning-steps">
        {[
          { id: "period", label: "1 Период", complete: Boolean(currentRange && rangeIsValid) },
          { id: "constraints", label: "2 Ограничения", complete: Boolean(currentRequest) },
          { id: "preview", label: "3 Preview", complete: Boolean(preview && !previewIsStale) },
          { id: "apply", label: "4 Применение", complete: Boolean(preview && reviewConfirmed && !previewIsStale) },
        ].map((step) => (
          <li
            key={step.id}
            className={`rounded-md border px-2 py-1.5 text-xs font-semibold ${
              step.complete ? "border-brand-yellow bg-brand-yellow text-brand-black" : "border-brand-gray bg-white text-brand-black/55"
            }`}
            data-planning-step={step.id}
          >
            {step.label}
          </li>
        ))}
      </ol>

      {(errorMessage || noticeMessage) && (
        <StateBlock
          title={errorMessage ? "Планирование не обновлено" : "Планирование обновлено"}
          reason={errorMessage || noticeMessage}
          tone={errorMessage ? "danger" : "success"}
          testId="period-planning-message"
        />
      )}

      <div className="bb-panel" data-planning-section="period">
        <div className="grid gap-2 p-2 md:grid-cols-[minmax(0,1fr)_minmax(380px,0.7fr)]">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-end gap-1.5">
              <div className="flex flex-wrap gap-1" role="group" aria-label="Тип периода">
                {PERIOD_KIND_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setKind(option.value)}
                    className={`rounded border px-2 py-1 text-[10px] ${
                      kind === option.value
                        ? "border-brand-black bg-brand-black text-white"
                        : "border-brand-gray bg-white text-brand-black hover:bg-surface-muted"
                    }`}
                    data-testid={`period-kind-${option.value}`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              {kind !== "custom" ? (
                <label className="flex min-w-[240px] flex-1 items-center gap-1.5 text-[10px] text-brand-black/60">
                  <span>Период</span>
                  <select
                    value={reportingState.selectedPeriodId}
                    onChange={(event) => setSelectedPeriodId(event.target.value)}
                    disabled={reportingState.availablePeriods.length === 0}
                    className="h-7 min-w-0 flex-1 rounded border border-brand-gray bg-white px-2 text-[11px] text-brand-black disabled:opacity-50"
                    data-testid="period-planning-period-select"
                  >
                    {reportingState.availablePeriods.length === 0 && <option value="">Нет периодов</option>}
                    {reportingState.availablePeriods.map((period) => (
                      <option key={period.id} value={period.id}>
                        {getReportingPeriodLabel(period)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="flex flex-wrap items-end gap-1.5">
                  <label className="flex items-center gap-1 text-[10px] text-brand-black/60">
                    <span>С</span>
                    <InlineDatePicker
                      value={customStartDate}
                      onChange={setCustomStartDate}
                      showIcon
                      ariaLabel="Дата начала периода"
                      triggerClassName="h-7 min-w-[122px] px-1.5 text-[11px]"
                      dayKeyPrefix="period-planning-custom-start"
                      triggerProps={{ "data-testid": "period-planning-custom-start" }}
                    />
                  </label>
                  <label className="flex items-center gap-1 text-[10px] text-brand-black/60">
                    <span>По</span>
                    <InlineDatePicker
                      value={customEndDate}
                      onChange={setCustomEndDate}
                      showIcon
                      ariaLabel="Дата окончания периода"
                      triggerClassName="h-7 min-w-[122px] px-1.5 text-[11px]"
                      dayKeyPrefix="period-planning-custom-end"
                      triggerProps={{ "data-testid": "period-planning-custom-end" }}
                    />
                  </label>
                </div>
              )}
            </div>

            {reportingState.emptyStateReason && kind !== "custom" && (
              <div className="rounded border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-700">
                {reportingState.emptyStateReason}
              </div>
            )}

            {currentRange && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-brand-gray/60 bg-surface-muted/30 px-2 py-1 text-[11px]">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[10px] text-brand-black/50">Диапазон</span>
                  <span className="font-medium text-brand-black">
                    {formatDateLabel(currentRange.startDate)} — {formatDateLabel(currentRange.endDate)}
                  </span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[10px] text-brand-black/50">Дней</span>
                  <span className="font-medium text-brand-black">{getPeriodPlanningRangeDurationDays(currentRange)}</span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[10px] text-brand-black/50">Граница фиксации</span>
                  <span className="font-medium text-brand-black">{formatDateLabel(currentRange.startDate)}</span>
                </div>
              </div>
            )}

            {!rangeIsValid && (
              <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                Дата окончания периода должна быть не раньше даты начала.
              </div>
            )}
          </div>

          <div className="rounded border border-brand-gray/60 bg-surface-muted/20 p-2">
            <label className="flex items-start gap-1.5 text-[11px] text-brand-black">
              <input
                type="checkbox"
                checked={freezeMode === "boundary"}
                onChange={(event) => setFreezeMode(event.target.checked ? "boundary" : "status")}
                className="mt-0.5 h-3.5 w-3.5 accent-brand-yellow"
                data-testid="period-planning-freeze-boundary"
              />
              <div>
                <span className="font-medium">Фиксировать всё до выбранной даты</span>
                <div className="mt-0.5 text-[10px] leading-snug text-brand-black/55">
                  <div className="font-medium text-brand-black/60">{freezeModeTitle}</div>
                  <ul className="mt-0.5 list-disc space-y-0 pl-3.5">
                    {freezeModeExplanationItems.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </label>
          </div>
        </div>
      </div>

      <div className="bb-panel">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-[240px] flex-1">
            <div className="text-xs font-semibold text-brand-black">Версия плана для сравнения</div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <select
                value={selectedBaselineVersionId}
                onChange={(event) => void handleSelectBaselineVersion(event.target.value)}
                className="h-8 min-w-[260px] rounded border border-brand-gray bg-white px-2 text-xs text-brand-black"
                data-testid="period-planning-baseline-version"
              >
                <option value="">Не выбрана</option>
                {planVersions.map((version) => (
                  <option key={version.id} value={version.id}>
                    {getPlanVersionKindLabel(version)} · {version.label} · {new Date(version.createdAt).toLocaleString("ru-RU")}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void handleSavePlanVersion()}
                disabled={!currentRange || isSnapshotBusy || disabled}
                className="inline-flex items-center gap-1 rounded border border-brand-black px-3 py-1.5 text-xs text-brand-black hover:bg-brand-black/10 disabled:cursor-not-allowed disabled:opacity-50"
                data-testid="period-planning-save-version"
              >
                {isSnapshotBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {isSnapshotBusy ? "Сохраняю…" : "Сохранить текущий план"}
              </button>
            </div>
          </div>

          <div className="grid min-w-[280px] flex-1 gap-2 sm:grid-cols-3">
            <div className="rounded border border-brand-gray/60 px-2 py-1.5">
              <div className="text-[10px] text-brand-black/50">Сдвиг дедлайна</div>
              <div className="text-xs font-semibold text-brand-black">
                {formatSignedCalendarDays(planComparison?.deadlineDeltaDays ?? null)}
              </div>
            </div>
            <div className="rounded border border-brand-gray/60 px-2 py-1.5">
              <div className="text-[10px] text-brand-black/50">Изменено задач</div>
              <div className="text-xs font-semibold text-brand-black">{planComparison?.changedTaskCount ?? "—"}</div>
            </div>
            <div className="rounded border border-brand-gray/60 px-2 py-1.5">
              <div className="text-[10px] text-brand-black/50">Сдвиг бюджета</div>
              <div
                className={`text-xs font-semibold ${
                  (planComparison?.plannedCostDelta ?? 0) > 0
                    ? "text-red-700"
                    : (planComparison?.plannedCostDelta ?? 0) < 0
                      ? "text-green-700"
                      : "text-brand-black"
                }`}
              >
                {planComparison ? formatSignedMoney(planComparison.plannedCostDelta) : "—"}
              </div>
            </div>
          </div>
        </div>
        {planComparison && planComparison.taskDeltas.length > 0 && (
          <div className="border-t border-brand-gray/60 px-4 py-2 text-[11px] text-brand-black/65">
            Больше всего сдвинулись:{" "}
            {planComparison.taskDeltas
              .slice(0, 3)
              .map((delta) => `${delta.taskName} (${formatSignedCalendarDays(delta.endDeltaDays)})`)
              .join(", ")}
          </div>
        )}
      </div>

      <div className="bb-panel" data-planning-section="constraints-budget">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-gray/60 px-4 py-3">
          <div>
            <div className="text-xs font-semibold text-brand-black">Бюджет периода</div>
            <div className="text-[10px] text-brand-black/55">
              {budgetSource === "planned"
                ? "Авто: подставлен текущий плановый бюджет; для цикла он разложен по неделям, для квартала — по циклам."
                : "Ручной бюджет: сумма раскладывается по неделям или циклам после вашего ввода."}
            </div>
          </div>
          <label className="flex items-center gap-2 text-[10px] text-brand-black/60">
            Общая сумма
            <input
              type="number"
              min="0"
              step="100"
              value={formatNumberInput(budgetTotal)}
              onChange={(event) => handleBudgetTotalChange(event.target.value)}
              className="h-8 w-32 rounded border border-brand-gray px-2 text-right text-xs text-brand-black"
              data-testid="period-planning-budget-total"
            />
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-brand-gray/60 bg-surface-muted/50 text-brand-black/60">
                <th className="px-3 py-2 text-left">Период</th>
                <th className="px-3 py-2 text-left">Даты</th>
                <th className="px-3 py-2 text-right">Бюджет</th>
              </tr>
            </thead>
            <tbody>
              {budgetRows.map((row) => (
                <tr key={row.id} className="border-b border-brand-gray/50">
                  <td className="px-3 py-2 text-brand-black">{row.label}</td>
                  <td className="px-3 py-2 text-brand-black/65">
                    {formatDateLabel(row.startDate)} — {formatDateLabel(row.endDate)}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={formatNumberInput(row.budget)}
                      onChange={(event) => handleBudgetRowChange(row.id, event.target.value)}
                      className="h-8 w-32 rounded border border-brand-gray px-2 text-right text-xs text-brand-black"
                      data-testid={`period-planning-budget-row-${row.id}`}
                    />
                  </td>
                </tr>
              ))}
              {budgetRows.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-3 py-4 text-center text-brand-black/45">
                    Для выбранного режима нет бюджетных под-периодов. Synthetic periods не создаются.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="bg-surface-muted/40 font-semibold text-brand-black">
                <td className="px-3 py-2" colSpan={2}>
                  Сумма
                </td>
                <td className="px-3 py-2 text-right" data-testid="period-planning-budget-sum">
                  {formatMoney(totalBudgetFromRows)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <div className="bb-panel" data-planning-section="constraints-availability">
        <div className="space-y-3 p-4">
          <div>
            <div className="text-xs font-semibold text-brand-black">Отсутствия сотрудников</div>
            <div className="mt-1 text-[10px] text-brand-black/55">
              Draft-отсутствия попадут в календарь только после apply.
            </div>
          </div>

          <div
            className="grid items-end gap-2 md:grid-cols-2 xl:grid-cols-[minmax(180px,1.5fr)_minmax(120px,0.8fr)_minmax(132px,0.7fr)_minmax(132px,0.7fr)_auto]"
            data-testid="period-planning-absence-form"
          >
            <label className="flex min-w-0 flex-col gap-1 text-[10px] text-brand-black/60">
              Сотрудник
              <select
                value={draftResourceId}
                onChange={(event) => setDraftResourceId(event.target.value)}
                className="h-9 w-full rounded border border-brand-gray bg-white px-2 text-xs text-brand-black"
                disabled={activeResources.length === 0}
                data-testid="period-planning-absence-resource"
              >
                {activeResources.length === 0 && <option value="">Нет активных сотрудников</option>}
                {activeResources.map((resource) => (
                  <option key={resource.id} value={resource.id}>
                    {getResourceLabel(resource, resource.id)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-0 flex-col gap-1 text-[10px] text-brand-black/60">
              Тип
              <select
                value={draftType}
                onChange={(event) => setDraftType(event.target.value as PeriodPlanningAvailabilityType)}
                className="h-9 w-full rounded border border-brand-gray bg-white px-2 text-xs text-brand-black"
                data-testid="period-planning-absence-type"
              >
                {ABSENCE_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-0 flex-col gap-1 text-[10px] text-brand-black/60">
              С
              <InlineDatePicker
                value={draftStartDate}
                onChange={setDraftStartDate}
                showIcon
                ariaLabel="Дата начала отсутствия"
                triggerClassName="h-9 w-full min-w-[132px] justify-start"
                dayKeyPrefix="period-planning-absence-start"
                triggerProps={{ "data-testid": "period-planning-absence-start" }}
              />
            </label>
            <label className="flex min-w-0 flex-col gap-1 text-[10px] text-brand-black/60">
              По
              <InlineDatePicker
                value={draftEndDate}
                onChange={setDraftEndDate}
                showIcon
                ariaLabel="Дата окончания отсутствия"
                triggerClassName="h-9 w-full min-w-[132px] justify-start"
                dayKeyPrefix="period-planning-absence-end"
                triggerProps={{ "data-testid": "period-planning-absence-end" }}
              />
            </label>
            <button
              type="button"
              onClick={handleAddAvailabilityDraft}
              disabled={!draftResourceId || disabled}
              className="inline-flex h-9 items-center justify-center gap-1 whitespace-nowrap rounded border border-brand-black px-3 text-xs text-brand-black hover:bg-brand-black/10 disabled:cursor-not-allowed disabled:opacity-50"
              data-testid="period-planning-add-absence"
            >
              <Plus className="h-3.5 w-3.5" />
              Добавить отсутствие
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-brand-gray/60 bg-surface-muted/50 text-brand-black/60">
                  <th className="px-3 py-2 text-left">Сотрудник</th>
                  <th className="px-3 py-2 text-left">Тип</th>
                  <th className="px-3 py-2 text-left">Даты</th>
                  <th className="px-3 py-2 text-right">Действие</th>
                </tr>
              </thead>
              <tbody>
                {availabilityDrafts.map((draft) => {
                  const resource = snapshot.resources.find((item) => item.id === draft.resourceId);
                  const typeLabel = ABSENCE_TYPE_OPTIONS.find((option) => option.value === draft.type)?.label ?? draft.type;
                  return (
                    <tr key={draft.id} className="border-b border-brand-gray/50">
                      <td className="px-3 py-2 text-brand-black">{getResourceLabel(resource, draft.resourceId)}</td>
                      <td className="px-3 py-2 text-brand-black/65">{typeLabel}</td>
                      <td className="px-3 py-2 text-brand-black/65">
                        {formatDateLabel(draft.startDate)} — {formatDateLabel(draft.endDate)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setAvailabilityDrafts((drafts) => drafts.filter((item) => item.id !== draft.id));
                            setPreview(null);
                            setPreviewFingerprint("");
                            setReviewConfirmed(false);
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-brand-gray text-brand-black hover:bg-surface-muted"
                          aria-label="Удалить draft-отсутствие"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {availabilityDrafts.length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-3 py-3 text-center text-brand-black/45"
                      data-testid="period-planning-absence-empty-row"
                    >
                      Пока нет draft-отсутствий.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="bb-panel relative overflow-visible md:grid md:grid-cols-[minmax(0,1fr)_280px] md:items-start" data-planning-section="preview-apply">
        <aside className={`${preview ? "flex" : "hidden md:flex"} sticky bottom-0 z-20 flex-wrap items-center justify-between gap-3 border-b border-brand-gray/60 bg-white px-4 py-3 md:bottom-auto md:top-0 md:col-start-2 md:row-start-1 md:flex-col md:items-stretch md:border-b-0 md:border-l`} data-testid="period-planning-action-rail">
          <div>
            <div className="text-xs font-semibold text-brand-black">Preview</div>
            <div className="text-[10px] text-brand-black/55">
              Бюджет периода — жесткое ограничение: дефицит блокирует apply так же, как invalid/unfixable schedule.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {previewIsStale && <span className="text-[10px] text-amber-700">Preview устарел</span>}
            <button
              type="button"
              onClick={() => void handleBuildPreview()}
              disabled={!currentRequest || isPreviewBusy || disabled}
              aria-busy={isPreviewBusy}
              className={`inline-flex items-center gap-1 rounded border border-brand-black px-3 py-1.5 text-xs text-brand-black hover:bg-brand-black/10 disabled:cursor-not-allowed disabled:opacity-50 ${
                isPreviewBusy ? "cursor-wait opacity-60" : ""
              }`}
              data-testid="period-planning-preview"
            >
              {isPreviewBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              {isPreviewBusy ? "Считаю preview…" : "Построить preview"}
            </button>
            <button
              type="button"
              onClick={() => void handleApply()}
              disabled={!preview || previewIsStale || !preview.applyAllowed || !reviewConfirmed || isApplyBusy || disabled}
              aria-busy={isApplyBusy}
              className={`inline-flex items-center gap-1 rounded bg-brand-black px-3 py-1.5 text-xs text-white hover:bg-brand-black/80 disabled:cursor-not-allowed disabled:opacity-50 ${
                isApplyBusy ? "cursor-wait opacity-60" : ""
              }`}
              data-testid="period-planning-apply"
            >
              {isApplyBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              {isApplyBusy ? "Сохраняю…" : "Применить"}
            </button>
          </div>
        </aside>

        <div className="min-w-0 md:col-start-1 md:row-start-1">

        {!preview ? (
          <StateBlock
            className="m-4"
            title="Preview ещё не построен"
            reason="Проверьте период и ограничения, затем рассчитайте новый дедлайн, дефициты и список изменений."
            action={(
              <button
                type="button"
                onClick={() => void handleBuildPreview()}
                disabled={!currentRequest || isPreviewBusy || disabled}
                className="inline-flex items-center gap-1 rounded bg-brand-black px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 md:hidden"
              >
                {isPreviewBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" />}
                {isPreviewBusy ? "Считаю preview…" : "Построить preview"}
              </button>
            )}
          />
        ) : (
          <div className="space-y-4 p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded border border-brand-gray/60 px-3 py-2">
                <div className="text-[10px] text-brand-black/50">Старый дедлайн</div>
                <div className="text-sm font-semibold text-brand-black">{formatDateLabel(preview.oldDeadline)}</div>
              </div>
              <div className="rounded border border-brand-gray/60 px-3 py-2">
                <div className="text-[10px] text-brand-black/50">Новый прогноз</div>
                <div className="text-sm font-semibold text-brand-black">{formatDateLabel(preview.newDeadline)}</div>
              </div>
              <div className="rounded border border-brand-gray/60 px-3 py-2">
                <div className="text-[10px] text-brand-black/50">Статус apply</div>
                <div
                  className={
                    !preview.applyAllowed || previewIsStale
                      ? "text-sm font-semibold text-red-700"
                      : reviewConfirmed
                        ? "text-sm font-semibold text-green-700"
                        : "text-sm font-semibold text-amber-700"
                  }
                >
                  {!preview.applyAllowed
                    ? "Заблокирован"
                    : previewIsStale
                      ? "Preview устарел"
                      : reviewConfirmed
                        ? "Готов к apply"
                        : "Нужно подтверждение"}
                </div>
              </div>
            </div>

            {reviewConfirmed && !previewIsStale && (
              <div
                className="rounded border border-green-200 bg-green-50 px-3 py-2 text-xs font-medium text-green-800"
                data-testid="period-planning-verified-summary"
              >
                {getVerifiedPreviewSummary(preview)}
              </div>
            )}

            {preview.applyBlockedReason && (
              <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {preview.applyBlockedReason}
              </div>
            )}

            <div
              className="rounded border border-brand-gray/60 bg-white px-3 py-3 text-xs text-brand-black"
              data-testid="period-planning-decision-review"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">PM-проверка перед apply</div>
                  <div className="mt-1 text-brand-black/65">{preview.decisionReview.agreementText}</div>
                </div>
                <span
                  className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                    reviewConfirmed
                      ? "border-green-200 bg-green-50 text-green-700"
                      : "border-amber-200 bg-amber-50 text-amber-700"
                  }`}
                >
                  {reviewConfirmed ? "Согласовано" : "Ждет проверки"}
                </span>
              </div>

              <div className="mt-3 grid gap-2 md:grid-cols-3">
                {preview.decisionReview.items.map((item) => (
                  <div key={item.id} className={`rounded border px-2 py-2 ${getDecisionReviewItemClassName(item.status)}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold">{item.label}</div>
                      <div className="text-[10px] font-semibold uppercase tracking-normal">
                        {getDecisionReviewStatusLabel(item.status)}
                      </div>
                    </div>
                    <div className="mt-1 leading-snug">{item.detail}</div>
                  </div>
                ))}
              </div>

              <div className="mt-3 rounded border border-brand-gray/60 bg-white px-2 py-2 text-[11px] text-brand-black/70">
                <span className="font-semibold text-brand-black">Расчет:</span> {getCalculationModeDetail(preview)}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded border border-brand-gray/60 bg-surface-muted/30 px-2 py-2 text-[11px] text-brand-black">
                <span>
                  Проверка выполняется в readonly Gantt-preview. После кнопки «Проверено» apply включится здесь.
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewDialogOpen(true)}
                  disabled={disabled}
                  className="inline-flex items-center gap-1 rounded border border-brand-black px-2 py-1 text-[11px] text-brand-black hover:bg-brand-black/10 disabled:cursor-not-allowed disabled:opacity-50"
                  data-testid="period-planning-open-preview-dialog"
                >
                  <Play className="h-3 w-3" />
                  Открыть Gantt-preview
                </button>
              </div>
            </div>

            <div
              className="rounded border border-sky-200 bg-sky-50/60 px-3 py-3 text-xs text-brand-black"
              data-testid="period-planning-deadline-explanation"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">За счет чего изменился дедлайн</div>
                  <div className="mt-1 text-brand-black/70">{getDeadlineExplanationSummary(preview)}</div>
                  <div className="mt-1 text-[11px] leading-snug text-brand-black/60">
                    Слева показаны задачи, которые сильнее всего подвинули прогноз. Справа показан новый хвост проекта:
                    задачи, которые теперь заканчиваются последними и держат итоговый дедлайн.
                  </div>
                </div>
                {preview.deadlineExplanation.deltaCalendarDays !== null && (
                  <div
                    className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                      preview.deadlineExplanation.status === "shortened"
                        ? "border-green-200 bg-green-50 text-green-700"
                        : preview.deadlineExplanation.status === "extended"
                          ? "border-red-200 bg-red-50 text-red-700"
                          : "border-brand-gray bg-white text-brand-black/70"
                    }`}
                  >
                    Δ {preview.deadlineExplanation.deltaCalendarDays > 0 ? "+" : ""}
                    {preview.deadlineExplanation.deltaCalendarDays} дн.
                  </div>
                )}
              </div>

              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <div>
                  <div className="mb-1 font-semibold text-brand-black">
                    {preview.deadlineExplanation.status === "extended" ? "Главные причины задержки" : "Главные причины ускорения"}
                  </div>
                  <div className="mb-2 text-[10px] leading-snug text-brand-black/55">
                    В каждой карточке показано, почему старая дата не удержала задачу на месте: фиксация, зависимости,
                    исполнитель и объем работ.
                  </div>
                  {(preview.deadlineExplanation.status === "extended"
                    ? preview.deadlineExplanation.topDelayedTasks
                    : preview.deadlineExplanation.topEarlierTasks
                  ).length > 0 ? (
                    <div className="space-y-1.5">
                      {(preview.deadlineExplanation.status === "extended"
                        ? preview.deadlineExplanation.topDelayedTasks
                        : preview.deadlineExplanation.topEarlierTasks
                      ).map((driver) => (
                        <div
                          key={`deadline-driver-${driver.taskId}`}
                          className="rounded border border-sky-200 bg-white px-2 py-1.5"
                        >
                          <div className="font-medium text-brand-black">{driver.taskName}</div>
                          <div className="mt-0.5 text-[11px] text-brand-black/65">
                            Было {formatDateLabel(driver.previousEndDate)} → стало {formatDateLabel(driver.nextEndDate)} ·{" "}
                            {getDeadlineDriverDeltaLabel(driver)}
                          </div>
                          <div className="mt-0.5 text-[10px] text-brand-black/50">{driver.reason}</div>
                          <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-brand-black/55">
                            <span className="rounded bg-sky-50 px-1.5 py-0.5">Статус: {getDeadlineDriverStatusLabel(driver)}</span>
                            <span className="rounded bg-sky-50 px-1.5 py-0.5">Фиксация: {getDeadlineDriverScopeLabel(driver)}</span>
                            <span className="rounded bg-sky-50 px-1.5 py-0.5">Объем: {formatWorkHours(driver.workHours)}</span>
                            <span className="rounded bg-sky-50 px-1.5 py-0.5">Зависимости: {driver.dependencyCount}</span>
                            <span className="rounded bg-sky-50 px-1.5 py-0.5">
                              Исполнитель: {driver.resourceName ?? "не назначен"}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] leading-snug text-brand-black/70">{driver.explanation}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded border border-sky-200 bg-white px-2 py-2 text-brand-black/55">
                      Нет отдельных задач с таким сдвигом.
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-1 font-semibold text-brand-black">Что теперь держит новый дедлайн</div>
                  <div className="mb-2 text-[10px] leading-snug text-brand-black/55">
                    Это задачи с самой поздней датой окончания после пересчета. Именно их нужно смотреть как текущий
                    критический хвост.
                  </div>
                  {preview.deadlineExplanation.deadlineHolderTasks.length > 0 ? (
                    <div className="space-y-1.5">
                      {preview.deadlineExplanation.deadlineHolderTasks.map((driver) => (
                        <div
                          key={`deadline-holder-${driver.taskId}`}
                          className="rounded border border-sky-200 bg-white px-2 py-1.5"
                        >
                          <div className="font-medium text-brand-black">{driver.taskName}</div>
                          <div className="mt-0.5 text-[11px] text-brand-black/65">
                            Заканчивается {formatDateLabel(driver.nextEndDate)} · было {formatDateLabel(driver.previousEndDate)}
                          </div>
                          <div className="mt-0.5 text-[10px] text-brand-black/50">{driver.reason}</div>
                          <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-brand-black/55">
                            <span className="rounded bg-sky-50 px-1.5 py-0.5">Статус: {getDeadlineDriverStatusLabel(driver)}</span>
                            <span className="rounded bg-sky-50 px-1.5 py-0.5">Фиксация: {getDeadlineDriverScopeLabel(driver)}</span>
                            <span className="rounded bg-sky-50 px-1.5 py-0.5">Объем: {formatWorkHours(driver.workHours)}</span>
                            <span className="rounded bg-sky-50 px-1.5 py-0.5">Зависимости: {driver.dependencyCount}</span>
                            <span className="rounded bg-sky-50 px-1.5 py-0.5">
                              Исполнитель: {driver.resourceName ?? "не назначен"}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] leading-snug text-brand-black/70">{driver.explanation}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded border border-sky-200 bg-white px-2 py-2 text-brand-black/55">
                      Новый дедлайн не привязан к отдельной задаче из текущего среза.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {(preview.warnings.length > 0 || preview.bottleneck || preview.recommendations.length > 0) && (
              <div className="grid gap-3 xl:grid-cols-3">
                <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <div className="mb-1 font-semibold">Дефициты / предупреждения</div>
                  {preview.warnings.length > 0 ? (
                    <ul className="space-y-1">
                      {preview.warnings.map((warning, index) => (
                        <li key={`${warning}-${index}`}>{warning}</li>
                      ))}
                    </ul>
                  ) : (
                    <div>Нет предупреждений.</div>
                  )}
                </div>
                <div className="rounded border border-brand-gray/60 px-3 py-2 text-xs text-brand-black/70">
                  <div className="mb-1 font-semibold text-brand-black">Узкое место</div>
                  <div>{preview.bottleneck || "Не выявлено."}</div>
                </div>
                <div className="rounded border border-brand-gray/60 px-3 py-2 text-xs text-brand-black/70">
                  <div className="mb-1 font-semibold text-brand-black">Рекомендации</div>
                  {preview.recommendations.length > 0 ? (
                    <ul className="space-y-1">
                      {preview.recommendations.slice(0, 4).map((recommendation, index) => (
                        <li key={`${recommendation}-${index}`}>{recommendation}</li>
                      ))}
                    </ul>
                  ) : (
                    <div>Нет рекомендаций.</div>
                  )}
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-brand-gray/60 bg-surface-muted/50 text-brand-black/60">
                    <th className="px-3 py-2 text-left">Период</th>
                    <th className="px-3 py-2 text-right">Лимит</th>
                    <th className="px-3 py-2 text-right">Команда</th>
                    <th className="px-3 py-2 text-right">Сервисы</th>
                    <th className="px-3 py-2 text-right">Итого</th>
                    <th className="px-3 py-2 text-right">Остаток</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.budgetDiagnostics.map((diagnostic) => (
                    <tr key={diagnostic.id} className="border-b border-brand-gray/50">
                      <td className="px-3 py-2 text-brand-black">{diagnostic.label}</td>
                      <td className="px-3 py-2 text-right text-brand-black/70">{formatMoney(diagnostic.budgetLimit)}</td>
                      <td className="px-3 py-2 text-right text-brand-black/70">{formatMoney(diagnostic.laborCost)}</td>
                      <td className="px-3 py-2 text-right text-brand-black/70">{formatMoney(diagnostic.serviceCost)}</td>
                      <td className="px-3 py-2 text-right text-brand-black/70">{formatMoney(diagnostic.totalCost)}</td>
                      <td
                        className={`px-3 py-2 text-right ${
                          diagnostic.remainingBudget < 0 ? "text-red-600" : "text-green-700"
                        }`}
                      >
                        {formatMoney(diagnostic.remainingBudget)}
                      </td>
                    </tr>
                  ))}
                  {preview.budgetDiagnostics.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-4 text-center text-brand-black/45">
                        Бюджетные diagnostics отсутствуют.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-brand-gray/60 bg-surface-muted/50 text-brand-black/60">
                    <th className="px-3 py-2 text-left">Задача</th>
                    <th className="px-3 py-2 text-left">Было</th>
                    <th className="px-3 py-2 text-left">Стало</th>
                    <th className="px-3 py-2 text-left">Причина</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.taskChanges.slice(0, 20).map((change) => (
                    <tr key={change.taskId} className="border-b border-brand-gray/50">
                      <td className="px-3 py-2 text-brand-black">{change.taskName}</td>
                      <td className="px-3 py-2 text-brand-black/65">
                        {formatDateLabel(change.previousStartDate)} — {formatDateLabel(change.previousEndDate)}
                      </td>
                      <td className="px-3 py-2 text-brand-black/65">
                        {formatDateLabel(change.nextStartDate)} — {formatDateLabel(change.nextEndDate)}
                      </td>
                      <td className="px-3 py-2 text-brand-black/65">{change.reason}</td>
                    </tr>
                  ))}
                  {preview.taskChanges.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-3 py-4 text-center text-brand-black/45">
                        Изменения задач не найдены.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {preview.taskChanges.length > 20 && (
                <div className="px-3 py-2 text-[10px] text-brand-black/55">
                  Показаны первые 20 из {preview.taskChanges.length} изменений.
                </div>
              )}
            </div>
          </div>
        )}
        </div>
      </div>

      <div className="bb-panel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-gray/60 px-4 py-3">
          <div>
            <div className="text-xs font-semibold text-brand-black">История replan</div>
            <div className="text-[10px] text-brand-black/55">
              Replan хранит операцию и связанные версии плана; восстановление состояния остается в общем save/load.
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshHistory()}
            className="inline-flex items-center gap-1 rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-surface-muted"
          >
            <RefreshCw className="h-3 w-3" />
            История
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-brand-gray/60 bg-surface-muted/50 text-brand-black/60">
                <th className="px-3 py-2 text-left">Дата</th>
                <th className="px-3 py-2 text-left">Период</th>
                <th className="px-3 py-2 text-right">Бюджет</th>
                <th className="px-3 py-2 text-left">Дедлайн</th>
                <th className="px-3 py-2 text-left">Статус</th>
              </tr>
            </thead>
            <tbody>
              {history.map((item) => (
                  <tr key={item.id} className="border-b border-brand-gray/50">
                    <td className="px-3 py-2 text-brand-black/65">
                      {new Date(item.createdAt).toLocaleString("ru-RU")}
                    </td>
                    <td className="px-3 py-2 text-brand-black">
                      {item.periodLabel}
                      <div className="text-[10px] text-brand-black/50">
                        {formatDateLabel(item.startDate)} — {formatDateLabel(item.endDate)}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right text-brand-black/70">{formatMoney(item.budgetTotal)}</td>
                    <td className="px-3 py-2 text-brand-black/65">
                      {formatDateLabel(item.oldDeadline)} → {formatDateLabel(item.newDeadline)}
                    </td>
                    <td className="px-3 py-2 text-brand-black/65">
                      {item.status === "rolled_back" ? "Откатан через legacy rollback" : "Применен"}
                    </td>
                  </tr>
                ))}
              {history.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-brand-black/45">
                    История replan пока пуста.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
