"use client";

import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clipboard,
  Cloud,
  LoaderCircle,
  RotateCcw,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildSaveCalculationStatusReviewPrompt,
  createDefaultSaveCalculationStatusReviewSelection,
  normalizeSaveCalculationStatusReviewSelection,
  SAVE_CALCULATION_STATUS_PLAN,
  SAVE_CALCULATION_STATUS_REVIEW_STORAGE_KEY,
  saveCalculationStatusReviewItem,
  type SaveCalculationStatusReviewSelection,
} from "@/lib/design-review/saveCalculationStatusReview";

const focusClassName =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function CalculationBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded bg-emerald-100 font-semibold text-emerald-800 ${compact ? "px-2 py-1 text-[9px]" : "px-2.5 py-1.5 text-[10px]"}`}>
      <Check className="h-3.5 w-3.5" aria-hidden="true" />
      Расчёт актуален
    </span>
  );
}

function HeaderFrame({ children, note }: { children: React.ReactNode; note: string }) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
      <div className="flex min-w-0 gap-1 overflow-hidden border-b border-slate-200 px-2 py-1.5 text-[8px] font-medium">
        {['Гант', 'Таймлайн', 'Каталог', 'Бюджет', 'Планирование'].map((tab) => (
          <span key={tab} className={`shrink-0 rounded px-1.5 py-1 ${tab === 'Каталог' ? 'bg-[#ffd200] text-black' : 'text-slate-500'}`}>{tab}</span>
        ))}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 px-2 py-2">
        {children}
        <span className="text-[9px] text-slate-500">Старт: <b className="text-slate-900">23.04.2026</b></span>
        <span className="rounded bg-red-50 px-2 py-1 text-[9px] text-red-700">Дедлайн: <b>16.09.2026</b></span>
      </div>
      <div className="border-t border-slate-200 bg-slate-50 px-2 py-1.5 text-[8px] leading-4 text-slate-600">{note}</div>
    </div>
  );
}

function CurrentVisual() {
  return (
    <HeaderFrame note="Два конкурирующих слоя; второй появляется даже при сохранении выбранной вкладки.">
      <CalculationBadge />
      <span className="basis-full rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[9px] text-amber-800">Есть изменения</span>
    </HeaderFrame>
  );
}

function CompoundStatusVisual() {
  return (
    <HeaderFrame note="Один стабильный контейнер; две независимые подписи. Ошибка остаётся отдельным recovery-state.">
      <span className="inline-flex overflow-hidden rounded border border-slate-200 bg-white">
        <span className="inline-flex items-center gap-1.5 bg-emerald-100 px-2 py-1.5 text-[9px] font-semibold text-emerald-800"><Check className="h-3 w-3" />Расчёт актуален</span>
        <span className="inline-flex items-center gap-1 border-l border-slate-200 px-2 py-1.5 text-[9px] font-medium text-slate-600"><LoaderCircle className="h-3 w-3 animate-spin motion-reduce:animate-none" />Сохраняем вид…</span>
      </span>
    </HeaderFrame>
  );
}

function SingleLabelVisual() {
  return (
    <HeaderFrame note="Самый короткий layout, но зелёный recalculate-control обозначает сразу две разные гарантии.">
      <span className="inline-flex items-center gap-1.5 rounded bg-emerald-100 px-2.5 py-1.5 text-[9px] font-semibold text-emerald-800"><LoaderCircle className="h-3 w-3 animate-spin motion-reduce:animate-none" />Расчёт актуален · Сохраняем…</span>
    </HeaderFrame>
  );
}

function QuietIconVisual() {
  return (
    <HeaderFrame note="Иконка не двигает layout; полная подпись появляется только при долгом сохранении или ошибке.">
      <CalculationBadge />
      <span className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-500" title="Сохраняем представление"><Cloud className="h-3.5 w-3.5" /></span>
    </HeaderFrame>
  );
}

function OptionVisual({ optionId }: { optionId: string }) {
  if (optionId === "single-label") return <SingleLabelVisual />;
  if (optionId === "quiet-save-icon") return <QuietIconVisual />;
  return <CompoundStatusVisual />;
}

export default function SaveCalculationStatusReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<SaveCalculationStatusReviewSelection>(() =>
    createDefaultSaveCalculationStatusReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SAVE_CALCULATION_STATUS_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeSaveCalculationStatusReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показан рекомендуемый вариант без opt-in.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(SAVE_CALCULATION_STATUS_REVIEW_STORAGE_KEY, JSON.stringify(selection));
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const item = saveCalculationStatusReviewItem;
  const enabled = selection.enabledItemIds.includes(item.id);
  const selectedOptionId = selection.optionByItemId[item.id];
  const prompt = useMemo(() => buildSaveCalculationStatusReviewPrompt(selection), [selection]);

  const updateEnabled = (nextEnabled: boolean) => {
    setSelection((current) => ({ ...current, enabledItemIds: nextEnabled ? [item.id] : [] }));
    setStatusMessage(nextEnabled ? "Решение добавлено в prompt для реализации." : "Решение исключено из prompt.");
  };
  const updateOption = (optionId: string) => {
    setSelection((current) => ({ ...current, optionByItemId: { [item.id]: optionId } }));
    setStatusMessage("Вариант обновлён и сохранён в этом браузере.");
  };
  const updateComment = (comment: string) => {
    setSelection((current) => ({ ...current, commentByItemId: { [item.id]: comment } }));
    setStatusMessage("Комментарий сохранён локально в этом браузере.");
  };
  const resetSelection = () => {
    setSelection(createDefaultSaveCalculationStatusReviewSelection());
    setStatusMessage("Opt-in и комментарий очищены. Рекомендуемый вариант оставлен выбранным.");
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
    if (!enabled) {
      setStatusMessage("Сначала отметьте решение «Взять в работу».");
      return;
    }
    const textarea = selectEntirePrompt();
    if (!textarea) return;
    const promptSnapshot = textarea.value;
    try {
      await navigator.clipboard.writeText(promptSnapshot);
      selectEntirePrompt();
      setStatusMessage("Prompt скопирован и оставлен выделенным целиком.");
    } catch {
      selectEntirePrompt();
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f4f4f1] text-slate-950">
      <a href="#save-calculation-status-main" className="sr-only fixed start-3 top-3 z-50 rounded bg-black px-3 py-2 text-sm text-white focus:not-sr-only">Перейти к решению</a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3">
          <div className="min-w-0"><div className="truncate text-sm font-semibold">Расчёт + автосохранение</div><div className="text-[11px] text-slate-500">Focused design review · 19.08.2026</div></div>
          <a href={`${basePath}/`} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName}`}><ArrowLeft className="h-4 w-4" />GanttBB</a>
        </div>
      </header>

      <main id="save-calculation-status-main" className="mx-auto max-w-[1180px] space-y-6 px-3 py-5 sm:px-6 sm:py-8">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-7">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#fff3a3] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-800"><Cloud className="h-3.5 w-3.5" />UI checkpoint перед реализацией</div>
              <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">Как убрать плашку сохранения, не потеряв доверие к данным</h1>
              <p className="mt-3 max-w-4xl text-sm leading-6 text-slate-600 sm:text-base sm:leading-7">Расчёт и сохранение — независимые состояния. Ниже один продуктовый выбор: оставить их раздельно читаемыми, но собрать в одном стабильном месте header. В prompt попадёт только явно отмеченный вариант.</p>
            </div>
            <aside className="rounded-xl bg-slate-950 p-4 text-white">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/60">Связь с charter</div>
              <p className="mt-2 text-sm font-semibold leading-6">Меньше шума при навигации, без ослабления безопасного сохранения и достоверности расчёта.</p>
              <p className="mt-3 text-xs leading-5 text-white/65">Review не меняет `/gant`, API, backend, SQLite или production. Он сохраняет только ваш выбор в localStorage этого браузера.</p>
            </aside>
          </div>
        </section>

        <article data-testid={`review-item-${item.id}`} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
            <div className="min-w-0"><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение 1 · Сейчас → {item.options.length} варианта</div><h2 className="mt-2 text-lg font-semibold">{item.title}</h2><p className="mt-1 max-w-4xl text-sm leading-6 text-slate-600">{item.why}</p></div>
            <label className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${enabled ? "border-[#d4af00] bg-[#fff7c2]" : "border-slate-200 bg-white hover:bg-slate-50"}`}><input type="checkbox" checked={enabled} onChange={(event) => updateEnabled(event.target.checked)} className="h-5 w-5 accent-[#ffd200]" />Взять в работу</label>
          </div>

          <div className="grid min-w-0 gap-4 border-t border-slate-200 bg-[#fafaf8] p-4 xl:grid-cols-[minmax(260px,0.72fr)_minmax(0,1.28fr)] sm:p-5">
            <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="p-4"><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Сейчас</div><p className="mt-1 text-xs leading-5 text-slate-700">{item.current}</p></div>
              <div className="border-y border-slate-200 bg-slate-100 p-3"><CurrentVisual /></div>
              <div className="space-y-2 p-4 text-[11px] leading-5 text-slate-500"><div><b className="text-slate-700">Затронутый scope: </b>{item.scope}</div><div><b className="text-slate-700">Evidence: </b>{item.evidence}</div><code className="block [overflow-wrap:anywhere] text-[10px]">{item.source}</code></div>
            </section>

            <div className="min-w-0 space-y-3">
              {item.options.map((option, optionIndex) => {
                const checked = selectedOptionId === option.id;
                return (
                  <label key={option.id} data-testid={`review-option-${option.id}`} className={`block cursor-pointer overflow-hidden rounded-xl border bg-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${checked ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200 hover:border-slate-400"}`}>
                    <div className="flex gap-3 p-4"><input type="radio" name="save-calculation-status-option" value={option.id} checked={checked} onChange={() => updateOption(option.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-black" /><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">Вариант {optionIndex + 1}. {option.title}</span>{option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-700">Рекомендую</span>}</div><p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p></div></div>
                    <div className="border-y border-slate-200 bg-slate-100 p-3"><OptionVisual optionId={option.id} /></div>
                    <div className="p-4 text-[11px] leading-5 text-slate-500"><b className="text-slate-700">Компромисс: </b>{option.tradeoff}</div>
                  </label>
                );
              })}
              <label className="block rounded-xl border border-slate-200 bg-white p-3 text-xs font-semibold text-slate-800">Комментарий владельца<textarea value={selection.commentByItemId[item.id] ?? ""} onChange={(event) => updateComment(event.target.value)} rows={3} maxLength={2000} placeholder="Например: ошибку оставить отдельной строкой…" className={`mt-2 w-full max-w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-[16px] font-normal leading-6 text-black sm:text-[14px] ${focusClassName}`} /></label>
            </div>
          </div>
        </article>

        <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="save-calculation-status-prompt-title">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between"><div><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-700">Ваш выбор · {enabled ? 1 : 0} из 1</div><h2 id="save-calculation-status-prompt-title" className="mt-2 text-xl font-semibold text-black">Готовый prompt для нового чата</h2><p className="mt-1 max-w-3xl text-sm leading-6 text-slate-700">Отправка prompt в новом чате этого worktree разрешает только выбранное UI-изменение. До этого рабочий интерфейс не меняется.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={resetSelection} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-100 ${focusClassName}`}><RotateCcw className="h-4 w-4" />Очистить</button><button type="button" onClick={copyPrompt} className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] ${focusClassName}`}><Clipboard className="h-4 w-4" />Скопировать prompt</button></div></div>
          <label htmlFor="save-calculation-status-implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea id="save-calculation-status-implementation-prompt" data-testid="save-calculation-status-implementation-prompt" ref={promptRef} readOnly value={prompt} rows={Math.min(34, Math.max(12, prompt.split("\n").length))} className={`mt-2 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black shadow-inner ${focusClassName}`} />
          <div role="status" aria-live="polite" data-testid="review-status" className="mt-3 min-h-5 text-xs text-slate-700">{statusMessage || (hydrated ? "Выбор и комментарий сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}</div>
        </section>

        <section className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"><div className="flex items-start gap-2"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><div><div className="text-xs font-semibold">Неприкосновенный safety-слой</div><p className="mt-1 text-xs leading-5">Ошибка сохранения и конфликт версии не становятся «тихими»: остаются заметными, с «Повторить», скачиванием локальной копии и загрузкой актуальной версии.</p></div></div></section>
        <footer className="flex flex-wrap items-center justify-between gap-3 px-1 pb-4 text-[11px] text-slate-500"><span>Source: {SAVE_CALCULATION_STATUS_PLAN} + current source/runtime evidence</span><span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" />Production data untouched</span></footer>
      </main>
    </div>
  );
}
