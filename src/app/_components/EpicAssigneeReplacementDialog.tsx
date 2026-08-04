"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildEpicAssigneeReplacementPreview,
  collectEpicAssigneeSourceResourceIds,
  type EpicAssigneeReplacementApplyResult,
  type EpicAssigneeReplacementCategory,
  type EpicAssigneeReplacementPreview,
  type EpicAssigneeReplacementUndoResult,
  type EpicAssigneeReplacementUndoToken,
} from "@/lib/gantt/epicAssigneeReplacement";
import type { Resource, Task, TaskAssignment } from "@/lib/types";

type EpicAssigneeReplacementDialogProps = {
  epic: Task;
  tasks: Task[];
  assignments: TaskAssignment[];
  resources: Resource[];
  getResourceName: (resource: Resource) => string;
  onApply: (preview: EpicAssigneeReplacementPreview) => EpicAssigneeReplacementApplyResult;
  onUndo: (undoToken: EpicAssigneeReplacementUndoToken) => EpicAssigneeReplacementUndoResult;
  onClose: () => void;
};

const categoryMeta: Record<EpicAssigneeReplacementCategory, { label: string; className: string }> = {
  replace: { label: "Будет изменено", className: "border-green-200 bg-green-50 text-green-800" },
  done: { label: "Пропущено", className: "border-slate-200 bg-slate-100 text-slate-700" },
  actual: { label: "Пропущено", className: "border-slate-200 bg-slate-100 text-slate-700" },
  conflict: { label: "Конфликт", className: "border-amber-200 bg-amber-50 text-amber-800" },
};

