"use client";

import { AlertTriangle, ArrowRight, Check, GitCompareArrows } from "lucide-react";
import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";

import type { PeriodPlanApprovalPreview } from "@/lib/api";
import {
  buildPeriodPlanningDecisionCockpit,
  resolvePeriodPlanningVisibleRowLimit,
  type PeriodPlanningDecisionGroupId,
  type PeriodPlanningDecisionRow,
  type PeriodPlanningGanttComparison,
} from "@/lib/period-planning/decisionCockpit";
import type { PeriodPlanningPreview, PeriodPlanningRequest } from "@/lib/period-planning/types";
import type { ProjectSnapshot } from "@/lib/types";

type PeriodPlanningDecisionCockpitProps = {
  snapshot: ProjectSnapshot;
  preview: PeriodPlanningPreview;
  approvalPreview: PeriodPlanApprovalPreview | null;
  request: PeriodPlanningRequest;
  previewIsStale?: boolean;
  onOpenGanttComparison?: (comparison: PeriodPlanningGanttComparison) => void;
  uiState: PeriodPlanningDecisionUiState;
  onUiStateChange: (patch: Partial<PeriodPlanningDecisionUiState>) => void;
};

export type PeriodPlanningDecisionUiState = {
  selectedGroupId: PeriodPlanningDecisionGroupId | null;
  selectedTaskId: string | null;
  visibleRowLimits: Record<PeriodPlanningDecisionGroupId, number>;
  registryScrollTop: number;
  detailScrollTop: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const REGISTRY_PAGE_SIZE = 20;

const parseDateKey = (value: string | null | undefined): Date | null => {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
};

const formatDateLabel = (value: string | null | undefined): string => {
  const date = parseDateKey(value);
  return date ? date.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "—";
};

const formatMoney = (value: number): string =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);

const formatDelta = (value: number | null, suffix = ""): string => {
  if (value === null) return "Δ —";
  return `Δ ${value > 0 ? "+" : ""}${value}${suffix}`;
};

const formatSignedMoney = (value: number | null): string => {
  if (value === null) return "Δ —";
  if (value === 0) return "$0";
  return `${value > 0 ? "+" : "−"}${formatMoney(Math.abs(value))}`;
};

const getChangeTypeLabel = (changeType: PeriodPlanningDecisionRow["changeType"]): string => {
  if (changeType === "added") return "Добавлена";
  if (changeType === "removed") return "Убрана";
  if (changeType === "rescheduled") return "Перенесена";
  if (changeType === "workload") return "Нагрузка";
  return "Пересчитана";
};

const getMiniGanttPosition = ({
  start,
  end,
  row,
  request,
}: {
  start: string | null;
  end: string | null;
  row: PeriodPlanningDecisionRow;
  request: PeriodPlanningRequest;
}): React.CSSProperties => {
  const dates = [
    request.range.startDate,
    request.range.endDate,
    row.baselineStartDate,
    row.baselineEndDate,
    row.candidateStartDate,
    row.candidateEndDate,
  ].map(parseDateKey).filter((date): date is Date => Boolean(date));
  const startDate = parseDateKey(start);
  const endDate = parseDateKey(end);
  if (!startDate || !endDate || dates.length === 0) return { display: "none" };
  const min = Math.min(...dates.map((date) => date.getTime()));
  const max = Math.max(...dates.map((date) => date.getTime()));
  const span = Math.max(DAY_MS, max - min + DAY_MS);
  const left = ((startDate.getTime() - min) / span) * 100;
  const width = ((Math.max(startDate.getTime(), endDate.getTime()) - startDate.getTime() + DAY_MS) / span) * 100;
  return { left: `${Math.max(0, left)}%`, width: `${Math.max(2, Math.min(100 - left, width))}%` };
};

const Metric = ({ label, values, delta, tone = "neutral" }: {
  label: string;
  values: string;
  delta: string;
  tone?: "neutral" | "good" | "risk";
}) => (
  <article className="min-w-0 border-l-2 border-brand-yellow bg-white px-3 py-2">
    <div className="text-[10px] font-semibold uppercase tracking-wide text-brand-black/50">{label}</div>
    <div className="mt-1 truncate text-sm font-semibold" title={values}>{values}</div>
    <div className={`mt-0.5 text-[11px] ${tone === "risk" ? "text-red-700" : tone === "good" ? "text-green-700" : "text-brand-black/55"}`}>
      {delta}
    </div>
  </article>
);

