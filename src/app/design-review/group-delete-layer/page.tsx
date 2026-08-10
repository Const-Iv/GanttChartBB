"use client";

import {
  ArrowLeft,
  CheckCircle2,
  Clipboard,
  Layers3,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildGroupDeleteLayerReviewPrompt,
  createDefaultGroupDeleteLayerReviewSelection,
  GROUP_DELETE_LAYER_REVIEW_STORAGE_KEY,
  groupDeleteLayerReviewItems,
  normalizeGroupDeleteLayerReviewSelection,
  type GroupDeleteLayerReviewSelection,
} from "@/lib/design-review/groupDeleteLayerReview";

const focusClassName =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const pressClassName =
  "transition-transform active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100";

function TimelineHeader() {
  return (
    <div className="absolute inset-x-0 top-[78px] grid h-11 grid-cols-5 border-y border-slate-300 bg-white text-center text-[9px] font-semibold text-slate-800 shadow-sm">
      {["23.04", "24.04", "25.04", "26.04", "27.04"].map((date) => (
        <div key={date} className="border-r border-slate-200 px-1 py-2 last:border-r-0">
          {date}
          <div className="text-[8px] font-normal text-slate-400">пт</div>
        </div>
      ))}
    </div>
  );
}

function DialogSurface({ native }: { native?: boolean }) {
  return (
    <div className="absolute left-1/2 top-5 w-[min(82%,280px)] -translate-x-1/2 rounded-lg bg-white p-4 text-left shadow-xl">
      <div className="text-sm font-bold text-slate-950">Удалить группу?</div>
      <div className="mt-1 text-[9px] text-slate-500">Группа «Курс 1». Внутри 4 задачи.</div>
      <div className="mt-3 space-y-2 text-[9px] text-slate-700">
        <div>◉ Удалить группу и задачи</div>
        <div>○ Вынести из группы (создать новую)</div>
        <div>○ Переместить в другую группу</div>
      </div>
      <div className="mt-3 rounded border border-red-200 bg-red-50 p-2 text-[8px] text-red-700">
        Удаление необратимо. Данные восстановить нельзя.
      </div>
      <div className="mt-3 flex justify-end gap-2 text-[8px]">
        <span className="rounded border border-slate-200 px-2 py-1">Отменить</span>
        <span className="rounded bg-red-400 px-2 py-1 text-white">Удалить группу</span>
      </div>
      {native && (
        <div className="mt-2 text-[8px] font-semibold text-emerald-700">
          Browser top layer · Escape · focus trap
        </div>
      )}
    </div>
  );
}

function LayerPreview({ variantId }: { variantId: string }) {
  const current = variantId === "current";
  const native = variantId === "native-dialog-top-layer";

  return (
    <div className="min-h-72 bg-[#eef0f3] p-3 sm:p-5" aria-hidden="true">
      <div className="relative mx-auto h-64 max-w-[560px] overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
        <div className="grid grid-cols-[120px_1fr] border-b border-slate-200 bg-slate-50 px-3 py-2 text-[9px] font-semibold text-slate-700">
          <span>Иерархия</span>
          <span className="text-right">Карта проекта</span>
        </div>
        <div className="space-y-3 px-3 py-4 text-[9px] text-slate-500">
          <div className="h-5 rounded bg-slate-100" />
          <div className="h-5 rounded bg-slate-100" />
          <div className="h-5 rounded bg-slate-100" />
          <div className="h-5 rounded bg-slate-100" />
        </div>

        {current ? (
          <>
            <div className="absolute inset-0 z-20 bg-black/40" />
            <div className="absolute inset-0 z-20"><DialogSurface /></div>
            <div className="z-30"><TimelineHeader /></div>
          </>
        ) : (
          <>
            <div className="z-10"><TimelineHeader /></div>
            <div className="absolute inset-0 z-30 bg-black/40" />
            <div className="absolute inset-0 z-30"><DialogSurface native={native} /></div>
          </>
        )}

        <div className={`absolute bottom-2 left-2 z-40 rounded px-2 py-1 text-[8px] font-bold ${current ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"}`}>
          {current
            ? "BUG: header = dialog layer 50"
            : native
              ? "Вариант 2: browser top layer"
              : "Вариант 1: modal layer > Gantt"}
        </div>
      </div>
    </div>
  );
}

