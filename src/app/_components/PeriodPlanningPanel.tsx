"use client";

import { Check, Loader2, Play, Plus, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import InlineDatePicker from "@/app/_components/InlineDatePicker";
import {
  applyPeriodReplan,
  listPeriodReplans,
  loadProjectState,
  rollbackPeriodReplan,
  type PeriodReplanSummary,
} from "@/lib/api";
import { applyPeriodPlanScheduleToSnapshot, type ApplyPeriodPlanResult } from "@/lib/period-planning/applyPeriodPlan";
import {
  createCustomPeriodPlanningRange,
  createPeriodPlanningBudgetRows,
  createPeriodPlanningRangeFromReportingPeriod,
  getPeriodPlanningRangeDurationDays,
  resolvePeriodPlanningReportingPeriods,
  updatePeriodPlanningBudgetRow,
} from "@/lib/period-planning/budgetBreakdown";
import { calculatePeriodPlanPreview } from "@/lib/period-planning/calculatePeriodPlanPreview";
import { calculatePeriodPlanScenarioSchedule } from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import type {
  PeriodPlanningAvailabilityDraft,
  PeriodPlanningAvailabilityType,
  PeriodPlanningBudgetRow,
  PeriodPlanningFreezeMode,
  PeriodPlanningKind,
  PeriodPlanningPreview,
  PeriodPlanningRequest,
} from "@/lib/period-planning/types";
import type { ProjectSnapshot, ReportingPeriod } from "@/lib/types";

type PeriodPlanningPanelProps = {
  projectId?: string;
  snapshot: ProjectSnapshot;
  onSnapshotApplied: (snapshot: ProjectSnapshot) => void;
  disabled?: boolean;
};

type PeriodPlanningApplyCalculation =
  | { ok: true; result: Extract<ApplyPeriodPlanResult, { ok: true }> }
  | { ok: false; reason: string };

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

const normalizeBudgetInput = (value: string): number => {
  const parsed = Number(value);
  return Math.max(0, Number.isFinite(parsed) ? parsed : 0);
};

const waitForUiPaint = () =>
  new Promise<void>((resolve) => {
    if (typeof window === "undefined") {
      resolve();
      return;
    }
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
  });

const calculatePeriodPlanApplication = (
  snapshot: ProjectSnapshot,
  request: PeriodPlanningRequest,
): PeriodPlanningApplyCalculation => {
  const { slice, result } = calculatePeriodPlanScenarioSchedule({ snapshot, request });

  if (!result) {
    return { ok: false, reason: "Scenario engine не вернул расписание для применения." };
  }

  const unfixableErrors = result.unfixableErrors.length > 0
    ? result.unfixableErrors
    : result.schedule.unfixableErrors ?? [];
  if (unfixableErrors.length > 0) {
    return { ok: false, reason: unfixableErrors[0]?.message ?? "Расчет содержит неисправимые ошибки." };
  }

  const applyResult = applyPeriodPlanScheduleToSnapshot({
    snapshot,
    slice,
    schedule: result.schedule,
    freezeBoundary: request.freezeBoundary,
  });

  if (!applyResult.ok) {
    return { ok: false, reason: applyResult.reason };
  }

  return { ok: true, result: applyResult };
};

const getReportingPeriodLabel = (period: ReportingPeriod): string =>
  `${period.label} · ${formatDateLabel(formatDateKey(period.startDate))}-${formatDateLabel(formatDateKey(period.endDate))}`;

const getResourceLabel = (resource: ProjectSnapshot["resources"][number] | undefined, fallback: string): string => {
  if (!resource) return fallback;
  const fullName = `${resource.firstName} ${resource.lastName}`.trim();
  return resource.nickname || fullName || fallback;
};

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
  const [freezeMode, setFreezeMode] = useState<PeriodPlanningFreezeMode>("boundary");
  const [availabilityDrafts, setAvailabilityDrafts] = useState<PeriodPlanningAvailabilityDraft[]>([]);
  const [draftResourceId, setDraftResourceId] = useState("");
  const [draftStartDate, setDraftStartDate] = useState<Date | null>(() => todayRef.current);
  const [draftEndDate, setDraftEndDate] = useState<Date | null>(() => todayRef.current);
  const [draftType, setDraftType] = useState<PeriodPlanningAvailabilityType>("vacation");
  const [preview, setPreview] = useState<PeriodPlanningPreview | null>(null);
  const [previewFingerprint, setPreviewFingerprint] = useState("");
  const [history, setHistory] = useState<PeriodReplanSummary[]>([]);
  const [isPreviewBusy, setIsPreviewBusy] = useState(false);
  const [isApplyBusy, setIsApplyBusy] = useState(false);
  const [isRollbackBusy, setIsRollbackBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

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
    (totalBudget: number) =>
      createPeriodPlanningBudgetRows({
        kind,
        selectedPeriod,
        reportingPeriods: snapshot.reportingPeriods,
        totalBudget,
        customRange: currentRange,
      }),
    [currentRange, kind, selectedPeriod, snapshot.reportingPeriods],
  );

  const budgetStructureKey = `${kind}:${currentRange?.id ?? ""}:${currentRange?.startDate ?? ""}:${currentRange?.endDate ?? ""}:${selectedPeriod?.id ?? ""}:${snapshot.reportingPeriods.length}`;

  useEffect(() => {
    setBudgetRows(buildBudgetRows(budgetTotalRef.current));
    setPreview(null);
    setPreviewFingerprint("");
  }, [budgetStructureKey, buildBudgetRows]);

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
  const latestActiveReplanId = useMemo(
    () => history.find((item) => item.status === "applied")?.id ?? null,
    [history],
  );
  const freezeBoundaryLabel = currentRange ? formatDateLabel(currentRange.startDate) : "выбранной даты";
  const freezeModeTitle =
    freezeMode === "boundary" ? "Сейчас включена фиксация по дате." : "Сейчас включена фиксация по статусам.";
  const freezeModeExplanationItems =
    freezeMode === "boundary"
      ? [
          `До ${freezeBoundaryLabel}: завершенные раньше работы не меняются.`,
          `С ${freezeBoundaryLabel} и позже: план пересчитывается с учетом бюджета и отсутствий.`,
          "Начатые раньше: прошлое сохраняется, пересчитывается остаток.",
        ]
      : [
          "done: не меняются.",
          "in progress: прошлое сохраняется, пересчитывается остаток.",
          "todo: пересчитываются целиком.",
        ];
  const totalBudgetFromRows = useMemo(
    () => Number(budgetRows.reduce((sum, row) => sum + row.budget, 0).toFixed(2)),
    [budgetRows],
  );

  const refreshHistory = useCallback(async () => {
    const items = await listPeriodReplans(projectId);
    setHistory(items);
  }, [projectId]);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  const handleBudgetTotalChange = (value: string) => {
    const nextTotal = normalizeBudgetInput(value);
    budgetTotalRef.current = nextTotal;
    setBudgetTotal(nextTotal);
    setBudgetRows(buildBudgetRows(nextTotal));
    setPreview(null);
    setPreviewFingerprint("");
  };

  const handleBudgetRowChange = (rowId: string, value: string) => {
    const updated = updatePeriodPlanningBudgetRow(budgetRows, rowId, normalizeBudgetInput(value));
    budgetTotalRef.current = updated.totalBudget;
    setBudgetRows(updated.rows);
    setBudgetTotal(updated.totalBudget);
    setPreview(null);
    setPreviewFingerprint("");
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
    } catch (error) {
      setPreview(null);
      setPreviewFingerprint("");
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
    setIsApplyBusy(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      await waitForUiPaint();
      const calculation = calculatePeriodPlanApplication(snapshot, currentRequest);
      if (!calculation.ok) {
        setErrorMessage(`Нельзя применить: ${calculation.reason}`);
        return;
      }
      await applyPeriodReplan(
        {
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
            changedTaskIds: calculation.result.changedTaskIds,
            taskChanges: preview.taskChanges,
            budgetDiagnostics: preview.budgetDiagnostics,
          },
          beforeSnapshot: snapshot,
          afterProjectState: calculation.result.snapshot,
        },
        projectId,
      );
      onSnapshotApplied(calculation.result.snapshot);
      setAvailabilityDrafts([]);
      setPreview(null);
      setPreviewFingerprint("");
      setNoticeMessage("Replan применен и сохранен.");
      await refreshHistory();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Не удалось применить replan.");
    } finally {
      setIsApplyBusy(false);
    }
  };

  const handleRollback = async (item: PeriodReplanSummary) => {
    if (item.id !== latestActiveReplanId) return;
    const confirmed = window.confirm(
      "Откат восстановит проект к состоянию до этого replan. Ручные изменения после replan будут потеряны. Продолжить?",
    );
    if (!confirmed) return;
    setIsRollbackBusy(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      await rollbackPeriodReplan(item.id, projectId);
      const bundle = await loadProjectState(projectId);
      if (bundle?.state) {
        onSnapshotApplied(bundle.state);
      }
      setPreview(null);
      setPreviewFingerprint("");
      setNoticeMessage("Последний replan откачен, состояние проекта восстановлено.");
      await refreshHistory();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Не удалось откатить replan.");
    } finally {
      setIsRollbackBusy(false);
    }
  };

  return (
    <div className="space-y-4 p-4 xl:p-6" data-testid="period-planning-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-brand-black">Планирование периода</h3>
          <div className="mt-1 text-[10px] text-brand-black/60">
            Пересчет будущей части проекта через общий scenario planning engine.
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

      {(errorMessage || noticeMessage) && (
        <div
          className={`rounded border px-3 py-2 text-xs ${
            errorMessage
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-green-200 bg-green-50 text-green-700"
          }`}
          data-testid="period-planning-message"
        >
          {errorMessage || noticeMessage}
        </div>
      )}

      <div className="bb-panel">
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-gray/60 px-4 py-3">
          <div>
            <div className="text-xs font-semibold text-brand-black">Бюджет периода</div>
            <div className="text-[10px] text-brand-black/55">
              Для цикла сумма раскладывается по неделям, для квартала — по циклам.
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

      <div className="bb-panel">
        <div className="grid gap-4 p-4 xl:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)]">
          <div className="space-y-3">
            <div>
              <div className="text-xs font-semibold text-brand-black">Отсутствия сотрудников</div>
              <div className="mt-1 text-[10px] text-brand-black/55">
                Draft-отсутствия попадут в календарь только после apply.
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
              <label className="flex flex-col gap-1 text-[10px] text-brand-black/60">
                Сотрудник
                <select
                  value={draftResourceId}
                  onChange={(event) => setDraftResourceId(event.target.value)}
                  className="rounded border border-brand-gray bg-white px-2 py-2 text-xs text-brand-black"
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
              <label className="flex flex-col gap-1 text-[10px] text-brand-black/60">
                Тип
                <select
                  value={draftType}
                  onChange={(event) => setDraftType(event.target.value as PeriodPlanningAvailabilityType)}
                  className="rounded border border-brand-gray bg-white px-2 py-2 text-xs text-brand-black"
                  data-testid="period-planning-absence-type"
                >
                  {ABSENCE_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-brand-black/60">
                С
                <InlineDatePicker
                  value={draftStartDate}
                  onChange={setDraftStartDate}
                  showIcon
                  ariaLabel="Дата начала отсутствия"
                  triggerClassName="h-9 min-w-[150px]"
                  dayKeyPrefix="period-planning-absence-start"
                  triggerProps={{ "data-testid": "period-planning-absence-start" }}
                />
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-brand-black/60">
                По
                <InlineDatePicker
                  value={draftEndDate}
                  onChange={setDraftEndDate}
                  showIcon
                  ariaLabel="Дата окончания отсутствия"
                  triggerClassName="h-9 min-w-[150px]"
                  dayKeyPrefix="period-planning-absence-end"
                  triggerProps={{ "data-testid": "period-planning-absence-end" }}
                />
              </label>
            </div>
            <button
              type="button"
              onClick={handleAddAvailabilityDraft}
              disabled={!draftResourceId || disabled}
              className="inline-flex items-center gap-1 rounded border border-brand-black px-3 py-1.5 text-xs text-brand-black hover:bg-brand-black/10 disabled:cursor-not-allowed disabled:opacity-50"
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
                    <td colSpan={4} className="px-3 py-4 text-center text-brand-black/45">
                      Пока нет draft-отсутствий.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="bb-panel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-gray/60 px-4 py-3">
          <div>
            <div className="text-xs font-semibold text-brand-black">Preview</div>
            <div className="text-[10px] text-brand-black/55">
              Дефицит бюджета не блокирует apply, но invalid/unfixable schedule блокирует.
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
              disabled={!preview || previewIsStale || !preview.applyAllowed || isApplyBusy || disabled}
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
        </div>

        {!preview ? (
          <div className="px-4 py-6 text-center text-xs text-brand-black/45">
            Постройте preview, чтобы увидеть новый дедлайн, дефициты, узкие места и список изменений.
          </div>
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
                <div className={preview.applyAllowed ? "text-sm font-semibold text-green-700" : "text-sm font-semibold text-red-700"}>
                  {preview.applyAllowed ? "Доступен" : "Заблокирован"}
                </div>
              </div>
            </div>

            {preview.applyBlockedReason && (
              <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {preview.applyBlockedReason}
              </div>
            )}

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

      <div className="bb-panel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-gray/60 px-4 py-3">
          <div>
            <div className="text-xs font-semibold text-brand-black">История replan</div>
            <div className="text-[10px] text-brand-black/55">
              Rollback доступен только для последнего активного replan.
            </div>
          </div>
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
                <th className="px-3 py-2 text-right">Rollback</th>
              </tr>
            </thead>
            <tbody>
              {history.map((item) => {
                const canRollback = item.id === latestActiveReplanId && item.status === "applied";
                return (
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
                      {item.status === "rolled_back" ? "Откатан" : canRollback ? "Последний активный" : "Только просмотр"}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => void handleRollback(item)}
                        disabled={!canRollback || isRollbackBusy || disabled}
                        className="inline-flex items-center gap-1 rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
                        data-testid={`period-planning-rollback-${item.id}`}
                      >
                        <RotateCcw className="h-3 w-3" />
                        Откатить
                      </button>
                    </td>
                  </tr>
                );
              })}
              {history.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-brand-black/45">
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
