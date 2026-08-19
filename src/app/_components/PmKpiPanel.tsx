"use client";

import { ArrowRight, Calculator, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { loadPmKpi } from "@/lib/api";
import InlineDatePicker from "@/app/_components/InlineDatePicker";
import PmCostBreakdownDialog from "@/app/_components/PmCostBreakdownDialog";
import { alignDateRangeOnBoundaryChange } from "@/lib/dateUtils";
import { PM_PLAN_UPDATED_EVENT } from "@/lib/pmPlanUpdatedEvent";
import type { PmKpiResponse, PmPlanScopeKind, ReportingPeriod } from "@/lib/types";
import {
  addProjectCalendarDays,
  formatProjectDateKey,
  formatProjectLongDate,
} from "@/lib/schedule/projectTimeZone";

type Props = {
  projectId?: string;
  projectResult: PmKpiResponse | null;
  reportingPeriods: ReportingPeriod[];
  onRefreshProject: () => Promise<void>;
  onOpenPlanning: (versionId?: string) => void;
  stale?: boolean;
};

const SCOPE_OPTIONS: Array<{ value: Exclude<PmPlanScopeKind, "day">; label: string }> = [
  { value: "project", label: "Весь проект" },
  { value: "week", label: "Неделя" },
  { value: "cycle", label: "Цикл" },
  { value: "quarter", label: "Квартал" },
  { value: "custom", label: "Свои даты" },
];

const formatMoney = (value: number | null) => value === null
  ? "—"
  : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value);

const formatPercent = (value: number | null) => value === null ? "—" : `${value.toLocaleString("ru-RU", { maximumFractionDigits: 2 })}%`;
const formatHours = (value: number | null) => value === null ? "—" : `${value.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ч`;
const formatCount = (value: number | null) => value === null ? "—" : value.toLocaleString("ru-RU");

export const formatPmKpiReportingPeriodLabel = (period: ReportingPeriod): string =>
  `${period.label} · ${formatProjectLongDate(period.startDate)}–${formatProjectLongDate(period.endDate)}`;

export const resolveInitialPmKpiScope = (
  reportingPeriods: ReportingPeriod[],
  now = new Date(),
): { scopeKind: "project" | "week"; scopeKey: string } => {
  const todayKey = formatProjectDateKey(now);
  const currentWeek = reportingPeriods.find((period) =>
    period.kind === "week" &&
    formatProjectDateKey(period.startDate) <= todayKey &&
    formatProjectDateKey(period.endDate) >= todayKey
  );
  return currentWeek
    ? { scopeKind: "week", scopeKey: currentWeek.id }
    : { scopeKind: "project", scopeKey: "project" };
};

