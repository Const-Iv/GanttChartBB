"use client";

import { ChevronDown, FileLock2, Info } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildPlanningOptimizationProgressReviewPrompt,
  createDefaultPlanningOptimizationProgressReviewSelection,
  normalizePlanningOptimizationProgressReviewSelection,
  PLANNING_OPTIMIZATION_PROGRESS_REVIEW_STORAGE_KEY,
  planningOptimizationProgressReviewItems,
  type PlanningOptimizationProgressReviewSelection,
} from "@/lib/design-review/planningOptimizationProgressReview";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function CurrentProgressVisual() {
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[11px] text-slate-900">
      <div className="font-semibold">Пауза: достигнут лимит текущего блока</div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Проверено вариантов", "8"],
          ["Попытки перестроения", "8"],
          ["Проходы уплотнения", "8"],
          ["Продолжения расчёта", "0"],
        ].map(([label, value]) => (
          <div key={label} className="rounded border border-slate-200 bg-white p-2">
            <div className="text-[9px] text-slate-500">{label}</div>
            <div className="mt-1 text-sm font-semibold">{value}</div>
          </div>
        ))}
      </div>
      <div className="mt-2 text-[10px] text-slate-600">Чтобы проверить следующие варианты, нужно нажать «Продолжить».</div>
    </div>
  );
}

function AutomaticProgressVisual() {
  return (
    <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-[11px] text-blue-950">
      <div className="flex items-center justify-between gap-3">
        <div className="font-semibold">Проверено WIP: 8 из 15</div>
        <div className="shrink-0 text-[10px] font-semibold">53%</div>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-blue-100" aria-hidden="true">
        <div className="h-full w-[53%] rounded-full bg-blue-700" />
      </div>
      <div className="mt-2 text-[10px] leading-4">
        Завершены WIP 1–8. Сейчас проверяется WIP 9. Ничего нажимать не нужно.
      </div>
      <div className="mt-2 text-[9px] text-blue-800">
        WIP — сколько блоков работ один специалист может вести одновременно. Автоматически проверяются WIP 1–15.
      </div>
    </div>
  );
}

function CurrentChecksVisual() {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="rounded-lg border border-slate-300 bg-white p-3">
        <div className="text-[9px] text-slate-500">Попытки перестроения</div>
        <div className="mt-1 text-lg font-semibold">8</div>
        <div className="mt-1 text-[9px] text-slate-500">Неясно: восемь — это работа или лимит?</div>
      </div>
      <div className="rounded-lg border border-slate-300 bg-white p-3">
        <div className="text-[9px] text-slate-500">Проходы уплотнения</div>
        <div className="mt-1 text-lg font-semibold">8</div>
        <div className="mt-1 text-[9px] text-slate-500">Неясно: один проход на вариант или восемь на один?</div>
      </div>
    </div>
  );
}

function ExplainedChecksVisual() {
  return (
    <div className="rounded-lg border border-slate-300 bg-white p-3 text-[10px] leading-4">
      <div className="font-semibold text-slate-950">Что система делает с каждым WIP</div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded border border-blue-200 bg-blue-50 p-3">
          <div className="font-semibold text-blue-950">1. Строит план</div>
          <div className="mt-1 text-blue-950">Расставляет задачи с выбранным WIP с учётом зависимостей, календарей, загрузки и фиксированных дат.</div>
        </div>
        <div className="rounded border border-blue-200 bg-blue-50 p-3">
          <div className="font-semibold text-blue-950">2. Устраняет конфликты</div>
          <div className="mt-1 text-blue-950">Проверяет план. Если есть конфликт — перестраивает проблемное место и проверяет снова. Если план сразу корректный, исправлений было 0.</div>
          <details className="mt-2">
            <summary className={`cursor-pointer font-semibold ${focusRing}`}>Какие конфликты проверяются?</summary>
            <p className="mt-1">Перегрузка сотрудника, нарушенная зависимость, отсутствие исполнителя, нерабочий день или перенос через зафиксированную границу.</p>
          </details>
        </div>
        <div className="rounded border border-emerald-200 bg-emerald-50 p-3">
          <div className="font-semibold text-emerald-950">3. Уплотняет корректный план</div>
          <div className="mt-1 text-emerald-950">Пробует начать задачи раньше. Удачный перенос сохраняет, затем снова проверяет весь план.</div>
          <details className="mt-2">
            <summary className={`cursor-pointer font-semibold ${focusRing}`}>Как проходит уплотнение?</summary>
            <p className="mt-1">Система ищет работу, которую можно начать раньше, переносит её в ближайшее свободное место и снова проверяет зависимости, календари, загрузку, WIP и фиксированные даты. Проходы повторяются, пока план улучшается.</p>
          </details>
        </div>
        <div className="rounded border border-emerald-200 bg-emerald-50 p-3">
          <div className="font-semibold text-emerald-950">4. Сохраняет результат</div>
          <div className="mt-1 text-emerald-950">Запоминает срок и стоимость этого WIP, затем автоматически переходит к следующему значению.</div>
        </div>
      </div>
      <div className="mt-3 rounded border border-amber-200 bg-amber-50 p-3 text-amber-950">
        В обычном состоянии счётчики проверок и проходов не показываются. Если конкретный WIP упёрся в предохранитель, экран назовёт его прямо: например, «WIP 7: конфликт не устранён после 50 проверок» или «WIP 7: уплотнение остановлено после 10 проходов».
      </div>
    </div>
  );
}

