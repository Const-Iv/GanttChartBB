"use client";

import { ArrowRight, Calculator, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { loadPmKpi } from "@/lib/api";
import PmCostBreakdownDialog from "@/app/_components/PmCostBreakdownDialog";
import type { PmKpiResponse, PmPlanScopeKind, ReportingPeriod } from "@/lib/types";

type Props = {
  projectId?: string;
  reportingPeriods: ReportingPeriod[];
  liveProjectProgressPercent: number;
  onOpenPlanning: (versionId?: string) => void;
};

const SCOPE_OPTIONS: Array<{ value: Exclude<PmPlanScopeKind, "day" | "custom">; label: string }> = [
  { value: "project", label: "Весь проект" },
  { value: "week", label: "Неделя" },
  { value: "cycle", label: "Цикл" },
  { value: "quarter", label: "Квартал" },
];

const formatMoney = (value: number | null) => value === null
  ? "—"
  : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value);

const formatPercent = (value: number | null) => value === null ? "—" : `${value.toLocaleString("ru-RU", { maximumFractionDigits: 2 })}%`;

export default function PmKpiPanel({ projectId, reportingPeriods, liveProjectProgressPercent, onOpenPlanning }: Props) {
  const [scopeKind, setScopeKind] = useState<Exclude<PmPlanScopeKind, "day" | "custom">>("project");
  const periods = useMemo(
    () => scopeKind === "project" ? [] : reportingPeriods.filter((period) => period.kind === scopeKind),
    [reportingPeriods, scopeKind]
  );
  const [scopeKey, setScopeKey] = useState("project");
  const [result, setResult] = useState<PmKpiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [showCostBreakdown, setShowCostBreakdown] = useState(false);
  const baselineProgressPercent = result?.available ? result.metrics.progress.fact : null;
  const showProjectProgressExplanation = scopeKind === "project" && baselineProgressPercent !== null &&
    Math.abs(liveProjectProgressPercent - baselineProgressPercent) >= 0.01;

  useEffect(() => {
    if (scopeKind === "project") {
      setScopeKey("project");
      return;
    }
    if (!periods.some((period) => period.id === scopeKey)) setScopeKey(periods[0]?.id || "");
  }, [periods, scopeKey, scopeKind]);

  const refresh = async () => {
    if (!scopeKey) {
      setResult(null);
      return;
    }
    setLoading(true);
    try {
      setResult(await loadPmKpi({ scopeKind, scopeKey, mode: "restated" }, projectId));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, scopeKind, scopeKey]);

  return (
    <section className="bb-panel" data-testid="pm-kpi-panel">
      <div className="flex flex-wrap items-center gap-2 bg-surface-muted px-4 py-2">
        <div className="mr-auto"><h3 className="text-xs font-semibold text-brand-black">KPI project-менеджера</h3><p className="mt-0.5 text-[9px] text-brand-black/55">План — только из выбранной утверждённой версии; факт — по серверному ledger и затратам проекта.</p></div>
        <select value={scopeKind} onChange={(event) => setScopeKind(event.target.value as typeof scopeKind)} className="rounded border border-brand-gray px-2 py-1 text-[10px]" aria-label="Контекст KPI">
          {SCOPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        {scopeKind !== "project" && <select value={scopeKey} onChange={(event) => setScopeKey(event.target.value)} className="min-w-48 rounded border border-brand-gray px-2 py-1 text-[10px]" aria-label="Период KPI">{periods.map((period) => <option key={period.id} value={period.id}>{period.label}</option>)}</select>}
        <button type="button" onClick={() => void refresh()} disabled={loading} className="rounded border border-brand-gray p-1.5 hover:bg-white disabled:opacity-50" aria-label="Обновить KPI"><RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /></button>
      </div>

      {!result?.available ? (
        <div className="p-5">
          <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-5 text-center">
            <div className="text-sm font-semibold text-amber-900">Корректный план не выбран</div>
            <p className="mx-auto mt-1 max-w-xl text-[10px] text-amber-900/70">Создайте и утвердите план в разделе «Планирование», затем назначьте нужную версию корректной. Числа из текущего состояния здесь не подставляются.</p>
            <button type="button" onClick={() => onOpenPlanning()} className="mt-3 inline-flex items-center gap-1 rounded bg-brand-yellow px-3 py-1.5 text-[10px] font-semibold">Открыть Планирование <ArrowRight className="h-3 w-3" /></button>
          </div>
        </div>
      ) : (
        <div className="space-y-3 p-4">
          <div className="grid gap-3 lg:grid-cols-3">
            <article className="rounded-xl border-2 border-brand-yellow bg-brand-yellow/10 p-4 shadow-sm" data-testid="pm-kpi-tasks">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-brand-black/60">Главная метрика периода</div>
              <h4 className="mt-1 text-xs font-semibold">Задачи, план / факт</h4>
              <div className="mt-3 text-3xl font-bold text-brand-black"><span>{result.metrics.tasks.plan}</span><span className="mx-2 text-brand-black/30">/</span><span>{result.metrics.tasks.fact}</span></div>
              <p className="mt-2 text-[10px] text-brand-black/60">Сколько задач обещали завершить и сколько действительно завершили.</p>
              {(result.metrics.tasks.approvedChangeTaskIds.length > 0 || result.metrics.tasks.unplannedActualTaskIds.length > 0) && <div className="mt-2 text-[9px] text-brand-black/55">Из факта: {result.metrics.tasks.approvedChangeTaskIds.length} утверждённых изменений, {result.metrics.tasks.unplannedActualTaskIds.length} вне плана.</div>}
            </article>
            <article className="rounded-xl border border-brand-gray/70 bg-white p-4" data-testid="pm-kpi-task-percent">
              <div className="text-[10px] text-brand-black/55">Цель всегда 100%</div><h4 className="mt-1 text-xs font-semibold">Выполнение плана задач</h4><div className="mt-3 text-3xl font-bold">{formatPercent(result.metrics.taskCompletionPercent.fact)}</div><p className="mt-2 text-[10px] text-brand-black/60">Факт ÷ план. Больше 100% означает, что закрыли больше задач, чем обещали.</p>
            </article>
            <article className="rounded-xl border border-brand-gray/70 bg-white p-4" data-testid="pm-kpi-cost-per-percent">
              <div className="text-[10px] text-brand-black/55">{scopeKind === "project" ? "Накопительно по проекту" : "Только выбранный период"} · труд + сервисы</div><h4 className="mt-1 text-xs font-semibold">Стоимость 1% прогресса {scopeKind === "project" ? "проекта" : "периода"}</h4><div className="mt-3 flex items-end gap-4"><div><div className="text-[9px] text-brand-black/45">План</div><div className="text-xl font-bold">{formatMoney(result.metrics.costPerProgressPercent.plan)}</div></div><div><div className="text-[9px] text-brand-black/45">Факт</div><div className="text-xl font-bold">{formatMoney(result.metrics.costPerProgressPercent.fact)}</div></div></div><p className="mt-2 text-[10px] text-brand-black/60">{scopeKind === "project" ? "Накопленные затраты" : "Затраты периода"} ÷ прогресс по трудоёмкости относительно утверждённого плана: план {formatPercent(result.metrics.progress.plan)}, факт {formatPercent(result.metrics.progress.fact)}.</p>{showProjectProgressExplanation && <div data-testid="pm-kpi-progress-scope-note" className="mt-2 rounded border border-brand-yellow bg-brand-yellow/15 px-2 py-1.5 text-[9px] text-brand-black/70"><b>{formatPercent(baselineProgressPercent)}</b> — прогресс по составу утверждённого плана «{result.sources.projectPlan.name}»; именно он участвует в стоимости 1%. В верхней плашке <b>{formatPercent(liveProjectProgressPercent)}</b> — оперативный прогресс текущего состава задач.</div>}<button type="button" onClick={() => setShowCostBreakdown(true)} className="mt-2 inline-flex items-center gap-1 text-[9px] text-blue-700 underline underline-offset-2"><Calculator className="h-3 w-3" />Показать расчёт</button>
            </article>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-[9px] text-blue-900">
            <span>Задачи и план периода: <b>{result.sources.taskPlan.name}</b> · общий scope трудоёмкости: <b>{result.sources.projectPlan.name}</b> · формула {result.metrics.formulaVersion}</span>
            <div className="flex gap-2"><button type="button" onClick={() => onOpenPlanning(result.sources.taskPlan.id)} className="underline underline-offset-2">Открыть версию задач</button>{result.sources.projectPlan.id !== result.sources.taskPlan.id && <button type="button" onClick={() => onOpenPlanning(result.sources.projectPlan.id)} className="underline underline-offset-2">Открыть план проекта</button>}</div>
          </div>
          {result.metrics.actualCostCompleteness !== "complete" && <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[9px] text-amber-900">Полнота фактической стоимости: {result.metrics.actualCostCompleteness === "legacy-undated" ? "есть старые часы без дневной разбивки" : "не для всех фактов найдена ставка"}.</div>}
          {result.metrics.progress.unattributedEarnedPlannedHours > 0 && scopeKind !== "project" && <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[9px] text-amber-900">Часть earned progress нельзя точно отнести к периоду: {result.metrics.progress.unattributedEarnedPlannedHours.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} плановых часов не имеют датированного факта. В расчёт периода они не включены.</div>}
        </div>
      )}
      {result?.available && showCostBreakdown && (
        <PmCostBreakdownDialog
          title={`Стоимость 1% · ${scopeKind === "project" ? "весь проект" : periods.find((period) => period.id === scopeKey)?.label || scopeKey}`}
          subtitle={scopeKind === "project" ? "Проект: полные плановые и накопленные фактические затраты до даты сверки." : "Период: только затраты внутри диапазона; earned progress восстановлен по датированным фактическим часам, а не равен им."}
          columns={[{ label: "План", value: result.metrics.costBreakdown.plan }, { label: "Факт", value: result.metrics.costBreakdown.fact }]}
          onClose={() => setShowCostBreakdown(false)}
        />
      )}
    </section>
  );
}