export default function GroupDeleteLayerReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const item = groupDeleteLayerReviewItems[0];
  const [selection, setSelection] = useState<GroupDeleteLayerReviewSelection>(() =>
    createDefaultGroupDeleteLayerReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(
        GROUP_DELETE_LAYER_REVIEW_STORAGE_KEY,
      );
      if (raw) {
        setSelection(
          normalizeGroupDeleteLayerReviewSelection(JSON.parse(raw)),
        );
      }
    } catch {
      setStatusMessage(
        "Сохранённый выбор не удалось прочитать. Показан рекомендуемый вариант.",
      );
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        GROUP_DELETE_LAYER_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage(
        "Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.",
      );
    }
  }, [hydrated, selection]);

  const prompt = useMemo(
    () => buildGroupDeleteLayerReviewPrompt(selection),
    [selection],
  );
  const enabled = selection.enabledItemIds.includes(item.id);
  const selectedOptionId = selection.optionByItemId[item.id];

  const updateEnabled = (nextEnabled: boolean) => {
    setSelection((current) => ({
      ...current,
      enabledItemIds: nextEnabled ? [item.id] : [],
    }));
    setStatusMessage(
      nextEnabled
        ? "Решение добавлено в prompt для реализации."
        : "Решение исключено из prompt.",
    );
  };

  const updateOption = (optionId: string) => {
    setSelection((current) => ({
      ...current,
      optionByItemId: { ...current.optionByItemId, [item.id]: optionId },
    }));
    setStatusMessage("Вариант обновлён и сохранён в этом браузере.");
  };

  const updateComment = (comment: string) => {
    setSelection((current) => ({
      ...current,
      commentByItemId: { ...current.commentByItemId, [item.id]: comment },
    }));
    setStatusMessage("Комментарий сохранён локально в этом браузере.");
  };

  const resetSelection = () => {
    setSelection(createDefaultGroupDeleteLayerReviewSelection());
    setStatusMessage(
      "Выбор и комментарий очищены. Рекомендуемый вариант оставлен по умолчанию.",
    );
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
      setStatusMessage(
        "Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.",
      );
    }
  };

  return (
    <div className="bb-design-scope min-h-screen overflow-x-hidden bg-[#f5f6f8] text-slate-950">
      <a href="#group-delete-review-main" className="sr-only fixed left-3 top-3 z-50 rounded bg-black px-3 py-2 text-sm text-white focus:not-sr-only">
        Перейти к содержанию
      </a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">UI-баг · удаление группы</div>
            <div className="text-[11px] text-slate-500">Design review · Gantt · 10.08.2026</div>
          </div>
          <a href={`${basePath}/`} className={`inline-flex min-h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName} ${pressClassName}`}>
            <ArrowLeft className="h-4 w-4" />GanttBB
          </a>
        </div>
      </header>

      <main id="group-delete-review-main" className="mx-auto max-w-[1200px] space-y-5 px-3 py-5 sm:px-6 sm:py-8">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:p-7">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full bg-red-100 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-red-800">
                <ShieldAlert className="h-3.5 w-3.5" />Подтверждённый stacking bug
              </div>
              <h1 className="mt-4 max-w-3xl text-2xl font-semibold tracking-tight sm:text-3xl">Выберите, как вернуть диалог поверх Gantt</h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base sm:leading-7">
                Слева воспроизведено текущее перекрытие со скрина, справа — два конкретных исправления. Отметьте «Взять в работу», оставьте ровно один вариант и при необходимости добавьте комментарий.
              </p>
            </div>
            <aside className="rounded-xl border border-slate-200 bg-[#f8f9fb] p-4">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Связь с charter</div>
              <div className="mt-2 text-sm font-semibold">Сохраняем безопасное управление планом: необратимое действие видно целиком до подтверждения.</div>
              <div className="mt-3 text-xs leading-5 text-slate-600">Рабочий `/gant`, группы, задачи, backend и SQLite на этом review не меняются.</div>
            </aside>
          </div>
        </section>

        <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение 1 · Сейчас → 2 варианта</div>
              <h2 className="mt-2 text-lg font-semibold tracking-tight">{item.title}</h2>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">{item.why}</p>
            </div>
            <label className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${enabled ? "border-[#d4af00] bg-[#fff7c2]" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <input type="checkbox" checked={enabled} onChange={(event) => updateEnabled(event.target.checked)} className="h-5 w-5 accent-[#ffd200]" />
              Взять в работу
            </label>
          </div>

          <div className="grid min-w-0 gap-4 p-4 lg:grid-cols-2 sm:p-5">
            <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              <div className="border-b border-slate-200 px-4 py-3">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Сейчас</div>
                <p className="mt-1 text-sm leading-5 text-slate-700">{item.current}</p>
              </div>
              <LayerPreview variantId="current" />
              <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500">
                <div><span className="font-semibold text-slate-700">Затронутый scope: </span>{item.scope}</div>
                <div className="mt-2"><span className="font-semibold text-slate-700">Evidence: </span>{item.evidence}</div>
                <code className="mt-2 block [overflow-wrap:anywhere] text-[10px]">{item.source}</code>
              </div>
            </section>

            <div className="min-w-0 space-y-3">
              {item.options.map((option, optionIndex) => {
                const checked = selectedOptionId === option.id;
                return (
                  <label key={option.id} className={`block cursor-pointer overflow-hidden rounded-xl border bg-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${checked ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200 hover:border-slate-400"}`}>
                    <div className="flex gap-3 border-b border-slate-200 px-4 py-3">
                      <input type="radio" name="group-delete-layer-option" value={option.id} checked={checked} onChange={() => updateOption(option.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-black" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold">Вариант {optionIndex + 1}. {option.title}</span>
                          {option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-700">Рекомендую</span>}
                        </div>
                        <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                      </div>
                    </div>
                    <LayerPreview variantId={option.id} />
                    <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500"><span className="font-semibold text-slate-700">Компромисс: </span>{option.tradeoff}</div>
                  </label>
                );
              })}

              <label className="block rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800">
                Комментарий владельца
                <textarea value={selection.commentByItemId[item.id] ?? ""} onChange={(event) => updateComment(event.target.value)} rows={3} maxLength={2000} placeholder="Уточнение к выбранному варианту…" className={`mt-2 w-full max-w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-[14px] font-normal leading-6 text-black ${focusClassName}`} />
              </label>
            </div>
          </div>
        </article>

        <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="group-delete-prompt-title">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-700">Ваш выбор</div>
              <h2 id="group-delete-prompt-title" className="mt-2 text-xl font-semibold tracking-tight text-black">Готовый prompt для нового чата</h2>
              <p className="mt-1 text-sm leading-6 text-slate-700">Prompt включает только отмеченное решение, выбранный вариант и комментарий.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={resetSelection} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-100 ${focusClassName} ${pressClassName}`}><RotateCcw className="h-4 w-4" />Очистить</button>
              <button type="button" onClick={copyPrompt} className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] ${focusClassName} ${pressClassName}`}><Clipboard className="h-4 w-4" />Скопировать prompt</button>
            </div>
          </div>
          <label htmlFor="group-delete-implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea id="group-delete-implementation-prompt" data-testid="group-delete-implementation-prompt" ref={promptRef} readOnly value={prompt} rows={Math.min(34, Math.max(12, prompt.split("\n").length))} className={`mt-2 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black shadow-inner ${focusClassName}`} />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">{statusMessage || (hydrated ? "Выбор и комментарий сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}</div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 px-1 pb-4 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5"><Layers3 className="h-3.5 w-3.5" />Source: screenshot + current page.tsx stacking layers</span>
          <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" />Production data untouched</span>
        </footer>
      </main>
    </div>
  );
}
