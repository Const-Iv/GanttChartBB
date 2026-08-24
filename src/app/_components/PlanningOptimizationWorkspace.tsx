"use client";

import { AlertTriangle, ArrowLeft, Check, Loader2, Pause, Play, Save } from "lucide-react";
import React, { useEffect, useMemo, useRef } from "react";

import type {
  PlanningOptimizationMode,
  PlanningOptimizationReceipt,
  PlanningContribution,
  PlanningRiskFactor,
  PlanningStopDiagnostic,
} from "@/lib/planning-optimization/types";

export type PlanningOptimizationCard = {
  id: string;
  label: string;
  summary: string;
  durationDays: number;
  totalBudget: number;
  finishDate: string;
  changeCount: number;
  isCurrent: boolean;
  isPareto: boolean;
  risk: PlanningRiskFactor[];
  contribution?: PlanningContribution[];
};

export type PlanningOptimizationIssueRow = {
  id: string;
  label: string;
  scope: string;
  reason: string;
  diagnosticCode: string | null;
  blocked: boolean;
};

type PlanningOptimizationWorkspaceProps = {
  title: string;
  sourceLabel: string;
  mode: PlanningOptimizationMode;
  cards: PlanningOptimizationCard[];
  selectedCardId: string;
  issues: PlanningOptimizationIssueRow[];
  diagnostics: PlanningStopDiagnostic[];
  receipt: PlanningOptimizationReceipt | null;
  loading: boolean;
  error?: string | null;
  completedBlocks?: number;
  totalBlocks?: number;
  autoContinue: boolean;
  draftSaved?: boolean;
  externalApplyBlockedReason?: string | null;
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

const formatMoney = (value: number): string =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);

const formatDate = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("ru-RU");
};

const getStatusCopy = (receipt: PlanningOptimizationReceipt | null, loading: boolean): {
  title: string;
  detail: string;
  tone: "info" | "ok" | "warning" | "blocked";
} => {
  if (loading) return {
    title: "Расчёт идёт",
    detail: "Проверяем варианты и сохраняем контрольную точку после каждого блока.",
    tone: "info",
  };
  if (!receipt) return {
    title: "Расчёт ещё не запускался",
    detail: "Текущий план уже показан. Запустите расчёт, чтобы проверить альтернативы.",
    tone: "info",
  };
  if (receipt.executionState === "complete" && receipt.validity === "complete_valid") return {
    title: "Расчёт завершён",
    detail: "Показан лучший среди проверенных вариантов. Результат полностью проверен и может быть применён.",
    tone: "ok",
  };
  if (receipt.executionState === "paused_progress") return {
    title: "Расчёт остановился после улучшения",
    detail: "Прогресс сохранён. Продолжение начнётся с той же контрольной точки.",
    tone: "warning",
  };
  if (receipt.executionState === "stale") return {
    title: "Расчёт устарел",
    detail: "Проект или правила изменились. Этот результат нельзя продолжить или применить.",
    tone: "blocked",
  };
  if (receipt.executionState === "repeated_state" || receipt.executionState === "stalled_no_progress") return {
    title: "В проверенном пространстве улучшений больше нет",
    detail: "Дополнительные одинаковые проходы не помогут. Ниже показана подтверждённая причина.",
    tone: "warning",
  };
  return {
    title: "Расчёт остановлен",
    detail: "Последняя контрольная точка сохранена; незавершённый результат нельзя применить.",
    tone: "warning",
  };
};