export default function PeriodPlanningDecisionCockpit({
  snapshot,
  preview,
  approvalPreview,
  request,
  previewIsStale = false,
  onOpenGanttComparison,
  uiState,
  onUiStateChange,
}: PeriodPlanningDecisionCockpitProps) {
  const model = useMemo(
    () => buildPeriodPlanningDecisionCockpit({ snapshot, preview, approvalPreview, request }),
    [approvalPreview, preview, request, snapshot]
  );
  const initialGroupId = model.groups.find((group) => group.rows.some((row) => row.taskId === model.selectedTaskId))?.id
    ?? model.groups.find((group) => group.rows.length > 0)?.id
    ?? "inside_period";
  const selectedGroupId = model.groups.some((group) => group.id === uiState.selectedGroupId)
    ? uiState.selectedGroupId!
    : initialGroupId;

  const selectedGroup = model.groups.find((group) => group.id === selectedGroupId) ?? model.groups[0];
  const visibleRowLimit = resolvePeriodPlanningVisibleRowLimit({
    rows: selectedGroup?.rows ?? [],
    selectedTaskId: uiState.selectedTaskId,
    storedLimit: uiState.visibleRowLimits[selectedGroupId] || REGISTRY_PAGE_SIZE,
    pageSize: REGISTRY_PAGE_SIZE,
  });
  const visibleRows = selectedGroup?.rows.slice(0, visibleRowLimit) ?? [];
  const selectedTaskId = uiState.selectedTaskId && selectedGroup?.rows.some((row) => row.taskId === uiState.selectedTaskId)
    ? uiState.selectedTaskId
    : selectedGroup?.rows[0]?.taskId ?? model.selectedTaskId;
  const selectedRow = selectedTaskId
    ? selectedGroup?.rows.find((row) => row.taskId === selectedTaskId) ?? null
    : null;
  const registryScrollRef = useRef<HTMLDivElement>(null);
  const detailScrollRef = useRef<HTMLElement>(null);
  const comparison = approvalPreview?.comparison ?? null;
  const blockers = model.notices.filter((notice) => notice.severity === "blocker");
  const risks = model.notices.filter((notice) => notice.severity === "risk");
  const changedRowsCount = model.groups.reduce((sum, group) => sum + group.rows.length, 0);

  useEffect(() => {
    const patch: Partial<PeriodPlanningDecisionUiState> = {};
    if (uiState.selectedGroupId !== selectedGroupId) patch.selectedGroupId = selectedGroupId;
    if (uiState.selectedTaskId !== selectedTaskId) patch.selectedTaskId = selectedTaskId;
    if (Object.keys(patch).length > 0) onUiStateChange(patch);
  }, [onUiStateChange, selectedGroupId, selectedTaskId, uiState.selectedGroupId, uiState.selectedTaskId]);

  useLayoutEffect(() => {
    if (registryScrollRef.current) registryScrollRef.current.scrollTop = uiState.registryScrollTop;
  }, [selectedGroupId, uiState.registryScrollTop, visibleRowLimit]);

  useLayoutEffect(() => {
    if (detailScrollRef.current) detailScrollRef.current.scrollTop = uiState.detailScrollTop;
  }, [selectedTaskId, uiState.detailScrollTop]);

  return (
    <div
      className="space-y-3 p-3 sm:p-4 xl:flex xl:h-full xl:flex-col xl:space-y-0 xl:gap-3"
      data-testid="period-planning-decision-cockpit"
    >
      <div className={`border px-3 py-2 text-[11px] ${model.comparisonAvailable ? "border-brand-gray/60 bg-surface-muted/25" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
        {model.comparisonAvailable ? (
          <>
            <span className="font-semibold">Основа: </span>
            {model.ganttComparison?.baselineLabel}
            <ArrowRight className="mx-1 inline h-3 w-3" aria-hidden="true" />
            {model.ganttComparison?.candidateLabel}
            <span className="ml-2 text-brand-black/50">Формула: {model.ganttComparison?.formulaVersion}</span>
          </>
        ) : (
          <><span className="font-semibold">Сравнение с baseline недоступно.</span> Это не означает, что изменений нет. Сохраните проект и перестройте Preview.</>
        )}
      </div>

      <section aria-label="Сводка baseline и нового плана" data-testid="period-planning-preview-summary">
        <div className="mb-1 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] gap-2 px-3 text-[10px] font-semibold uppercase tracking-wide text-brand-black/45 sm:grid-cols-[1fr_auto_1fr_auto]">
          <span>Утверждённый baseline</span><span aria-hidden="true">→</span><span>Новый план</span><span>Отклонение</span>
        </div>
        <div className="grid border border-brand-gray/70 bg-surface-muted/20 sm:grid-cols-2 xl:grid-cols-4 xl:divide-x xl:divide-brand-gray/60">
          <Metric
            label="Задачи"
            values={comparison ? `${comparison.baselineTaskCount} → ${comparison.candidateTaskCount}` : "— → —"}
            delta={comparison ? `${formatDelta(comparison.candidateTaskCount - comparison.baselineTaskCount)} · изменится ${comparison.changedTaskCount}` : "Сравнение недоступно"}
          />
          <Metric
            label="Срок проекта"
            values={comparison ? `${formatDateLabel(comparison.baselineDeadline)} → ${formatDateLabel(comparison.candidateDeadline)}` : `${formatDateLabel(preview.oldDeadline)} → ${formatDateLabel(preview.newDeadline)}`}
            delta={comparison ? formatDelta(comparison.deadlineDeltaDays, " дн.") : "Baseline недоступен"}
            tone={(comparison?.deadlineDeltaDays ?? 0) > 0 ? "risk" : "good"}
          />
          <Metric
            label="Бюджет"
            values={comparison ? `${formatMoney(comparison.baselinePlannedCost)} → ${formatMoney(comparison.candidatePlannedCost)}` : "— → —"}
            delta={comparison ? `Δ ${comparison.plannedCostDelta > 0 ? "+" : comparison.plannedCostDelta < 0 ? "−" : ""}${formatMoney(Math.abs(comparison.plannedCostDelta))}` : "Сравнение недоступно"}
            tone={(comparison?.plannedCostDelta ?? 0) > 0 ? "risk" : "good"}
          />
          <Metric
            label="Команда"
            values={comparison ? `${comparison.baselineResourceCount} → ${comparison.candidateResourceCount}` : "— → —"}
            delta={comparison ? `затронуто ${comparison.affectedResourceCount}` : "Сравнение недоступно"}
          />
        </div>
      </section>

      {preview.causalAnalysis && (
        <section
          className="border border-brand-gray/70 bg-white"
          aria-labelledby="period-planning-causal-title"
          data-testid="period-planning-causal-summary"
        >
          <div className="border-l-4 border-brand-yellow px-3 py-2.5">
            <h4 id="period-planning-causal-title" className="text-xs font-semibold text-brand-black">
              Почему изменился весь хвост
            </h4>
            <p className="mt-1 text-[11px] leading-4 text-brand-black/75">
              <span className="font-semibold">Пересчитан весь незавершённый хвост: {preview.calculationLineCount} задач.</span>{" "}
              {preview.causalAnalysis.summary}
            </p>
          </div>
          <details className="border-t border-brand-gray/60" data-testid="period-planning-causal-details">
            <summary className="flex min-h-10 cursor-pointer items-center px-3 py-2 text-[11px] font-semibold text-brand-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-yellow">
              Показать вклад входов и блоки дедлайна
            </summary>
            <div className="border-t border-brand-gray/60 p-3">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-[10px]">
                  <thead>
                    <tr className="border-b border-brand-gray/60 bg-surface-muted/40 text-brand-black/55">
                      <th className="px-2 py-2 text-left font-semibold">Расчёт / вход</th>
                      <th className="px-2 py-2 text-right font-semibold">Срок</th>
                      <th className="px-2 py-2 text-right font-semibold">Бюджет</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-brand-gray/50">
                      <td className="px-2 py-2 font-semibold">Causal baseline</td>
                      <td className="px-2 py-2 text-right tabular-nums">{formatDateLabel(preview.causalAnalysis.baseline.deadline)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{preview.causalAnalysis.baseline.plannedCost === null ? "—" : formatMoney(preview.causalAnalysis.baseline.plannedCost)}</td>
                    </tr>
                    {preview.causalAnalysis.changedInputs.map((input) => {
                      const effect = preview.causalAnalysis?.marginalEffects.find((item) => item.inputId === input.id);
                      return (
                        <tr key={input.id} className="border-b border-brand-gray/50">
                          <td className="px-2 py-2">{input.label}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{formatDelta(effect?.deadlineDeltaDays ?? null, " дн.")}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{formatSignedMoney(effect?.plannedCostDelta ?? null)}</td>
                        </tr>
                      );
                    })}
                    <tr className="border-b border-brand-gray/50 bg-surface-muted/30">
                      <td className="px-2 py-2 font-semibold">Взаимодействие входов</td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums">{formatDelta(preview.causalAnalysis.interactionEffect.deadlineDeltaDays, " дн.")}</td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums">{formatSignedMoney(preview.causalAnalysis.interactionEffect.plannedCostDelta)}</td>
                    </tr>
                    <tr>
                      <td className="px-2 py-2 font-semibold">Proposal · все входы вместе</td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums">{formatDateLabel(preview.causalAnalysis.proposal.deadline)}</td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums">{preview.causalAnalysis.proposal.plannedCost === null ? "—" : formatMoney(preview.causalAnalysis.proposal.plannedCost)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="mt-3 border-t border-brand-gray/60 pt-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-brand-black/50">Дедлайн удерживают</div>
                {preview.deadlineExplanation.deadlineHolderTasks.length > 0 ? (
                  <ol className="mt-1 grid gap-1 text-[10px] text-brand-black/70 sm:grid-cols-2">
                    {preview.deadlineExplanation.deadlineHolderTasks.slice(0, 5).map((task) => (
                      <li key={task.taskId} className="min-w-0 truncate" title={`${task.taskName} · ${task.reason}`}>
                        <span className="font-medium text-brand-black">{task.taskName}</span> · {task.reason}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-1 text-[10px] text-brand-black/55">Отдельные блоки-драйверы не определены.</p>
                )}
              </div>
            </div>
          </details>
        </section>
      )}

      <section className="grid gap-2 lg:grid-cols-2" aria-label="Блокеры и риски" data-testid="period-planning-decision-notices">
        <div className={`border px-3 py-2 ${blockers.length > 0 ? "border-red-300 bg-red-50" : "border-green-200 bg-green-50"}`}>
          <div className={`flex items-center gap-1.5 text-xs font-semibold ${blockers.length > 0 ? "text-red-800" : "text-green-800"}`}>
            {blockers.length > 0 ? <AlertTriangle className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
            Блокеры · {blockers.length}
          </div>
          <div className="mt-1.5 space-y-1 text-[11px] text-brand-black/75">
            {blockers.map((notice) => <p key={notice.id}>{notice.message}</p>)}
            {blockers.length === 0 && <p>Внутренних блокеров расчёта нет.</p>}
          </div>
        </div>
        <div className={`border px-3 py-2 ${risks.length > 0 ? "border-amber-300 bg-amber-50" : "border-brand-gray/60 bg-white"}`}>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-black/80">
            <AlertTriangle className="h-3.5 w-3.5" /> Риски для проверки · {risks.length}
          </div>
          <div className="mt-1.5 space-y-1 text-[11px] text-brand-black/70">
            {risks.map((notice) => <p key={notice.id}>{notice.message}</p>)}
            {risks.length === 0 && <p>Дополнительных предупреждений нет.</p>}
          </div>
        </div>
      </section>

      <section className="grid min-w-0 gap-3 xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]" data-testid="period-planning-change-registry">
        <div className="min-w-0 border border-brand-gray/70 bg-white xl:flex xl:min-h-0 xl:flex-col">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-brand-gray/60 bg-surface-muted/30 px-3 py-2">
            <div>
              <h4 className="text-xs font-semibold">Что конкретно изменится</h4>
              <p className="mt-0.5 text-[10px] text-brand-black/55">{model.comparisonAvailable ? `Каноническое сравнение · ${changedRowsCount} задач` : "Пересчитанные задачи Preview без baseline-сравнения"}</p>
            </div>
            {model.ganttComparison && (
              <button
                type="button"
                onClick={() => onOpenGanttComparison?.(model.ganttComparison!)}
                disabled={previewIsStale || !onOpenGanttComparison || model.ganttComparison.taskDeltas.length === 0}
                title={previewIsStale ? "Preview устарел — перестройте его перед сравнением" : undefined}
                className="inline-flex min-h-10 items-center gap-1.5 border border-brand-black bg-white px-3 text-[11px] font-semibold hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow disabled:cursor-not-allowed disabled:opacity-45"
                data-testid="period-planning-open-gantt-comparison"
              >
                <GitCompareArrows className="h-3.5 w-3.5" /> Открыть сравнение на Gantt
              </button>
            )}
          </div>
          <div className="flex border-b border-brand-gray/60" role="tablist" aria-label="Область последствий">
            {model.groups.map((group) => (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={selectedGroupId === group.id}
                onClick={() => {
                  onUiStateChange({
                    selectedGroupId: group.id,
                    selectedTaskId: group.rows[0]?.taskId ?? null,
                    registryScrollTop: 0,
                    detailScrollTop: 0,
                  });
                }}
                className={`min-h-10 flex-1 px-2 text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-yellow ${selectedGroupId === group.id ? "bg-brand-black text-white" : "bg-white text-brand-black hover:bg-surface-muted"}`}
                data-testid={`period-planning-change-group-${group.id}`}
              >
                {group.label} · {group.rows.length}
              </button>
            ))}
          </div>
          <p className="border-b border-brand-gray/50 px-3 py-1.5 text-[10px] text-brand-black/55">{selectedGroup?.description}</p>
          <div
            ref={registryScrollRef}
            className="max-h-[270px] overflow-y-auto xl:max-h-none xl:min-h-0 xl:flex-1"
            role="tabpanel"
            onScroll={(event) => onUiStateChange({ registryScrollTop: event.currentTarget.scrollTop })}
            data-testid="period-planning-change-registry-scroll"
            data-scroll-top={Math.round(uiState.registryScrollTop)}
          >
            {visibleRows.map((row) => (
              <button
                key={row.taskId}
                type="button"
                onClick={() => onUiStateChange({ selectedTaskId: row.taskId, detailScrollTop: 0 })}
                aria-pressed={selectedTaskId === row.taskId}
                className={`grid min-h-12 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-brand-gray/50 px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-yellow ${selectedTaskId === row.taskId ? "bg-brand-yellow/20" : "hover:bg-surface-muted/60"}`}
                data-testid={`period-planning-change-row-${row.taskId}`}
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                    <span className="truncate">{row.taskName}</span>
                    {row.isDeadlineDriver && <span className="border border-red-300 bg-red-50 px-1 py-0.5 text-[9px] font-semibold text-red-700">Драйвер дедлайна</span>}
                  </span>
                  <span className="mt-0.5 block truncate text-[10px] text-brand-black/55">{row.groupName} · {row.resourceName} · {row.reason}</span>
                </span>
                <span className="text-right text-[10px] text-brand-black/60">
                  <span className="block font-semibold text-brand-black/75">{getChangeTypeLabel(row.changeType)}</span>
                  {formatDelta(row.endDeltaDays, " дн.")}
                </span>
              </button>
            ))}
            {selectedGroup?.rows.length === 0 && <div className="px-3 py-8 text-center text-xs text-brand-black/45">В этой группе нет изменений.</div>}
            {selectedGroup && visibleRows.length < selectedGroup.rows.length && (
              <button
                type="button"
                onClick={() => onUiStateChange({
                  visibleRowLimits: {
                    ...uiState.visibleRowLimits,
                    [selectedGroupId]: visibleRowLimit + REGISTRY_PAGE_SIZE,
                  },
                })}
                className="min-h-10 w-full border-t border-brand-gray/60 bg-surface-muted/30 px-3 text-xs font-semibold hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-yellow"
                data-testid={`period-planning-show-more-${selectedGroupId}`}
              >
                Показать ещё {Math.min(REGISTRY_PAGE_SIZE, selectedGroup.rows.length - visibleRows.length)} · показано {visibleRows.length} из {selectedGroup.rows.length}
              </button>
            )}
          </div>
        </div>

        <aside
          ref={detailScrollRef}
          className="min-w-0 border border-brand-gray/70 bg-white xl:min-h-0 xl:overflow-y-auto"
          aria-live="polite"
          onScroll={(event) => onUiStateChange({ detailScrollTop: event.currentTarget.scrollTop })}
          data-testid="period-planning-selected-task-detail"
        >
          {selectedRow ? (
            <>
              <div className="border-b border-brand-gray/60 bg-surface-muted/30 px-3 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-brand-black/45">Выбранная задача</div>
                <h4 className="mt-0.5 text-sm font-semibold">{selectedRow.taskName}</h4>
                <p className="mt-0.5 text-[10px] text-brand-black/55">{selectedRow.groupName} · {selectedRow.resourceName}</p>
              </div>
              <div className="space-y-3 p-3">
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[11px]">
                  <dt className="text-brand-black/50">Изменение</dt><dd className="font-medium">{getChangeTypeLabel(selectedRow.changeType)} · {formatDelta(selectedRow.endDeltaDays, " дн.")}</dd>
                  <dt className="text-brand-black/50">Причина</dt><dd>{selectedRow.reason}</dd>
                  <dt className="text-brand-black/50">Было</dt><dd>{formatDateLabel(selectedRow.baselineStartDate)} — {formatDateLabel(selectedRow.baselineEndDate)}</dd>
                  <dt className="text-brand-black/50">Станет</dt><dd>{formatDateLabel(selectedRow.candidateStartDate)} — {formatDateLabel(selectedRow.candidateEndDate)}</dd>
                </dl>
                <div>
                  <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-brand-black/60" aria-label="Легенда мини-Gantt">
                    <span className="inline-flex items-center gap-1"><span className="h-2 w-5 border border-brand-black/50 bg-white" /> Baseline</span>
                    <span className="inline-flex items-center gap-1"><span className="h-2 w-5 bg-brand-yellow" /> Новый план</span>
                  </div>
                  <div className="space-y-2 border border-brand-gray/60 bg-surface-muted/20 p-2" data-testid="period-planning-mini-gantt">
                    <div className="grid grid-cols-[58px_minmax(0,1fr)] items-center gap-2 text-[10px]">
                      <span className="text-brand-black/55">Baseline</span>
                      <div className="relative h-5 overflow-hidden bg-white">
                        <span className="absolute top-1/2 h-2 -translate-y-1/2 border border-brand-black/50 bg-white" style={getMiniGanttPosition({ start: selectedRow.baselineStartDate, end: selectedRow.baselineEndDate, row: selectedRow, request })} data-gantt-bar="baseline" />
                      </div>
                    </div>
                    <div className="grid grid-cols-[58px_minmax(0,1fr)] items-center gap-2 text-[10px]">
                      <span className="text-brand-black/55">Новый</span>
                      <div className="relative h-5 overflow-hidden bg-white">
                        <span className="absolute top-1/2 h-2 -translate-y-1/2 bg-brand-yellow" style={getMiniGanttPosition({ start: selectedRow.candidateStartDate, end: selectedRow.candidateEndDate, row: selectedRow, request })} data-gantt-bar="candidate" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="px-3 py-10 text-center text-xs text-brand-black/45">Выберите задачу, чтобы увидеть детали.</div>
          )}
        </aside>
      </section>

      {comparison && comparison.taskDeltas.length === 0 && (
        <div className="border border-green-200 bg-green-50 px-3 py-2 text-[11px] text-green-800">
          Каноническое сравнение выполнено: изменений задач относительно baseline нет.
        </div>
      )}
    </div>
  );
}
