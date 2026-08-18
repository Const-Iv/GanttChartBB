"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  FileLock2,
  Gauge,
  ListChecks,
  Loader2,
  Users,
  WalletCards,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import type { ManualPmPlanReview } from "@/lib/types";

type Props = {
  open: boolean;
  review: ManualPmPlanReview | null;
  approving?: boolean;
  approvalDisabled?: boolean;
  error?: string | null;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  onApprove: () => void;
};

export const restoreManualPmPlanDialogFocus = (element: HTMLElement | null) => {
  if (!element) return;
  queueMicrotask(() => {
    if (element.isConnected) element.focus({ preventScroll: true });
  });
};

const formatHours = (value: number) =>
  value.toLocaleString("ru-RU", { maximumFractionDigits: 2 });

const formatPercent = (value: number | null) => value === null
  ? "—"
  : `${value.toLocaleString("ru-RU", { maximumFractionDigits: 2 })}%`;

const formatMoney = (value: number | null) => value === null
  ? "—"
  : new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 2,
    }).format(value);

const Metric = ({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) => (
  <div className="min-w-0 rounded border border-brand-gray/70 bg-white p-3">
    <div className="flex items-center gap-1 text-[9px] text-brand-black/50">
      {icon}
      {label}
    </div>
    <div className="mt-1 text-lg font-bold tabular-nums text-brand-black">{value}</div>
  </div>
);

export default function ManualPmPlanDialog({
  open,
  review,
  approving = false,
  approvalDisabled = false,
  error = null,
  returnFocusRef,
  onClose,
  onApprove,
}: Props) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const approvingRef = useRef(approving);
  const onCloseRef = useRef(onClose);
  const [showAllEmployees, setShowAllEmployees] = useState(false);

  useEffect(() => {
    approvingRef.current = approving;
    onCloseRef.current = onClose;
  }, [approving, onClose]);

  useEffect(() => {
    if (!open) return;
    const explicitReturnFocus = returnFocusRef?.current ?? null;
    const previouslyFocused = explicitReturnFocus
      ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const focusFrame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !approvingRef.current) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = closeButtonRef.current?.closest('[role="dialog"]');
      const focusable = Array.from(dialog?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ) || []);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;
      if (!dialog?.contains(activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener("keydown", handleKeyDown);
      restoreManualPmPlanDialogFocus(explicitReturnFocus ?? previouslyFocused);
    };
  }, [open, returnFocusRef]);

  if (!open || !review) return null;

  const visibleEmployees = showAllEmployees ? review.employees : review.employees.slice(0, 5);
  const hiddenEmployeeCount = review.employees.length - visibleEmployees.length;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-pm-plan-dialog-title"
      data-testid="manual-pm-plan-dialog"
    >
      <div className="flex max-h-[calc(100vh-1.5rem)] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-brand-gray bg-white shadow-2xl sm:max-h-[calc(100vh-2.5rem)]">
        <div className="flex items-start justify-between gap-3 border-b border-brand-gray/70 px-4 py-3">
          <div className="min-w-0">
            <h3 id="manual-pm-plan-dialog-title" className="text-sm font-semibold text-brand-black">
              Проверка ручного плана
            </h3>
            <p className="mt-1 text-[10px] leading-4 text-brand-black/55">
              Период уже выбран в форме — повторно подтверждать его не нужно.
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            disabled={approving}
            aria-label="Закрыть проверку ручного плана"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-brand-gray text-brand-black hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto" data-testid="manual-pm-plan-dialog-body">
          {review.ready ? (
            <div className="border-b border-green-200 bg-green-50 px-4 py-3 text-[10px] leading-4 text-green-900" data-testid="manual-pm-plan-ready">
              <div className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                План готов к фиксации
              </div>
              <div className="mt-1 text-green-900/75">
                Блокеров по отсутствиям и заданному бюджету нет.
              </div>
            </div>
          ) : (
            <div className="space-y-2 border-b border-red-200 bg-red-50 px-4 py-3 text-[10px] leading-4 text-red-950" data-testid="manual-pm-plan-blockers">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Нельзя зафиксировать · {review.blockers.length} блокер(а)
              </div>
              <ul className="list-disc space-y-1 pl-5">
                {review.blockers.map((blocker) => <li key={blocker.id}>{blocker.message}</li>)}
              </ul>
            </div>
          )}

          {review.warnings.length > 0 && (
            <div className="space-y-1.5 border-b border-amber-200 bg-amber-50 px-4 py-3 text-[10px] leading-4 text-amber-950" data-testid="manual-pm-plan-warnings">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Предупреждения
              </div>
              <ul className="list-disc space-y-1 pl-5">
                {review.warnings.map((warning) => <li key={warning.id}>{warning.message}</li>)}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 bg-surface-muted/50 p-4 sm:grid-cols-4" data-testid="manual-pm-plan-metrics">
            <Metric icon={<ListChecks className="h-3 w-3" />} label="К завершению" value={review.summary.completionTaskCount.toLocaleString("ru-RU")} />
            <Metric icon={<FileLock2 className="h-3 w-3" />} label="В работе" value={review.summary.scheduledTaskCount.toLocaleString("ru-RU")} />
            <Metric icon={<Clock3 className="h-3 w-3" />} label="Плановые часы" value={formatHours(review.summary.plannedHours)} />
            <Metric icon={<Users className="h-3 w-3" />} label="Сотрудники" value={review.summary.employeeCount.toLocaleString("ru-RU")} />
          </div>

          <div className="border-t border-brand-yellow bg-brand-yellow/10 p-4" data-testid="manual-pm-plan-kpi-metrics">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-[9px] font-semibold text-brand-black/65">
              <span>Плановые KPI выбранного периода</span>
              <span>Тот же расчёт, что в Аналитике</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Metric icon={<Gauge className="h-3 w-3" />} label="Плановый прогресс проекта" value={formatPercent(review.summary.plannedProgressPercent)} />
              <Metric icon={<WalletCards className="h-3 w-3" />} label="Плановый бюджет" value={formatMoney(review.summary.plannedCost)} />
              <Metric icon={<Gauge className="h-3 w-3" />} label="Стоимость 1% проекта" value={formatMoney(review.summary.plannedCostPerProgressPercent)} />
            </div>
          </div>

          <div className="border-t border-brand-gray/70" data-testid="manual-pm-plan-employees">
            <div className="grid grid-cols-[minmax(0,1fr)_72px_82px] bg-surface-muted/60 px-4 py-2 text-[9px] font-semibold text-brand-black/55">
              <span>Сотрудник</span>
              <span className="text-right">Задачи</span>
              <span className="text-right">Часы</span>
            </div>
            {visibleEmployees.map((employee) => (
              <div key={employee.resourceId} className="grid grid-cols-[minmax(0,1fr)_72px_82px] border-t border-brand-gray/50 px-4 py-2 text-[10px] text-brand-black">
                <span className="truncate font-medium">{employee.resourceLabel}</span>
                <span className="text-right tabular-nums">{employee.taskCount.toLocaleString("ru-RU")}</span>
                <span className="text-right tabular-nums">{formatHours(employee.plannedHours)}</span>
              </div>
            ))}
            {review.employees.length === 0 && (
              <div className="border-t border-brand-gray/50 px-4 py-4 text-center text-[10px] text-brand-black/45">
                В выбранном периоде нет назначенных сотрудников.
              </div>
            )}
            {hiddenEmployeeCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAllEmployees(true)}
                className="w-full border-t border-brand-gray/50 px-4 py-2 text-left text-[10px] font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-yellow"
              >
                Показать ещё {hiddenEmployeeCount} сотрудник(а)
              </button>
            )}
          </div>

          {error && (
            <div role="alert" className="border-t border-red-200 bg-red-50 px-4 py-3 text-[10px] leading-4 text-red-800" data-testid="manual-pm-plan-error">
              {error}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-brand-gray/70 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={approving}
            className="min-h-10 rounded border border-brand-gray bg-white px-3 text-[10px] font-semibold text-brand-black hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow disabled:opacity-50"
          >
            Вернуться к ограничениям
          </button>
          <button
            type="button"
            onClick={onApprove}
            disabled={!review.ready || approving || approvalDisabled}
            aria-busy={approving}
            className="inline-flex min-h-10 items-center gap-1.5 rounded bg-brand-yellow px-3 text-[10px] font-semibold text-brand-black hover:bg-brand-yellow/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-black disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-brand-black/45"
            data-testid="manual-pm-plan-approve"
          >
            {approving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            {approving ? "Фиксирую…" : "Зафиксировать план"}
          </button>
        </div>
      </div>
    </div>
  );
}