export default function PmKpiPanel({ projectId, projectResult, reportingPeriods, onRefreshProject, onOpenPlanning, stale = false }: Props) {
  const [initialScope] = useState(() => resolveInitialPmKpiScope(reportingPeriods));
  const [scopeKind, setScopeKind] = useState<Exclude<PmPlanScopeKind, "day">>(initialScope.scopeKind);
  const [customStartDate, setCustomStartDate] = useState<Date | null>(() => new Date());
  const [customEndDate, setCustomEndDate] = useState<Date | null>(() => addProjectCalendarDays(new Date(), 6));
  const periods = useMemo(
    () => scopeKind === "project" || scopeKind === "custom" ? [] : reportingPeriods.filter((period) => period.kind === scopeKind),
    [reportingPeriods, scopeKind]
  );
  const [scopeKey, setScopeKey] = useState(initialScope.scopeKey);
  const effectiveScopeKey = useMemo(() => {
    if (scopeKind !== "custom") return scopeKey;
    if (!customStartDate || !customEndDate) return "";
    const startDate = formatProjectDateKey(customStartDate);
    const endDate = formatProjectDateKey(customEndDate);
    return endDate >= startDate ? `custom:${startDate}:${endDate}` : "";
  }, [customEndDate, customStartDate, scopeKey, scopeKind]);
  const [result, setResult] = useState<PmKpiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const refreshRequestRef = useRef(0);
  const refreshProjectRef = useRef(onRefreshProject);
  const [showCostBreakdown, setShowCostBreakdown] = useState(false);
  const displayResult = scopeKind === "project" ? projectResult : result;

  useEffect(() => {
    refreshProjectRef.current = onRefreshProject;
  }, [onRefreshProject]);

  useEffect(() => {
    if (scopeKind === "project") {
      setScopeKey("project");
      return;
    }
    if (scopeKind === "custom") return;
    if (!periods.some((period) => period.id === scopeKey)) setScopeKey(periods[0]?.id || "");
  }, [periods, scopeKey, scopeKind]);

  const refresh = useCallback(async () => {
    const requestId = ++refreshRequestRef.current;
    if (stale) {
      setResult(null);
      return;
    }
    if (!effectiveScopeKey) {
      setResult(null);
      return;
    }
    setLoading(true);
    if (scopeKind !== "project") setResult(null);
    try {
      if (scopeKind === "project") {
        await onRefreshProject();
      } else {
        const nextResult = await loadPmKpi(
          { scopeKind, scopeKey: effectiveScopeKey, mode: "restated" },
          projectId,
        );
        if (requestId === refreshRequestRef.current) setResult(nextResult);
      }
    } finally {
      if (requestId === refreshRequestRef.current) setLoading(false);
    }
  }, [effectiveScopeKey, onRefreshProject, projectId, scopeKind, stale]);

  useEffect(() => {
    if (scopeKind === "project") return;
    void refresh();
  }, [refresh, scopeKind]);

  useEffect(() => {
    if (scopeKind !== "project" || stale) return;
    void refreshProjectRef.current();
  }, [projectId, scopeKind, stale]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handlePlanUpdate = () => void refresh();
    window.addEventListener(PM_PLAN_UPDATED_EVENT, handlePlanUpdate);
    return () => window.removeEventListener(PM_PLAN_UPDATED_EVENT, handlePlanUpdate);
  }, [refresh]);

  const applyCustomDateBoundary = (boundary: "start" | "end", value: Date | null) => {
    const next = alignDateRangeOnBoundaryChange(
      { start: customStartDate, end: customEndDate },
      boundary,
      value,
    );
    setCustomStartDate(next.start);
    setCustomEndDate(next.end);
  };

  return (
    <section className="bb-panel" data-testid="pm-kpi-panel">
      <div className="flex flex-wrap items-center gap-2 bg-surface-muted px-4 py-2">
        <div className="mr-auto"><h3 className="text-xs font-semibold text-brand-black">KPI project-менеджера</h3><p className="mt-0.5 text-[9px] text-brand-black/55">План — только из выбранной утверждённой версии; факт — по серверному ledger и затратам проекта.</p></div>
        <select value={scopeKind} onChange={(event) => setScopeKind(event.target.value as typeof scopeKind)} className="rounded border border-brand-gray px-2 py-1 text-[10px]" aria-label="Контекст KPI">
          {SCOPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        {scopeKind !== "project" && scopeKind !== "custom" && (
          <div className="min-w-0 basis-full sm:basis-auto">
            <select value={scopeKey} onChange={(event) => setScopeKey(event.target.value)} className="w-full min-w-48 max-w-full rounded border border-brand-gray px-2 py-1 text-[10px]" aria-label="Период KPI">
              {periods.map((period) => <option key={period.id} value={period.id}>{formatPmKpiReportingPeriodLabel(period)}</option>)}
            </select>
            <p className="mt-1 text-[9px] leading-4 text-brand-black/55" data-testid="pm-kpi-inclusive-range-hint">Даты «с» и «по» включены.</p>
          </div>
        )}
        {scopeKind === "custom" && (
          <div className="min-w-0 basis-full sm:basis-auto" data-testid="pm-kpi-custom-range">
            <div className="flex flex-wrap items-center gap-1">
              <InlineDatePicker
                value={customStartDate}
                onChange={(date) => applyCustomDateBoundary("start", date)}
                ariaLabel="Начало периода KPI"
                triggerClassName="h-8 min-w-[132px] justify-start text-[10px]"
                dayKeyPrefix="pm-kpi-custom-start"
              />
              <span className="text-[10px] text-brand-black/45">—</span>
              <InlineDatePicker
                value={customEndDate}
                onChange={(date) => applyCustomDateBoundary("end", date)}
                ariaLabel="Окончание периода KPI"
                triggerClassName="h-8 min-w-[132px] justify-start text-[10px]"
                dayKeyPrefix="pm-kpi-custom-end"
              />
            </div>
            <p className="mt-1 text-[9px] leading-4 text-brand-black/55" data-testid="pm-kpi-inclusive-range-hint">Даты «с» и «по» включены.</p>
          </div>
        )}
        <button type="button" onClick={() => void refresh()} disabled={loading || stale} className="rounded border border-brand-gray p-1.5 hover:bg-white disabled:opacity-50" aria-label="Обновить KPI"><RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /></button>
      </div>

      {stale ? (
        <div className="p-5" data-testid="pm-kpi-stale-state">
          <div className="rounded-lg border border-red-300 bg-red-50 p-5 text-center text-sm font-semibold text-red-800">Данные устарели · KPI скрыты до загрузки актуальной версии.</div>
        </div>
      ) : !displayResult?.available ? (
        <div className="p-5">
          <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-5 text-center">
            <div className="text-sm font-semibold text-amber-900">Корректный план не выбран</div>
            <p className="mx-auto mt-1 max-w-xl text-[10px] text-amber-900/70">Создайте и утвердите план в разделе «Планирование», затем назначьте нужную версию корректной. Числа из текущего состояния здесь не подставляются.</p>
            <button type="button" onClick={() => onOpenPlanning()} className="mt-3 inline-flex items-center gap-1 rounded bg-brand-yellow px-3 py-1.5 text-[10px] font-semibold">Открыть Планирование <ArrowRight className="h-3 w-3" /></button>
          </div>
        </div>
      ) : (
        <div className="space-y-3 p-4">
          <div className="overflow-hidden rounded-lg border border-brand-gray/70" data-testid="pm-kpi-execution-table">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-muted px-3 py-2">
              <h4 className="text-xs font-semibold text-brand-black">{scopeKind === "project" ? "Выполнение проекта" : "Выполнение периода"}</h4>
              <span className="text-[9px] text-brand-black/55">
                Источник задач: {displayResult.sources.taskPlan.name} · ревизия фиксации {displayResult.sources.taskPlan.sourceProjectRevision ?? displayResult.revision.projectRevision} · срез {formatProjectLongDate(new Date(displayResult.cutoff))}
              </span>
            </div>
            <div className="grid grid-cols-3 divide-x divide-brand-gray/60 bg-white">
              <div className="min-w-0 px-3 py-3"><div className="text-[9px] text-brand-black/50">План выполнения</div><div className="mt-1 text-lg font-bold tabular-nums">{formatPercent(displayResult.metrics.progress.plan)}</div></div>
              <div className="min-w-0 px-3 py-3"><div className="text-[9px] text-brand-black/50">Факт выполнения</div><div className="mt-1 text-lg font-bold tabular-nums">{formatPercent(displayResult.metrics.progress.fact)}</div>{displayResult.metrics.progress.fact === null && <div className="mt-1 text-[9px] leading-4 text-amber-800">недостаточно исторических данных</div>}</div>
              <div className="min-w-0 px-3 py-3"><div className="text-[9px] text-brand-black/50">Затрачено часов</div><div className="mt-1 text-lg font-bold tabular-nums">{formatHours(displayResult.metrics.costBreakdown.fact.laborHours)}</div></div>
            </div>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            <article className="rounded-xl border-2 border-brand-yellow bg-brand-yellow/10 p-4 shadow-sm" data-testid="pm-kpi-tasks">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-brand-black/60">Главная метрика периода</div>
              <h4 className="mt-1 text-xs font-semibold">Задачи, план / факт</h4>
              <div className="mt-3 text-3xl font-bold text-brand-black"><span>{displayResult.metrics.tasks.plan}</span><span className="mx-2 text-brand-black/30">/</span><span>{formatCount(displayResult.metrics.tasks.fact)}</span></div>
              <p className="mt-2 text-[10px] text-brand-black/60">Сколько задач обещали завершить и сколько действительно завершили.</p>
              {(displayResult.metrics.tasks.approvedChangeTaskIds.length > 0 || displayResult.metrics.tasks.unplannedActualTaskIds.length > 0) && <div className="mt-2 text-[9px] text-brand-black/55">Из факта: {displayResult.metrics.tasks.approvedChangeTaskIds.length} утверждённых изменений, {displayResult.metrics.tasks.unplannedActualTaskIds.length} вне плана.</div>}
            </article>
            <article className="rounded-xl border border-brand-gray/70 bg-white p-4" data-testid="pm-kpi-task-percent">
              <div className="text-[10px] text-brand-black/55">Цель всегда 100%</div><h4 className="mt-1 text-xs font-semibold">Выполнение плана задач</h4><div className="mt-3 text-3xl font-bold">{formatPercent(displayResult.metrics.taskCompletionPercent.fact)}</div><p className="mt-2 text-[10px] text-brand-black/60">Факт ÷ план. Больше 100% означает, что закрыли больше задач, чем обещали.</p>
            </article>
            <article className="rounded-xl border border-brand-gray/70 bg-white p-4" data-testid="pm-kpi-cost-per-percent">
              <div className="text-[10px] text-brand-black/55">{scopeKind === "project" ? "Накопительно по проекту" : "Только выбранный период"} · труд + сервисы</div><h4 className="mt-1 text-xs font-semibold">Стоимость 1% выполнения {scopeKind === "project" ? "проекта" : "периода"}</h4><div className="mt-3 flex items-end gap-4"><div><div className="text-[9px] text-brand-black/45">План</div><div className="text-xl font-bold">{formatMoney(displayResult.metrics.costPerProgressPercent.plan)}</div></div><div><div className="text-[9px] text-brand-black/45">Факт</div><div className="text-xl font-bold">{formatMoney(displayResult.metrics.costPerProgressPercent.fact)}</div></div></div><p className="mt-2 text-[10px] text-brand-black/60">{scopeKind === "project" ? "Накопленные затраты" : "Затраты периода"} ÷ выполнение по завершённому объёму утверждённого плана: план {formatPercent(displayResult.metrics.progress.plan)}, факт {formatPercent(displayResult.metrics.progress.fact)}.</p><button type="button" onClick={() => setShowCostBreakdown(true)} className="mt-2 inline-flex items-center gap-1 text-[9px] text-blue-700 underline underline-offset-2"><Calculator className="h-3 w-3" />Показать расчёт</button>
            </article>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-[9px] text-blue-900">
            <span>Задачи и план периода: <b>{displayResult.sources.taskPlan.name}</b> · общий scope трудоёмкости: <b>{displayResult.sources.projectPlan.name}</b> · формула {displayResult.metrics.formulaVersion}</span>
            <div className="flex gap-2"><button type="button" onClick={() => onOpenPlanning(displayResult.sources.taskPlan.id)} className="underline underline-offset-2">Открыть версию задач</button>{displayResult.sources.projectPlan.id !== displayResult.sources.taskPlan.id && <button type="button" onClick={() => onOpenPlanning(displayResult.sources.projectPlan.id)} className="underline underline-offset-2">Открыть план проекта</button>}</div>
          </div>
          {displayResult.metrics.actualCostCompleteness !== "complete" && <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[9px] text-amber-900">Полнота фактической стоимости: {displayResult.metrics.actualCostCompleteness === "legacy-undated" ? "есть старые часы без дневной разбивки" : "не для всех фактов найдена ставка"}.</div>}
          {displayResult.metrics.progress.unattributedEarnedPlannedHours > 0 && scopeKind !== "project" && <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[9px] text-amber-900">Часть выполнения нельзя точно отнести к периоду: {displayResult.metrics.progress.unattributedEarnedPlannedHours.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} плановых часов не имеют датированного факта завершения. В расчёт периода они не включены.</div>}
        </div>
      )}
      {displayResult?.available && showCostBreakdown && (
        <PmCostBreakdownDialog
          title={`Стоимость 1% · ${scopeKind === "project" ? "весь проект" : scopeKind === "custom" ? "свои даты" : periods.find((period) => period.id === scopeKey)?.label || scopeKey}`}
          subtitle={scopeKind === "project" ? "Проект: полные плановые и накопленные фактические затраты до даты сверки." : "Период: затраты внутри диапазона; выполнение подтверждается историей завершений и не выводится из часов."}
          columns={[{ label: "План", value: displayResult.metrics.costBreakdown.plan }, { label: "Факт", value: displayResult.metrics.costBreakdown.fact }]}
          onClose={() => setShowCostBreakdown(false)}
        />
      )}
    </section>
  );
}
