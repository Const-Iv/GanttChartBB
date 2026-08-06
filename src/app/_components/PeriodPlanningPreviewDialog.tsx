"use client";

import { AlertTriangle, Check, Eye, Filter, Loader2, X } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";

import type { PeriodPlanApprovalPreview } from "@/lib/api";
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
  approvalPreview: PeriodPlanApprovalPreview | null;
  request: PeriodPlanningRequest;
  previewIsStale?: boolean;
  isApproving?: boolean;
  onClose: () => void;
  onApprove: (name: string, reason: string) => Promise<string | null>;
};

type ApprovalStatus = "ready" | "warning" | "blocked";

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
  approvalPreview,
  request,
  previewIsStale = false,
  isApproving = false,
  onClose,
  onApprove,
}: PeriodPlanningPreviewDialogProps) {
  const [manualGroupIds, setManualGroupIds] = useState<string[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [activeTab, setActiveTab] = useState<"summary" | "changes" | "gantt">("summary");
  const [versionName, setVersionName] = useState(() => `План: ${request.range.label}`);
  const [approvalReason, setApprovalReason] = useState("");
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const versionNameRef = useRef<HTMLInputElement>(null);
  const approvalReasonRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isApproving) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isApproving, onClose, open]);

  const model = useMemo(
    () => buildPeriodPlanningVisualPreview({ snapshot, preview, request }),
    [snapshot, preview, request]
  );

  const visibleRows = useMemo(
    () =>
      model.rows.filter(
        (row) =>
          row.isAutoVisible ||
          manualGroupIds.includes(row.groupId)
      ),
    [manualGroupIds, model.rows]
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
  const approvalStatus = resolvePeriodPlanningApprovalStatus({ preview, approvalPreview, previewIsStale });
  const comparison = approvalPreview?.comparison ?? null;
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
    if (!versionName.trim()) {
      setApprovalError("Введите название версии плана.");
      window.requestAnimationFrame(() => versionNameRef.current?.focus());
      return;
    }
    if (!approvalReason.trim()) {
      setApprovalError("Укажите, почему эта версия утверждается.");
      window.requestAnimationFrame(() => approvalReasonRef.current?.focus());
      return;
    }
    const error = await onApprove(versionName, approvalReason);
    if (error) setApprovalError(error);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-brand-black/30 p-2 text-brand-black sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isApproving) onClose();
      }}
      data-testid="period-planning-preview-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="period-planning-preview-title"
    >
      <div className="mx-auto flex h-[calc(100vh-1rem)] max-w-[1280px] flex-col overflow-hidden rounded-lg border border-brand-gray bg-white shadow-2xl sm:h-[calc(100vh-2rem)]">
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
            className="inline-flex items-center gap-1 rounded border border-brand-gray px-3 py-1.5 text-xs hover:bg-surface-muted"
            aria-label="Закрыть проверку плана"
          >
            <X className="h-3.5 w-3.5" />
            Закрыть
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

        <div className="flex gap-1 border-b border-brand-gray/70 bg-surface-muted/30 px-4 py-2" role="tablist">
          {[
            { id: "summary", label: "Итог решения" },
            { id: "changes", label: "Что изменится" },
            { id: "gantt", label: "Gantt деталей" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={
                activeTab === tab.id
                  ? "rounded bg-brand-black px-3 py-1.5 text-[11px] font-medium text-white"
                  : "rounded border border-brand-gray bg-white px-3 py-1.5 text-[11px] text-brand-black hover:bg-surface-muted"
              }
              data-testid={"period-planning-preview-tab-" + tab.id}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {activeTab === "summary" && (
            <div className="space-y-4 p-4" data-testid="period-planning-preview-summary">
              <div className="rounded border border-brand-gray/60 bg-surface-muted/25 px-3 py-2 text-[11px]">
                <span className="font-semibold">Основа сравнения: </span>
                {approvalPreview?.baseline.source === "correct_version"
                  ? "корректная утверждённая версия «" + approvalPreview.baseline.versionName + "»"
                  : "текущее состояние Gantt — первичный план периода"}
                <span className="ml-2 text-brand-black/50">
                  Формула: {approvalPreview?.formulaVersion || "ожидает расчёта"}
                </span>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                <article className="rounded border border-brand-gray/70 bg-white p-3">
                  <div className="text-[10px] font-medium uppercase text-brand-black/50">Задачи</div>
                  <div className="mt-1 text-xl font-semibold">
                    {comparison ? comparison.baselineTaskCount + " → " + comparison.candidateTaskCount : "—"}
                  </div>
                  <div className="mt-1 text-[11px] text-brand-black/60">
                    {comparison
                      ? "Завершить в периоде · последствий по проекту " + comparison.changedTaskCount
                      : "Сравнение недоступно"}
                  </div>
                </article>
                <article className="rounded border border-brand-gray/70 bg-white p-3">
                  <div className="text-[10px] font-medium uppercase text-brand-black/50">Дедлайн проекта</div>
                  <div className="mt-1 text-base font-semibold">
                    {comparison
                      ? formatDateLabel(comparison.baselineDeadline) + " → " + formatDateLabel(comparison.candidateDeadline)
                      : formatDateLabel(preview.oldDeadline) + " → " + formatDateLabel(preview.newDeadline)}
                  </div>
                  <div className={comparison && (comparison.deadlineDeltaDays || 0) > 0 ? "mt-1 text-[11px] text-red-700" : "mt-1 text-[11px] text-green-700"}>
                    {comparison && comparison.deadlineDeltaDays !== null
                      ? formatDeadlineDelta(comparison.deadlineDeltaDays)
                      : getDeadlineDeltaLabel(preview)}
                  </div>
                </article>
                <article className="rounded border border-brand-gray/70 bg-white p-3">
                  <div className="text-[10px] font-medium uppercase text-brand-black/50">Бюджет периода</div>
                  <div className="mt-1 text-base font-semibold">
                    {comparison
                      ? formatMoney(comparison.baselinePlannedCost) + " → " + formatMoney(comparison.candidatePlannedCost)
                      : "—"}
                  </div>
                  <div className={comparison && comparison.plannedCostDelta > 0 ? "mt-1 text-[11px] text-red-700" : "mt-1 text-[11px] text-green-700"}>
                    {comparison
                      ? "Δ " + (comparison.plannedCostDelta > 0 ? "+" : "") + formatMoney(comparison.plannedCostDelta)
                      : budgetDeficit > 0
                        ? "Дефицит " + formatMoney(budgetDeficit)
                        : "Дефицита нет"}
                  </div>
                </article>
                <article className="rounded border border-brand-gray/70 bg-white p-3">
                  <div className="text-[10px] font-medium uppercase text-brand-black/50">Команда</div>
                  <div className="mt-1 text-xl font-semibold">
                    {comparison ? comparison.affectedResourceCount : model.resourceLoadRows.length}
                  </div>
                  <div className="mt-1 text-[11px] text-brand-black/60">
                    затронуто сотрудников · отсутствий добавлено {request.availabilityDrafts.length}
                  </div>
                </article>
              </div>

              <div className="grid gap-3 lg:grid-cols-2">
                <section className="rounded border border-brand-gray/70 bg-white p-3">
                  <div className="text-xs font-semibold">Что требует внимания</div>
                  <div className="mt-2 space-y-2 text-[11px]">
                    {preview.applyBlockedReason && (
                      <div className="rounded border border-red-200 bg-red-50 px-2 py-2 text-red-800">
                        <span className="font-semibold">Исправить: </span>{preview.applyBlockedReason}
                      </div>
                    )}
                    {preview.warnings.map((warning, index) => (
                      <div key={warning + index} className="rounded border border-amber-200 bg-amber-50 px-2 py-2 text-amber-900">
                        <span className="font-semibold">Проверить: </span>{warning}
                      </div>
                    ))}
                    {!preview.applyBlockedReason && preview.warnings.length === 0 && (
                      <div className="rounded border border-green-200 bg-green-50 px-2 py-2 text-green-800">
                        Критичных замечаний нет.
                      </div>
                    )}
                  </div>
                </section>
                <section className="rounded border border-brand-gray/70 bg-white p-3">
                  <div className="text-xs font-semibold">Почему изменился срок</div>
                  <div className="mt-1 text-[11px] text-brand-black/60">
                    Сначала проверьте задачи, которые теперь заканчиваются последними.
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {model.deadlineDrivers.slice(0, 3).map((driver) => (
                      <div key={driver.taskId} className="rounded border border-brand-gray/60 px-2 py-1.5 text-[11px]">
                        <div className="font-medium">{driver.taskName}</div>
                        <div className="text-brand-black/55">
                          {formatDateLabel(driver.previousEndDate)} → {formatDateLabel(driver.nextEndDate)} · {driver.reason}
                        </div>
                      </div>
                    ))}
                    {model.deadlineDrivers.length === 0 && (
                      <div className="text-[11px] text-brand-black/50">Отдельного драйвера дедлайна нет.</div>
                    )}
                  </div>
                </section>
              </div>

              {comparison && (
                <div className="rounded border border-brand-gray/60 bg-surface-muted/20 px-3 py-2 text-[11px] text-brand-black/60">
                  Без изменений: {comparison.unchangedTaskCount} задач. В утверждённую версию попадёт полный план, а не только список изменений.
                </div>
              )}
            </div>
          )}

          {activeTab === "changes" && (
            <div className="p-4" data-testid="period-planning-preview-changes">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold">Изменения относительно утверждённой основы</div>
                  <div className="mt-0.5 text-[10px] text-brand-black/55">
                    Показаны все последствия по проекту, включая затронутые задачи за пределами выбранного периода.
                  </div>
                </div>
                <div className="text-[11px] text-brand-black/55">
                  {comparison ? "Всего изменений: " + comparison.changedTaskCount : "Сравнение недоступно"}
                </div>
              </div>
              <div className="overflow-x-auto rounded border border-brand-gray/60">
                <table className="w-full min-w-[760px] text-xs">
                  <thead>
                    <tr className="border-b border-brand-gray/60 bg-surface-muted/50 text-brand-black/60">
                      <th className="px-3 py-2 text-left">Тип</th>
                      <th className="px-3 py-2 text-left">Задача</th>
                      <th className="px-3 py-2 text-left">Было</th>
                      <th className="px-3 py-2 text-left">Станет</th>
                      <th className="px-3 py-2 text-right">Сдвиг</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison?.taskDeltas.map((delta) => (
                      <tr key={delta.taskId} className="border-b border-brand-gray/50">
                        <td className="px-3 py-2 font-medium">
                          {delta.changeType === "added"
                            ? "Добавлена"
                            : delta.changeType === "removed"
                              ? "Убрана"
                              : delta.changeType === "rescheduled"
                                ? "Перенесена"
                                : "Изменена нагрузка"}
                        </td>
                        <td className="px-3 py-2">{delta.taskName}</td>
                        <td className="px-3 py-2 text-brand-black/60">
                          {formatDateLabel(delta.baselineStartDate)} — {formatDateLabel(delta.baselineEndDate)}
                        </td>
                        <td className="px-3 py-2 text-brand-black/60">
                          {formatDateLabel(delta.candidateStartDate)} — {formatDateLabel(delta.candidateEndDate)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {delta.endDeltaDays === null ? "—" : formatDeadlineDelta(delta.endDeltaDays)}
                        </td>
                      </tr>
                    ))}
                    {(!comparison || comparison.taskDeltas.length === 0) && (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-brand-black/45">
                          Изменений относительно основы нет.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === "gantt" && (
            <div className="min-h-0" data-testid="period-planning-preview-gantt">
              <div className="flex flex-wrap items-end gap-2 border-b border-brand-gray/60 bg-surface-muted/20 p-3">
                <div className="mr-auto flex items-center gap-2 text-xs font-semibold">
                  <Eye className="h-4 w-4" />
                  Только изменённые задачи и группы
                </div>
                <label className="text-[10px] text-brand-black/60">
                  Добавить группу
                  <select
                    value={selectedGroupId}
                    onChange={(event) => setSelectedGroupId(event.target.value)}
                    className="ml-1 h-8 rounded border border-brand-gray bg-white px-2 text-xs"
                  >
                    <option value="">Выберите</option>
                    {model.groupOptions.map((option) => (
                      <option key={option.id} value={option.id}>{option.label}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (!selectedGroupId) return;
                    setManualGroupIds((ids) => ids.includes(selectedGroupId) ? ids : [...ids, selectedGroupId]);
                    setSelectedGroupId("");
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded border border-brand-gray px-2 text-[11px]"
                >
                  <Filter className="h-3 w-3" /> Добавить
                </button>
              </div>
              <div
                className="max-h-[52vh] overflow-auto bg-white"
                data-gantt-scroll-container="true"
                data-testid="period-planning-gantt-readonly-viewport"
              >
                <div className="min-w-[980px]">
                  <div className="grid border-b border-brand-gray bg-surface-muted/30 text-[10px] text-brand-black/55" style={previewGridStyle}>
                    <div className="sticky left-0 z-10 border-r border-brand-gray bg-surface-muted/30 px-4 py-2 font-semibold">
                      Иерархия проекта
                    </div>
                    <div className="relative h-9 px-3 py-2">
                      {dateTicks.map((date) => (
                        <div
                          key={toDateKey(date)}
                          className="absolute top-2 -translate-x-1/2 whitespace-nowrap"
                          style={{ left: daysBetween(timeline.min, date) * PREVIEW_DAY_WIDTH + "px" }}
                        >
                          {formatDateLabel(toDateKey(date))}
                        </div>
                      ))}
                    </div>
                  </div>
                  {rowsByGroup.map((group) => {
                    const groupTintColor = mixHexWithWhite(group.rows[0]?.groupColor);
                    return (
                      <div key={group.key}>
                        <div className="grid border-y border-brand-gray text-[11px] font-semibold" style={previewGridStyle}>
                          <div className="sticky left-0 z-10 border-r border-brand-gray px-4 py-1.5" style={{ backgroundColor: groupTintColor }}>
                            {group.label}
                          </div>
                          <div style={{ backgroundColor: groupTintColor }} />
                        </div>
                        {group.rows.map((row) => (
                          <div key={row.taskId} className="grid min-h-[58px] border-b border-brand-gray text-xs" style={previewGridStyle}>
                            <div className="sticky left-0 z-10 border-r border-brand-gray bg-white px-4 py-2">
                              <div className="font-medium">{row.taskName}</div>
                              <div className="text-[10px] text-brand-black/50">{row.resourceName} · {formatHours(row.workHours)}</div>
                            </div>
                            <div className="relative px-3 py-2">
                              <div className="relative h-10">
                                <div
                                  className="absolute top-1 h-2 rounded border border-brand-black/30 bg-white"
                                  data-gantt-bar="old-plan"
                                  style={getBarStyle({ start: row.previousStartDate, end: row.previousEndDate, min: timeline.min })}
                                />
                                <div
                                  className="absolute top-5 h-3 rounded bg-brand-yellow shadow-sm"
                                  data-gantt-bar="preview"
                                  style={getBarStyle({ start: row.nextStartDate, end: row.nextEndDate, min: timeline.min })}
                                />
                              </div>
                              <div className="text-[10px] text-brand-black/50">
                                {formatDateLabel(row.previousStartDate)}-{formatDateLabel(row.previousEndDate)} → {formatDateLabel(row.nextStartDate)}-{formatDateLabel(row.nextEndDate)}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                  {rowsByGroup.length === 0 && (
                    <div className="px-4 py-8 text-center text-xs text-brand-black/45">Изменённых строк нет.</div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-brand-gray/70 bg-white p-3">
          <div className="grid gap-2 lg:grid-cols-[minmax(200px,0.8fr)_minmax(280px,1.4fr)_auto] lg:items-end">
            <label className="text-[10px] text-brand-black/60">
              Название версии
              <input
                ref={versionNameRef}
                value={versionName}
                onChange={(event) => {
                  setVersionName(event.target.value);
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
                value={approvalReason}
                onChange={(event) => {
                  setApprovalReason(event.target.value);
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
