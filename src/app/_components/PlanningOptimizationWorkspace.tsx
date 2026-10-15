"use client";

import { getPeriodSearchProgress } from "@/lib/planning-optimization/periodSearchProgress";

import PeriodCandidateDetails from "./PeriodCandidateDetails";
import type { ProjectSnapshot } from "@/lib/types";
import { createCandidateNarrativeReader } from "@/lib/period-planning/candidateNarrative";

import { AlertTriangle, ArrowLeft, Check, ChevronDown, Loader2, Pause, Play, Save } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";

import {
  buildPlanningOptimizationCardSet,
  getPlanningOptimizationStatusCopy,
  isPlanningOptimizationReceiptStale,
  type PlanningOptimizationCard,
  type PlanningOptimizationCardRole,
  type PlanningOptimizationCardStatus,
} from "@/lib/planning-optimization/cardPresentation";
import {
  formatProjectLongDate,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";

import type {
  PlanningOptimizationMode,
  PlanningOptimizationReceipt,
  PlanningContribution,
  PlanningRiskFactor,
  PlanningStopDiagnostic,
} from "@/lib/planning-optimization/types";

export type { PlanningOptimizationCard } from "@/lib/planning-optimization/cardPresentation";

export type PlanningOptimizationIssueRow = {
  id: string;
  label: string;
  scope: string;
  reason: string;
  diagnosticCode: string | null;
  blocked: boolean;
};

export type PlanningOptimizationLimitNotice = {
  candidateLabel: string;
  repair: {
    checksUsed: number;
    checksLimit: number;
    evidence: string | null;
  } | null;
  compaction: {
    passesUsed: number;
    passesLimit: number;
  } | null;
};

type PlanningOptimizationWorkspaceProps = {
  title: string;
  sourceLabel: string;
  dataIssueContent?: React.ReactNode;
  mode: PlanningOptimizationMode;
  cards: PlanningOptimizationCard[];
  selectedCardId: string;
  issues: PlanningOptimizationIssueRow[];
  diagnostics: PlanningStopDiagnostic[];
  receipt: PlanningOptimizationReceipt | null;
  loading: boolean;
  active?: boolean;
  stale?: boolean;
  contextSummary?: string | null;
  error?: string | null;
  dataNotices?: string[];
  completedBlocks?: number;
  totalBlocks?: number;
  automaticWipMax?: number;
  continuationMode?: "manual" | "automatic";
  limitNotice?: PlanningOptimizationLimitNotice | null;
  autoContinue: boolean;
  draftSaved?: boolean;
  externalApplyBlockedReason?: string | null;
  periodPlanning?: boolean;
  periodSourceSnapshot?: ProjectSnapshot;
  noRemainingWork?: boolean;
  secondaryAction?: {
    label: string;
    detail?: string;
    disabled?: boolean;
    testId?: string;
    onClick: () => void;
  } | null;
  onClose: () => void;
  onModeChange: (mode: PlanningOptimizationMode) => void;
  onSelectCard: (id: string) => void;
  onStart: () => void;
  onContinue: () => void;
  onAutoContinueChange: (enabled: boolean) => void;
  onStop: () => void;
  onSaveDraft: () => void;
  onOpenDiagnosticControl?: (diagnostic: PlanningStopDiagnostic) => void;
  onApply: () => void;
};

const getDiagnosticRowLabel = (diagnostic: PlanningStopDiagnostic): string => {
  if (diagnostic.code === "budget_deficit" || diagnostic.code === "deadline_unreachable_in_checked_space") {
    return "Ограничения периода";
  }
  if (diagnostic.code === "resource_capacity_shortage" || diagnostic.code === "required_role_unavailable" || diagnostic.code === "calendar_no_working_intervals") {
    return "Команда и доступность";
  }
  if (diagnostic.code === "wip_too_low" || diagnostic.code === "wip_contention") return "Поток работ (WIP)";
  if (diagnostic.code === "dependency_cycle") return "Зависимости";
  if (diagnostic.code === "fixed_scope_conflict") return "Граница фиксации";
  return "Цель расчёта";
};

const formatMoney = (value: number | null | undefined): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "Нет данных сравнения";
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
};

const formatDate = (value: string | null): string => {
  if (!value) return "Нет данных сравнения";
  const date = parseProjectDateKey(value);
  return Number.isNaN(date.getTime())
    ? "Нет данных сравнения"
    : formatProjectLongDate(date);
};

const formatFinishDelta = (value: number | null): string => {
  if (value === null || !Number.isFinite(value)) return "Нет данных сравнения";
  if (value === 0) return "без изменений";
  return value < 0
    ? `на ${Math.abs(value)} дн. раньше`
    : `на ${value} дн. позже`;
};