const ProgressBar = ({ label, value, total, detail }: {
  label: string;
  value: number;
  total: number;
  detail: string;
}) => {
  const safeTotal = Math.max(1, total);
  const percent = Math.max(0, Math.min(100, (value / safeTotal) * 100));
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-3 text-[11px]">
        <span className="font-semibold text-brand-black">{label}</span>
        <span className="tabular-nums text-brand-black/60">{detail}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-sm bg-brand-gray/60" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={safeTotal} aria-valuenow={Math.min(value, safeTotal)}>
        <div className="h-full bg-brand-yellow transition-[width]" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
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
  mode,
  cards,
  selectedCardId,
  issues,
  diagnostics,
  receipt,
  loading,
  error = null,
  completedBlocks = 0,
  totalBlocks = 1,
  autoContinue,
  draftSaved = false,
  externalApplyBlockedReason = null,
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
  const status = getStatusCopy(receipt, loading);
  const selectedCard = cards.find(card => card.id === selectedCardId) ?? cards[0] ?? null;
  const runCounters = receipt?.runCounters ?? null;
  const candidateCounters = receipt?.activeCandidateCounters ?? null;
  const applyBlockedReason = externalApplyBlockedReason ?? (!receipt
    ? "Сначала завершите расчёт."
    : receipt.executionState !== "complete"
      ? "Применение доступно только после полного завершения расчёта."
      : receipt.validity !== "complete_valid"
        ? "Результат не прошёл полную проверку."
        : receipt.completeness !== "complete"
          ? "Это незавершённый черновик."
          : selectedCard?.isCurrent
            ? "Выберите рассчитанный вариант, отличный от текущего плана."
            : null);
  const canContinue = Boolean(receipt && (
    receipt.executionState === "paused_progress" || receipt.executionState === "interrupted"
  ));
  const visibleIssueRows = useMemo(() => {
    const matchedDiagnosticIndexes = new Set<number>();
    const rows = issues.flatMap(issue => {
      const diagnosticIndex = diagnostics.findIndex(item =>
        item.affectedObjectIds.some(id => issue.id.includes(id) || id.includes(issue.id))
      );
      const diagnostic = diagnosticIndex >= 0 ? diagnostics[diagnosticIndex] : null;
      if (diagnosticIndex >= 0) matchedDiagnosticIndexes.add(diagnosticIndex);
      if (!issue.blocked && !diagnostic && diagnostics.length > 0) return [];
      return [{ issue, diagnostic }];
    });
    diagnostics.forEach((diagnostic, index) => {
      if (matchedDiagnosticIndexes.has(index)) return;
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
    mainRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [loading, onClose]);

  return (
    <div className="fixed inset-0 z-[2000] overflow-hidden bg-white text-brand-black" data-testid="planning-optimization-workspace">
      <main ref={mainRef} tabIndex={-1} className="flex h-full min-w-0 flex-col outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-yellow">
        <header className="shrink-0 border-b border-brand-gray bg-white">
          <div className="flex min-w-0 items-center gap-3 px-3 py-2 sm:px-5">
            <button type="button" onClick={onClose} disabled={loading} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded border border-brand-gray bg-white px-2 text-xs font-medium hover:bg-surface-muted disabled:opacity-50">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Назад
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-sm font-semibold sm:text-base">Расчёт плана — {title}</h1>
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
                    {value === "duration" ? "По сроку" : value === "budget" ? "По бюджету" : "Баланс"}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <ProgressBar
                label="Текущий блок"
                value={candidateCounters?.repairAttemptsUsed ?? completedBlocks}
                total={candidateCounters?.repairAttemptsLimit ?? totalBlocks}
                detail={candidateCounters
                  ? `${candidateCounters.repairAttemptsUsed}/${candidateCounters.repairAttemptsLimit} проверок · ${candidateCounters.compactionPassesUsed}/${candidateCounters.compactionPassesLimit} уплотнений`
                  : `${completedBlocks}/${totalBlocks} этапов`}
              />
              <ProgressBar
                label="Весь расчёт"
                value={runCounters?.uniqueCandidates ?? completedBlocks}
                total={Math.max(runCounters?.uniqueCandidates ?? 0, totalBlocks)}
                detail={runCounters
                  ? `${runCounters.uniqueCandidates} вариантов · ${runCounters.totalRepairAttempts} проверок · ${runCounters.totalCompactionPasses} уплотнений · ${runCounters.continuationCount} продолжений`
                  : `${completedBlocks} вариантов · продолжений 0`}
              />
            </div>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 pb-32 sm:px-5" data-testid="planning-optimization-scroll-body">
          {error && <div className="mb-3 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>}

          <section aria-labelledby="optimization-variants-title">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 id="optimization-variants-title" className="text-xs font-semibold">Текущий план и проверенные варианты</h2>
                <p className="mt-0.5 text-[10px] text-brand-black/55">Текущий план всегда первый. Режим только выбирает точку из уже рассчитанного общего frontier.</p>
              </div>
              {!receipt && !loading && (
                <button type="button" onClick={onStart} className="inline-flex min-h-9 items-center gap-1 rounded bg-brand-yellow px-3 text-xs font-semibold hover:bg-brand-yellow/80">
                  <Play className="h-3.5 w-3.5" aria-hidden="true" /> Запустить расчёт
                </button>
              )}
            </div>
            <div className="mt-2 grid gap-2 lg:grid-cols-3" data-testid="planning-optimization-cards">
              {cards.map((card, index) => {
                const selected = card.id === selectedCardId;
                return (
                  <button key={card.id} type="button" onClick={() => onSelectCard(card.id)} aria-pressed={selected} className={`min-w-0 rounded border p-3 text-left ${selected ? "border-brand-black bg-surface-muted/45 shadow-[inset_4px_0_0_#facc15]" : "border-brand-gray bg-white hover:bg-surface-muted/25"}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-brand-black/45">{index === 0 && card.isCurrent ? "Текущий план" : card.isPareto ? "Frontier" : "Проверенный вариант"}</div>
                        <h3 className="mt-1 truncate text-sm font-semibold" title={card.label}>{card.label}</h3>
                      </div>
                      {selected && <Check className="h-4 w-4 shrink-0" aria-label="Выбран" />}
                    </div>
                    <p className="mt-1 min-h-8 text-[10px] leading-4 text-brand-black/60">{card.summary}</p>
                    <dl className="mt-2 grid grid-cols-3 gap-1 border-t border-brand-gray/60 pt-2 text-[10px] tabular-nums">
                      <div><dt className="text-brand-black/45">Срок</dt><dd className="mt-0.5 font-semibold">{card.durationDays} дн.</dd></div>
                      <div><dt className="text-brand-black/45">Бюджет</dt><dd className="mt-0.5 truncate font-semibold">{formatMoney(card.totalBudget)}</dd></div>
                      <div><dt className="text-brand-black/45">Финиш</dt><dd className="mt-0.5 font-semibold">{formatDate(card.finishDate)}</dd></div>
                    </dl>
                    <div className="mt-2 text-[10px] text-brand-black/55">Использовано изменений: {card.changeCount}</div>
                    <RiskList risk={card.risk} />
                    <ContributionList contribution={card.contribution ?? []} />
                  </button>
                );
              })}
            </div>
          </section>

          <section className="mt-4" aria-labelledby="optimization-diagnostics-title">
            <h2 id="optimization-diagnostics-title" className="text-xs font-semibold">Что ограничивает план</h2>
            <p className="mt-0.5 text-[10px] text-brand-black/55">Показываем только причины, подтверждённые расчётом. Проблемные строки выделены.</p>
            <div className="mt-2 overflow-x-auto rounded border border-brand-gray">
              <table className="w-full min-w-[680px] text-[11px]">
                <thead className="bg-surface-muted/60 text-brand-black/60">
                  <tr><th className="px-3 py-2 text-left">Задача / команда</th><th className="px-3 py-2 text-left">Область</th><th className="px-3 py-2 text-left">Что ограничивает</th><th className="px-3 py-2 text-left">Следующее действие</th></tr>
                </thead>
                <tbody>
                  {visibleIssueRows.map(({ issue, diagnostic }) => {
                    return (
                      <tr key={issue.id} data-testid={`planning-optimization-issue-${issue.id}`} className={`border-t border-brand-gray/60 ${issue.blocked || diagnostic ? "bg-red-50" : "bg-white"}`}>
                        <td className="px-3 py-2 font-medium">{issue.label}</td>
                        <td className="px-3 py-2 text-brand-black/60">{issue.scope}</td>
                        <td className="px-3 py-2">{diagnostic?.evidence[0] ?? issue.reason}</td>
                        <td className="px-3 py-2 text-brand-black/70">
                          <div>{diagnostic?.expectedEffect ?? "Ограничение не подтверждено"}</div>
                          {diagnostic && onOpenDiagnosticControl && (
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
                    );
                  })}
                  {visibleIssueRows.length === 0 && (
                    <tr><td colSpan={4} className="px-3 py-4 text-center text-brand-black/50">Подтверждённых проблемных строк нет.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <footer className="absolute inset-x-0 bottom-0 border-t border-brand-gray bg-white/95 px-3 py-2 shadow-[0_-4px_14px_rgba(0,0,0,0.08)] backdrop-blur-sm sm:px-5" data-testid="planning-optimization-actions">
          <div className="mx-auto flex max-w-[1600px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-xs font-semibold">Проект не изменён</div>
              <div className="truncate text-[10px] text-brand-black/55">{draftSaved ? "Черновик и checkpoint сохранены." : applyBlockedReason ?? "Полностью проверенный вариант готов к применению."}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={onSaveDraft} disabled={!receipt || loading} className="inline-flex min-h-9 items-center gap-1 rounded border border-brand-gray bg-white px-3 text-xs font-medium hover:bg-surface-muted disabled:opacity-50">
                <Save className="h-3.5 w-3.5" aria-hidden="true" /> Сохранить черновик
              </button>
              {canContinue && <button type="button" onClick={onContinue} disabled={loading} className="inline-flex min-h-9 items-center gap-1 rounded border border-brand-black bg-white px-3 text-xs font-medium hover:bg-brand-black/10 disabled:opacity-50"><Play className="h-3.5 w-3.5" />Продолжить</button>}
              <label className="inline-flex min-h-9 items-center gap-2 rounded border border-brand-gray bg-white px-2 text-[10px]">
                <input type="checkbox" checked={autoContinue} onChange={event => onAutoContinueChange(event.target.checked)} disabled={!canContinue || loading} className="h-4 w-4 accent-black" />
                Продолжать автоматически
              </label>
              {loading && <button type="button" onClick={onStop} className="inline-flex min-h-9 items-center gap-1 rounded border border-red-300 bg-white px-3 text-xs font-medium text-red-800 hover:bg-red-50"><Pause className="h-3.5 w-3.5" />Остановить</button>}
              <button type="button" onClick={onApply} disabled={Boolean(applyBlockedReason) || loading} title={applyBlockedReason ?? "Применить полностью проверенный вариант"} className="min-h-9 rounded bg-brand-yellow px-4 text-xs font-semibold hover:bg-brand-yellow/80 disabled:cursor-not-allowed disabled:bg-brand-gray disabled:text-brand-black/45">
                Применить вариант
              </button>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
