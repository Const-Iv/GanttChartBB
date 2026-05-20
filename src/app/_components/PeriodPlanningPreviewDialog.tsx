"use client";

import { Check, Eye, Filter, X } from "lucide-react";
import React, { useMemo, useState } from "react";

import {
  buildPeriodPlanningVisualPreview,
  type PeriodPlanningVisualTaskRow,
} from "@/lib/period-planning/visualPreview";
import type { PeriodPlanningPreview, PeriodPlanningRequest } from "@/lib/period-planning/types";
import type { ProjectSnapshot } from "@/lib/types";

type PeriodPlanningPreviewDialogProps = {
  open: boolean;
  snapshot: ProjectSnapshot;
  preview: PeriodPlanningPreview;
  request: PeriodPlanningRequest;
  previewIsStale?: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const PREVIEW_TASK_NAME_WIDTH = 320;
const PREVIEW_DAY_WIDTH = 28;
const PREVIEW_MIN_TIMELINE_WIDTH = 620;

const parseDateKey = (value: string | null | undefined): Date | null => {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
};

const formatDateLabel = (value: string | null | undefined): string => {
  const date = parseDateKey(value);
  if (!date) return "—";
  return date.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
};

const formatMoney = (value: number): string =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);

const formatHours = (value: number): string =>
  `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(Number.isFinite(value) ? value : 0)} ч`;

const formatDeadlineDelta = (days: number): string => `${days > 0 ? "+" : ""}${days} дн.`;

const addDays = (date: Date, days: number): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const toDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const daysBetween = (start: Date, end: Date): number =>
  Math.round((end.getTime() - start.getTime()) / DAY_MS);

const getTimelineBounds = (rows: PeriodPlanningVisualTaskRow[], request: PeriodPlanningRequest) => {
  const dates = [
    parseDateKey(request.range.startDate),
    parseDateKey(request.range.endDate),
    ...rows.flatMap((row) => [
      parseDateKey(row.previousStartDate),
      parseDateKey(row.previousEndDate),
      parseDateKey(row.nextStartDate),
      parseDateKey(row.nextEndDate),
    ]),
  ].filter((date): date is Date => Boolean(date));
  const min = new Date(Math.min(...dates.map((date) => date.getTime())));
  const max = new Date(Math.max(...dates.map((date) => date.getTime())));
  return {
    min,
    max,
    spanDays: Math.max(1, daysBetween(min, max) + 1),
  };
};

const getDateTicks = (min: Date, max: Date): Date[] => {
  const span = Math.max(1, daysBetween(min, max) + 1);
  const step = span <= 18 ? 1 : span <= 70 ? 7 : 14;
  const ticks: Date[] = [];
  for (let offset = 0; offset < span; offset += step) {
    ticks.push(addDays(min, offset));
  }
  return ticks;
};

const getBarStyle = ({
  start,
  end,
  min,
}: {
  start: string | null;
  end: string | null;
  min: Date;
}): React.CSSProperties => {
  const startDate = parseDateKey(start);
  const endDate = parseDateKey(end);
  if (!startDate || !endDate) {
    return { display: "none" };
  }
  const left = daysBetween(min, startDate) * PREVIEW_DAY_WIDTH;
  const width = (Math.max(0, daysBetween(startDate, endDate)) + 1) * PREVIEW_DAY_WIDTH;
  return {
    left: `${Math.max(0, left)}px`,
    width: `${Math.max(6, width)}px`,
  };
};

const mixHexWithWhite = (hex: string | null | undefined, ratio = 0.86): string => {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return "#f5f5f5";
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  const mixed = [red, green, blue].map((value) => Math.round(value * (1 - ratio) + 255 * ratio));
  return `rgb(${mixed[0]}, ${mixed[1]}, ${mixed[2]})`;
};