const formatMoneyDelta = (value: number | null): string => {
  if (value === null || !Number.isFinite(value)) return "Нет данных сравнения";
  if (value === 0) return "без изменений";
  return value < 0
    ? `на ${formatMoney(Math.abs(value))} меньше`
    : `на ${formatMoney(value)} больше`;
};

const statusLabel: Record<PlanningOptimizationCardStatus, string> = {
  baseline: "Основа сравнения",
  partial: "Предварительный результат",
  ready: "Готов к применению",
  stale: "Результат устарел",
  invalid: "Результат содержит ошибки",
};

const getRoleLabel = (
  role: PlanningOptimizationCardRole,
  mode: PlanningOptimizationMode,
): string => {
  if (role === "current") return "Текущий план";
  if (role === "fastest") return "Самый быстрый";
  if (role === "cheapest") return "Самый дешёвый";
  if (mode === "duration") return "Лучший по сроку";
  if (mode === "budget") return "Лучший по стоимости";
  return "Лучший по балансу";
};

const RiskList = ({ risk }: { risk: PlanningRiskFactor[] }) => risk.length === 0 ? (
  <p className="mt-3 border-t border-brand-gray/50 pt-2 text-[10px] text-brand-black/55">Факторы риска: не оценено.</p>
) : (
  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-brand-gray/50 pt-2 text-[10px]">
    {risk.slice(0, 4).map(item => (
      <React.Fragment key={item.code}>
        <dt className="text-brand-black/55">{item.label}</dt>
        <dd className="text-right font-medium text-brand-black">
          {item.assessed ? `${item.value}${item.unit ? ` ${item.unit}` : ""}` : "не оценено"}
        </dd>
      </React.Fragment>
    ))}
  </dl>
);

const ContributionList = ({ contribution }: { contribution: PlanningContribution[] }) => {
  const duration = contribution.find(item => item.unit === "days");
  const budget = contribution.find(item => item.unit === "currency");
  if (!duration && !budget) return null;
  return (
    <div className="mt-2 border-t border-brand-gray/50 pt-2 text-[10px] leading-4 text-brand-black/60">
      <div className="font-medium text-brand-black/75">Расчётный вклад</div>
      {duration && <div>Срок: входы PM {duration.pmInputs} · оптимизатор {duration.optimizerLevers} · совместно {duration.interactionResidual} дн.</div>}
      {budget && <div>Бюджет: входы PM {formatMoney(budget.pmInputs)} · оптимизатор {formatMoney(budget.optimizerLevers)} · совместно {formatMoney(budget.interactionResidual)}</div>}
    </div>
  );
};

