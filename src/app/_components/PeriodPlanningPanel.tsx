"use client";

import { FileLock2, Loader2, Play, Plus, RefreshCw, Trash2 } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import InlineDatePicker from "@/app/_components/InlineDatePicker";
import ManualPmPlanDialog from "@/app/_components/ManualPmPlanDialog";
import PeriodPlanningPreviewDialog, {
  type PeriodPlanningPreviewUiState,
} from "@/app/_components/PeriodPlanningPreviewDialog";
import { StateBlock } from "@/app/_components/ui";
import {
  applyPeriodReplan,
  approveManualPmPlan,
  comparePeriodPlanPreview,
  deserializeSnapshot,
  listPeriodReplans,
  loadProjectRevision,
  previewManualPmPlan,
  serializeSnapshot,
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
import { buildSemanticHash } from "@/lib/planning-optimization/stableHash";
import { getPlanningOptimizationWriterId } from "@/lib/planning-optimization/clientWriter";
import {
  loadPlanningOptimizationRun,
  releasePlanningOptimizationWriter,
  savePlanningOptimizationCheckpoint,
} from "@/lib/planning-optimization/api";
import type { PlanningOptimizationWorkerResponse } from "@/lib/planning-optimization/workerProtocol";
import {
  buildPeriodPlanningGanttComparison,
  type PeriodPlanningGanttComparison,
} from "@/lib/period-planning/decisionCockpit";
import {
  createDefaultPeriodPlanningDraft,
  isRestoredPeriodPlanningPreviewFresh,
  patchPeriodPlanningDraftUi,
  readPeriodPlanningDraft,
  removePeriodPlanningDraft,
  writePeriodPlanningDraft,
  type PeriodPlanningDraftV1,
} from "@/lib/period-planning/draftStorage";
import {
  alignDateRangeOnBoundaryChange,
  type DateRangeBoundary,
} from "@/lib/dateUtils";
import type {
  PeriodPlanningAvailabilityDraft,
  PeriodPlanningAvailabilityType,
  PeriodPlanningBudgetRow,
  PeriodPlanningFreezeMode,
  PeriodPlanningKind,
  PeriodPlanningPreview,
  PeriodPlanningRequest,
} from "@/lib/period-planning/types";
import { formatReportingDateKey } from "@/lib/reportingCalendar";
import { normalizeProjectPlanningPolicy } from "@/lib/projectPlanningPolicy";
import { dispatchPmPlanUpdated, type PmPlanUpdatedDetail } from "@/lib/pmPlanUpdatedEvent";
import type {
  ManualPmPlanRequest,
  ManualPmPlanReview,
  ProjectSnapshot,
  ReportingPeriod,
} from "@/lib/types";
import {
  addProjectCalendarDays,
  formatProjectDateKey,
  formatProjectLongDate,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";

type PeriodPlanningPanelProps = {
  projectId?: string;
  snapshot: ProjectSnapshot;
  reportingPeriods?: ReportingPeriod[];
  onSnapshotApplied: (snapshot: ProjectSnapshot, projectRevision?: number) => void;
  disabled?: boolean;
  projectRevision?: number;
  workspaceSaveStatus?: "saved" | "dirty" | "saving" | "error" | "conflict";
  onGanttComparisonReady?: (comparison: PeriodPlanningGanttComparison | null) => void;
  onOpenGanttComparison?: (comparison: PeriodPlanningGanttComparison) => void;
  suspended?: boolean;
  calculationStatus?: "stale" | "computing" | "fresh" | "error";
  onComparisonSessionChange?: (session: { rangeLabel: string } | null) => void;
};

type ManualPlanReceipt = PmPlanUpdatedDetail & {
  name: string;
  periodLabel: string;
};

type PeriodOptimizationRunOptions = {
  checkpoint?: NonNullable<PeriodPlanningPreview["optimizationReceipt"]>["checkpoint"] | null;
  selectedCandidateId?: string | null;
  expectedCheckpointRevision?: number;
  autoContinueBlocks?: number;
  inspectCheckpointOnly?: boolean;
  projectRevisionOverride?: number;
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
  addProjectCalendarDays(date, days) ?? date;

const formatDateKey = formatProjectDateKey;

const parseDateKey = parseProjectDateKey;

const formatDateLabel = (value: string | null | undefined): string => {
  if (!value) return "—";
  return formatProjectLongDate(parseDateKey(value));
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
  `${period.label} · ${formatDateLabel(formatReportingDateKey(period.startDate))}-${formatDateLabel(formatReportingDateKey(period.endDate))}`;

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
  reportingPeriods,
  onSnapshotApplied,
  disabled = false,
  projectRevision = 0,
  workspaceSaveStatus = "saved",
  onGanttComparisonReady,
  onOpenGanttComparison,
  suspended = false,
  calculationStatus = "fresh",
  onComparisonSessionChange,
}: PeriodPlanningPanelProps) {
  const effectiveReportingPeriods = reportingPeriods ?? snapshot.reportingPeriods;
  const todayRef = useRef(new Date());
  const [restoredDraft] = useState<PeriodPlanningDraftV1 | null>(() =>
    readPeriodPlanningDraft(projectId ?? ""),
  );
  const restoredInput = restoredDraft?.input;
  const restoredPreviewSession = restoredDraft?.previewSession;
  const approvedPlanningPolicy = normalizeProjectPlanningPolicy(snapshot.planningPolicy);
  const approvedActiveBlockLimit = approvedPlanningPolicy.activeBlockLimitPerResource;
  const [restorationSourceSnapshot, setRestorationSourceSnapshot] = useState<ProjectSnapshot | null>(null);
  const parseRestoredDate = (value: string | null | undefined, fallback: Date): Date =>
    value ? parseDateKey(value) : fallback;
  const [kind, setKind] = useState<PeriodPlanningKind>(restoredInput?.kind ?? "cycle");
  const [draftActiveBlockLimit, setDraftActiveBlockLimit] = useState(
    restoredInput?.activeBlockLimitPerResource ?? approvedActiveBlockLimit,
  );
  const [selectedPeriodId, setSelectedPeriodId] = useState(restoredInput?.selectedPeriodId ?? "");
  const [customStartDate, setCustomStartDate] = useState<Date | null>(() =>
    parseRestoredDate(restoredInput?.customStartDate, todayRef.current),
  );
  const [customEndDate, setCustomEndDate] = useState<Date | null>(() =>
    parseRestoredDate(restoredInput?.customEndDate, addDays(todayRef.current, 6)),
  );
  const [budgetTotal, setBudgetTotal] = useState(restoredInput?.budgetTotal ?? 0);
  const budgetTotalRef = useRef(budgetTotal);
  const [budgetRows, setBudgetRows] = useState<PeriodPlanningBudgetRow[]>(restoredInput?.budgetRows ?? []);
  const [budgetSource, setBudgetSource] = useState<PeriodPlanningBudgetSource>(restoredInput?.budgetSource ?? "planned");
  const [freezeMode, setFreezeMode] = useState<PeriodPlanningFreezeMode>(restoredInput?.freezeMode ?? "boundary");
  const [availabilityDrafts, setAvailabilityDrafts] = useState<PeriodPlanningAvailabilityDraft[]>(restoredInput?.availabilityDrafts ?? []);
  const [draftResourceId, setDraftResourceId] = useState(restoredInput?.draftResourceId ?? "");
  const [draftStartDate, setDraftStartDate] = useState<Date | null>(() =>
    parseRestoredDate(restoredInput?.draftStartDate, todayRef.current),
  );
  const [draftEndDate, setDraftEndDate] = useState<Date | null>(() =>
    parseRestoredDate(restoredInput?.draftEndDate, todayRef.current),
  );
  const [draftType, setDraftType] = useState<PeriodPlanningAvailabilityType>(restoredInput?.draftType ?? "vacation");
  const [preview, setPreview] = useState<PeriodPlanningPreview | null>(null);
  const periodOptimizationWorkerRef = useRef<Worker | null>(null);
  const periodOptimizationRequestRef = useRef<{ requestId: string; inputFingerprint: string } | null>(null);
  const periodOptimizationRejectRef = useRef<((error: Error) => void) | null>(null);
  const periodOptimizationRestoreAttemptedRef = useRef(false);
  const handleBuildPreviewRef = useRef<(options?: PeriodOptimizationRunOptions) => Promise<void>>(
    async () => undefined,
  );
  const periodOptimizationWriterIdRef = useRef(
    getPlanningOptimizationWriterId(`period:${projectId || "default"}`),
  );
  const [periodOptimizationCheckpointRevision, setPeriodOptimizationCheckpointRevision] = useState(0);
  const [periodOptimizationAutoContinue, setPeriodOptimizationAutoContinue] = useState(false);
  const [periodOptimizationDraftSaved, setPeriodOptimizationDraftSaved] = useState(false);
  const [approvalPreview, setApprovalPreview] = useState<PeriodPlanApprovalPreview | null>(null);
  const [approvalIdempotencyKey, setApprovalIdempotencyKey] = useState(restoredPreviewSession?.idempotencyKey ?? "");
  const [previewFingerprint, setPreviewFingerprint] = useState(restoredPreviewSession?.previewFingerprint ?? "");
  const [previewDialogOpen, setPreviewDialogOpen] = useState(Boolean(restoredPreviewSession && restoredDraft?.ui.dialogOpen));
  const [previewUiState, setPreviewUiState] = useState<PeriodPlanningPreviewUiState>(() => ({
    previewDialogOpen: Boolean(restoredPreviewSession && restoredDraft?.ui.dialogOpen),
    comparisonMode: Boolean(restoredPreviewSession && restoredDraft?.ui.comparisonOpen),
    versionName: restoredDraft?.ui.versionName ?? "",
    approvalReason: restoredDraft?.ui.approvalReason ?? "",
    selectedGroupId: restoredDraft?.ui.selectedGroupId ?? null,
    selectedTaskId: restoredDraft?.ui.selectedTaskId ?? null,
    visibleRowLimits: {
      inside_period: restoredDraft?.ui.visibleRowLimits.inside_period ?? 20,
      after_period: restoredDraft?.ui.visibleRowLimits.after_period ?? 20,
    },
    previewBodyScrollTop: restoredDraft?.ui.bodyScrollTop ?? 0,
    registryScrollTop: restoredDraft?.ui.registryScrollTop ?? 0,
    detailScrollTop: restoredDraft?.ui.detailScrollTop ?? 0,
  }));
  const [restoredPreviewFreshness, setRestoredPreviewFreshness] = useState<"none" | "pending" | "fresh" | "stale">(
    restoredPreviewSession ? "pending" : "none",
  );
  const [history, setHistory] = useState<PeriodReplanSummary[]>([]);
  const [isPreviewBusy, setIsPreviewBusy] = useState(false);
  const [isApplyBusy, setIsApplyBusy] = useState(false);
  const [manualReview, setManualReview] = useState<ManualPmPlanReview | null>(null);
  const [manualReviewFingerprint, setManualReviewFingerprint] = useState("");
  const [manualApprovalIdempotencyKey, setManualApprovalIdempotencyKey] = useState("");
  const [manualDialogOpen, setManualDialogOpen] = useState(false);
  const [isManualCheckBusy, setIsManualCheckBusy] = useState(false);
  const [isManualApproveBusy, setIsManualApproveBusy] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [manualPlanReceipt, setManualPlanReceipt] = useState<ManualPlanReceipt | null>(null);
  const manualApproveButtonRef = useRef<HTMLButtonElement>(null);
  const previousApprovedActiveBlockLimitRef = useRef(approvedActiveBlockLimit);

  useEffect(() => {
    const previousApproved = previousApprovedActiveBlockLimitRef.current;
    if (previousApproved === approvedActiveBlockLimit) return;
    setDraftActiveBlockLimit((current) => current === previousApproved ? approvedActiveBlockLimit : current);
    previousApprovedActiveBlockLimitRef.current = approvedActiveBlockLimit;
  }, [approvedActiveBlockLimit]);

  useEffect(() => {
    if (!restoredPreviewSession || restorationSourceSnapshot || workspaceSaveStatus !== "saved") return;
    if (calculationStatus === "stale" || calculationStatus === "computing") return;
    setRestorationSourceSnapshot(deserializeSnapshot(serializeSnapshot(snapshot)));
  }, [
    calculationStatus,
    restorationSourceSnapshot,
    restoredPreviewSession,
    snapshot,
    workspaceSaveStatus,
  ]);

  useEffect(() => {
    if (preview || restoredPreviewFreshness === "pending") return;
    setPreviewDialogOpen(false);
    setPreviewUiState((current) => ({
      ...current,
      previewDialogOpen: false,
      comparisonMode: false,
    }));
    onComparisonSessionChange?.(null);
  }, [onComparisonSessionChange, preview, restoredPreviewFreshness]);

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
        reportingPeriods: effectiveReportingPeriods,
        selectedPeriodId,
      }),
    [effectiveReportingPeriods, kind, selectedPeriodId],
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
  const relevantAvailabilityDrafts = useMemo(
    () => currentRange
      ? availabilityDrafts.filter(
          (draft) => draft.endDate >= currentRange.startDate && draft.startDate <= currentRange.endDate,
        )
      : [],
    [availabilityDrafts, currentRange],
  );

  const buildBudgetRows = useCallback(
    (totalBudget: number, source: PeriodPlanningBudgetSource) =>
      createPeriodPlanningBudgetRows({
        kind,
        selectedPeriod,
        reportingPeriods: effectiveReportingPeriods,
        totalBudget,
        customRange: currentRange,
        budgetSource: source,
        snapshot,
      }),
    [currentRange, effectiveReportingPeriods, kind, selectedPeriod, snapshot],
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
      setRestoredPreviewFreshness("none");
    },
    [],
  );

  const budgetStructureKey = `${kind}:${currentRange?.id ?? ""}:${currentRange?.startDate ?? ""}:${currentRange?.endDate ?? ""}:${selectedPeriod?.id ?? ""}`;
  const buildBudgetRowsRef = useRef(buildBudgetRows);
  buildBudgetRowsRef.current = buildBudgetRows;
  const budgetStructureKeyRef = useRef<string | null>(restoredDraft ? budgetStructureKey : null);
  const budgetStructureUserChangedRef = useRef(!restoredDraft);

  useEffect(() => {
    if (!budgetStructureUserChangedRef.current) {
      budgetStructureKeyRef.current = budgetStructureKey;
      return;
    }
    if (restoredPreviewSession && restoredPreviewFreshness === "pending") {
      budgetStructureKeyRef.current = budgetStructureKey;
      return;
    }
    if (suspended || previewUiState.comparisonMode) {
      budgetStructureKeyRef.current = budgetStructureKey;
      return;
    }
    if (budgetStructureKeyRef.current === budgetStructureKey) return;
    budgetStructureKeyRef.current = budgetStructureKey;
    applyBudgetRows(buildBudgetRowsRef.current(budgetTotalRef.current, "planned"), "planned");
  }, [
    budgetStructureKey,
    applyBudgetRows,
    previewUiState.comparisonMode,
    restoredPreviewFreshness,
    restoredPreviewSession,
    suspended,
  ]);

  const currentRequest = useMemo<PeriodPlanningRequest | null>(() => {
    if (!currentRange || !rangeIsValid) return null;
    return {
      kind,
      activeBlockLimitPerResource: draftActiveBlockLimit,
      range: currentRange,
      freezeMode,
      freezeBoundary: currentRange.startDate,
      budgetRows,
      availabilityDrafts,
    };
  }, [availabilityDrafts, budgetRows, currentRange, draftActiveBlockLimit, freezeMode, kind, rangeIsValid]);

  const manualRequest = useMemo<ManualPmPlanRequest | null>(() => {
    if (!currentRange || !rangeIsValid) return null;
    return {
      periodKind: kind,
      rangeId: currentRange.id,
      periodLabel: currentRange.label,
      startDate: currentRange.startDate,
      endDate: currentRange.endDate,
      expectedProjectRevision: projectRevision,
      activeBlockLimitPerResource: draftActiveBlockLimit,
      availabilityDrafts: relevantAvailabilityDrafts,
      budgetRows,
    };
  }, [
    budgetRows,
    currentRange,
    draftActiveBlockLimit,
    kind,
    projectRevision,
    rangeIsValid,
    relevantAvailabilityDrafts,
  ]);
  const manualRequestFingerprint = useMemo(
    () => (manualRequest ? JSON.stringify(manualRequest) : ""),
    [manualRequest],
  );
  const manualReviewIsStale = Boolean(manualReview && (
    manualReviewFingerprint !== manualRequestFingerprint || workspaceSaveStatus !== "saved"
  ));

  const requestFingerprint = useMemo(
    () => (currentRequest ? JSON.stringify({ request: currentRequest, projectRevision }) : ""),
    [currentRequest, projectRevision],
  );
  const currentRequestJson = useMemo(
    () => (currentRequest ? JSON.stringify(currentRequest) : ""),
    [currentRequest],
  );
  const previewIsStale = Boolean(preview && (
    previewFingerprint !== requestFingerprint ||
    workspaceSaveStatus !== "saved" ||
    restoredPreviewFreshness === "pending" ||
    restoredPreviewFreshness === "stale"
  ));

  useEffect(() => {
    if (suspended && previewUiState.comparisonMode) return;
    if (!preview || previewIsStale || !approvalPreview || !currentRequest) {
      onGanttComparisonReady?.(null);
      return;
    }
    const comparison = buildPeriodPlanningGanttComparison({ approvalPreview, request: currentRequest });
    onGanttComparisonReady?.(comparison?.taskDeltas.length ? comparison : null);
  }, [approvalPreview, currentRequest, onGanttComparisonReady, preview, previewIsStale, previewUiState.comparisonMode, suspended]);

  useEffect(() => {
    if (!restoredPreviewSession || restoredPreviewFreshness !== "pending") return;
    if (typeof window !== "undefined") {
      const query = new URL(window.location.href).searchParams;
      if (query.get("planningOptimization") === "period" && query.get("optimizationRunId")) return;
    }
    if (workspaceSaveStatus !== "saved") return;
    if (calculationStatus === "stale" || calculationStatus === "computing") return;
    if (!restorationSourceSnapshot) return;
    if (!currentRequestJson) {
      setRestoredPreviewFreshness("stale");
      setNoticeMessage("Локальный черновик восстановлен, но Preview устарел. Перестройте его перед утверждением.");
      return;
    }
    const canonicalCurrentSnapshot = restorationSourceSnapshot;
    const restoredPreview = calculatePeriodPlanPreview({
      snapshot: canonicalCurrentSnapshot,
      request: restoredPreviewSession.request,
      projectId: projectId ?? "default",
      projectRevision,
    });
    setPreview(restoredPreview);
    setApprovalIdempotencyKey(restoredPreviewSession.idempotencyKey);
    setPreviewFingerprint(restoredPreviewSession.previewFingerprint);
    const restoredManifest = restoredPreview.application?.manifest ?? null;
    const localHashesMatch =
      currentRequestJson === JSON.stringify(restoredPreviewSession.request) &&
      restoredPreviewSession.previewFingerprint === requestFingerprint &&
      restoredPreviewSession.sourceProjectRevision === projectRevision &&
      restoredPreview.previewHash === restoredPreviewSession.previewHash &&
      (!restoredManifest || (
        restoredManifest.previewHash === restoredPreviewSession.previewHash &&
        restoredManifest.inputHash === restoredPreviewSession.inputHash
      ));
    if (!localHashesMatch) {
      setRestoredPreviewFreshness("stale");
      setNoticeMessage("Локальный черновик восстановлен, но хэши расчёта изменились. Перестройте Preview перед утверждением.");
      return;
    }
    if (!restoredPreview.application) {
      setRestoredPreviewFreshness("fresh");
      setNoticeMessage("Черновик планирования восстановлен.");
      return;
    }
    let cancelled = false;
    void comparePeriodPlanPreview(
      {
        periodKind: restoredPreviewSession.request.kind,
        rangeId: restoredPreviewSession.request.range.id,
        periodLabel: restoredPreviewSession.request.range.label,
        startDate: restoredPreviewSession.request.range.startDate,
        endDate: restoredPreviewSession.request.range.endDate,
        previewHash: restoredPreviewSession.previewHash,
        expectedProjectRevision: projectRevision,
        beforeSnapshot: canonicalCurrentSnapshot,
        afterProjectState: restoredPreview.application.afterProjectState,
      },
      projectId,
    ).then((validatedApproval) => {
      if (cancelled) return;
      if (!isRestoredPeriodPlanningPreviewFresh({
        session: restoredPreviewSession,
        preview: restoredPreview,
        requestFingerprint,
        projectRevision,
        validatedApproval,
      })) {
        setRestoredPreviewFreshness("stale");
        setNoticeMessage("Локальный черновик восстановлен, но каноническое сравнение изменилось. Перестройте Preview перед утверждением.");
        return;
      }
      setApprovalPreview(validatedApproval);
      setRestoredPreviewFreshness("fresh");
      setNoticeMessage("Черновик планирования восстановлен.");
    }).catch(() => {
      if (cancelled) return;
      setRestoredPreviewFreshness("stale");
      setNoticeMessage("Черновик восстановлен без подтверждения актуальности. Перестройте Preview перед утверждением.");
    });
    return () => {
      cancelled = true;
    };
  }, [
    currentRequestJson,
    calculationStatus,
    projectId,
    projectRevision,
    requestFingerprint,
    restorationSourceSnapshot,
    restoredPreviewFreshness,
    restoredPreviewSession,
    workspaceSaveStatus,
  ]);

  const wasSuspendedRef = useRef(suspended);
  useEffect(() => {
    const wasSuspended = wasSuspendedRef.current;
    wasSuspendedRef.current = suspended;
    if (!wasSuspended || suspended || !previewUiState.comparisonMode) return;
    setPreviewUiState((current) => ({ ...current, comparisonMode: false }));
    onComparisonSessionChange?.(null);
  }, [onComparisonSessionChange, previewUiState.comparisonMode, suspended]);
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

  const draftForPersistence = useMemo<PeriodPlanningDraftV1 | null>(() => {
    if (!projectId) return null;
    const persistedRequest = currentRequest ?? restoredPreviewSession?.request ?? null;
    const calculatedPreviewSession = preview && persistedRequest
      ? {
          request: persistedRequest,
          previewHash: preview.previewHash,
          inputHash: preview.application?.manifest.inputHash ?? null,
          sourceProjectRevision: approvalPreview?.sourceProjectRevision ?? projectRevision,
          sourceStateHash: approvalPreview?.sourceStateHash ?? null,
          candidateStateHash: approvalPreview?.candidateStateHash ?? null,
          comparisonHash: approvalPreview?.comparisonHash ?? null,
          idempotencyKey: approvalIdempotencyKey,
          previewFingerprint,
        }
      : null;
    const previewSession = restoredPreviewSession && (
      restoredPreviewFreshness === "pending" || restoredPreviewFreshness === "stale"
    )
      ? restoredPreviewSession
      : calculatedPreviewSession;
    return createDefaultPeriodPlanningDraft({
      projectId,
      input: {
        kind,
        activeBlockLimitPerResource: draftActiveBlockLimit,
        selectedPeriodId,
        customStartDate: customStartDate ? formatDateKey(customStartDate) : null,
        customEndDate: customEndDate ? formatDateKey(customEndDate) : null,
        budgetTotal,
        budgetRows,
        budgetSource,
        freezeMode,
        availabilityDrafts,
        draftResourceId,
        draftStartDate: draftStartDate ? formatDateKey(draftStartDate) : null,
        draftEndDate: draftEndDate ? formatDateKey(draftEndDate) : null,
        draftType,
      },
      previewSession,
      ui: {
        dialogOpen: previewDialogOpen,
        comparisonOpen: previewUiState.comparisonMode,
        versionName: previewUiState.versionName,
        approvalReason: previewUiState.approvalReason,
        selectedGroupId: previewUiState.selectedGroupId,
        selectedTaskId: previewUiState.selectedTaskId,
        visibleRowLimits: previewUiState.visibleRowLimits,
        bodyScrollTop: previewUiState.previewBodyScrollTop,
        registryScrollTop: previewUiState.registryScrollTop,
        detailScrollTop: previewUiState.detailScrollTop,
      },
    });
  }, [
    approvalIdempotencyKey,
    approvalPreview,
    availabilityDrafts,
    budgetRows,
    budgetSource,
    budgetTotal,
    currentRequest,
    customEndDate,
    customStartDate,
    draftEndDate,
    draftActiveBlockLimit,
    draftResourceId,
    draftStartDate,
    draftType,
    freezeMode,
    kind,
    preview,
    previewDialogOpen,
    previewFingerprint,
    previewUiState,
    projectId,
    projectRevision,
    restoredPreviewFreshness,
    restoredPreviewSession,
    selectedPeriodId,
  ]);
  const latestDraftRef = useRef<PeriodPlanningDraftV1 | null>(draftForPersistence);
  latestDraftRef.current = draftForPersistence;
  const suppressDraftPersistenceRef = useRef(false);
  const skipNextDraftPersistenceRef = useRef(false);
  const draftWriteFailureReportedRef = useRef(false);

  const persistLatestDraft = useCallback((uiPatch?: Parameters<typeof patchPeriodPlanningDraftUi>[1]) => {
    const current = latestDraftRef.current;
    if (!current || suppressDraftPersistenceRef.current) return false;
    const next = uiPatch ? patchPeriodPlanningDraftUi(current, uiPatch) : current;
    latestDraftRef.current = next;
    const written = writePeriodPlanningDraft(next);
    if (!written && !draftWriteFailureReportedRef.current) {
      draftWriteFailureReportedRef.current = true;
      setNoticeMessage("Локальный черновик не удалось сохранить. Текущая сессия продолжает работать.");
    }
    return written;
  }, []);

  useEffect(() => {
    if (!draftForPersistence) return;
    if (skipNextDraftPersistenceRef.current) {
      skipNextDraftPersistenceRef.current = false;
      suppressDraftPersistenceRef.current = false;
      latestDraftRef.current = null;
      return;
    }
    const timeoutId = window.setTimeout(() => {
      persistLatestDraft();
    }, 250);
    return () => window.clearTimeout(timeoutId);
  }, [draftForPersistence, persistLatestDraft]);

  useEffect(() => () => {
    if (!suppressDraftPersistenceRef.current) persistLatestDraft();
  }, [persistLatestDraft]);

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

  const applyCustomDateRangeBoundary = (boundary: DateRangeBoundary, value: Date | null) => {
    budgetStructureUserChangedRef.current = true;
    const next = alignDateRangeOnBoundaryChange(
      { start: customStartDate, end: customEndDate },
      boundary,
      value,
    );
    setCustomStartDate(next.start);
    setCustomEndDate(next.end);
  };

  const applyAvailabilityDateRangeBoundary = (boundary: DateRangeBoundary, value: Date | null) => {
    const next = alignDateRangeOnBoundaryChange(
      { start: draftStartDate, end: draftEndDate },
      boundary,
      value,
    );
    setDraftStartDate(next.start);
    setDraftEndDate(next.end);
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

  const handleBuildManualReview = async () => {
    if (workspaceSaveStatus !== "saved") {
      setErrorMessage("Дождитесь сохранения проекта перед проверкой ручного плана.");
      return;
    }
    if (!manualRequest) {
      setErrorMessage(rangeIsValid ? "Выберите период для ручного плана." : "Дата окончания периода должна быть не раньше даты начала.");
      return;
    }
    setIsManualCheckBusy(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    setManualPlanReceipt(null);
    setManualError(null);
    try {
      const review = await previewManualPmPlan(manualRequest, projectId);
      setManualReview(review);
      setManualReviewFingerprint(manualRequestFingerprint);
      setManualApprovalIdempotencyKey(createApprovalIdempotencyKey());
      setManualDialogOpen(true);
    } catch (error) {
      setManualReview(null);
      setManualReviewFingerprint("");
      setManualApprovalIdempotencyKey("");
      setErrorMessage(error instanceof Error ? error.message : "Не удалось проверить ручной план.");
    } finally {
      setIsManualCheckBusy(false);
    }
  };

  const handleApproveManualPlan = async () => {
    if (!manualRequest || !manualReview || !manualApprovalIdempotencyKey) {
      setManualError("Сначала заново проверьте ручной план.");
      return;
    }
    if (manualReviewIsStale) {
      setManualError("Проект или ограничения изменились. Закройте окно и повторите проверку.");
      return;
    }
    setIsManualApproveBusy(true);
    setManualError(null);
    try {
      const result = await approveManualPmPlan({
        ...manualRequest,
        validationHash: manualReview.validationHash,
        idempotencyKey: manualApprovalIdempotencyKey,
      }, projectId);
      setManualReview(result.review);
      setManualDialogOpen(false);
      const savedPlanAddress = {
        versionId: result.item.id,
        scopeKind: result.item.scopeKind,
        scopeKey: result.item.scopeKey,
      } satisfies PmPlanUpdatedDetail;
      setManualPlanReceipt({
        ...savedPlanAddress,
        name: result.item.name,
        periodLabel: result.review.range.label,
      });
      setNoticeMessage(
        result.replayed
          ? `Ручной план «${result.item.name}» уже был зафиксирован.`
          : `Ручной план «${result.item.name}» зафиксирован как корректная неизменяемая версия.`,
      );
      dispatchPmPlanUpdated(savedPlanAddress);
    } catch (error) {
      setManualError(error instanceof Error ? error.message : "Не удалось зафиксировать ручной план.");
    } finally {
      setIsManualApproveBusy(false);
    }
  };

  const handleBuildPreview = async (options: PeriodOptimizationRunOptions = {}) => {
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
    if (!options.checkpoint) {
      setPeriodOptimizationCheckpointRevision(0);
      setPeriodOptimizationDraftSaved(false);
    }
    try {
      await waitForUiPaint();
      const canonicalSourceSnapshot = deserializeSnapshot(serializeSnapshot(snapshot));
      const sourceProjectRevision = options.projectRevisionOverride ?? projectRevision;
      const inputFingerprint = buildSemanticHash({
        projectId,
        projectRevision: sourceProjectRevision,
        snapshot: canonicalSourceSnapshot,
        request: currentRequest,
      });
      const requestId = `period-optimization-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const nextPreview = typeof Worker === "undefined"
        ? calculatePeriodPlanPreview({
            snapshot: canonicalSourceSnapshot,
            request: currentRequest,
            projectId: projectId ?? "default",
            projectRevision: sourceProjectRevision,
            checkpoint: options.checkpoint,
            selectedCandidateId: options.selectedCandidateId,
            inspectCheckpointOnly: options.inspectCheckpointOnly,
          })
        : await new Promise<PeriodPlanningPreview>((resolve, reject) => {
            periodOptimizationRejectRef.current = reject;
            periodOptimizationWorkerRef.current?.terminate();
            const worker = new Worker(new URL("../../workers/planningOptimization.worker.ts", import.meta.url));
            periodOptimizationWorkerRef.current = worker;
            periodOptimizationRequestRef.current = { requestId, inputFingerprint };
            worker.onmessage = (event: MessageEvent<PlanningOptimizationWorkerResponse>) => {
              const active = periodOptimizationRequestRef.current;
              if (!active || event.data.requestId !== active.requestId || event.data.inputFingerprint !== active.inputFingerprint) return;
              if (event.data.type === "period-result") {
                periodOptimizationRejectRef.current = null;
                resolve(event.data.result);
              } else if (event.data.type === "error") {
                periodOptimizationRejectRef.current = null;
                reject(new Error(event.data.error));
              }
            };
            worker.onerror = () => {
              periodOptimizationRejectRef.current = null;
              reject(new Error("Worker расчёта периода завершился с ошибкой."));
            };
            worker.postMessage({
              type: "run-period",
              requestId,
              inputFingerprint,
              snapshot: canonicalSourceSnapshot,
              request: currentRequest,
              projectId: projectId ?? "default",
              projectRevision: sourceProjectRevision,
              checkpoint: options.checkpoint,
              selectedCandidateId: options.selectedCandidateId,
              inspectCheckpointOnly: options.inspectCheckpointOnly,
            });
          });
      let storedCheckpointRevision = options.expectedCheckpointRevision ?? (
        options.checkpoint ? periodOptimizationCheckpointRevision : 0
      );
      let didSaveCheckpoint = false;
      if (nextPreview.optimizationReceipt && !options.selectedCandidateId && !options.inspectCheckpointOnly) {
        const stored = await savePlanningOptimizationCheckpoint({
          projectId: projectId ?? "default",
          writerId: periodOptimizationWriterIdRef.current,
          expectedCheckpointRevision: storedCheckpointRevision,
          receipt: nextPreview.optimizationReceipt,
        });
        storedCheckpointRevision = stored.checkpointRevision;
        setPeriodOptimizationCheckpointRevision(storedCheckpointRevision);
        setPeriodOptimizationDraftSaved(true);
        didSaveCheckpoint = true;
      }
      const nextApprovalPreview = nextPreview.application
        ? await comparePeriodPlanPreview(
            {
              periodKind: currentRequest.kind,
              rangeId: currentRequest.range.id,
              periodLabel: currentRequest.range.label,
              startDate: currentRequest.range.startDate,
              endDate: currentRequest.range.endDate,
              previewHash: nextPreview.previewHash,
              expectedProjectRevision: sourceProjectRevision,
              beforeSnapshot: canonicalSourceSnapshot,
              afterProjectState: nextPreview.application.afterProjectState,
            },
            projectId,
          )
        : null;
      setPreview(nextPreview);
      setApprovalPreview(nextApprovalPreview);
      const nextApprovalIdempotencyKey = createApprovalIdempotencyKey();
      setApprovalIdempotencyKey(nextApprovalIdempotencyKey);
      setPreviewFingerprint(requestFingerprint);
      setRestoredPreviewFreshness("fresh");
      setPreviewUiState({
        previewDialogOpen: true,
        comparisonMode: false,
        versionName: `План: ${currentRequest.range.label}`,
        approvalReason: "",
        selectedGroupId: null,
        selectedTaskId: null,
        visibleRowLimits: { inside_period: 20, after_period: 20 },
        previewBodyScrollTop: 0,
        registryScrollTop: 0,
        detailScrollTop: 0,
      });
      const nextGanttComparison = buildPeriodPlanningGanttComparison({
        approvalPreview: nextApprovalPreview,
        request: currentRequest,
      });
      onGanttComparisonReady?.(nextGanttComparison?.taskDeltas.length ? nextGanttComparison : null);
      setPreviewDialogOpen(true);
      const currentDraft = latestDraftRef.current;
      if (currentDraft) {
        const nextDraft: PeriodPlanningDraftV1 = {
          ...currentDraft,
          previewSession: {
            request: currentRequest,
            previewHash: nextPreview.previewHash,
            inputHash: nextPreview.application?.manifest.inputHash ?? null,
            sourceProjectRevision: nextApprovalPreview?.sourceProjectRevision ?? sourceProjectRevision,
            sourceStateHash: nextApprovalPreview?.sourceStateHash ?? null,
            candidateStateHash: nextApprovalPreview?.candidateStateHash ?? null,
            comparisonHash: nextApprovalPreview?.comparisonHash ?? null,
            idempotencyKey: nextApprovalIdempotencyKey,
            previewFingerprint: requestFingerprint,
          },
          ui: {
            ...currentDraft.ui,
            dialogOpen: true,
            comparisonOpen: false,
            versionName: `План: ${currentRequest.range.label}`,
            approvalReason: "",
            selectedGroupId: null,
            selectedTaskId: null,
            visibleRowLimits: { inside_period: 20, after_period: 20 },
            bodyScrollTop: 0,
            registryScrollTop: 0,
            detailScrollTop: 0,
          },
        };
        latestDraftRef.current = nextDraft;
        if (!writePeriodPlanningDraft(nextDraft) && !draftWriteFailureReportedRef.current) {
          draftWriteFailureReportedRef.current = true;
          setNoticeMessage("Локальный черновик не удалось сохранить. Текущая сессия продолжает работать.");
        }
      }
      if (typeof window !== "undefined") {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set("planningOptimization", "period");
        if (nextPreview.optimizationReceipt?.runId) {
          nextUrl.searchParams.set("optimizationRunId", nextPreview.optimizationReceipt.runId);
        }
        window.history.replaceState(window.history.state, "", `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
      }
      if (
        !options.selectedCandidateId &&
        periodOptimizationAutoContinue &&
        nextPreview.optimizationReceipt?.executionState === "paused_progress" &&
        (options.autoContinueBlocks ?? 0) < 9
      ) {
        await handleBuildPreview({
          checkpoint: nextPreview.optimizationReceipt.checkpoint,
          expectedCheckpointRevision: storedCheckpointRevision,
          autoContinueBlocks: (options.autoContinueBlocks ?? 0) + 1,
        });
      } else if (didSaveCheckpoint && nextPreview.optimizationReceipt?.executionState === "complete") {
        await releasePlanningOptimizationWriter({
          projectId: projectId ?? "default",
          runId: nextPreview.optimizationReceipt.runId,
          writerId: periodOptimizationWriterIdRef.current,
        });
      }
    } catch (error) {
      setPreview(null);
      setApprovalPreview(null);
      setApprovalIdempotencyKey("");
      setPreviewFingerprint("");
      setRestoredPreviewFreshness("none");
      setErrorMessage(error instanceof Error ? error.message : "Не удалось построить preview.");
    } finally {
      periodOptimizationWorkerRef.current?.terminate();
      periodOptimizationWorkerRef.current = null;
      periodOptimizationRequestRef.current = null;
      periodOptimizationRejectRef.current = null;
      setIsPreviewBusy(false);
    }
  };
  handleBuildPreviewRef.current = handleBuildPreview;

  useEffect(() => {
    if (
      periodOptimizationRestoreAttemptedRef.current ||
      typeof window === "undefined" ||
      !currentRequest ||
      workspaceSaveStatus !== "saved"
    ) return;
    const query = new URL(window.location.href).searchParams;
    if (query.get("planningOptimization") !== "period") return;
    const runId = query.get("optimizationRunId");
    if (!runId) return;
    periodOptimizationRestoreAttemptedRef.current = true;
    void (async () => {
      try {
        const stored = await loadPlanningOptimizationRun({
          projectId: projectId ?? "default",
          runId,
        });
        if (!stored) throw new Error("Сохранённый расчёт периода не найден.");
        const currentRevision = await loadProjectRevision(projectId);
        if (!currentRevision || stored.projectRevision !== currentRevision.projectRevision) {
          throw new Error("Сохранённый расчёт периода устарел: проект изменился.");
        }
        setPeriodOptimizationCheckpointRevision(stored.checkpointRevision);
        setPeriodOptimizationDraftSaved(true);
        await handleBuildPreviewRef.current({
          checkpoint: stored.checkpoint as NonNullable<PeriodPlanningPreview["optimizationReceipt"]>["checkpoint"],
          expectedCheckpointRevision: stored.checkpointRevision,
          inspectCheckpointOnly: true,
          projectRevisionOverride: currentRevision.projectRevision,
        });
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : "Не удалось восстановить расчёт периода.");
      }
    })();
  }, [currentRequest, projectId, projectRevision, workspaceSaveStatus]);

  const handleApprove = async (name: string, reason: string): Promise<string | null> => {
    if (!currentRequest || !preview || !approvalPreview) return "Сначала перестройте preview.";
    if (workspaceSaveStatus !== "saved") {
      return "Сначала дождитесь сохранения проекта и перестройте Preview.";
    }
    if (previewIsStale) {
      return "Preview устарел: пересчитайте его перед утверждением.";
    }
    if (!preview.applyAllowed) {
      return preview.applyBlockedReason ?? "Этот preview нельзя утвердить.";
    }
    if (!preview.application) {
      return "Preview не содержит готового плана. Пересчитайте preview.";
    }
    const receipt = preview.optimizationReceipt;
    const selectedEvaluation = receipt?.checkpoint.evaluations.find(
      evaluation => evaluation.candidateId === preview.optimizationCandidateId
    );
    if (
      !receipt ||
      receipt.executionState !== "complete" ||
      receipt.validity !== "complete_valid" ||
      receipt.completeness !== "complete" ||
      receipt.projectId !== (projectId ?? "default") ||
      receipt.projectRevision !== projectRevision ||
      !selectedEvaluation?.valid
    ) {
      return "Расчёт устарел или не прошёл полную проверку. Пересчитайте план перед применением.";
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
          optimizationReceipt: receipt,
          approval: {
            name: name.trim(),
            reason: reason.trim(),
            idempotencyKey: approvalIdempotencyKey,
            comparisonHash: approvalPreview.comparisonHash,
          },
        },
        projectId,
      );
      suppressDraftPersistenceRef.current = true;
      skipNextDraftPersistenceRef.current = true;
      if (projectId) removePeriodPlanningDraft(projectId);
      onComparisonSessionChange?.(null);
      setDraftActiveBlockLimit(
        normalizeProjectPlanningPolicy(preview.application.afterProjectState.planningPolicy).activeBlockLimitPerResource,
      );
      onSnapshotApplied(preview.application.afterProjectState, appliedReplan.projectRevision);
      setAvailabilityDrafts([]);
      setPreview(null);
      setApprovalPreview(null);
      setApprovalIdempotencyKey("");
      setPreviewFingerprint("");
      setRestoredPreviewFreshness("none");
      setPreviewDialogOpen(false);
      setPreviewUiState((current) => ({
        ...current,
        previewDialogOpen: false,
        comparisonMode: false,
      }));
      setNoticeMessage(`План периода «${name.trim()}» утверждён и назначен корректным.`);
      await refreshHistory();
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : "Не удалось утвердить план периода.";
    } finally {
      setIsApplyBusy(false);
    }
  };

  const handleContinuePeriodOptimization = () => {
    const receipt = preview?.optimizationReceipt;
    if (!receipt || receipt.executionState !== "paused_progress") return;
    void handleBuildPreview({
      checkpoint: receipt.checkpoint,
      expectedCheckpointRevision: periodOptimizationCheckpointRevision,
    });
  };

  const handleSelectPeriodOptimizationCandidate = (candidateId: string) => {
    const receipt = preview?.optimizationReceipt;
    if (!receipt || receipt.executionState !== "complete") return;
    void handleBuildPreview({
      checkpoint: receipt.checkpoint,
      selectedCandidateId: candidateId,
    });
  };

  const handleStopPeriodOptimization = () => {
    const runId = preview?.optimizationReceipt?.runId;
    periodOptimizationRejectRef.current?.(new Error("Расчёт периода остановлен пользователем."));
    periodOptimizationRejectRef.current = null;
    periodOptimizationWorkerRef.current?.terminate();
    periodOptimizationWorkerRef.current = null;
    periodOptimizationRequestRef.current = null;
    setIsPreviewBusy(false);
    setNoticeMessage("Расчёт остановлен. Последняя завершённая контрольная точка сохранена.");
    if (runId) {
      void releasePlanningOptimizationWriter({
        projectId: projectId ?? "default",
        runId,
        writerId: periodOptimizationWriterIdRef.current,
      }).catch(() => undefined);
    }
  };

  const handlePreviewUiStateChange = useCallback((patch: Partial<PeriodPlanningPreviewUiState>) => {
    setPreviewUiState((current) => ({ ...current, ...patch }));
    if (typeof patch.previewDialogOpen === "boolean") setPreviewDialogOpen(patch.previewDialogOpen);
  }, []);

  const handleClosePreview = useCallback(() => {
    const runId = preview?.optimizationReceipt?.runId;
    if (runId) {
      void releasePlanningOptimizationWriter({
        projectId: projectId ?? "default",
        runId,
        writerId: periodOptimizationWriterIdRef.current,
      }).catch(() => undefined);
    }
    setPreviewDialogOpen(false);
    setPreviewUiState((current) => ({
      ...current,
      previewDialogOpen: false,
      comparisonMode: false,
    }));
    onComparisonSessionChange?.(null);
    if (typeof window !== "undefined") {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete("planningOptimization");
      nextUrl.searchParams.delete("optimizationRunId");
      window.history.replaceState(window.history.state, "", `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
    }
  }, [onComparisonSessionChange, preview?.optimizationReceipt?.runId, projectId]);

  const handleOpenGanttComparison = useCallback((comparison: PeriodPlanningGanttComparison) => {
    setPreviewUiState((current) => ({ ...current, comparisonMode: true }));
    persistLatestDraft({ comparisonOpen: true, dialogOpen: true });
    onComparisonSessionChange?.({ rangeLabel: comparison.rangeLabel });
    onOpenGanttComparison?.(comparison);
  }, [onComparisonSessionChange, onOpenGanttComparison, persistLatestDraft]);

  return (
    <div className="space-y-4 p-4 xl:p-6" data-testid="period-planning-panel">
      {preview && currentRequest && previewDialogOpen && (
        <PeriodPlanningPreviewDialog
          open={previewDialogOpen}
          suspended={suspended}
          snapshot={snapshot}
          preview={preview}
          approvalPreview={approvalPreview}
          request={currentRequest}
          previewIsStale={previewIsStale}
          isApproving={isApplyBusy}
          onClose={handleClosePreview}
          onApprove={handleApprove}
          onOpenGanttComparison={handleOpenGanttComparison}
          uiState={previewUiState}
          onUiStateChange={handlePreviewUiStateChange}
          optimizationBusy={isPreviewBusy}
          optimizationAutoContinue={periodOptimizationAutoContinue}
          optimizationDraftSaved={periodOptimizationDraftSaved}
          onOptimizationContinue={handleContinuePeriodOptimization}
          onOptimizationAutoContinueChange={setPeriodOptimizationAutoContinue}
          onOptimizationCandidateSelect={handleSelectPeriodOptimizationCandidate}
          onOptimizationStop={handleStopPeriodOptimization}
        />
      )}
      <ManualPmPlanDialog
        key={manualApprovalIdempotencyKey}
        open={manualDialogOpen}
        review={manualReview}
        approving={isManualApproveBusy}
        approvalDisabled={manualReviewIsStale}
        error={manualError}
        returnFocusRef={manualApproveButtonRef}
        onClose={() => {
          if (isManualApproveBusy) return;
          setManualDialogOpen(false);
          setManualError(null);
        }}
        onApprove={() => void handleApproveManualPlan()}
      />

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

      {manualPlanReceipt && (
        <section
          className="flex flex-wrap items-center gap-2 rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-[10px] text-green-900"
          data-testid="manual-pm-plan-receipt"
          aria-label="Сохранённая версия ручного плана"
        >
          <div className="min-w-0 flex-1">
            <div className="font-semibold">Ручной план сохранён</div>
            <div className="mt-0.5 break-words">
              <span className="font-semibold">{manualPlanReceipt.name}</span>
              <span className="text-green-900/70"> · {manualPlanReceipt.periodLabel} · </span>
              <span className="rounded border border-green-300 bg-white px-1.5 py-0.5 font-semibold">Корректная</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dispatchPmPlanUpdated(manualPlanReceipt)}
            className="rounded border border-green-400 bg-white px-2.5 py-1.5 font-semibold hover:bg-green-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800"
          >
            Показать сохранённую версию
          </button>
        </section>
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
                    onClick={() => {
                      budgetStructureUserChangedRef.current = true;
                      setKind(option.value);
                    }}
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
                    onChange={(event) => {
                      budgetStructureUserChangedRef.current = true;
                      setSelectedPeriodId(event.target.value);
                    }}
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
                      onChange={(date) => applyCustomDateRangeBoundary("start", date)}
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
                      onChange={(date) => applyCustomDateRangeBoundary("end", date)}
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

      <div className="bb-panel" data-planning-section="constraints-wip" data-testid="period-planning-wip-policy">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-brand-gray/60 px-4 py-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-brand-black">Правило потока (WIP)</div>
            <div className="mt-0.5 text-[10px] text-brand-black/55">
              Ограничивает число одновременно открытых смысловых блоков у одного исполнителя.
            </div>
          </div>
          <span className="shrink-0 rounded border border-brand-black bg-brand-black px-2 py-1 text-[10px] font-semibold text-white">
            Текущий WIP: {approvedActiveBlockLimit}
          </span>
        </div>
        <div className="grid min-w-0 gap-2 px-4 py-3 sm:grid-cols-[minmax(0,10rem)_auto_minmax(0,1fr)] sm:items-end">
          <label className="grid min-w-0 gap-1 text-[10px] font-medium text-brand-black/65">
            Проверить WIP
            <input
              type="number"
              min="1"
              max="50"
              step="1"
              value={draftActiveBlockLimit}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (!Number.isFinite(value)) return;
                setDraftActiveBlockLimit(Math.min(50, Math.max(1, Math.round(value))));
              }}
              disabled={disabled}
              className="h-10 w-full min-w-0 rounded border border-brand-gray bg-white px-3 text-base text-brand-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow disabled:cursor-not-allowed disabled:opacity-50"
              data-testid="period-planning-wip-input"
            />
          </label>
          <button
            type="button"
            onClick={() => setDraftActiveBlockLimit(approvedActiveBlockLimit)}
            disabled={disabled || draftActiveBlockLimit === approvedActiveBlockLimit}
            className="inline-flex min-h-10 w-full items-center justify-center whitespace-nowrap rounded border border-brand-gray bg-white px-3 text-[11px] font-semibold text-brand-black hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
            data-testid="period-planning-wip-reset"
          >
            Вернуть WIP {approvedActiveBlockLimit}
          </button>
          <div className="min-w-0 rounded border border-brand-gray/60 bg-surface-muted/30 px-3 py-2 text-[10px] leading-4 text-brand-black/65" role="status">
            {draftActiveBlockLimit === approvedActiveBlockLimit
              ? `Проверяется текущий WIP ${approvedActiveBlockLimit}. WIP ${draftActiveBlockLimit} сохраняется только вместе с утверждённым планом.`
              : `Проверяем: WIP ${approvedActiveBlockLimit} → ${draftActiveBlockLimit}. Проект остаётся на WIP ${approvedActiveBlockLimit} до утверждения нового расписания.`}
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
                onChange={(date) => applyAvailabilityDateRangeBoundary("start", date)}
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
                onChange={(date) => applyAvailabilityDateRangeBoundary("end", date)}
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
          <div className="rounded border border-brand-gray/60 bg-surface-muted/40 px-3 py-2 text-[10px] text-brand-black/70">
            {relevantAvailabilityDrafts.length > 0
              ? `Указано отсутствий в выбранном периоде: ${relevantAvailabilityDrafts.length}`
              : "В выбранном периоде отсутствий нет."}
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
                onClick={() => {
                  setPreviewDialogOpen(true);
                  setPreviewUiState((current) => ({ ...current, previewDialogOpen: true }));
                }}
                className="inline-flex items-center gap-1 rounded border border-brand-black px-3 py-1.5 text-xs text-brand-black hover:bg-brand-black/10"
                data-testid="period-planning-open-preview-dialog"
              >
                <Play className="h-3.5 w-3.5" />
                Открыть проверку
              </button>
            )}
            <button
              ref={manualApproveButtonRef}
              type="button"
              onClick={() => void handleBuildManualReview()}
              disabled={!manualRequest || isManualCheckBusy || isManualApproveBusy || disabled || workspaceSaveStatus !== "saved"}
              aria-busy={isManualCheckBusy}
              className="inline-flex items-center gap-1 rounded border border-brand-black bg-white px-3 py-1.5 text-xs font-medium text-brand-black hover:bg-brand-black/10 disabled:cursor-not-allowed disabled:opacity-50"
              data-testid="period-planning-manual-approve"
            >
              {isManualCheckBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FileLock2 className="h-3.5 w-3.5" />
              )}
              {isManualCheckBusy ? "Проверяю…" : "Зафиксировать ручной план"}
            </button>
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
