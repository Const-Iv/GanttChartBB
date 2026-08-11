"use client";

import Image from "next/image";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clipboard,
  Clock3,
  RefreshCcw,
  RotateCcw,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildDataConsistencyReviewPrompt,
  createDefaultDataConsistencyReviewSelection,
  DATA_CONSISTENCY_PLAN_PATH,
  DATA_CONSISTENCY_REVIEW_STORAGE_KEY,
  dataConsistencyReviewItems,
  normalizeDataConsistencyReviewSelection,
  type DataConsistencyReviewItem,
  type DataConsistencyReviewSelection,
} from "@/lib/design-review/dataConsistencyReview";

const focusClassName =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const pressClassName =
  "transition-transform active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100";

function MiniKpi({ label, value, muted = false }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className={`min-w-0 rounded-md border px-2 py-2 ${muted ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50"}`}>
      <div className="text-[8px] font-bold uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-0.5 truncate font-bold tabular-nums ${muted ? "text-red-700" : "text-slate-950"}`}>{value}</div>
    </div>
  );
}

function CurrentEvidence({ itemId }: { itemId: string }) {
  if (itemId === "calendar-timezone-visibility") {
    return (
      <div className="grid gap-2 bg-[#f5f6f8] p-3 text-[10px] text-slate-700 sm:grid-cols-2" aria-hidden="true">
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="font-bold text-slate-950">У владельца</div>
          <div className="mt-2 text-slate-500">ОГ 26/27 · 2.1.3</div>
          <div className="mt-1 text-base font-bold tabular-nums text-slate-950">05.08–11.08</div>
        </div>
        <div className="rounded-lg border border-red-200 bg-white p-3">
          <div className="font-bold text-slate-950">У коллеги</div>
          <div className="mt-2 text-slate-500">ОГ 26/27 · 2.1.3</div>
          <div className="mt-1 text-base font-bold tabular-nums text-red-700">04.08–10.08</div>
        </div>
      </div>
    );
  }

  if (itemId === "version-conflict-recovery") {
    return (
      <div className="space-y-2 bg-[#f5f6f8] p-3 text-[10px] text-slate-700" aria-hidden="true">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2">
          <span className="rounded-md bg-emerald-100 px-2 py-1 font-bold text-emerald-800">Расчёт актуален</span>
          <MiniKpi label="Прогресс" value="69,14%" />
        </div>
        <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 font-bold text-red-700">Конфликт версии · Перезагрузить</div>
        <div className="text-red-700">Противоречие: KPI выглядят достоверными, хотя business revision уже устарела.</div>
      </div>
    );
  }

  return (
    <div className="grid gap-2 bg-[#f5f6f8] p-3 text-[10px] text-slate-700 sm:grid-cols-2" aria-hidden="true">
      <MiniKpi label="Прогресс в header" value="69,14%" />
      <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
        <div className="text-[8px] font-bold uppercase tracking-wide text-slate-500">Прогресс в Analytics</div>
        <div className="mt-1 font-bold tabular-nums text-slate-950">Факт 5,05% (73,88% → 78,93%)</div>
      </div>
      <div className="sm:col-span-2 text-red-700">Одинаковое слово скрывает разные формулы: выполнение задач и расход часов.</div>
    </div>
  );
}

