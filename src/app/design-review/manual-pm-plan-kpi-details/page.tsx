"use client";

import Image from "next/image";
import {
  CalendarRange,
  Clipboard,
  Clock3,
  FileLock2,
  Gauge,
  ListChecks,
  RotateCcw,
  Users,
  WalletCards,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import {
  buildManualPmPlanKpiDetailsReviewPrompt,
  createDefaultManualPmPlanKpiDetailsReviewSelection,
  MANUAL_PM_PLAN_KPI_DETAILS_REVIEW_STORAGE_KEY,
  manualPmPlanKpiDetailsReviewItems,
  normalizeManualPmPlanKpiDetailsReviewSelection,
  type ManualPmPlanKpiDetailsReviewSelection,
} from "@/lib/design-review/manualPmPlanKpiDetailsReview";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function Surface({ children }: { children: ReactNode }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
      {children}
    </div>
  );
}

function Metric({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return (
    <div className="min-w-0 rounded border border-slate-200 bg-white p-2.5">
      <div className="flex items-center gap-1 text-[9px] leading-4 text-slate-500">{icon}{label}</div>
      <div className="mt-1 text-base font-bold tabular-nums text-slate-950">{value}</div>
    </div>
  );
}

const operationalMetrics = [
  ["К завершению", "118", <ListChecks key="completion" className="h-3 w-3" />],
  ["В работе", "120", <FileLock2 key="scheduled" className="h-3 w-3" />],
  ["Плановые часы", "85,72", <Clock3 key="hours" className="h-3 w-3" />],
  ["Сотрудники", "8", <Users key="employees" className="h-3 w-3" />],
] as const;

const kpiMetrics = [
  ["Плановый прогресс проекта", "3,91%", <Gauge key="progress" className="h-3 w-3" />],
  ["Плановый бюджет", "$856.25", <WalletCards key="budget" className="h-3 w-3" />],
  ["Стоимость 1% проекта", "$218.99", <Gauge key="efficiency" className="h-3 w-3" />],
] as const;

function CurrentPeriodSelector() {
  return (
    <Surface>
      <div className="flex flex-wrap items-center gap-2 bg-slate-50 px-3 py-2">
        <span className="mr-auto text-xs font-semibold">KPI project-менеджера</span>
        <span className="rounded border border-slate-300 bg-white px-2 py-1.5 text-[10px]">Неделя</span>
        <span className="min-w-48 rounded border border-amber-400 bg-white px-2 py-1.5 text-[10px] font-medium">ОГ 26/27 · 2.2.1</span>
      </div>
      <div className="border-t border-slate-200 p-3 text-[10px] leading-4 text-slate-600">
        Даты видны только ниже, после загрузки KPI: <b>2026-08-19—2026-08-25</b>.
      </div>
    </Surface>
  );
}

function InclusivePeriodSelector() {
  return (
    <Surface>
      <div className="flex flex-wrap items-center gap-2 bg-slate-50 px-3 py-2">
        <span className="mr-auto text-xs font-semibold">KPI project-менеджера</span>
        <span className="rounded border border-slate-300 bg-white px-2 py-1.5 text-[10px]">Неделя</span>
        <select className="min-h-9 min-w-0 basis-full rounded border border-slate-400 bg-white px-2 text-[10px] text-slate-950 sm:max-w-[390px] sm:flex-1 sm:basis-auto" defaultValue="week-221" aria-label="Пример периода KPI с датами">
          <option value="week-214">ОГ 26/27 · 2.1.4 · 22.07.2026–28.07.2026</option>
          <option value="week-221">ОГ 26/27 · 2.2.1 · 19.08.2026–25.08.2026</option>
          <option value="week-222">ОГ 26/27 · 2.2.2 · 26.08.2026–01.09.2026</option>
        </select>
      </div>
      <div className="flex items-center gap-1.5 border-t border-slate-200 px-3 py-2 text-[10px] text-emerald-800">
        <CalendarRange className="h-3.5 w-3.5 shrink-0" /> Даты «с» и «по» входят в отчётный период.
      </div>
    </Surface>
  );
}

function CurrentMetricSummary() {
  return (
    <Surface>
      <div className="border-b border-slate-200 px-3 py-2 text-xs font-semibold">Проверка ручного плана</div>
      <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 sm:grid-cols-4">
        {operationalMetrics.map(([label, value, icon]) => (
          <Metric key={label} label={label} value={value} icon={icon} />
        ))}
      </div>
      <div className="border-t border-slate-200 px-3 py-2 text-[10px] text-slate-600">
        Плановые финансовые KPI здесь не показаны.
      </div>
    </Surface>
  );
}

function MetricSummaryOption({ grouped }: { grouped: boolean }) {
  const allMetrics = [...operationalMetrics, ...kpiMetrics];
  return (
    <Surface>
      <div className="border-b border-slate-200 px-3 py-2 text-xs font-semibold">Проверка ручного плана</div>
      {grouped ? (
        <>
          <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 sm:grid-cols-4">
            {operationalMetrics.map(([label, value, icon]) => (
              <Metric key={label} label={label} value={value} icon={icon} />
            ))}
          </div>
          <div className="border-t border-amber-200 bg-amber-50/70 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-[9px] font-semibold text-amber-950">
              <span>Плановые KPI выбранного периода</span>
              <span>Тот же расчёт, что в Аналитике · pm-kpi/v3</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {kpiMetrics.map(([label, value, icon]) => (
                <Metric key={label} label={label} value={value} icon={icon} />
              ))}
            </div>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 sm:grid-cols-4 xl:grid-cols-7">
          {allMetrics.map(([label, value, icon]) => (
            <Metric key={label} label={label} value={value} icon={icon} />
          ))}
        </div>
      )}
    </Surface>
  );
}

function CurrentVisual({ itemId }: { itemId: string }) {
  return itemId === "period-date-labels" ? <CurrentPeriodSelector /> : <CurrentMetricSummary />;
}

function OptionVisual({ itemId, optionId }: { itemId: string; optionId: string }) {
  if (itemId === "period-date-labels") return <InclusivePeriodSelector />;
  return <MetricSummaryOption grouped={optionId === "two-metric-bands"} />;
}

export default function ManualPmPlanKpiDetailsReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<ManualPmPlanKpiDetailsReviewSelection>(
    () => createDefaultManualPmPlanKpiDetailsReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(MANUAL_PM_PLAN_KPI_DETAILS_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeManualPmPlanKpiDetailsReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показаны рекомендуемые варианты.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        MANUAL_PM_PLAN_KPI_DETAILS_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildManualPmPlanKpiDetailsReviewPrompt(selection), [selection]);
  const selectedCount = selection.enabledItemIds.length;

  const updateEnabled = (itemId: string, enabled: boolean) => {
    setSelection((current) => ({
      ...current,
      enabledItemIds: enabled
        ? [...new Set([...current.enabledItemIds, itemId])]
        : current.enabledItemIds.filter((id) => id !== itemId),
    }));
    setStatusMessage(enabled ? "Решение добавлено в prompt." : "Решение исключено из prompt.");
  };

  const copyPrompt = async () => {
    if (!promptRef.current || selectedCount === 0) return;
    promptRef.current.focus();
    promptRef.current.select();
    try {
      await navigator.clipboard.writeText(prompt);
      promptRef.current.focus();
      promptRef.current.select();
      setStatusMessage("Prompt скопирован и оставлен выделенным целиком.");
    } catch {
      promptRef.current.focus();
      promptRef.current.select();
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f5f6f8] text-slate-950">
      <a href="#manual-pm-plan-kpi-details-review-main" className="sr-only fixed left-3 top-3 z-50 rounded bg-black px-3 py-2 text-sm text-white focus:not-sr-only">
        Перейти к содержанию
      </a>
      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-[1220px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Image src={`${basePath}/logo-bb.png`} alt="Business Booster Logo" width={84} height={38} priority className="h-auto w-[84px] shrink-0" />
            <div className="min-w-0 border-l border-slate-200 pl-3">
              <div className="truncate text-sm font-semibold">Design review · KPI ручного плана</div>
              <div className="text-[11px] text-slate-500">follow-up · 18.08.2026 · данные не меняются</div>
            </div>
          </div>
          <a href={`${basePath}/p/project-1785321373650-1145a/`} className={`inline-flex min-h-11 items-center rounded-md border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}>
            Открыть текущий проект
          </a>
        </div>
      </header>

      <main id="manual-pm-plan-kpi-details-review-main" className="mx-auto max-w-[1220px] space-y-5 px-4 py-6 sm:px-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="max-w-4xl">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700">Продуктовый checkpoint · рабочий UI ещё не изменён</div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Даты периода и KPI до фиксации плана</h1>
            <p className="mt-3 text-sm leading-6 text-slate-700">
              Связь с charter: PM должен понимать точные границы обещания и видеть его управленческий смысл до immutable записи. Даты не должны прятаться за кодом недели, а preview и Аналитика не должны считать одни и те же KPI по разным формулам.
            </p>
          </div>
          <div className="mt-4 grid gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-3"><b>Периоды:</b> week / cycle / quarter / custom</div>
            <div className="rounded-lg bg-slate-50 p-3"><b>Границы:</b> обе даты включительно</div>
            <div className="rounded-lg bg-slate-50 p-3"><b>KPI:</b> один серверный расчёт с Аналитикой</div>
          </div>
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-950">
            <FileLock2 className="mt-0.5 h-4 w-4 shrink-0" />
            Эта страница сохраняет только выбор и комментарии в localStorage браузера. Проект MBA RUS, SQLite, KPI и production не меняются.
          </div>
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-950">
            <b>Зафиксировано владельцем:</b> даты нужны для любого настроенного отчётного периода; preview обязан показать плановый прогресс проекта, плановый бюджет и стоимость 1% проекта с теми же значениями, что Аналитика.
          </div>
        </section>

        {manualPmPlanKpiDetailsReviewItems.map((item, index) => {
          const enabled = selection.enabledItemIds.includes(item.id);
          const selectedOption = selection.optionByItemId[item.id];
          return (
            <article key={item.id} className={`overflow-hidden rounded-xl border bg-white shadow-sm ${enabled ? "border-amber-400 ring-1 ring-amber-300" : "border-slate-200"}`}>
              <div className="border-b border-slate-200 p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение {index + 1} из {manualPmPlanKpiDetailsReviewItems.length}</div>
                    <h2 className="mt-2 text-lg font-semibold">{item.title}</h2>
                    <p className="mt-2 max-w-4xl text-xs leading-5 text-slate-600"><b>Scope:</b> {item.scope}</p>
                  </div>
                  <label className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs font-semibold ${enabled ? "border-amber-400 bg-[#fff3a3]" : "border-slate-300 bg-white"}`}>
                    <input type="checkbox" checked={enabled} onChange={(event) => updateEnabled(item.id, event.target.checked)} className={`h-5 w-5 accent-black ${focusRing}`} />
                    Взять в работу
                  </label>
                </div>
                <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(260px,0.42fr)_minmax(0,1.58fr)]">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Сейчас</div>
                    <p className="mt-2 text-xs leading-5 text-slate-700">{item.current}</p>
                    <p className="mt-3 text-[10px] leading-4 text-slate-500"><b>Evidence:</b> {item.source}</p>
                  </div>
                  <div className="min-w-0 rounded-lg border border-dashed border-slate-300 bg-[#fafafa] p-3">
                    <CurrentVisual itemId={item.id} />
                  </div>
                </div>
              </div>

              <div className="space-y-4 p-5 sm:p-6">
                {item.options.map((option, optionIndex) => (
                  <label key={option.id} className={`block min-w-0 cursor-pointer overflow-hidden rounded-lg border ${selectedOption === option.id ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200"} ${!enabled ? "opacity-75" : ""}`}>
                    <div className="flex gap-3 p-4">
                      <input
                        type="radio"
                        name={`option-${item.id}`}
                        value={option.id}
                        checked={selectedOption === option.id}
                        disabled={!enabled}
                        onChange={() => setSelection((current) => ({
                          ...current,
                          optionByItemId: { ...current.optionByItemId, [item.id]: option.id },
                        }))}
                        className={`mt-0.5 h-5 w-5 shrink-0 accent-black ${focusRing}`}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold">Вариант {optionIndex + 1}. {option.title}</span>
                          {option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase">Рекомендую</span>}
                        </div>
                        <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                      </div>
                    </div>
                    <div className="min-w-0 border-y border-slate-200 bg-slate-50 p-3 sm:p-4">
                      <OptionVisual itemId={item.id} optionId={option.id} />
                    </div>
                    <div className="p-4 text-[11px] leading-5 text-slate-600"><b>Компромисс:</b> {option.tradeoff}</div>
                  </label>
                ))}
              </div>

              <div className="border-t border-slate-200 px-5 py-4 sm:px-6">
                <label htmlFor={`comment-${item.id}`} className="text-xs font-semibold">Комментарий владельца к решению</label>
                <textarea
                  id={`comment-${item.id}`}
                  value={selection.commentByItemId[item.id] ?? ""}
                  onChange={(event) => setSelection((current) => ({
                    ...current,
                    commentByItemId: { ...current.commentByItemId, [item.id]: event.target.value },
                  }))}
                  rows={2}
                  placeholder="Например: формат дат или название показателя"
                  className={`mt-2 w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-base leading-6 text-black sm:text-sm ${focusRing}`}
                />
              </div>
            </article>
          );
        })}

        <section className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="manual-plan-kpi-details-prompt-title">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">Ваш выбор · {selectedCount} из {manualPmPlanKpiDetailsReviewItems.length}</div>
              <h2 id="manual-plan-kpi-details-prompt-title" className="mt-2 text-xl font-semibold text-black">Готовый prompt для нового чата</h2>
              <p className="mt-1 text-sm leading-6 text-slate-700">Отметьте решения, при необходимости оставьте комментарии и скопируйте prompt. Отправка этого prompt в текущем worktree разрешит изменение рабочего интерфейса.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => { setSelection(createDefaultManualPmPlanKpiDetailsReviewSelection()); setStatusMessage("Выбор и комментарии очищены."); }} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}>
                <RotateCcw className="h-4 w-4" /> Очистить
              </button>
              <button type="button" onClick={() => void copyPrompt()} disabled={selectedCount === 0} className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}>
                <Clipboard className="h-4 w-4" /> Скопировать prompt
              </button>
            </div>
          </div>
          <label htmlFor="manual-plan-kpi-details-implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea
            id="manual-plan-kpi-details-implementation-prompt"
            ref={promptRef}
            readOnly
            value={prompt}
            rows={Math.min(34, Math.max(12, prompt.split("\n").length))}
            className={`mt-2 w-full max-w-full resize-y overflow-x-hidden rounded-lg border border-slate-300 bg-white p-4 font-mono text-sm leading-6 text-black shadow-inner ${focusRing}`}
          />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs leading-5 text-slate-700">
            {statusMessage || (hydrated ? "Выбор и комментарии сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}
          </div>
        </section>
      </main>
    </div>
  );
}