export default function PlanningOptimizationWorkspace({
  title,
  sourceLabel,
  dataIssueContent,
  mode,
  cards,
  selectedCardId,
  issues,
  diagnostics,
  receipt,
  loading,
  active = true,
  stale = false,
  contextSummary = null,
  error = null,
  dataNotices = [],
  completedBlocks,
  totalBlocks,
  automaticWipMax,
  continuationMode = "manual",
  limitNotice = null,
  autoContinue,
  draftSaved = false,
  externalApplyBlockedReason = null,
  periodPlanning = false,
  periodSourceSnapshot,
  noRemainingWork = false,
  secondaryAction = null,
  onClose,
  onModeChange,
  onSelectCard,
  onStart,
  onContinue,
  onAutoContinueChange,
  onStop,
  onSaveDraft,
  onOpenDiagnosticControl,
  onApply,
}: PlanningOptimizationWorkspaceProps) {
  const mainRef = useRef<HTMLElement>(null);
  const previouslyFocusedElementRef = useRef<HTMLElement | null>(null);
  const loadingRef = useRef(loading);
  const onCloseRef = useRef(onClose);
  const [showAllCards, setShowAllCards] = useState(false);
  const [expandedCardIds, setExpandedCardIds] = useState<Set<string>>(() => new Set());
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const receiptIsStale = isPlanningOptimizationReceiptStale(receipt, stale);
  const periodMode = periodPlanning || Boolean(receipt?.periodExplanations);
  const narrativeReader = useMemo(() => periodMode && receipt
    ? createCandidateNarrativeReader(receipt, receiptIsStale ? undefined : periodSourceSnapshot) : null,
  [periodMode, receipt, receiptIsStale, periodSourceSnapshot]);
  const baseStatus = getPlanningOptimizationStatusCopy(receipt, loading, receiptIsStale, mode);
  const cardSet = useMemo(() => buildPlanningOptimizationCardSet({
    cards,
    mode,
    selectedByMode: receipt?.selectedByMode,
    selectedCardId,
  }), [cards, mode, receipt?.selectedByMode, selectedCardId]);
  const selectedCard = cardSet.allCards.find((card) =>
    card.id === selectedCardId || card.sourceCandidateIds.includes(selectedCardId)
  ) ?? cardSet.allCards[0] ?? null;
  const selectedCardIsOnFirstScreen = Boolean(selectedCard && cardSet.firstScreenCards.some((card) =>
    card.id === selectedCard.id || card.sourceCandidateIds.some((id) => selectedCard.sourceCandidateIds.includes(id))
  ));
  const displayedCards = showAllCards ? cardSet.allCards : periodMode && selectedCard && !selectedCardIsOnFirstScreen
    ? [...cardSet.firstScreenCards, selectedCard] : cardSet.firstScreenCards;
  const collapseWouldHideSelection = !periodMode && showAllCards && !selectedCardIsOnFirstScreen;
  const applyBlockedReason = externalApplyBlockedReason ?? (receiptIsStale
    ? "Расчёт устарел. Перестройте его перед применением."
    : !receipt
      ? "Сначала завершите расчёт."
      : !periodMode && receipt.executionState !== "complete"
      ? "Применение доступно только после полного завершения расчёта."
      : !periodMode && receipt.validity !== "complete_valid"
        ? "Результат не прошёл полную проверку."
        : !periodMode && receipt.completeness !== "complete"
          ? "Это незавершённый черновик."
          : selectedCard?.status === "baseline"
            ? "Выберите рассчитанный вариант, отличный от текущего плана."
            : selectedCard?.status !== "ready"
              ? "Выбранный вариант нельзя применить."
              : null);
  const canContinue = Boolean(!receiptIsStale && receipt && (
    receipt.executionState === "paused_progress" || receipt.executionState === "interrupted"
  ));
  const checkedCandidateCount = automaticWipMax !== undefined && completedBlocks !== undefined
    ? completedBlocks
    : receipt?.runCounters.uniqueCandidates ?? completedBlocks ?? 0;
  const periodProgress = getPeriodSearchProgress(receipt, automaticWipMax);
  const progressTotal = periodMode ? periodProgress.total : automaticWipMax ?? totalBlocks ?? null;
  const progressCount = periodMode ? periodProgress.checked : progressTotal === null
    ? checkedCandidateCount
    : Math.min(checkedCandidateCount, progressTotal);
  const progressPercent = periodMode ? periodProgress.percent : progressTotal && progressTotal > 0
    ? Math.min(100, Math.round((progressCount / progressTotal) * 100))
    : receipt?.executionState === "complete"
      ? 100
      : 0;
  const candidateSafeguardReached = !receiptIsStale && Boolean(limitNotice?.repair || limitNotice?.compaction);
  const automaticContinuationPending = continuationMode === "automatic" && canContinue && !candidateSafeguardReached;
  const readyCards = cardSet.allCards.filter(card => card.status === "ready");
  const improved = readyCards.some(card => (card.finishDeltaDays ?? 0) < 0 || (card.money.forecastAtCompletionDelta ?? 0) < 0);
  const status = periodMode && !receiptIsStale && !receipt ? {
    tone: "warning" as const,
    title: loading ? "Проверка данных" : noRemainingWork ? "Оставшейся работы для расчёта нет" : "Нужны данные для расчёта",
    detail: loading ? "Определяем оставшуюся работу и проверяем условия периода." : noRemainingWork ? "В выбранном периоде нет незавершённой работы. Текущий план сохранён." : externalApplyBlockedReason ?? "Уточните данные периода и откройте Preview заново.",
  } : periodMode && !receiptIsStale ? {
    tone: readyCards.length ? "ok" as const : "warning" as const,
    title: periodProgress.complete
      ? !readyCards.length ? "Расчёт завершён. Допустимый вариант не найден" : improved ? "Расчёт завершён. Найдено улучшение" : "Расчёт завершён. Улучшение не найдено"
      : loading
        ? readyCards.length ? "Поиск продолжается. Готовые варианты можно выбирать" : "Поиск продолжается. Проверенного варианта пока нет"
        : readyCards.length ? "Поиск остановлен. Готовые варианты доступны" : "Поиск остановлен. Допустимый вариант не найден",
    detail: `${periodProgress.valid} вариантов прошли проверку расписания и причин. ${receipt?.comparisonBaselines?.publishedBaseline.validation.valid
      ? "Исходный план соответствует новым условиям." : "Исходный план не соответствует новым условиям и остаётся историческим сравнением."}`,
  } : candidateSafeguardReached
    ? {
        ...baseStatus,
        title: `Расчёт остановлен на ${limitNotice?.candidateLabel}`,
        detail: "Защитный предел достигнут. Промежуточный результат сохранён, но применить его нельзя.",
      }
    : automaticContinuationPending
      ? {
        ...baseStatus,
        title: "Расчёт продолжается",
        detail: automaticWipMax
          ? `Проверено WIP: ${progressCount} из ${automaticWipMax}. Система автоматически переходит к следующему WIP.`
          : "Система автоматически переходит к следующей группе вариантов.",
      }
      : baseStatus;
  const visibleIssueRows = useMemo(() => {
    const matchedDiagnosticIndexes = new Set<number>();
    const rows = issues.flatMap(issue => {
      const diagnosticIndex = diagnostics.findIndex(item =>
        item.evidence.some((evidence) => evidence.trim().length > 0) &&
        item.affectedObjectIds.includes(issue.id)
      );
      const diagnostic = diagnosticIndex >= 0 ? diagnostics[diagnosticIndex] : null;
      if (diagnosticIndex >= 0) matchedDiagnosticIndexes.add(diagnosticIndex);
      if (!diagnostic) return [];
      return [{ issue, diagnostic }];
    });
    diagnostics.forEach((diagnostic, index) => {
      if (matchedDiagnosticIndexes.has(index)) return;
      if (!diagnostic.evidence.some((evidence) => evidence.trim().length > 0)) return;
      rows.push({
        issue: {
          id: `planning-diagnostic-${diagnostic.code}-${index}`,
          label: getDiagnosticRowLabel(diagnostic),
          scope: diagnostic.affectedObjectIds.length > 0
            ? diagnostic.affectedObjectIds.join(", ")
            : "Весь расчёт",
          reason: diagnostic.evidence[0] ?? "Причина подтверждена расчётом.",
          diagnosticCode: diagnostic.code,
          blocked: true,
        },
        diagnostic,
      });
    });
    return rows;
  }, [diagnostics, issues]);

  useEffect(() => {
    loadingRef.current = loading;
    onCloseRef.current = onClose;
  }, [loading, onClose]);

  useEffect(() => {
    if (!active) {
      const focusedElement = document.activeElement;
      if (focusedElement instanceof HTMLElement && mainRef.current?.contains(focusedElement)) {
        focusedElement.blur();
      }
      window.requestAnimationFrame(() => {
        setDiagnosticsOpen(false);
      });
      return;
    }
    if (!previouslyFocusedElementRef.current) {
      previouslyFocusedElementRef.current = document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    }
    const focusFrame = window.requestAnimationFrame(() => mainRef.current?.focus());
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loadingRef.current) {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !mainRef.current) return;
      const focusable = Array.from(mainRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      if (focusable.length === 0) {
        event.preventDefault();
        mainRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;
      if (
        event.shiftKey &&
        (activeElement === first || activeElement === mainRef.current || !mainRef.current.contains(activeElement))
      ) {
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
    };
  }, [active]);

  useEffect(() => () => {
    if (previouslyFocusedElementRef.current?.isConnected) {
      previouslyFocusedElementRef.current.focus();
    }
    previouslyFocusedElementRef.current = null;
  }, []);

  return (
    <div
      className="fixed inset-0 z-[2000] overflow-hidden bg-white text-brand-black"
      data-testid="planning-optimization-workspace"
      data-active={active ? "true" : "false"}
      aria-hidden={active ? undefined : true}
      inert={!active ? true : undefined}
    >
      <main
        ref={mainRef}
        tabIndex={-1}
        role="dialog"
        aria-modal={active ? "true" : undefined}
        aria-labelledby="planning-optimization-title"
        className="flex h-full min-w-0 flex-col outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-yellow"
      >
        <header className="shrink-0 border-b border-brand-gray bg-white">
          <div className="flex min-w-0 items-center gap-3 px-3 py-2 sm:px-5">
            <button type="button" onClick={onClose} disabled={loading} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded border border-brand-gray bg-white px-2 text-xs font-medium hover:bg-surface-muted disabled:opacity-50">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Назад
            </button>
            <div className="min-w-0 flex-1">
              <h1 id="planning-optimization-title" className="truncate text-sm font-semibold sm:text-base">Расчёт плана — {title}</h1>
              <p className="truncate text-[10px] text-brand-black/55">Источник: {sourceLabel}. Проект не меняется до явного применения.</p>
            </div>
            {secondaryAction && (
              <div className="hidden shrink-0 text-right sm:block">
                <button
                  type="button"
                  onClick={secondaryAction.onClick}
                  disabled={secondaryAction.disabled}
                  data-testid={secondaryAction.testId}
                  className="min-h-9 rounded border border-brand-gray bg-white px-3 text-xs font-medium hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {secondaryAction.label}
                </button>
                {secondaryAction.detail && <div className="mt-0.5 text-[9px] text-brand-black/50">{secondaryAction.detail}</div>}
              </div>
            )}
          </div>
          <div className={`border-t px-3 py-2 sm:px-5 ${status.tone === "ok" ? "border-green-200 bg-green-50" : status.tone === "blocked" ? "border-red-200 bg-red-50" : status.tone === "warning" ? "border-amber-200 bg-amber-50" : "border-brand-gray bg-surface-muted/30"}`} aria-live="polite">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : status.tone === "ok" ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
                  {status.title}
                </div>
                <p className="mt-0.5 text-[10px] leading-4 text-brand-black/65">{status.detail}</p>
              </div>
              <div className="flex flex-wrap gap-1" aria-label="Цель выбора варианта">
                {(["duration", "budget", "balance"] as PlanningOptimizationMode[]).map(value => (
                  <button key={value} type="button" onClick={() => onModeChange(value)} aria-pressed={mode === value} className={`min-h-8 rounded border px-2 text-[10px] font-medium ${mode === value ? "border-brand-black bg-brand-black text-white" : "border-brand-gray bg-white hover:bg-surface-muted"}`}>
                    {value === "duration" ? "По сроку" : value === "budget" ? "По стоимости" : "Баланс"}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-2 rounded border border-current/15 bg-white/70 px-2 py-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <div className="text-xs font-semibold tabular-nums text-brand-black" data-testid="planning-progress-checked">
                  {periodMode
                    ? `Проверено вариантов: ${periodProgress.checked} из ${periodProgress.total ?? "—"}`
                    : automaticWipMax
                    ? `Проверено WIP: ${progressCount} из ${automaticWipMax}`
                    : `Проверено вариантов: ${progressCount}${progressTotal ? ` из ${progressTotal}` : ""}`}
                </div>
                {periodMode && <>
                  <div className="text-xs font-semibold tabular-nums text-brand-black" data-testid="planning-progress-valid">
                    {`Допустимых результатов: ${periodProgress.valid}`}
                  </div>
                  <div className="text-xs font-semibold tabular-nums text-brand-black" data-testid="planning-progress-wip"
                    title="WIP — допустимое число одновременно открытых блоков работ у исполнителя.">
                    {`Полностью проверено WIP: ${periodProgress.completeWip} из ${periodProgress.totalWip ?? "—"}`}
                  </div>
                </>}
                <div className="text-[10px] leading-4 text-brand-black/60" data-testid="planning-progress-state">
                  {periodMode
                    ? receiptIsStale ? "Этот расчёт нельзя продолжить: входные данные изменились."
                      : periodProgress.complete ? "Проверка всех вариантов завершена"
                      : loading ? "Поиск продолжается"
                      : "Поиск остановлен. Результаты сохранены"
                    : automaticWipMax
                    ? receiptIsStale
                      ? "Этот расчёт нельзя продолжить: входные данные изменились."
                      : candidateSafeguardReached
                      ? "Расчёт остановлен на текущем WIP."
                      : receipt?.executionState === "complete"
                      ? "Проверка WIP завершена."
                      : loading || automaticContinuationPending
                        ? "Следующий WIP запускается автоматически."
                        : "После запуска система сама проверит следующий WIP."
                    : "Промежуточный результат сохраняется автоматически."}
                </div>
              </div>
            </div>
            <div
              data-testid="planning-optimization-progress-line"
              role="progressbar"
              aria-label={!periodMode && automaticWipMax ? "Ход проверки WIP" : "Ход проверки вариантов"}
              aria-valuemin={0}
              aria-valuemax={periodMode ? 100 : progressTotal ?? Math.max(1, progressCount)}
              aria-valuenow={periodMode ? progressPercent : progressCount}
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-brand-gray/50"
            >
              <div
                className={`h-full bg-brand-yellow transition-[width] ${loading ? "animate-pulse" : ""}`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-5" data-testid="planning-optimization-scroll-body">
          {dataIssueContent}
          {error && <div className="mb-3 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>}
          {dataNotices.length > 0 && <details className="mb-3 rounded border border-amber-300 bg-amber-50 p-3 text-xs">
            <summary className="cursor-pointer font-semibold focus-visible:outline-2">Данные и история: {dataNotices.length} замечаний</summary>
            <ul className="mt-2 space-y-2">{dataNotices.map((notice, index) => <li key={index}>{notice}</li>)}</ul>
          </details>}

          <section aria-labelledby="optimization-stages-title">
            <h2 id="optimization-stages-title" className="text-xs font-semibold">Как проверяется каждый WIP</h2>
            <ol className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {[
                ["1", "Строит план", "Расставляет задачи с выбранным WIP по зависимостям, календарям и доступности команды."],
                ["2", "Устраняет конфликты", "Проверяет пересечения, зависимости и доступность. Меняет план только при найденном конфликте."],
                ["3", "Уплотняет корректный план", "Сдвигает задачи раньше в свободные интервалы и после каждого сдвига снова проверяет план."],
                ["4", "Сохраняет результат", continuationMode === "automatic"
                  ? "Сравнивает срок и стоимость с другими WIP, затем автоматически переходит к следующему."
                  : "Сравнивает срок и стоимость с другими вариантами и сохраняет точку продолжения."],
              ].map(([number, stageTitle, detail]) => (
                <li key={number} className="min-w-0 rounded border border-brand-gray bg-surface-muted/30 p-2">
                  <div className="text-[11px] font-semibold">{number}. {stageTitle}</div>
                  <p className="mt-1 text-[10px] leading-4 text-brand-black/60">{detail}</p>
                </li>
              ))}
            </ol>
            {candidateSafeguardReached && limitNotice && (
              <div className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[10px] leading-4 text-amber-950" role="status">
                {limitNotice.repair && (
                  <p>
                    {limitNotice.candidateLabel}: конфликт не устранён после {limitNotice.repair.checksUsed} проверок. Защитный предел — {limitNotice.repair.checksLimit}.
                    {limitNotice.repair.evidence ? ` Причина: ${limitNotice.repair.evidence}` : ""}
                  </p>
                )}
                {limitNotice.compaction && (
                  <p>
                    {limitNotice.candidateLabel}: уплотнение остановлено после {limitNotice.compaction.passesUsed} проходов. Защитный предел — {limitNotice.compaction.passesLimit}.
                  </p>
                )}
              </div>
            )}
          </section>

          <section className="mt-4" aria-labelledby="optimization-variants-title">
            {contextSummary && (
              <div className="mb-3 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] leading-4 text-blue-950">
                <span className="font-semibold">Что именно рассчитано: </span>
                {contextSummary}
              </div>
            )}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="optimization-variants-title" className="text-xs font-semibold">
                  Текущий план и лучшие уникальные варианты
                </h2>
                <p className="mt-0.5 text-[10px] leading-4 text-brand-black/55">
                  Текущий план всегда первый. На первом экране — до четырёх ролей; совпадающие результаты объединены.
                </p>
                {!periodMode && !cardSet.hasRecommendation && receipt && (
                  <p className="mt-1 text-[10px] font-medium text-amber-800">
                    Нет проверенного варианта для этого режима.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {cardSet.candidateCount > Math.max(0, cardSet.firstScreenCards.length - 1) && (
                  <button
                    type="button"
                    onClick={() => setShowAllCards((current) => !current)}
                    aria-expanded={showAllCards}
                    disabled={collapseWouldHideSelection}
                    title={collapseWouldHideSelection
                      ? "Сначала выберите вариант из краткого списка."
                      : undefined}
                    className="min-h-10 rounded border border-brand-gray bg-white px-3 text-xs font-semibold hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    {showAllCards
                      ? "Показать лучшие варианты"
                      : `Показать все ${cardSet.candidateCount} вариантов`}
                  </button>
                )}
                {!periodMode && !receipt && !loading && (
                  <button
                    type="button"
                    onClick={onStart}
                    className="inline-flex min-h-10 items-center gap-1 rounded bg-brand-yellow px-3 text-xs font-semibold hover:bg-brand-yellow/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-black"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" /> Запустить расчёт
                  </button>
                )}
              </div>
            </div>
            <div className="mt-2 grid gap-2 md:grid-cols-2 xl:grid-cols-3" data-testid="planning-optimization-cards">
              {displayedCards.map((card) => {
                const selected = card.id === selectedCardId ||
                  card.sourceCandidateIds.includes(selectedCardId);
                const expanded = expandedCardIds.has(card.id);
                const narrative = narrativeReader?.get(card.id);
                const detailsId = `planning-card-details-${card.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
                const roles = card.roles.length > 0
                  ? card.roles.map((role) => getRoleLabel(role, mode)).join(" · ")
                  : "Проверенный вариант";
                return (
                  <article
                    key={card.id}
                    className={`min-w-0 overflow-hidden rounded border bg-white ${
                      selected
                        ? "border-brand-black shadow-[inset_4px_0_0_#facc15]"
                        : "border-brand-gray"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectCard(card.id)}
                      aria-pressed={selected}
                      aria-label={`Выбрать вариант: ${card.label}`}
                      className="w-full min-w-0 p-3 text-left hover:bg-surface-muted/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-yellow"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-brand-black/50">
                            {roles}
                          </div>
                          <h3 className="mt-1 break-words text-sm font-semibold">{card.label}</h3>
                        </div>
                        {selected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                      </div>
                      <p className="mt-2 min-h-8 text-[11px] leading-4 text-brand-black/65">
                        {card.summary}
                      </p>
                      <dl className="mt-3 grid grid-cols-2 gap-2 border-y border-brand-gray/60 bg-surface-muted/35 py-2 text-[10px] tabular-nums">
                        <div className="min-w-0 px-2">
                          <dt className="text-brand-black/50">Финиш проекта</dt>
                          <dd className="mt-0.5 break-words text-sm font-semibold">{formatDate(card.finishDate)}</dd>
                          <dd className="mt-0.5 break-words text-[10px] text-brand-black/60">{formatFinishDelta(card.finishDeltaDays)}</dd>
                        </div>
                        <div className="min-w-0 border-l border-brand-gray/60 px-2">
                          <dt className="text-brand-black/50">{periodMode ? "Полная стоимость проекта" : "Плановая стоимость проекта"}</dt>
                          <dd className="mt-0.5 break-words text-sm font-semibold">{formatMoney(periodMode ? card.money.forecastAtCompletion : card.money.projectPlannedCost)}</dd>
                          <dd className="mt-0.5 break-words text-[10px] text-brand-black/60">{formatMoneyDelta((periodMode ? card.money.forecastAtCompletionDelta : card.money.projectPlannedCostDelta) ?? null)}</dd>
                        </div>
                      </dl>
                      {periodMode && <div className="mt-3 border-l-2 border-brand-yellow pl-2 text-xs leading-5" data-testid="period-card-tldr">
                        {card.status === "baseline" ? <p><b>TL;DR:</b> Это текущий сохранённый план — основа сравнения срока, полной стоимости и объёма. Эта карточка не предлагает изменений.</p>
                          : narrative ? narrative.summary.map((paragraph, index) => <p key={index} className={index ? "mt-2" : ""}>{index === 0 && <b>TL;DR: </b>}{paragraph}</p>)
                            : <p><b>TL;DR:</b> Причины этого результата ещё не сохранены или не прошли проверку. Сохранность объёма и допустимость переносов подтвердить нельзя.</p>}
                      </div>}
                      <div className={`mt-2 text-[10px] font-semibold ${
                        card.status === "ready"
                          ? "text-green-800"
                          : card.status === "stale" || card.status === "invalid"
                            ? "text-red-800"
                            : card.status === "partial"
                              ? "text-amber-800"
                              : "text-brand-black/65"
                      }`}>
                        {statusLabel[card.status]}
                      </div>
                    </button>
                    <div className="border-t border-brand-gray/60 px-3 py-2">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={detailsId}
                        onClick={() => setExpandedCardIds((current) => {
                          const next = new Set(current);
                          if (next.has(card.id)) next.delete(card.id);
                          else next.add(card.id);
                          return next;
                        })}
                        className="inline-flex min-h-10 items-center gap-1 rounded px-2 text-xs font-semibold hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow"
                      >
                        Подробности
                        <ChevronDown
                          className={`h-3.5 w-3.5 ${expanded ? "rotate-180" : ""}`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                    {expanded && (
                      <div id={detailsId} className="border-t border-brand-gray/60 bg-surface-muted/25 p-3 text-[10px] leading-4">
                        {periodMode && receipt ? <PeriodCandidateDetails receipt={receipt} candidateId={card.id} source={receiptIsStale ? undefined : periodSourceSnapshot} reader={narrativeReader ?? undefined} /> : <>
                        <dl className="grid grid-cols-1 gap-x-4 gap-y-1 min-[360px]:grid-cols-2">
                          <div><dt className="text-brand-black/50">Стоимость пересчитанного остатка</dt><dd className="font-semibold">{formatMoney(card.money.remainingScopeCost)}</dd></div>
                          <div><dt className="text-brand-black/50">Лимит выбранного периода</dt><dd className="font-semibold">{formatMoney(card.money.periodBudgetLimit)}</dd></div>
                          <div><dt className="text-brand-black/50">Расчётная длительность</dt><dd className="font-semibold">{card.details.durationDays === null ? "Нет данных" : `${card.details.durationDays} дн.`}</dd></div>
                          <div><dt className="text-brand-black/50">Жёсткие ошибки</dt><dd className="font-semibold">{card.details.hardErrorCount ?? "Нет данных"}</dd></div>
                          <div><dt className="text-brand-black/50">WIP</dt><dd className="font-semibold">{card.details.wipValues.length > 0 ? card.details.wipValues.join(", ") : "Нет данных"}</dd></div>
                          <div><dt className="text-brand-black/50">Использовано изменений</dt><dd className="font-semibold">{card.details.changeCount ?? "Нет данных"}</dd></div>
                        </dl>
                        <div className="mt-2 break-all text-brand-black/55">
                          Candidate id: {card.sourceCandidateIds.join(", ") || "Нет данных"}
                        </div>
                        <RiskList risk={card.risk} />
                        <ContributionList contribution={card.contribution} />
                        </>}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          <section className="mt-4" aria-labelledby="optimization-diagnostics-title">
            <button
              type="button"
              aria-expanded={diagnosticsOpen}
              aria-controls="planning-optimization-confirmed-diagnostics"
              onClick={() => setDiagnosticsOpen((current) => !current)}
              className="flex min-h-10 w-full items-center justify-between gap-3 rounded border border-brand-gray bg-white px-3 py-2 text-left hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow"
            >
              <span id="optimization-diagnostics-title" className="text-xs font-semibold">
                Подтверждённые ограничения — {visibleIssueRows.length}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold">
                {diagnosticsOpen ? "Скрыть" : "Показать"}
                <ChevronDown className={`h-3.5 w-3.5 ${diagnosticsOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </span>
            </button>
            {diagnosticsOpen && (
              <div id="planning-optimization-confirmed-diagnostics" className="mt-2">
                {visibleIssueRows.length === 0 ? (
                  <div className="rounded border border-brand-gray bg-surface-muted/30 px-3 py-4 text-center text-[11px] text-brand-black/60">
                    Расчёт не нашёл подтверждённых ограничений.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded border border-brand-gray">
                    <table className="w-full min-w-[680px] text-[11px]">
                      <thead className="bg-surface-muted/60 text-brand-black/60">
                        <tr><th className="px-3 py-2 text-left">Задача / команда</th><th className="px-3 py-2 text-left">Область</th><th className="px-3 py-2 text-left">Подтверждённая причина</th><th className="px-3 py-2 text-left">Что можно изменить</th></tr>
                      </thead>
                      <tbody>
                        {visibleIssueRows.map(({ issue, diagnostic }) => (
                          <tr key={issue.id} data-testid={`planning-optimization-issue-${issue.id}`} className="border-t border-brand-gray/60 bg-red-50">
                            <td className="px-3 py-2 font-medium">{issue.label}</td>
                            <td className="px-3 py-2 text-brand-black/60">{issue.scope}</td>
                            <td className="px-3 py-2">{diagnostic.evidence.find((evidence) => evidence.trim().length > 0)}</td>
                            <td className="px-3 py-2 text-brand-black/70">
                              <div>{diagnostic.expectedEffect}</div>
                              {onOpenDiagnosticControl && (
                                <button
                                  type="button"
                                  onClick={() => onOpenDiagnosticControl(diagnostic)}
                                  className="mt-1 min-h-8 rounded border border-brand-gray bg-white px-2 text-[10px] font-semibold hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-yellow"
                                >
                                  Изменить ограничения
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        <footer className="shrink-0 border-t border-brand-gray bg-white/95 px-3 py-2 shadow-[0_-4px_14px_rgba(0,0,0,0.08)] backdrop-blur-sm sm:px-5" data-testid="planning-optimization-actions">
          <div className="mx-auto flex max-w-[1600px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-xs font-semibold">Проект не изменён</div>
              <div className="break-words text-[10px] leading-4 text-brand-black/55">{draftSaved ? "Черновик и checkpoint сохранены." : applyBlockedReason ?? "Полностью проверенный вариант готов к применению."}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={onSaveDraft} disabled={!receipt || loading} className="inline-flex min-h-9 items-center gap-1 rounded border border-brand-gray bg-white px-3 text-xs font-medium hover:bg-surface-muted disabled:opacity-50">
                <Save className="h-3.5 w-3.5" aria-hidden="true" /> Сохранить черновик
              </button>
              {canContinue && !candidateSafeguardReached && (continuationMode === "manual" || !loading) && <button type="button" onClick={onContinue} disabled={loading} className="inline-flex min-h-9 items-center gap-1 rounded border border-brand-black bg-white px-3 text-xs font-medium hover:bg-brand-black/10 disabled:opacity-50"><Play className="h-3.5 w-3.5" />Продолжить</button>}
              {continuationMode === "manual" && (
                <label className="inline-flex min-h-9 items-center gap-2 rounded border border-brand-gray bg-white px-2 text-[10px]">
                  <input type="checkbox" checked={autoContinue} onChange={event => onAutoContinueChange(event.target.checked)} disabled={!canContinue || loading} className="h-4 w-4 accent-black" />
                  Продолжать автоматически
                </label>
              )}
              {loading && <button type="button" onClick={onStop} className="inline-flex min-h-9 items-center gap-1 rounded border border-red-300 bg-white px-3 text-xs font-medium text-red-800 hover:bg-red-50"><Pause className="h-3.5 w-3.5" />Остановить</button>}
              <button type="button" onClick={onApply} disabled={Boolean(applyBlockedReason) || (loading && !periodMode)} title={applyBlockedReason ?? "Применить полностью проверенный вариант"} className="min-h-9 rounded bg-brand-yellow px-4 text-xs font-semibold hover:bg-brand-yellow/80 disabled:cursor-not-allowed disabled:bg-brand-gray disabled:text-brand-black/45">
                Применить вариант
              </button>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
