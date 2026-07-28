"use client";

import { useEffect, useMemo, useRef } from "react";

import type { EpicCreationDraft } from "@/lib/gantt/epicCreation";
import {
  replaceEpicCreationResource,
  updateEpicCreationLessonNumber,
  updateEpicCreationTaskName,
  updateEpicCreationTaskResource,
} from "@/lib/gantt/epicCreation";
import type { EpicTemplate, Resource } from "@/lib/types";

type EpicCreationDialogProps = {
  draft: EpicCreationDraft;
  error: string | null;
  isSubmitting: boolean;
  templates: EpicTemplate[];
  resources: Resource[];
  getResourceName: (resource: Resource) => string;
  onDraftChange: (draft: EpicCreationDraft) => void;
  onTemplateChange: (templateId: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
};

const NONE_VALUE = "__none__";

export default function EpicCreationDialog({
  draft,
  error,
  isSubmitting,
  templates,
  resources,
  getResourceName,
  onDraftChange,
  onTemplateChange,
  onCancel,
  onConfirm,
}: EpicCreationDialogProps) {
  const lessonInputRef = useRef<HTMLInputElement>(null);
  const onCancelRef = useRef(onCancel);
  const activeResources = useMemo(
    () => resources.filter((resource) => resource.isActive).slice().sort((left, right) =>
      getResourceName(left).localeCompare(getResourceName(right), "ru")),
    [getResourceName, resources],
  );
  const resourceById = useMemo(() => new Map(resources.map((resource) => [resource.id, resource])), [resources]);
  const bulkSourceIds = useMemo(() => {
    const seen = new Set<string | null>();
    draft.tasks.forEach((task) => {
      if (!task.sourceTask?.isParent) seen.add(task.sourceResourceId);
    });
    return [...seen];
  }, [draft.tasks]);

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    lessonInputRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancelRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const renderResourceOptions = (selectedResourceId: string | null) => {
    const selectedResource = selectedResourceId ? resourceById.get(selectedResourceId) : null;
    return (
      <>
        <option value={NONE_VALUE}>Без исполнителя</option>
        {selectedResource && !selectedResource.isActive && (
          <option value={selectedResource.id} disabled>
            {getResourceName(selectedResource)} · неактивен — выберите замену
          </option>
        )}
        {activeResources.map((resource) => (
          <option key={resource.id} value={resource.id}>{getResourceName(resource)}</option>
        ))}
      </>
    );
  };

  const leafTasks = draft.tasks.filter((task) => !task.sourceTask?.isParent);

  return (
    <div
      className="fixed inset-0 z-[2100] flex items-center justify-center bg-black/45 p-4"
      onMouseDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="epic-creation-dialog-title"
        data-testid="epic-creation-dialog"
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-brand-gray bg-white shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="border-b border-brand-gray px-5 py-4">
          <h2 id="epic-creation-dialog-title" className="text-base font-semibold text-brand-black">
            {draft.mode === "duplicate" ? "Дублировать эпик" : "Создать эпик"}
          </h2>
          <p className="mt-1 text-[11px] text-brand-black/55">
            Проверьте итоговые названия и одного основного исполнителя для каждой задачи. Изменения применятся только после подтверждения.
          </p>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {draft.mode === "template" && (
              <label className="space-y-1 text-[11px] text-brand-black/65">
                <span>Тип эпика</span>
                <select
                  data-testid="epic-creation-template"
                  value={draft.templateId ?? ""}
                  onChange={(event) => onTemplateChange(event.target.value)}
                  className="h-9 w-full rounded-md border border-brand-gray bg-white px-2 text-xs text-brand-black"
                >
                  {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
                </select>
              </label>
            )}
            <label className="space-y-1 text-[11px] text-brand-black/65">
              <span>Новый полный номер урока</span>
              <input
                ref={lessonInputRef}
                data-testid="epic-creation-lesson-number"
                value={draft.lessonNumber}
                onChange={(event) => onDraftChange(updateEpicCreationLessonNumber(draft, event.target.value))}
                placeholder="4.1.5"
                className="h-9 w-full rounded-md border border-brand-gray px-2 text-xs text-brand-black"
              />
            </label>
          </div>

          <label className="block space-y-1 text-[11px] text-brand-black/65">
            <span>Итоговое название эпика</span>
            <input
              data-testid="epic-creation-name"
              value={draft.epicName}
              onChange={(event) => onDraftChange({ ...draft, epicName: event.target.value })}
              className="h-9 w-full rounded-md border border-brand-gray px-2 text-xs font-medium text-brand-black"
            />
          </label>

          {draft.mode === "duplicate" && bulkSourceIds.length > 0 && (
            <section className="rounded-lg border border-brand-gray bg-surface-muted/30 p-3" data-testid="epic-creation-bulk-mapping">
              <h3 className="text-xs font-semibold text-brand-black">Массовая замена исполнителей</h3>
              <p className="mt-1 text-[10px] text-brand-black/50">Замена применяется ко всем задачам выбранного исходного исполнителя. Ниже можно переопределить отдельную задачу.</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {bulkSourceIds.map((sourceResourceId) => {
                  const sourceResource = sourceResourceId ? resourceById.get(sourceResourceId) : null;
                  const affectedTasks = leafTasks.filter((task) => task.sourceResourceId === sourceResourceId);
                  const selectedIds = new Set(affectedTasks.map((task) => task.resourceId));
                  const selectedId = selectedIds.size === 1 ? affectedTasks[0]?.resourceId ?? null : null;
                  return (
                    <label key={sourceResourceId ?? NONE_VALUE} className="space-y-1 text-[10px] text-brand-black/60">
                      <span>{sourceResource ? getResourceName(sourceResource) : "Без исполнителя"} →</span>
                      <select
                        data-bulk-source-resource={sourceResourceId ?? "none"}
                        value={selectedIds.size === 1 ? selectedId ?? NONE_VALUE : ""}
                        onChange={(event) => onDraftChange(replaceEpicCreationResource(
                          draft,
                          sourceResourceId,
                          event.target.value === NONE_VALUE ? null : event.target.value,
                        ))}
                        className="h-8 w-full rounded-md border border-brand-gray bg-white px-2 text-[11px] text-brand-black"
                      >
                        {selectedIds.size > 1 && <option value="" disabled>Разные значения</option>}
                        {renderResourceOptions(selectedId)}
                      </select>
                    </label>
                  );
                })}
              </div>
            </section>
          )}

          <section>
            <div className="mb-2 flex items-center justify-between gap-3">
              <h3 className="text-xs font-semibold text-brand-black">Будущие задачи</h3>
              <span className="text-[10px] text-brand-black/45">{leafTasks.length} шт.</span>
            </div>
            <div className="overflow-hidden rounded-lg border border-brand-gray">
              {leafTasks.map((task, index) => (
                <div
                  key={task.key}
                  data-epic-creation-task={task.key}
                  className="grid gap-2 border-b border-brand-gray/70 p-3 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_220px]"
                >
                  <label className="space-y-1 text-[10px] text-brand-black/50">
                    <span>Задача {index + 1}</span>
                    <input
                      value={task.name}
                      onChange={(event) => onDraftChange(updateEpicCreationTaskName(draft, task.key, event.target.value))}
                      className="h-8 w-full rounded-md border border-brand-gray px-2 text-[11px] text-brand-black"
                    />
                  </label>
                  <label className="space-y-1 text-[10px] text-brand-black/50">
                    <span>Основной исполнитель</span>
                    <select
                      data-task-resource={task.key}
                      value={task.resourceId ?? NONE_VALUE}
                      onChange={(event) => onDraftChange(updateEpicCreationTaskResource(
                        draft,
                        task.key,
                        event.target.value === NONE_VALUE ? null : event.target.value,
                      ))}
                      className="h-8 w-full rounded-md border border-brand-gray bg-white px-2 text-[11px] text-brand-black"
                    >
                      {renderResourceOptions(task.resourceId)}
                    </select>
                  </label>
                </div>
              ))}
            </div>
          </section>

          {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">{error}</div>}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-brand-gray px-5 py-3">
          <button type="button" onClick={onCancel} className="rounded-md border border-brand-gray px-3 py-2 text-xs text-brand-black hover:bg-surface-muted">
            Отмена
          </button>
          <button
            type="button"
            data-testid="epic-creation-confirm"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="rounded-md bg-brand-yellow px-4 py-2 text-xs font-medium text-brand-black hover:bg-brand-yellow/80 disabled:opacity-50"
          >
            {isSubmitting ? "Создание…" : draft.mode === "duplicate" ? "Создать копию" : "Создать эпик"}
          </button>
        </div>
      </div>
    </div>
  );
}