export default function EpicAssigneeReplacementDialog({
  epic,
  tasks,
  assignments,
  resources,
  getResourceName,
  onApply,
  onUndo,
  onClose,
}: EpicAssigneeReplacementDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const sourceSelectRef = useRef<HTMLSelectElement>(null);
  const onCloseRef = useRef(onClose);
  const [sourceResourceId, setSourceResourceId] = useState("");
  const [targetResourceId, setTargetResourceId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    preview: EpicAssigneeReplacementPreview;
    undoToken: EpicAssigneeReplacementUndoToken;
    undone: boolean;
  } | null>(null);

  const resourceById = useMemo(() => new Map(resources.map((resource) => [resource.id, resource])), [resources]);
  const sourceResourceIds = useMemo(
    () => collectEpicAssigneeSourceResourceIds(tasks, assignments, epic.id),
    [assignments, epic.id, tasks],
  );
  const targetResources = useMemo(
    () => resources
      .filter((resource) => resource.isActive !== false && resource.id !== sourceResourceId)
      .slice()
      .sort((left, right) => getResourceName(left).localeCompare(getResourceName(right), "ru")),
    [getResourceName, resources, sourceResourceId],
  );
  const preview = useMemo(
    () => sourceResourceId && targetResourceId
      ? buildEpicAssigneeReplacementPreview({
          tasks,
          assignments,
          epicId: epic.id,
          sourceResourceId,
          targetResourceId,
        })
      : null,
    [assignments, epic.id, sourceResourceId, targetResourceId, tasks],
  );

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    sourceSelectRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        "button:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex='-1'])",
      );
      if (!focusable || focusable.length === 0) return;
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
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const resourceLabel = (resourceId: string) => {
    const resource = resourceById.get(resourceId);
    return resource ? getResourceName(resource) : `Сотрудник ${resourceId}`;
  };

  const confirmReplacement = () => {
    if (!preview || preview.counts.replace === 0) return;
    const target = resourceById.get(targetResourceId);
    if (!target || target.isActive === false) {
      setError("Новый сотрудник больше не активен. Выберите другого сотрудника.");
      return;
    }
    const applied = onApply(preview);
    if (applied.status === "stale") {
      setError("Задачи или назначения изменились. Preview обновлён — проверьте его ещё раз.");
      return;
    }
    if (applied.status === "empty") {
      setError("Подходящих задач больше нет. Проект не изменён.");
      return;
    }
    setError(null);
    setResult({ preview: applied.preview, undoToken: applied.undoToken, undone: false });
  };

  const undoReplacement = () => {
    if (!result || result.undone) return;
    const undone = onUndo(result.undoToken);
    if (undone.status === "stale") {
      setError("После замены затронутые задачи изменились. Автоматическая отмена недоступна, чтобы не потерять новые данные.");
      return;
    }
    setError(null);
    setResult({ ...result, undone: true });
  };

  const displayedPreview = result?.preview ?? preview;

  return (
    <div
      className="fixed inset-0 z-[2200] flex items-center justify-center bg-black/45 p-3 sm:p-4"
      onMouseDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="epic-assignee-replacement-title"
        data-testid="epic-assignee-replacement-dialog"
        className="flex max-h-[calc(100vh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-brand-gray bg-white shadow-2xl sm:max-h-[calc(100vh-2rem)]"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-brand-gray px-4 py-3 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <h2 id="epic-assignee-replacement-title" className="text-base font-semibold text-brand-black">
              {result ? (result.undone ? "Замена отменена" : "Замена выполнена") : "Заменить сотрудника"}
            </h2>
            <p className="mt-1 truncate text-[11px] text-brand-black/55" title={epic.name}>{epic.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-brand-black/45 hover:bg-surface-muted hover:text-brand-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-black"
            aria-label="Закрыть замену сотрудника"
            data-testid="epic-assignee-replacement-close"
          >
            ✕
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {!result && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-[11px] text-brand-black/65">
                <span>Кого заменить</span>
                <select
                  ref={sourceSelectRef}
                  value={sourceResourceId}
                  onChange={(event) => {
                    setSourceResourceId(event.target.value);
                    setTargetResourceId("");
                    setError(null);
                  }}
                  data-testid="epic-assignee-replacement-source"
                  className="h-11 w-full rounded-md border border-brand-gray bg-white px-3 text-xs text-brand-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-black"
                >
                  <option value="">Выберите сотрудника</option>
                  {sourceResourceIds.map((resourceId) => <option key={resourceId} value={resourceId}>{resourceLabel(resourceId)}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[11px] text-brand-black/65">
                <span>На кого заменить</span>
                <select
                  value={targetResourceId}
                  onChange={(event) => {
                    setTargetResourceId(event.target.value);
                    setError(null);
                  }}
                  disabled={!sourceResourceId}
                  data-testid="epic-assignee-replacement-target"
                  className="h-11 w-full rounded-md border border-brand-gray bg-white px-3 text-xs text-brand-black disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-black"
                >
                  <option value="">Выберите сотрудника</option>
                  {targetResources.map((resource) => <option key={resource.id} value={resource.id}>{getResourceName(resource)}</option>)}
                </select>
              </label>
            </div>
          )}

          {displayedPreview ? (
            <>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-md border border-green-200 bg-green-50 px-2 py-2 text-green-800"><div className="text-lg font-semibold" data-testid="epic-assignee-replacement-count-replace">{displayedPreview.counts.replace}</div><div className="text-[9px] uppercase tracking-wide">Будет изменено</div></div>
                <div className="rounded-md border border-slate-200 bg-slate-100 px-2 py-2 text-slate-700"><div className="text-lg font-semibold" data-testid="epic-assignee-replacement-count-skipped">{displayedPreview.counts.skipped}</div><div className="text-[9px] uppercase tracking-wide">Пропущено</div></div>
                <div className="rounded-md border border-amber-200 bg-amber-50 px-2 py-2 text-amber-800"><div className="text-lg font-semibold" data-testid="epic-assignee-replacement-count-conflict">{displayedPreview.counts.conflict}</div><div className="text-[9px] uppercase tracking-wide">Конфликт</div></div>
              </div>

              {result && (
                <div className={`mt-4 rounded-md border px-3 py-2 text-[11px] leading-5 ${result.undone ? "border-slate-200 bg-slate-50 text-slate-700" : "border-green-200 bg-green-50 text-green-800"}`} role="status" data-testid="epic-assignee-replacement-result">
                  {result.undone
                    ? "Исходные назначения восстановлены. Другие изменения проекта сохранены."
                    : `Изменено ${result.preview.counts.replace} из ${result.preview.counts.total} задач. Завершённые назначения и фактические данные сохранены.`}
                </div>
              )}

              <details className="mt-4 overflow-hidden rounded-md border border-brand-gray" open>
                <summary className="cursor-pointer bg-surface-muted px-3 py-2 text-[11px] font-semibold text-brand-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-black">
                  Задачи и причины · {displayedPreview.counts.total}
                </summary>
                <div className="max-h-64 divide-y divide-brand-gray/70 overflow-y-auto">
                  {displayedPreview.items.map((item) => {
                    const meta = categoryMeta[item.category];
                    return (
                      <div key={item.taskId} data-replacement-task-id={item.taskId} data-replacement-category={item.category} className="grid gap-2 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_130px] sm:items-center">
                        <div className="min-w-0"><div className="truncate text-[11px] font-medium text-brand-black" title={item.taskName}>{item.taskName}</div><div className="mt-0.5 text-[10px] text-brand-black/50">{item.reason}</div></div>
                        <span className={`w-fit rounded-full border px-2 py-1 text-[9px] font-semibold ${meta.className}`}>{meta.label}</span>
                      </div>
                    );
                  })}
                </div>
              </details>
            </>
          ) : (
            <div className="mt-4 rounded-md border border-brand-gray bg-surface-muted/25 px-3 py-3 text-[11px] leading-5 text-brand-black/55">
              Выберите исходного и нового сотрудника. До подтверждения проект не изменяется.
            </div>
          )}

          {displayedPreview && displayedPreview.counts.total === 0 && !result && (
            <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">У исходного сотрудника нет назначений в leaf-задачах этого эпика.</div>
          )}
          {error && <div role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[11px] leading-5 text-red-700">{error}</div>}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-brand-gray px-4 py-3 sm:px-5">
          <button type="button" onClick={onClose} className="min-h-11 rounded-md border border-brand-gray bg-white px-3 text-xs text-brand-black hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-black">
            Закрыть
          </button>
          {!result && (
            <button
              type="button"
              onClick={confirmReplacement}
              disabled={!displayedPreview || displayedPreview.counts.replace === 0}
              data-testid="epic-assignee-replacement-confirm"
              className="min-h-11 rounded-md bg-brand-yellow px-4 text-xs font-semibold text-brand-black hover:bg-brand-yellow/80 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-black"
            >
              Заменить в {displayedPreview?.counts.replace ?? 0} из {displayedPreview?.counts.total ?? 0} задач
            </button>
          )}
          {result && !result.undone && (
            <button type="button" onClick={undoReplacement} data-testid="epic-assignee-replacement-undo" className="min-h-11 rounded-md bg-brand-black px-4 text-xs font-semibold text-white hover:bg-brand-black/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-black">
              Отменить замену
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
