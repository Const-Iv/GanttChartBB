"use client";

import { AlertTriangle, ArrowLeft, Check, Loader2 } from "lucide-react";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import PeriodPlanningDecisionCockpit, {
  type PeriodPlanningDecisionUiState,
} from "@/app/_components/PeriodPlanningDecisionCockpit";
import type { PeriodPlanApprovalPreview } from "@/lib/api";
import type { PeriodPlanningGanttComparison } from "@/lib/period-planning/decisionCockpit";
import type { PeriodPlanningPreview, PeriodPlanningRequest } from "@/lib/period-planning/types";
import type { ProjectSnapshot } from "@/lib/types";

type PeriodPlanningPreviewDialogProps = {
  open: boolean;
  suspended?: boolean;
  snapshot: ProjectSnapshot;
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
};

export type PeriodPlanningPreviewUiState = PeriodPlanningDecisionUiState & {
  previewDialogOpen: boolean;
  comparisonMode: boolean;
  versionName: string;
  approvalReason: string;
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

const formatDateLabel = (value: string): string => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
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
  preview,
  approvalPreview,
  request,
  previewIsStale = false,
  isApproving = false,
  onClose,
  onApprove,
  onOpenGanttComparison,
  uiState,
  onUiStateChange,
}: PeriodPlanningPreviewDialogProps) {
  const [fallbackUiState, setFallbackUiState] = useState<PeriodPlanningPreviewUiState>(
    () => createDefaultPeriodPlanningPreviewUiState(request),
  );
  const [approvalError, setApprovalError] = useState<string | null>(null);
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
    if (!open || suspended) return undefined;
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
