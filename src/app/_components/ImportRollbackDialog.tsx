"use client";

import { useEffect, useRef } from "react";

import { DEFAULT_PROJECT_REPORTING_TIMEZONE } from "@/lib/schedule/projectTimeZone";
import type { ProjectImportHistoryEntry } from "@/lib/types";

type Props = {
  entry: ProjectImportHistoryEntry;
  step: 1 | 2;
  busy: boolean;
  error: string | null;
  formatHours: (hours: number) => string;
  formatMoney: (amount: number) => string;
  onStepChange: (step: 1 | 2) => void;
  onClose: () => void;
  onConfirm: () => void;
};

const formatImportedAt = (value: Date) => new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: DEFAULT_PROJECT_REPORTING_TIMEZONE,
}).format(value);

const formatSigned = (value: number, formatter: (value: number) => string) =>
  value > 0 ? `+${formatter(value)}` : value < 0 ? `−${formatter(Math.abs(value))}` : formatter(0);

export default function ImportRollbackDialog({
  entry,
  step,
  busy,
  error,
  formatHours,
  formatMoney,
  onStepChange,
  onClose,
  onConfirm,
}: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    return () => previousFocusRef.current?.focus();
  }, []);

  useEffect(() => {
    cancelRef.current?.focus();
  }, [step]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!busy) onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? []
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  const source = entry.kind === "time-doctor" ? "Time Doctor" : entry.kind === "time-tracker" ? "Time Tracker" : "Импорт выплат";
  const actualMetrics = [
    entry.actualHours === null ? null : `Часы: ${formatSigned(entry.actualHours, formatHours)}`,
    entry.actualAccruedAmount === null
      ? null
      : `Начислено: ${formatSigned(entry.actualAccruedAmount, formatMoney)}`,
    entry.actualPaidAmount === null
      ? null
      : `Выплачено: ${formatSigned(entry.actualPaidAmount, formatMoney)}`,
  ].filter(Boolean) as string[];

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/45 p-4"
      data-testid="import-rollback-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        aria-describedby="import-rollback-description"
        aria-labelledby="import-rollback-title"
        aria-modal="true"
        className="w-full max-w-md rounded-lg border border-brand-gray/70 bg-white p-5 shadow-2xl"
        data-testid={`import-rollback-step-${step}`}
        ref={dialogRef}
        role="dialog"
      >
        <h2 className="text-base font-semibold text-brand-black" id="import-rollback-title">
          {step === 1 ? "Удалить последний импорт?" : "Подтвердите откат импорта"}
        </h2>

        {step === 1 ? (
          <div className="mt-3 space-y-3 text-xs text-brand-black/70" id="import-rollback-description">
            <p>Будет выбран только последний импорт проекта.</p>
            <div className="rounded-md border border-brand-gray/70 bg-surface-muted/50 px-3 py-2">
              <div className="font-medium text-brand-black">{source}</div>
              <div className="mt-0.5 text-[11px]">{formatImportedAt(entry.importedAt)}</div>
              <div className="mt-2 space-y-0.5 text-[11px]">
                {actualMetrics.map(metric => <div key={metric}>{metric}</div>)}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-3 text-xs leading-relaxed text-brand-black/70" id="import-rollback-description">
            <p>
              Система вернёт затронутые данные к состоянию до импорта и удалит его из истории.
              Более ранние импорты не изменятся.
            </p>
            <p className="font-medium text-red-700">
              Если затронутые данные уже менялись вручную, откат будет безопасно остановлен без частичных изменений.
            </p>
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
            {error}
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            className="rounded-md border border-brand-gray bg-white px-3 py-1.5 text-xs text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
            disabled={busy}
            onClick={onClose}
            ref={cancelRef}
            type="button"
          >
            Отмена
          </button>
          {step === 1 ? (
            <button
              className="rounded-md bg-brand-yellow px-3 py-1.5 text-xs font-semibold text-brand-black hover:bg-brand-yellow/80"
              onClick={() => onStepChange(2)}
              type="button"
            >
              Продолжить
            </button>
          ) : (
            <button
              aria-busy={busy}
              className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
              disabled={busy}
              onClick={onConfirm}
              type="button"
            >
              {busy ? "Откатываю…" : "Удалить импорт и откатить"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
