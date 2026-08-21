"use client";

import {
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Clipboard,
  Download,
  FileUp,
  Loader2,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildRevisionSafeNamedStateReviewPrompt,
  createDefaultRevisionSafeNamedStateReviewSelection,
  normalizeRevisionSafeNamedStateReviewSelection,
  REVISION_SAFE_NAMED_STATE_PLAN,
  REVISION_SAFE_NAMED_STATE_REVIEW_STORAGE_KEY,
  revisionSafeNamedStateReviewItem,
  type RevisionSafeNamedStateReviewSelection,
} from "@/lib/design-review/revisionSafeNamedStateReview";

const focusClassName =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function ImportToolbarPreview({ checking = false }: { checking?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
      <div className="mb-2 flex items-center justify-between text-[9px]">
        <b>Бюджет</b>
        <span className="text-slate-500">Проект MBA RUS</span>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-[9px]">
        <span className="rounded-md border border-slate-300 px-2 py-1.5">Импорт выплат</span>
        <span className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 font-semibold">
          {checking
            ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            : <FileUp className="h-3.5 w-3.5" aria-hidden="true" />}
          {checking ? "Проверяю состояние…" : "Импорт Time Doctor"}
        </span>
        <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5">Подключить Time Doctor</span>
      </div>
    </div>
  );
}

function RecoveryActionsPreview({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`grid gap-2 ${compact ? "grid-cols-1" : "sm:grid-cols-2"}`}>
      <span className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-red-200 bg-white px-2 py-1.5 text-[9px] font-semibold text-red-800">
        <Download className="h-3.5 w-3.5" aria-hidden="true" />Скачать локальную копию
      </span>
      <span className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-red-200 bg-white px-2 py-1.5 text-[9px] font-semibold text-red-800">
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />Загрузить актуальную версию
      </span>
    </div>
  );
}

function CurrentVisual() {
  return (
    <div className="space-y-2">
      <ImportToolbarPreview />
      <div className="flex items-center justify-center gap-2 text-[9px] text-slate-500">
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        Сразу открывается системный выбор CSV
      </div>
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-3 text-center text-[9px] text-slate-500">
        Проверки projectRevision до выбора файла нет
      </div>
    </div>
  );
}

function TwoStageImportVisual() {
  return (
    <div className="space-y-3">
      <div className="grid gap-2 text-[9px] sm:grid-cols-2">
        <div className="rounded-lg border border-slate-950 bg-slate-950 p-2.5 text-white">
          <div className="font-semibold">1. Проверить состояние</div>
          <div className="mt-1 leading-4 text-white/65">Завершить pending writes и сверить projectRevision.</div>
        </div>
        <div className="rounded-lg border border-slate-300 bg-white p-2.5">
          <div className="font-semibold">2. Открыть обычный импорт</div>
          <div className="mt-1 leading-4 text-slate-500">Только после подтверждённого совпадения ревизии.</div>
        </div>
      </div>
      <ImportToolbarPreview checking />
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-[9px] text-emerald-950">
          <div className="flex items-center gap-1.5 font-semibold"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />Ревизия совпадает</div>
          <p className="mt-1 leading-4">Без второго подтверждения открывается текущий выбор CSV и стандартный import flow.</p>
        </div>
        <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-[9px] text-red-950">
          <div className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />Данные изменились на сервере</div>
          <p className="mt-1 leading-4">Выбор CSV и импорт пока не открываются.</p>
          <div className="mt-2"><RecoveryActionsPreview compact /></div>
        </div>
      </div>
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-2.5 text-[9px] leading-4 text-slate-600">
        После «Загрузить актуальную версию» пользователь повторно нажимает «Импорт Time Doctor». Скачивание локальной копии само по себе импорт не разблокирует.
      </div>
    </div>
  );
}

function OptionVisual() {
  return <TwoStageImportVisual />;
}

export default function RevisionSafeNamedStateReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<RevisionSafeNamedStateReviewSelection>(() =>
    createDefaultRevisionSafeNamedStateReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(REVISION_SAFE_NAMED_STATE_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeRevisionSafeNamedStateReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показан рекомендуемый вариант без opt-in.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        REVISION_SAFE_NAMED_STATE_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const item = revisionSafeNamedStateReviewItem;
  const enabled = selection.enabledItemIds.includes(item.id);
  const selectedOptionId = selection.optionByItemId[item.id];
  const prompt = useMemo(() => buildRevisionSafeNamedStateReviewPrompt(selection), [selection]);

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
    setSelection(createDefaultRevisionSafeNamedStateReviewSelection());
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
      <a href="#revision-safe-named-state-main" className="sr-only fixed start-3 top-3 z-50 rounded bg-black px-3 py-2 text-sm text-white focus:not-sr-only">Перейти к решению</a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3">
          <div className="min-w-0"><div className="truncate text-sm font-semibold">Проверка состояния перед импортом</div><div className="text-[11px] text-slate-500">Corrected design review · 21.08.2026</div></div>
          <a href={`${basePath}/`} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName}`}><ArrowLeft className="h-4 w-4" aria-hidden="true" />GanttBB</a>
        </div>
      </header>

      <main id="revision-safe-named-state-main" className="mx-auto max-w-[1180px] space-y-6 px-3 py-5 sm:px-6 sm:py-8">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-7">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#fff3a3] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-800"><FileUp className="h-3.5 w-3.5" aria-hidden="true" />UI checkpoint перед реализацией</div>
              <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">Сначала проверить состояние, затем открыть импорт</h1>
              <p className="mt-3 max-w-4xl text-sm leading-6 text-slate-600 sm:text-base sm:leading-7">Связь с charter: импорт меняет рабочие данные только из актуальной версии проекта. Устаревшая вкладка сначала получает безопасный путь сохранить локальную копию или загрузить серверную версию.</p>
            </div>
            <aside className="rounded-xl bg-slate-950 p-4 text-white"><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/60">Корректировка владельца</div><p className="mt-2 text-sm font-semibold leading-6">Старые варианты conflict-state в окне сохранения отклонены. Новый путь состоит из двух последовательных этапов.</p><p className="mt-3 text-xs leading-5 text-white/65">Этот review фиксирует точное поведение точки входа. Рабочий `/gant`, API, SQLite и production здесь не меняются.</p></aside>
          </div>
        </section>

        <article data-testid={`review-item-${item.id}`} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
            <div className="min-w-0"><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение 1 · Сейчас → {item.options.length} новый сценарий</div><h2 className="mt-2 text-lg font-semibold">{item.title}</h2><p className="mt-1 max-w-4xl text-sm leading-6 text-slate-600">{item.why}</p></div>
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
                    <div className="flex gap-3 p-4"><input type="radio" name="revision-safe-named-state-option" value={option.id} checked={checked} onChange={() => updateOption(option.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-black" /><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">Вариант {optionIndex + 1}. {option.title}</span>{option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-700">Рекомендую</span>}</div><p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p></div></div>
                    <div className="border-y border-slate-200 bg-slate-100 p-3"><OptionVisual /></div>
                    <div className="p-4 text-[11px] leading-5 text-slate-500"><b className="text-slate-700">Компромисс: </b>{option.tradeoff}</div>
                  </label>
                );
              })}
              <label className="block rounded-xl border border-slate-200 bg-white p-3 text-xs font-semibold text-slate-800">Комментарий владельца<textarea value={selection.commentByItemId[item.id] ?? ""} onChange={(event) => updateComment(event.target.value)} rows={3} maxLength={2000} placeholder="Например: после загрузки актуальной версии не запускать импорт автоматически…" className={`mt-2 w-full max-w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-[16px] font-normal leading-6 text-black sm:text-[14px] ${focusClassName}`} /></label>
            </div>
          </div>
        </article>

        <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="revision-safe-named-state-prompt-title">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between"><div><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-700">Ваш выбор · {enabled ? 1 : 0} из 1</div><h2 id="revision-safe-named-state-prompt-title" className="mt-2 text-xl font-semibold text-black">Готовый prompt для нового чата</h2><p className="mt-1 max-w-3xl text-sm leading-6 text-slate-700">Отметка «Взять в работу» и выбранный вариант формируют точное разрешение на UI-часть согласованного плана.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={resetSelection} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-100 ${focusClassName}`}><RotateCcw className="h-4 w-4" aria-hidden="true" />Очистить</button><button type="button" onClick={copyPrompt} className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] ${focusClassName}`}><Clipboard className="h-4 w-4" aria-hidden="true" />Скопировать prompt</button></div></div>
          <label htmlFor="revision-safe-named-state-implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea id="revision-safe-named-state-implementation-prompt" data-testid="revision-safe-named-state-implementation-prompt" ref={promptRef} readOnly value={prompt} rows={Math.min(34, Math.max(12, prompt.split("\n").length))} className={`mt-2 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black shadow-inner ${focusClassName}`} />
          <div role="status" aria-live="polite" data-testid="review-status" className="mt-3 min-h-5 text-xs text-slate-700">{statusMessage || (hydrated ? "Выбор и комментарий сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}</div>
        </section>

        <section className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"><div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><div><div className="text-xs font-semibold">Неприкосновенный safety-слой</div><p className="mt-1 text-xs leading-5">При расхождении file picker и импорт не запускаются. «Скачать локальную копию» не снимает конфликт; «Загрузить актуальную версию» требует явного действия и нового нажатия на импорт.</p></div></div></section>
        <footer className="flex flex-wrap items-center justify-between gap-3 px-1 pb-4 text-[11px] text-slate-500"><span>Source: {REVISION_SAFE_NAMED_STATE_PLAN} + current source/runtime evidence</span><span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />Production data untouched</span></footer>
      </main>
    </div>
  );
}