const getDeadlineDeltaLabel = (preview: PeriodPlanningPreview): string => {
  const delta = preview.deadlineExplanation.deltaCalendarDays;
  if (delta === null) return "Δ —";
  return `Δ ${delta > 0 ? "+" : ""}${delta} дн.`;
};

const getBudgetDeficit = (preview: PeriodPlanningPreview): number =>
  preview.budgetDiagnostics.reduce(
    (sum, diagnostic) => sum + Math.max(0, -diagnostic.remainingBudget),
    0
  );

export default function PeriodPlanningPreviewDialog({
  open,
  snapshot,
  preview,
  request,
  previewIsStale = false,
  onClose,
  onConfirm,
}: PeriodPlanningPreviewDialogProps) {
  const [manualGroupIds, setManualGroupIds] = useState<string[]>([]);
  const [manualResourceIds, setManualResourceIds] = useState<string[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [selectedResourceId, setSelectedResourceId] = useState("");

  const model = useMemo(
    () => buildPeriodPlanningVisualPreview({ snapshot, preview, request }),
    [snapshot, preview, request]
  );

  const visibleRows = useMemo(
    () =>
      model.rows.filter(
        (row) =>
          row.isAutoVisible ||
          manualGroupIds.includes(row.groupId) ||
          manualResourceIds.includes(row.resourceName)
      ),
    [manualGroupIds, manualResourceIds, model.rows]
  );

  const timeline = useMemo(
    () => getTimelineBounds(visibleRows.length > 0 ? visibleRows : model.rows, request),
    [model.rows, request, visibleRows]
  );
  const dateTicks = useMemo(() => getDateTicks(timeline.min, timeline.max), [timeline.max, timeline.min]);
  const timelineWidth = Math.max(PREVIEW_MIN_TIMELINE_WIDTH, timeline.spanDays * PREVIEW_DAY_WIDTH);
  const previewGridStyle = useMemo<React.CSSProperties>(
    () => ({
      gridTemplateColumns: `${PREVIEW_TASK_NAME_WIDTH}px ${timelineWidth}px`,
      width: `${PREVIEW_TASK_NAME_WIDTH + timelineWidth}px`,
      minWidth: `${PREVIEW_TASK_NAME_WIDTH + timelineWidth}px`,
    }),
    [timelineWidth]
  );

  const rowsByGroup = useMemo(() => {
    const groups = new Map<string, PeriodPlanningVisualTaskRow[]>();
    visibleRows.forEach((row) => {
      const key = `${row.groupOrder}:${row.groupName}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    });
    return Array.from(groups.entries()).map(([key, rows]) => ({
      key,
      label: rows[0]?.groupName ?? key,
      rows,
    }));
  }, [visibleRows]);

  const budgetDeficit = getBudgetDeficit(preview);
  const canConfirm = preview.applyAllowed && !previewIsStale;

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-brand-black/25 p-3 text-brand-black"
      data-testid="period-planning-preview-dialog"
    >
      <div className="mx-auto flex h-[calc(100vh-1.5rem)] max-w-[1600px] flex-col overflow-hidden rounded-lg border border-brand-gray bg-white shadow-2xl">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-brand-gray/70 px-4 py-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold">Gantt live preview</h3>
              <span className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                Readonly preview
              </span>
            </div>
            <div className="mt-1 text-[11px] text-brand-black/60">
              {request.range.label}: {formatDateLabel(request.range.startDate)} — {formatDateLabel(request.range.endDate)}.
              Автофильтр показывает работы выбранного периода; ручные фильтры меняют только видимость.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded border border-brand-gray px-3 py-1.5 text-xs hover:bg-surface-muted"
            >
              <X className="h-3.5 w-3.5" />
              Закрыть
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={!canConfirm}
              className="inline-flex items-center gap-1 rounded bg-brand-black px-3 py-1.5 text-xs text-white hover:bg-brand-black/80 disabled:cursor-not-allowed disabled:opacity-50"
              data-testid="period-planning-preview-confirm"
            >
              <Check className="h-3.5 w-3.5" />
              Проверено
            </button>
          </div>
        </div>

        <div className="grid gap-2 border-b border-brand-gray/70 bg-surface-muted/30 px-4 py-3 md:grid-cols-4">
          <div className="rounded border border-brand-gray/60 bg-white px-3 py-2">
            <div className="text-[10px] text-brand-black/50">Дедлайн</div>
            <div className="text-sm font-semibold">
              {formatDateLabel(preview.oldDeadline)} → {formatDateLabel(preview.newDeadline)}
            </div>
            <div className={preview.deadlineExplanation.status === "extended" ? "text-[11px] text-red-700" : "text-[11px] text-green-700"}>
              {getDeadlineDeltaLabel(preview)}
            </div>
          </div>
          <div className="rounded border border-brand-gray/60 bg-white px-3 py-2">
            <div className="text-[10px] text-brand-black/50">Дефицит бюджета</div>
            <div className={budgetDeficit > 0 ? "text-sm font-semibold text-red-700" : "text-sm font-semibold text-green-700"}>
              {budgetDeficit > 0 ? formatMoney(budgetDeficit) : "Нет"}
            </div>
          </div>
          <div className="rounded border border-brand-gray/60 bg-white px-3 py-2">
            <div className="text-[10px] text-brand-black/50">Задачи периода</div>
            <div className="text-sm font-semibold">{model.autoVisibleTaskIds.length}</div>
            <div className="text-[11px] text-brand-black/55">из {model.rows.length} пересчитанных</div>
          </div>
          <div className="rounded border border-brand-gray/60 bg-white px-3 py-2">
            <div className="text-[10px] text-brand-black/50">Статус проверки</div>
            <div className={!canConfirm ? "text-sm font-semibold text-red-700" : "text-sm font-semibold text-amber-700"}>
              {previewIsStale ? "Preview устарел" : preview.applyAllowed ? "Можно проверить" : "Есть блокер"}
            </div>
          </div>
        </div>

        {preview.applyBlockedReason && (
          <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">
            {preview.applyBlockedReason}
          </div>
        )}

        <div className="grid min-h-0 flex-1 gap-0 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div
            className="min-h-0 overflow-auto bg-white"
            data-gantt-scroll-container="true"
            data-testid="period-planning-gantt-readonly-viewport"
          >
            <div className="sticky top-0 z-20 border-b-2 border-brand-gray bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 px-4 py-2 text-xs font-semibold">
                  <Eye className="h-4 w-4" />
                  Gantt
                </div>
                <div className="flex flex-wrap items-center gap-3 px-4 py-2 text-[10px] text-brand-black/60">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-6 rounded border border-brand-black/30 bg-transparent" />
                    Старый план
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-6 rounded bg-brand-yellow" />
                    Preview
                  </span>
                </div>
              </div>
            </div>

            <div className="min-w-[980px]">
              <div
                className="grid border-b border-brand-gray bg-surface-muted/30 text-[10px] text-brand-black/55"
                style={previewGridStyle}
              >
                <div className="sticky left-0 z-10 border-r border-brand-gray bg-surface-muted/30 px-4 py-2 font-semibold">
                  Иерархия проекта
                </div>
                <div className="relative px-3 py-2">
                  <div className="relative h-5">
                    {dateTicks.map((date) => {
                      const left = daysBetween(timeline.min, date) * PREVIEW_DAY_WIDTH;
                      return (
                        <div
                          key={toDateKey(date)}
                          className="absolute top-0 -translate-x-1/2 whitespace-nowrap"
                          style={{ left: `${left}px` }}
                        >
                          {formatDateLabel(toDateKey(date))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {rowsByGroup.length === 0 && (
                <div className="px-4 py-8 text-center text-xs text-brand-black/45">
                  В выбранном preview нет строк для текущего набора фильтров.
                </div>
              )}

              {rowsByGroup.map((group) => {
                const groupTintColor = mixHexWithWhite(group.rows[0]?.groupColor);
                return (
                <div key={group.key}>
                  <div
                    className="grid border-y border-brand-gray text-[11px] font-semibold"
                    style={previewGridStyle}
                  >
                    <div
                      className="sticky left-0 z-10 border-r border-brand-gray px-4 py-1.5"
                      style={{ backgroundColor: groupTintColor }}
                    >
                      {group.label}
                    </div>
                    <div style={{ backgroundColor: groupTintColor }} />
                  </div>
                  {group.rows.map((row) => (
                    <div
                      key={row.taskId}
                      className="grid min-h-[58px] border-b border-brand-gray text-xs"
                      style={previewGridStyle}
                    >
                      <div className="sticky left-0 z-10 border-r border-brand-gray bg-white px-4 py-2">
                        <div className="font-medium leading-snug">{row.taskName}</div>
                        <div className="mt-0.5 text-[10px] text-brand-black/50">
                          {row.parentName ? `${row.parentName} · ` : ""}
                          {row.resourceName} · {formatHours(row.workHours)}
                        </div>
                        <div className="mt-0.5 text-[10px] text-brand-black/45">{row.reason}</div>
                      </div>
                      <div className="relative px-3 py-2">
                        <div className="absolute inset-y-0 left-3 right-3">
                          {dateTicks.map((date) => {
                            const left = daysBetween(timeline.min, date) * PREVIEW_DAY_WIDTH;
                            return (
                              <div
                                key={`${row.taskId}-${toDateKey(date)}`}
                                className="absolute top-0 h-full border-l border-brand-gray/45"
                                style={{ left: `${left}px` }}
                              />
                            );
                          })}
                        </div>
                        <div className="relative h-10">
                          <div
                            className="absolute top-1 h-2 rounded border border-brand-black/30 bg-white"
                            data-gantt-bar="old-plan"
                            style={getBarStyle({
                              start: row.previousStartDate,
                              end: row.previousEndDate,
                              min: timeline.min,
                            })}
                          />
                          <div
                            className="absolute top-5 h-3 rounded bg-brand-yellow shadow-sm"
                            data-gantt-bar="preview"
                            style={getBarStyle({
                              start: row.nextStartDate,
                              end: row.nextEndDate,
                              min: timeline.min,
                            })}
                          />
                        </div>
                        <div className="text-[10px] text-brand-black/50">
                          {formatDateLabel(row.previousStartDate)}-{formatDateLabel(row.previousEndDate)} →{" "}
                          {formatDateLabel(row.nextStartDate)}-{formatDateLabel(row.nextEndDate)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                );
              })}
            </div>
          </div>

          <aside className="min-h-0 overflow-auto border-l border-brand-gray/70 bg-surface-muted/20 p-3">
            <div className="rounded border border-brand-gray/60 bg-white p-3" data-testid="period-planning-preview-filters">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold">
                <Filter className="h-3.5 w-3.5" />
                Фильтры видимости
              </div>
              <div className="space-y-2">
                <label className="block text-[10px] text-brand-black/60">
                  Добавить курс/группу
                  <div className="mt-1 flex gap-1">
                    <select
                      value={selectedGroupId}
                      onChange={(event) => setSelectedGroupId(event.target.value)}
                      className="h-8 min-w-0 flex-1 rounded border border-brand-gray bg-white px-2 text-xs"
                    >
                      <option value="">Выберите</option>
                      {model.groupOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (!selectedGroupId) return;
                        setManualGroupIds((ids) => (ids.includes(selectedGroupId) ? ids : [...ids, selectedGroupId]));
                        setSelectedGroupId("");
                      }}
                      className="rounded border border-brand-gray px-2 text-xs hover:bg-surface-muted"
                    >
                      +
                    </button>
                  </div>
                </label>
                <label className="block text-[10px] text-brand-black/60">
                  Добавить сотрудника
                  <div className="mt-1 flex gap-1">
                    <select
                      value={selectedResourceId}
                      onChange={(event) => setSelectedResourceId(event.target.value)}
                      className="h-8 min-w-0 flex-1 rounded border border-brand-gray bg-white px-2 text-xs"
                    >
                      <option value="">Выберите</option>
                      {model.resourceOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (!selectedResourceId) return;
                        setManualResourceIds((ids) =>
                          ids.includes(selectedResourceId) ? ids : [...ids, selectedResourceId]
                        );
                        setSelectedResourceId("");
                      }}
                      className="rounded border border-brand-gray px-2 text-xs hover:bg-surface-muted"
                    >
                      +
                    </button>
                  </div>
                </label>
              </div>
              {(manualGroupIds.length > 0 || manualResourceIds.length > 0) && (
                <div className="mt-2 flex flex-wrap gap-1 text-[10px]">
                  {[...manualGroupIds, ...manualResourceIds].map((id) => (
                    <span key={id} className="rounded border border-brand-gray bg-surface-muted px-2 py-0.5">
                      {model.groupOptions.find((option) => option.id === id)?.label ??
                        model.resourceOptions.find((option) => option.id === id)?.label ??
                        id}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-3 rounded border border-brand-gray/60 bg-white p-3">
              <div className="text-xs font-semibold">Загрузка сотрудников</div>
              <div className="mt-0.5 text-[10px] text-brand-black/55">
                Плановые часы только в выбранном периоде: {formatDateLabel(model.rangeStartDate)} —{" "}
                {formatDateLabel(model.rangeEndDate)}.
              </div>
              <div className="mt-2 space-y-1.5">
                {model.resourceLoadRows.length > 0 ? (
                  model.resourceLoadRows.map((row) => (
                    <div key={row.resourceName} className="rounded border border-brand-gray/50 px-2 py-1.5 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{row.resourceName}</span>
                        <span className={row.isAutoVisible ? "text-brand-black/70" : "text-brand-black/40"}>
                          {formatHours(row.workHours)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-brand-black/50">
                        {row.taskCount} задач в выбранном периоде{row.isAutoVisible ? "" : " · вне автофильтра"}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-[11px] text-brand-black/55">
                    В выбранном периоде нет плановых часов по видимым задачам.
                  </div>
                )}
              </div>
            </div>

            <div className="mt-3 rounded border border-sky-200 bg-sky-50/60 p-3">
              <div className="text-xs font-semibold">Почему новый дедлайн именно такой</div>
              <div className="mt-1 text-[10px] leading-snug text-brand-black/60">
                Это не задачи недели, а хвост критического пути: если выбранный период сдвинул план, эти работы
                оказываются последними и объясняют новый срок. По ним можно решить, принять дедлайн, усилить
                исполнителя, снять зависимость или пересобрать ограничения.
              </div>
              <div className="mt-2 space-y-1.5">
                {model.deadlineDrivers.length > 0 ? (
                  model.deadlineDrivers.map((driver) => (
                    <div key={driver.taskId} className="rounded border border-sky-200 bg-white px-2 py-1.5 text-[11px]">
                      <div className="font-medium">{driver.taskName}</div>
                      <div className="mt-0.5 text-brand-black/60">
                        {formatDateLabel(driver.previousEndDate)} → {formatDateLabel(driver.nextEndDate)}
                        {driver.delayedCalendarDays > 0 && (
                          <span className="ml-1 text-red-700">{formatDeadlineDelta(driver.delayedCalendarDays)}</span>
                        )}
                        {driver.savedCalendarDays > 0 && (
                          <span className="ml-1 text-green-700">-{driver.savedCalendarDays} дн.</span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[10px] text-brand-black/55">{driver.reason}</div>
                      {driver.explanation && (
                        <div className="mt-0.5 text-[10px] text-brand-black/50">{driver.explanation}</div>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="text-[11px] text-brand-black/55">Нет отдельной задачи-драйвера дедлайна.</div>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
