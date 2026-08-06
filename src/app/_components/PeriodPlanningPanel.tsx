"use client";

import { Loader2, Play, Plus, RefreshCw, Trash2 } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import InlineDatePicker from "@/app/_components/InlineDatePicker";
import PeriodPlanningPreviewDialog from "@/app/_components/PeriodPlanningPreviewDialog";
import { StateBlock } from "@/app/_components/ui";
import {
  applyPeriodReplan,
  comparePeriodPlanPreview,
  listPeriodReplans,
  type PeriodPlanApprovalPreview,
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
  onSnapshotApplied: (snapshot: ProjectSnapshot, projectRevision?: number) => void;
  disabled?: boolean;
  projectRevision?: number;
  workspaceSaveStatus?: "saved" | "dirty" | "saving" | "error" | "conflict";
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

const normalizeBudgetInput = (value: string): number => {
  const parsed = Number(value);
  return Math.max(0, Number.isFinite(parsed) ? parsed : 0);
};

const getBudgetRowsTotal = (rows: PeriodPlanningBudgetRow[]): number =>
  Number(rows.reduce((sum, row) => sum + row.budget, 0).toFixed(2));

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

const createApprovalIdempotencyKey = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `period-plan-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

export default function PeriodPlanningPanel({
  projectId,
  snapshot,
  onSnapshotApplied,
  disabled = false,
  projectRevision = 0,
  workspaceSaveStatus = "saved",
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
  const [approvalPreview, setApprovalPreview] = useState<PeriodPlanApprovalPreview | null>(null);
  const [approvalIdempotencyKey, setApprovalIdempotencyKey] = useState("");
  const [previewFingerprint, setPreviewFingerprint] = useState("");
  const [previewDialogOpen, setPreviewDialogOpen] = useState(false);
  const [history, setHistory] = useState<PeriodReplanSummary[]>([]);
  const [isPreviewBusy, setIsPreviewBusy] = useState(false);
  const [isApplyBusy, setIsApplyBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  useEffect(() => {
    setPreview(null);
    setApprovalPreview(null);
    setApprovalIdempotencyKey("");
    setPreviewFingerprint("");
    setPreviewDialogOpen(false);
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
      setApprovalPreview(null);
      setApprovalIdempotencyKey("");
      setPreviewFingerprint("");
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
    () => (currentRequest ? JSON.stringify({ request: currentRequest, projectRevision }) : ""),
    [currentRequest, projectRevision],
  );
  const previewIsStale = Boolean(preview && previewFingerprint !== requestFingerprint);
  const freezeBoundaryLabel = currentRange ? formatDateLabel(currentRange.startDate) : "выбранной даты";
  const freezeModeTitle =
    freezeMode === "boundary"
      ? "Оставьте включённой, если планируете будущий период заранее."
      : "Снимайте только при планировании текущего периода по уже сверенным данным.";
  const freezeModeExplanationItems =
    freezeMode === "boundary"
      ? [
          `Все задачи строго до ${freezeBoundaryLabel} сохраняются как есть — включая ещё не завершённые.`,
          `Пересчёт начинается с ${freezeBoundaryLabel} и не зависит от того, успеют ли завершиться текущие работы.`,
          "Практический смысл: план следующего цикла не «плывёт», пока текущий цикл ещё выполняется.",
        ]
      : [
          "Перед расчётом: приведите Gantt в порядок → импортируйте Time Doctor → проверьте факт.",
          "Завершённые задачи сохраняются; остаток задач в работе и не начатые задачи пересчитываются.",
          "Практический смысл: план недели строится от фактического состояния на её начало.",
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

  const handleBudgetTotalChange = (value: string) => {
    const nextTotal = normalizeBudgetInput(value);
    applyBudgetRows(buildBudgetRows(nextTotal, "manual"), "manual");
  };

  const handleBudgetRowChange = (rowId: string, value: string) => {
    const updated = updatePeriodPlanningBudgetRow(budgetRows, rowId, normalizeBudgetInput(value));
    applyBudgetRows(updated.rows, "manual");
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
    setApprovalPreview(null);
    setApprovalIdempotencyKey("");
    setPreviewFingerprint("");
  };

  const handleBuildPreview = async () => {
    if (workspaceSaveStatus !== "saved") {
      setErrorMessage("Дождитесь сохранения проекта перед построением preview.");
      return;
    }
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
      const nextApprovalPreview = nextPreview.application
        ? await comparePeriodPlanPreview(
            {
              periodKind: currentRequest.kind,
              rangeId: currentRequest.range.id,
              periodLabel: currentRequest.range.label,
              startDate: currentRequest.range.startDate,
              endDate: currentRequest.range.endDate,
              previewHash: nextPreview.previewHash,
              expectedProjectRevision: projectRevision,
              beforeSnapshot: snapshot,
              afterProjectState: nextPreview.application.afterProjectState,
            },
            projectId,
          )
        : null;
      setPreview(nextPreview);
      setApprovalPreview(nextApprovalPreview);
      setApprovalIdempotencyKey(createApprovalIdempotencyKey());
      setPreviewFingerprint(requestFingerprint);
      setPreviewDialogOpen(true);
    } catch (error) {
      setPreview(null);
      setApprovalPreview(null);
      setApprovalIdempotencyKey("");
      setPreviewFingerprint("");
      setErrorMessage(error instanceof Error ? error.message : "Не удалось построить preview.");
    } finally {
      setIsPreviewBusy(false);
    }
  };

  const handleApprove = async (name: string, reason: string): Promise<string | null> => {
    if (!currentRequest || !preview || !approvalPreview) return "Сначала перестройте preview.";
    if (previewIsStale) {
      return "Preview устарел: пересчитайте его перед утверждением.";
    }
    if (!preview.applyAllowed) {
      return preview.applyBlockedReason ?? "Этот preview нельзя утвердить.";
    }
    if (!preview.application) {
      return "Preview не содержит готового плана. Пересчитайте preview.";
    }
    if (!name.trim()) return "Введите название версии плана.";
    if (!reason.trim()) return "Укажите, почему эта версия утверждается.";
    setIsApplyBusy(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      await waitForUiPaint();
      const appliedReplan = await applyPeriodReplan(
        {
          baselineVersionId: approvalPreview.baseline.versionId,
          periodKind: currentRequest.kind,
          rangeId: currentRequest.range.id,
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
            comparison: approvalPreview,
          },
          manifest: { ...preview.application.manifest },
          beforeSnapshot: snapshot,
          afterProjectState: preview.application.afterProjectState,
          expectedProjectRevision: approvalPreview.sourceProjectRevision,
          approval: {
            name: name.trim(),
            reason: reason.trim(),
            idempotencyKey: approvalIdempotencyKey,
            comparisonHash: approvalPreview.comparisonHash,
          },
        },
        projectId,
      );
      onSnapshotApplied(preview.application.afterProjectState, appliedReplan.projectRevision);
      setAvailabilityDrafts([]);
      setPreview(null);
      setApprovalPreview(null);
      setApprovalIdempotencyKey("");
      setPreviewFingerprint("");
      setPreviewDialogOpen(false);
      setNoticeMessage(`План периода «${name.trim()}» утверждён и назначен корректным.`);
      await refreshHistory();
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : "Не удалось утвердить план периода.";
    } finally {
      setIsApplyBusy(false);
    }
  };

  return (
    <div className="space-y-4 p-4 xl:p-6" data-testid="period-planning-panel">
      {preview && currentRequest && previewDialogOpen && (
        <PeriodPlanningPreviewDialog
          open={previewDialogOpen}
          snapshot={snapshot}
          preview={preview}
          approvalPreview={approvalPreview}
          request={currentRequest}
          previewIsStale={previewIsStale}
          isApproving={isApplyBusy}
          onClose={() => setPreviewDialogOpen(false)}
          onApprove={handleApprove}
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
          { id: "approval", label: "4 Утверждение", complete: Boolean(approvalPreview && !previewIsStale) },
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
                            setApprovalPreview(null);
                            setApprovalIdempotencyKey("");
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

      <div className="bb-panel" data-planning-section="preview-apply">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <div className="text-xs font-semibold text-brand-black">Проверка и утверждение плана</div>
            <div className="mt-0.5 text-[10px] text-brand-black/55">
              Сначала посмотрите итог и риски. Gantt доступен внутри проверки как дополнительная детализация.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {previewIsStale && <span className="text-[10px] font-medium text-amber-700">Preview устарел</span>}
            {preview && !previewIsStale && (
              <button
                type="button"
                onClick={() => setPreviewDialogOpen(true)}
                className="inline-flex items-center gap-1 rounded border border-brand-black px-3 py-1.5 text-xs text-brand-black hover:bg-brand-black/10"
                data-testid="period-planning-open-preview-dialog"
              >
                <Play className="h-3.5 w-3.5" />
                Открыть проверку
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleBuildPreview()}
              disabled={!currentRequest || isPreviewBusy || disabled || workspaceSaveStatus !== "saved"}
              aria-busy={isPreviewBusy}
              className="inline-flex items-center gap-1 rounded bg-brand-yellow px-3 py-1.5 text-xs font-medium text-brand-black hover:bg-brand-yellow/80 disabled:cursor-not-allowed disabled:opacity-50"
              data-testid="period-planning-preview"
            >
              {isPreviewBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              {isPreviewBusy ? "Считаю…" : preview ? "Перестроить preview" : "Построить preview"}
            </button>
          </div>
        </div>
        <div className="border-t border-brand-gray/60 px-4 py-4 text-xs text-brand-black/60">
          {workspaceSaveStatus !== "saved"
            ? "Сначала дождитесь автосохранения проекта — preview должен опираться на точную серверную ревизию."
            : !preview
            ? "Preview покажет готовность плана, изменения задач, срок, бюджет и влияние на команду."
            : previewIsStale
              ? "Входные данные изменились. Перестройте preview перед утверждением."
              : approvalPreview
                ? `Основа определена автоматически: ${
                    approvalPreview.baseline.source === "correct_version"
                      ? `корректная версия «${approvalPreview.baseline.versionName}»`
                      : "текущее состояние Gantt — это первичный план"
                  }.`
                : preview.applyBlockedReason || "Устраните блокеры и перестройте preview."}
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