function OptionPreview({ optionId }: { optionId: string }) {
  if (optionId === "utc3-near-dates") {
    return (
      <div className="space-y-2 bg-[#f5f6f8] p-3 text-[10px]" aria-hidden="true">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
          <CalendarDays className="h-4 w-4 text-slate-500" />
          <span>Старт: <b>23.04.2026</b></span><span>Дедлайн: <b>29.09.2026</b></span>
          <span className="rounded-full border border-slate-300 bg-slate-50 px-2 py-1 font-bold">UTC+3</span>
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-3">
          <span>ОГ 26/27 · 2.1.3</span><span className="font-bold tabular-nums">05.08–11.08 <b className="ml-1 rounded bg-slate-100 px-1.5 py-1">UTC+3</b></span>
        </div>
      </div>
    );
  }

  if (optionId === "utc3-provenance-strip") {
    return (
      <div className="bg-[#f5f6f8] p-3 text-[10px]" aria-hidden="true">
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-blue-200 bg-blue-50 px-3 py-2 font-semibold text-blue-900">Источник: UTC+3 · revision 418 · baseline v7 · cutoff 10.08.2026</div>
          <div className="flex flex-wrap items-center gap-4 p-3"><span>Старт: <b>23.04.2026</b></span><span>Период: <b>05.08–11.08</b></span></div>
        </div>
      </div>
    );
  }

  if (optionId === "inline-stale-gate") {
    return (
      <div className="space-y-2 bg-[#f5f6f8] p-3 text-[10px]" aria-hidden="true">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-red-800">
          <div className="flex items-center gap-2 font-bold"><ShieldAlert className="h-4 w-4" /> Данные устарели · KPI: —</div>
          <div className="flex flex-wrap gap-1"><span className="rounded border border-red-300 bg-white px-2 py-1">Скачать локальную копию</span><span className="rounded bg-red-700 px-2 py-1 font-bold text-white">Загрузить актуальную версию</span></div>
        </div>
        <div className="text-slate-600">При локальных business-изменениях reload доступен после сохранения копии.</div>
      </div>
    );
  }

  if (optionId === "recovery-dialog") {
    return (
      <div className="relative bg-slate-300 p-4 text-[10px]" aria-hidden="true">
        <div className="mx-auto max-w-sm rounded-lg border border-red-300 bg-white p-3 shadow-xl">
          <div className="flex items-center gap-2 font-bold text-red-800"><ShieldAlert className="h-4 w-4" /> Версия проекта изменилась</div>
          <p className="mt-2 text-slate-600">KPI заблокированы. Сначала сохраните локальную копию или загрузите актуальную версию.</p>
          <div className="mt-3 flex flex-wrap justify-end gap-1"><span className="rounded border px-2 py-1">Скачать копию</span><span className="rounded bg-red-700 px-2 py-1 text-white">Обновить</span></div>
        </div>
      </div>
    );
  }

  if (optionId === "separate-columns") {
    return (
      <div className="bg-[#f5f6f8] p-3 text-[10px]" aria-hidden="true">
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-blue-200 bg-blue-50 px-3 py-2 text-blue-900">UTC+3 · baseline v7 · revision 418 · cutoff 10.08.2026</div>
          <div className="grid grid-cols-3 gap-px bg-slate-200">
            {[['План выполнения', '73,88%'], ['Факт выполнения', '—'], ['Затрачено часов', '110 ч 16 мин']].map(([label, value]) => <div key={label} className="bg-white p-3"><div className="text-[8px] uppercase text-slate-500">{label}</div><div className="mt-1 font-bold tabular-nums">{value}</div></div>)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#f5f6f8] p-3 text-[10px]" aria-hidden="true">
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="font-bold">Выполнение проекта</div>
        <div className="mt-2 grid grid-cols-2 gap-2"><span>План <b>73,88%</b></span><span>Факт <b>—</b></span><span className="col-span-2 border-t pt-2">Часы: план <b>110:16</b> · затрачено <b>110:16</b></span></div>
      </div>
    </div>
  );
}

function DecisionCard({
  index,
  item,
  selection,
  onEnabledChange,
  onOptionChange,
  onCommentChange,
}: {
  index: number;
  item: DataConsistencyReviewItem;
  selection: DataConsistencyReviewSelection;
  onEnabledChange: (enabled: boolean) => void;
  onOptionChange: (optionId: string) => void;
  onCommentChange: (comment: string) => void;
}) {
  const enabled = selection.enabledItemIds.includes(item.id);
  return (
    <article id={item.id} className="scroll-mt-24 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение {index + 1} · Сейчас → {item.options.length} варианта</div>
          <h2 className="mt-2 text-lg font-semibold tracking-tight text-slate-950">{item.title}</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">{item.current}</p>
        </div>
        <label className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${enabled ? "border-[#d4af00] bg-[#fff7c2]" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
          <input type="checkbox" checked={enabled} onChange={(event) => onEnabledChange(event.target.checked)} className="h-5 w-5 accent-[#ffd200]" />
          Взять в работу
        </label>
      </div>

      <div className="grid min-w-0 gap-4 p-4 lg:grid-cols-2 sm:p-5">
        <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
          <div className="border-b border-slate-200 px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Сейчас</div>
            <p className="mt-1 text-xs leading-5 text-slate-600">Факт из предоставленных скриншотов и runtime-кода.</p>
          </div>
          <CurrentEvidence itemId={item.id} />
          <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500">
            <div><span className="font-semibold text-slate-700">Затронутый scope: </span>{item.scope}</div>
            <div className="mt-2"><span className="font-semibold text-slate-700">Источник: </span>{item.source}</div>
          </div>
        </section>

        <div className="min-w-0 space-y-3">
          {item.options.map((option, optionIndex) => {
            const checked = selection.optionByItemId[item.id] === option.id;
            return (
              <label key={option.id} className={`block cursor-pointer overflow-hidden rounded-xl border bg-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${checked ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200 hover:border-slate-400"}`}>
                <div className="flex gap-3 border-b border-slate-200 px-4 py-3">
                  <input type="radio" name={`data-consistency-${item.id}`} value={option.id} checked={checked} onChange={() => onOptionChange(option.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-black" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-950">Вариант {optionIndex + 1}. {option.title}</span>
                      {option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-700">Рекомендация</span>}
                    </div>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                  </div>
                </div>
                <OptionPreview optionId={option.id} />
                <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500"><span className="font-semibold text-slate-700">Компромисс: </span>{option.tradeoff}</div>
              </label>
            );
          })}

          <label className="block rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800">
            Комментарий владельца
            <textarea value={selection.commentByItemId[item.id] ?? ""} onChange={(event) => onCommentChange(event.target.value)} rows={3} maxLength={2000} placeholder="Уточнение к выбранному варианту…" className={`mt-2 w-full max-w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-[14px] font-normal leading-6 text-black ${focusClassName}`} />
          </label>
        </div>
      </div>
    </article>
  );
}

export default function DataConsistencyReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<DataConsistencyReviewSelection>(() => createDefaultDataConsistencyReviewSelection());
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DATA_CONSISTENCY_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeDataConsistencyReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показаны рекомендуемые варианты.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(DATA_CONSISTENCY_REVIEW_STORAGE_KEY, JSON.stringify(selection));
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildDataConsistencyReviewPrompt(selection), [selection]);
  const selectedCount = selection.enabledItemIds.length;

  const updateEnabled = (itemId: string, enabled: boolean) => {
    setSelection((current) => ({ ...current, enabledItemIds: enabled ? [...new Set([...current.enabledItemIds, itemId])] : current.enabledItemIds.filter((id) => id !== itemId) }));
    setStatusMessage(enabled ? "Решение добавлено в prompt для реализации." : "Решение исключено из prompt.");
  };

  const updateOption = (itemId: string, optionId: string) => {
    setSelection((current) => ({ ...current, optionByItemId: { ...current.optionByItemId, [itemId]: optionId } }));
    setStatusMessage("Вариант обновлён и сохранён в этом браузере.");
  };

  const updateComment = (itemId: string, comment: string) => {
    setSelection((current) => ({ ...current, commentByItemId: { ...current.commentByItemId, [itemId]: comment } }));
    setStatusMessage("Комментарий сохранён локально в этом браузере.");
  };

  const resetSelection = () => {
    setSelection(createDefaultDataConsistencyReviewSelection());
    setStatusMessage("Выбор и комментарии очищены. Рекомендуемые варианты оставлены по умолчанию.");
  };

  const selectEntirePrompt = () => {
    const textarea = promptRef.current;
    if (!textarea) return null;
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    return textarea;
  };

  const copyPrompt = async () => {
    if (selectedCount === 0) {
      setStatusMessage("Сначала отметьте хотя бы одно решение «Взять в работу».");
      return;
    }
    const textarea = selectEntirePrompt();
    if (!textarea) return;
    try {
      await navigator.clipboard.writeText(textarea.value);
      selectEntirePrompt();
      setStatusMessage("Prompt скопирован и оставлен выделенным целиком.");
    } catch {
      selectEntirePrompt();
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  return (
    <div className="bb-design-scope min-h-screen overflow-x-hidden bg-[#f5f6f8] text-slate-950">
      <a href="#data-consistency-review-main" className="sr-only fixed left-3 top-3 z-50 rounded-md bg-black px-3 py-2 text-sm font-semibold text-white focus:not-sr-only">Перейти к содержанию</a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <a href={`${basePath}/design-review/`} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 ${focusClassName} ${pressClassName}`} aria-label="Назад к design review"><ArrowLeft className="h-4 w-4" /></a>
            <Image src={`${basePath}/logo-bb.png`} alt="Business Booster" width={96} height={38} className="h-9 w-auto object-contain" priority />
            <div className="min-w-0"><div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">GanttBB · focused design review</div><div className="truncate text-sm font-semibold">Единый источник цифр</div></div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px]"><span className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5">3 решения</span><span className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5">6 вариантов</span><span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-emerald-800">Данные не меняются</span></div>
        </div>
      </header>

      <main id="data-consistency-review-main" className="mx-auto max-w-[1280px] space-y-5 px-3 py-5 sm:px-6 sm:py-7">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,.75fr)] sm:p-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500"><ShieldAlert className="h-4 w-4" /> Защита доверия к данным</div>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Одна дата, одна ревизия, понятные метрики</h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">Цель GanttBB — давать руководителю проверяемую картину проекта. Здесь выбирается только способ показать уже согласованные правила: UTC+3, fail-closed при конфликте и разные названия для выполнения и часов.</p>
              <p className="mt-3 text-xs leading-5 text-slate-500">План: <code className="[overflow-wrap:anywhere] text-slate-700">{DATA_CONSISTENCY_PLAN_PATH}</code></p>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-3"><CalendarDays className="mx-auto h-5 w-5" /><div className="mt-2 text-[9px] text-slate-500">Календарь</div><b className="text-xs">UTC+3</b></div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-3"><RefreshCcw className="mx-auto h-5 w-5" /><div className="mt-2 text-[9px] text-slate-500">Ревизия</div><b className="text-xs">fail-closed</b></div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-3"><TrendingUp className="mx-auto h-5 w-5" /><div className="mt-2 text-[9px] text-slate-500">Метрики</div><b className="text-xs">разделены</b></div>
            </div>
          </div>
          <div className="border-t border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-950 sm:px-6"><b>Рекомендация:</b> взять вариант 1 во всех трёх решениях. Он делает источник цифр видимым, блокирует stale KPI и сохраняет Analytics сканируемой.</div>
        </section>

        {dataConsistencyReviewItems.map((item, index) => <DecisionCard key={item.id} index={index} item={item} selection={selection} onEnabledChange={(enabled) => updateEnabled(item.id, enabled)} onOptionChange={(optionId) => updateOption(item.id, optionId)} onCommentChange={(comment) => updateComment(item.id, comment)} />)}

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div><div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> Готовый prompt для нового чата</div><h2 className="mt-2 text-lg font-semibold">Prompt для реализации</h2><p className="mt-1 text-xs leading-5 text-slate-500">Отметьте решения, выберите ровно один вариант в каждом и при необходимости оставьте комментарий. Только отправка полученного prompt является командой на изменение рабочего интерфейса.</p></div>
            <button type="button" onClick={resetSelection} className={`flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName} ${pressClassName}`}><RotateCcw className="h-4 w-4" /> Сбросить выбор</button>
          </div>
          <div className="space-y-3 p-4 sm:p-5">
            <textarea ref={promptRef} readOnly value={prompt} aria-label="Prompt для реализации" className={`min-h-80 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black ${focusClassName}`} />
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-h-5 text-xs text-slate-600" role="status" aria-live="polite">{statusMessage || (selectedCount === 0 ? "Выбор ещё не добавлен в prompt." : `Выбрано решений: ${selectedCount}. Prompt готов.`)}</div>
              <button type="button" onClick={() => void copyPrompt()} disabled={selectedCount === 0} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#ffd200] px-4 py-2 text-sm font-semibold text-black hover:bg-[#f2c800] disabled:cursor-not-allowed disabled:opacity-45 ${focusClassName} ${pressClassName}`}><Clipboard className="h-4 w-4" /> Скопировать prompt</button>
            </div>
          </div>
        </section>
        <div className="flex items-center justify-center gap-2 pb-3 text-[10px] text-slate-500"><Clock3 className="h-3.5 w-3.5" /> Выбор хранится только в localStorage этого браузера и не меняет проект.</div>
      </main>
    </div>
  );
}
