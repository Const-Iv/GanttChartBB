"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog } from "./ui/Dialog";
import { Button } from "./ui/Button";
import { getPeriodReplanRollbackAvailability, getPeriodReplanOperationResult, rollbackPeriodReplan, PeriodReplanClientError,
  type PeriodReplanSummary, type PeriodReplanRollbackAvailability, type PeriodReplanOperationResult } from "@/lib/api";
import { createPeriodOperationAttempt } from "@/lib/period-planning/operationReadback";

export default function PeriodPlanRollbackDialog({ item, projectId, projectName, workspaceSaved, projectRevision, onClose, onConfirmed }: {
  item: PeriodReplanSummary; projectId: string; projectName: string; workspaceSaved: boolean; projectRevision: number;
  onClose: () => void; onConfirmed: (result: PeriodReplanOperationResult) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [availability, setAvailability] = useState<PeriodReplanRollbackAvailability | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const attemptRef = useRef<ReturnType<typeof createPeriodOperationAttempt> | null>(null);
  const mountedRef = useRef(true);
  const triggerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!triggerRef.current) triggerRef.current = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    mountedRef.current = true;
    dialog?.showModal();
    cancelRef.current?.focus();
    return () => {
      mountedRef.current = false;
      dialog?.close();
      requestAnimationFrame(() => { if (triggerRef.current?.isConnected) triggerRef.current.focus(); });
    };
  }, []);
  useEffect(() => {
    let active = true;
    setAvailability(null);
    void getPeriodReplanRollbackAvailability(item.id, projectId).then(value => {
      if (active) setAvailability(value);
    }).catch(() => { if (active) setError("Не удалось проверить возможность отмены. Закройте окно и попробуйте снова."); });
    return () => { active = false; };
  }, [item.id, projectId, projectRevision]);
  const blockedReason = !workspaceSaved ? "Сначала сохраните новые правки. Отмена не должна заменить их."
    : availability && !availability.canRollback ? availability.reason ?? "После применения проект изменился. Отмена недоступна."
      : availability?.expectedProjectRevision !== projectRevision ? "Проверяем актуальность проекта…" : null;
  const confirm = async () => {
    if (busyRef.current) return;
    if (!attemptRef.current && (blockedReason || !availability?.beforeSnapshotHash)) return;
    busyRef.current = true; setBusy(true); setError(null);
    try {
      if (!attemptRef.current && availability?.beforeSnapshotHash) {
        const intent = { idempotencyKey: crypto.randomUUID(), expectedProjectRevision: availability.expectedProjectRevision,
          beforeSnapshotHash: availability.beforeSnapshotHash, expectedAssignmentId: availability.currentAssignmentId };
        attemptRef.current = createPeriodOperationAttempt({ projectId, replanId: item.id, operation: "rollback", idempotencyKey: intent.idempotencyKey,
          write: () => rollbackPeriodReplan(item.id, projectId, intent), read: () => getPeriodReplanOperationResult(item.id, "rollback", projectId) });
      }
      const result = await attemptRef.current!.run();
      if (mountedRef.current) onConfirmed(result);
    } catch (cause) {
      if (mountedRef.current) {
        setError(cause instanceof Error ? cause.message : "Результат отмены не подтверждён.");
        if (cause instanceof PeriodReplanClientError && cause.status >= 400 && cause.status < 500) {
          attemptRef.current = null;
          setAvailability(current => current ? { ...current, canRollback: false, reason: cause.message } : null);
        }
      }
    }
    finally { busyRef.current = false; if (mountedRef.current) setBusy(false); }
  };
  return <Dialog ref={dialogRef} aria-labelledby="period-rollback-title" aria-describedby="period-rollback-description"
    data-testid="period-rollback-dialog" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    className="max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-lg overflow-y-auto rounded-lg"
    onKeyDown={event => {
      if (event.key !== "Tab") return;
      const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }}>
    <div className="p-4 sm:p-5">
      <h2 id="period-rollback-title" className="text-lg font-semibold">Отменить последнее применение плана?</h2>
      <p id="period-rollback-description" className="mt-4 text-sm leading-6">Проект вернётся к состоянию непосредственно перед этой операцией. Вернутся даты задач, распределение работ и ресурсов, ограничения и прежняя утверждённая версия, если она была.</p>
      <dl className="mt-4 space-y-3 rounded-md border border-brand-gray bg-surface-muted/40 p-3 text-sm leading-6">
        <div><dt className="text-xs text-brand-black/60">Проект</dt><dd className="font-semibold break-words">{projectName}</dd></div>
        <div><dt className="text-xs text-brand-black/60">Период</dt><dd>{item.periodLabel}</dd><dd>{item.startDate} — {item.endDate}</dd></div>
        <div><dt className="text-xs text-brand-black/60">Применение</dt><dd>{new Date(item.createdAt).toLocaleString("ru-RU")}</dd></div>
        <div><dt className="text-xs text-brand-black/60">Предыдущий дедлайн</dt><dd>{availability?.previousDeadline ?? "Не задан"}</dd></div>
      </dl>
      {(error || blockedReason) && <p role="alert" className="mt-3 text-sm leading-6 text-red-700">{error || blockedReason}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-brand-gray pt-4">
        <Button ref={cancelRef} onClick={onClose} disabled={busy} className="min-h-11">Оставить план</Button>
        <Button tone="selected" onClick={() => void confirm()} disabled={busy || (!attemptRef.current && Boolean(blockedReason || !availability?.canRollback))} className="min-h-11">
          {busy ? "Проверяем результат…" : attemptRef.current ? "Проверить результат отмены" : "Отменить применение"}
        </Button>
      </div>
    </div>
  </Dialog>;
}