function CurrentDiagnosticsVisual() {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-300 bg-white text-[9px]">
      <div className="px-3 py-2 text-xs font-semibold">Что ограничивает план</div>
      <div className="grid grid-cols-[1fr_1fr] bg-slate-100 px-3 py-2 font-semibold">
        <span>Что ограничивает</span><span>Следующее действие</span>
      </div>
      <div className="grid grid-cols-[1fr_1fr] border-t border-slate-200 px-3 py-2">
        <span>Пересчитать задачу целиком</span><span>Ограничение не подтверждено</span>
      </div>
    </div>
  );
}

function CollapsedDiagnosticsVisual() {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-slate-300 bg-white text-[10px]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left font-semibold ${focusRing}`}
      >
        <span>Подтверждённые ограничения — 0</span>
        <span className="inline-flex items-center gap-1">{open ? "Скрыть" : "Показать"}<ChevronDown className={`h-4 w-4 ${open ? "rotate-180" : ""}`} aria-hidden="true" /></span>
      </button>
      {open ? (
        <div className="border-t border-slate-200 bg-slate-50 px-3 py-3 text-slate-600">
          Расчёт не нашёл подтверждённых ограничений.
        </div>
      ) : null}
    </div>
  );
}

function CurrentVisual({ itemId }: { itemId: string }) {
  if (itemId === "wip-progress") return <CurrentProgressVisual />;
  if (itemId === "candidate-checks") return <CurrentChecksVisual />;
  return <CurrentDiagnosticsVisual />;
}

function OptionVisual({ optionId }: { optionId: string }) {
  if (optionId === "automatic-wip-1-15") return <AutomaticProgressVisual />;
  if (optionId === "stages-with-exception-only-counters") return <ExplainedChecksVisual />;
  return <CollapsedDiagnosticsVisual />;
}

export default function PlanningOptimizationProgressReviewPage() {
  const [selection, setSelection] = useState<PlanningOptimizationProgressReviewSelection>(
    createDefaultPlanningOptimizationProgressReviewSelection,
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PLANNING_OPTIMIZATION_PROGRESS_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizePlanningOptimizationProgressReviewSelection(JSON.parse(raw)));
    } catch {
      setSelection(createDefaultPlanningOptimizationProgressReviewSelection());
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(
      PLANNING_OPTIMIZATION_PROGRESS_REVIEW_STORAGE_KEY,
      JSON.stringify(selection),
    );
  }, [hydrated, selection]);

  const prompt = useMemo(
    () => buildPlanningOptimizationProgressReviewPrompt(selection),
    [selection],
  );
  const selectedCount = selection.enabledItemIds.length;

  const updateEnabled = (itemId: string, enabled: boolean) => {
    setSelection((current) => ({
      ...current,
      enabledItemIds: enabled
        ? [...new Set([...current.enabledItemIds, itemId])]
        : current.enabledItemIds.filter((id) => id !== itemId),
    }));
  };

  const selectEntirePrompt = () => {
    const textarea = promptRef.current;
    if (!textarea) return;
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
  };

  const copyPrompt = async () => {
    const textarea = promptRef.current;
    if (!textarea || selectedCount === 0) return;
    selectEntirePrompt();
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

  const resetSelection = () => {
    setSelection({ enabledItemIds: [], optionByItemId: {}, commentByItemId: {} });
    setStatusMessage("Выбор очищен.");
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f4f5f7] text-slate-950">
      <a href="#review-content" className={`sr-only z-50 bg-white px-3 py-2 focus:not-sr-only focus:fixed focus:left-3 focus:top-3 ${focusRing}`}>Перейти к содержанию</a>
      <main id="review-content" className="mx-auto w-full max-w-[1500px] space-y-5 px-3 py-5 sm:px-6 sm:py-8">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700">Продуктовый checkpoint · рабочий UI ещё не изменён</div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Понятный прогресс автоматической проверки WIP</h1>
          <p className="mt-3 max-w-4xl text-sm leading-6 text-slate-700">Связь с charter: руководитель видит проверяемый ход расчёта и реальные ограничения до применения варианта, не управляя техническими checkpoint-этапами.</p>
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-950">
            <FileLock2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Review сохраняет выбор и комментарии только в localStorage этого браузера. Проект, SQLite, расчёт и production не меняются.
          </div>
          <a href="/gant/p/project-demo/?tab=planning&planningOptimization=period" className={`mt-4 inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold ${focusRing}`}>Открыть текущий экран расчёта</a>
        </section>

        <section aria-label="Решения для согласования" className="space-y-5">
          {planningOptimizationProgressReviewItems.map((item, index) => {
            const enabled = selection.enabledItemIds.includes(item.id);
            const selectedOption = selection.optionByItemId[item.id];
            return (
              <article key={item.id} className={`overflow-hidden rounded-xl border bg-white shadow-sm ${enabled ? "border-amber-400 ring-1 ring-amber-300" : "border-slate-200"}`}>
                <div className="border-b border-slate-200 p-5 sm:p-6">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение {index + 1} из {planningOptimizationProgressReviewItems.length}</div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-semibold">{item.title}</h2>
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-[9px] font-bold uppercase text-amber-900"><Info className="h-3 w-3" aria-hidden="true" />Требует решения</span>
                      </div>
                      <p className="mt-2 max-w-4xl text-xs leading-5 text-slate-600"><b>Что затронет:</b> {item.scope}</p>
                      <p className="mt-2 max-w-4xl text-[10px] leading-4 text-emerald-800">{item.ownerApprovalNote}</p>
                    </div>
                    <label className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs font-semibold ${enabled ? "border-amber-400 bg-[#fff3a3]" : "border-slate-300 bg-white"}`}>
                      <input type="checkbox" checked={enabled} onChange={(event) => updateEnabled(item.id, event.target.checked)} className={`h-5 w-5 accent-black ${focusRing}`} />
                      Взять в работу
                    </label>
                  </div>
                  <div className="mt-4 grid gap-3 xl:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Сейчас</div>
                      <p className="mt-2 text-xs leading-5 text-slate-700">{item.current}</p>
                      <details className="mt-3 text-[10px] leading-4 text-slate-500">
                        <summary className={`cursor-pointer font-semibold ${focusRing}`}>Источник/runtime evidence</summary>
                        <p className="mt-1">{item.source}</p>
                      </details>
                    </div>
                    <div className="min-w-0 rounded-lg border border-dashed border-slate-300 bg-[#fafafa] p-3 sm:p-4">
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
                          name={`planning-optimization-progress-${item.id}`}
                          value={option.id}
                          checked={selectedOption === option.id}
                          disabled={!enabled}
                          onChange={() => setSelection((current) => ({ ...current, optionByItemId: { ...current.optionByItemId, [item.id]: option.id } }))}
                          className={`mt-0.5 h-5 w-5 shrink-0 accent-black ${focusRing}`}
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold">Вариант {optionIndex + 1}: {option.title}</span>
                            {option.recommended ? <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase">Рекомендую</span> : null}
                          </div>
                          <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                        </div>
                      </div>
                      <div className="min-w-0 border-y border-slate-200 bg-slate-50 p-3 sm:p-4"><OptionVisual optionId={option.id} /></div>
                      <div className="grid gap-2 p-4 text-[11px] leading-5 text-slate-600 sm:grid-cols-2">
                        <div><b>Плюс:</b> {option.benefit}</div>
                        <div><b>Компромисс:</b> {option.tradeoff}</div>
                      </div>
                    </label>
                  ))}
                </div>

                <div className="border-t border-slate-200 px-5 py-4 sm:px-6">
                  <label htmlFor={`comment-${item.id}`} className="text-xs font-semibold">Комментарий владельца к решению</label>
                  <textarea
                    id={`comment-${item.id}`}
                    value={selection.commentByItemId[item.id] ?? ""}
                    onChange={(event) => setSelection((current) => ({ ...current, commentByItemId: { ...current.commentByItemId, [item.id]: event.target.value } }))}
                    rows={2}
                    maxLength={2000}
                    placeholder="Можно оставить пустым"
                    className={`mt-2 w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-base leading-6 text-black sm:text-sm ${focusRing}`}
                  />
                </div>
              </article>
            );
          })}
        </section>

        <section className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="prompt-title">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">Ваш выбор · {selectedCount} из {planningOptimizationProgressReviewItems.length}</div>
              <h2 id="prompt-title" className="mt-2 text-xl font-semibold text-black">Готовый prompt для нового чата</h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-700">Оставьте «Взять в работу» у нужных решений и при необходимости добавьте комментарий.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={resetSelection} className={`min-h-11 rounded-md border border-slate-300 px-3 text-xs font-semibold transition-transform active:scale-[0.96] ${focusRing}`}>Очистить</button>
              <button type="button" onClick={copyPrompt} disabled={selectedCount === 0} className={`min-h-11 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black transition-transform active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}>Скопировать prompt</button>
            </div>
          </div>
          <label htmlFor="implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea
            id="implementation-prompt"
            aria-label="Prompt для реализации"
            ref={promptRef}
            readOnly
            value={prompt}
            rows={Math.min(30, Math.max(12, prompt.split("\n").length))}
            className={`mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black shadow-inner ${focusRing}`}
          />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">
            {statusMessage || (hydrated ? "Выбор и комментарии сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}
          </div>
        </section>

        <section className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs leading-5 text-slate-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span><b>Следующий шаг:</b> скопируйте prompt и отправьте его в этом чате. До отправки меняется только review-экран.</span>
        </section>
      </main>
    </div>
  );
}
