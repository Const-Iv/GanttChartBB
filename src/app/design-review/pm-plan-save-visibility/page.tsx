"use client";

import Image from "next/image";
import {
  ArrowDown,
  CalendarRange,
  CheckCircle2,
  ExternalLink,
  FileLock2,
  RefreshCw,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildPmPlanSaveVisibilityReviewPrompt,
  createDefaultPmPlanSaveVisibilityReviewSelection,
  normalizePmPlanSaveVisibilityReviewSelection,
  PM_PLAN_SAVE_VISIBILITY_REVIEW_STORAGE_KEY,
  pmPlanSaveVisibilityReviewItems,
  type PmPlanSaveVisibilityReviewSelection,
} from "@/lib/design-review/pmPlanSaveVisibilityReview";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

const Surface = ({ children }: { children: React.ReactNode }) => (
  <div className="min-w-0 overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
    {children}
  </div>
);

const CurrentSavedPlanVisual = () => (
  <div className="space-y-2">
    <Surface>
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2">
        <div>
          <div className="text-xs font-semibold">Проверка и утверждение плана</div>
          <div className="mt-0.5 text-[10px] text-slate-500">Ручной план прошёл проверку</div>
        </div>
        <span className="rounded border border-slate-400 bg-white px-2 py-1.5 text-[10px] font-semibold">
          Зафиксировать ручной план
        </span>
      </div>
      <div className="border-t border-slate-200 px-3 py-3 text-[10px] leading-4 text-emerald-800">
        Ручной план зафиксирован как корректная неизменяемая версия.
      </div>
    </Surface>
    <div className="flex items-center justify-center gap-2 text-[10px] text-slate-500">
      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" /> длинная панель продолжается ниже
    </div>
    <Surface>
      <div className="border-b border-slate-200 px-3 py-2 text-xs font-semibold">История replan</div>
      <div className="px-3 py-5 text-center text-[10px] text-slate-400">История replan пока пуста.</div>
    </Surface>
    <Surface>
      <div className="flex flex-wrap gap-2 bg-slate-50 px-3 py-2 text-[10px]">
        <span className="mr-auto font-semibold">Планы периодов</span>
        <span className="rounded border border-slate-300 bg-white px-2 py-1">Цикл</span>
        <span className="rounded border border-slate-300 bg-white px-2 py-1">ОГ 26/27 · 1.1</span>
      </div>
      <div className="px-3 py-5 text-center text-[10px] text-slate-400">Версий пока нет.</div>
    </Surface>
  </div>
);

const SelectedSavedPlanVisual = () => (
  <div className="space-y-2">
    <Surface>
      <div className="border-b border-emerald-200 bg-emerald-50 px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /> План сохранён
        </div>
        <div className="mt-1 text-[10px] leading-4 text-emerald-900/75">
          Ручной план · ОГ 26/27 · 2.2.1 · 19.08.2026–25.08.2026
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-3 py-3 text-[10px]">
        <span className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 font-semibold text-emerald-800">
          Корректная
        </span>
        <span className="text-slate-600">Неделя · $845.59 · 86,2 ч</span>
        <button
          type="button"
          className={`ml-auto inline-flex min-h-9 items-center gap-1 rounded bg-[#ffd200] px-3 font-semibold text-black active:scale-[0.96] transition-transform ${focusRing}`}
        >
          Показать сохранённую версию <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </Surface>
    <div className="flex items-center justify-center gap-2 text-[10px] font-medium text-emerald-800">
      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" /> фильтр и карточка выбраны автоматически
    </div>
    <Surface>
      <div className="flex flex-wrap gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-[10px]">
        <span className="mr-auto font-semibold">Планы периодов</span>
        <span className="rounded border border-amber-400 bg-white px-2 py-1 font-medium">Неделя</span>
        <span className="rounded border border-amber-400 bg-white px-2 py-1 font-medium">ОГ 26/27 · 2.2.1</span>
      </div>
      <div className="m-3 rounded-lg border border-emerald-400 bg-emerald-50/40 p-3 ring-2 ring-emerald-200">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-xs font-semibold">Ручной план · ОГ 26/27 · 2.2.1</div>
            <div className="mt-1 text-[9px] text-slate-500">Созданная immutable PM-версия</div>
          </div>
          <span className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[9px] font-semibold text-emerald-800">
            Корректная
          </span>
        </div>
      </div>
    </Surface>
  </div>
);

const CurrentKpiVisual = () => (
  <Surface>
    <div className="flex flex-wrap items-center gap-2 bg-slate-50 px-3 py-2">
      <div className="mr-auto">
        <div className="text-xs font-semibold">KPI project-менеджера</div>
        <div className="mt-0.5 text-[9px] text-slate-500">План — только из выбранной утверждённой версии</div>
      </div>
      <select aria-label="Текущий пример scope KPI" defaultValue="project" className="min-h-10 rounded border border-slate-300 bg-white px-3 text-xs">
        <option value="project">Весь проект</option>
        <option value="week">Неделя</option>
      </select>
      <button type="button" aria-label="Обновить пример KPI" className={`grid h-10 w-10 place-items-center rounded border border-slate-300 bg-white ${focusRing}`}>
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
    <div className="border-t border-slate-200 p-4">
      <div className="rounded-lg border border-dashed border-amber-400 bg-amber-50 px-4 py-6 text-center">
        <div className="text-sm font-semibold text-amber-900">Корректный план не выбран</div>
        <div className="mt-1 text-[10px] text-amber-800/75">Проверяется scope всего проекта.</div>
      </div>
    </div>
  </Surface>
);

const SelectedKpiVisual = () => (
  <Surface>
    <div className="flex flex-wrap items-center gap-2 bg-slate-50 px-3 py-2">
      <div className="mr-auto">
        <div className="text-xs font-semibold">KPI project-менеджера</div>
        <div className="mt-0.5 flex items-center gap-1 text-[9px] text-emerald-700">
          <CalendarRange className="h-3 w-3" aria-hidden="true" /> Текущая отчётная неделя
        </div>
      </div>
      <select aria-label="Предлагаемый scope KPI" defaultValue="current-week" className="min-h-10 min-w-0 max-w-full rounded border border-amber-400 bg-white px-3 text-xs font-medium sm:min-w-72">
        <option value="current-week">Неделя · ОГ 26/27 · 2.2.1</option>
        <option value="project">Весь проект</option>
      </select>
      <button type="button" aria-label="Обновить пример KPI" className={`grid h-10 w-10 place-items-center rounded border border-slate-300 bg-white ${focusRing}`}>
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
    <div className="border-t border-slate-200 p-4">
      <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-4">
        <div className="text-xs font-semibold text-emerald-900">ОГ 26/27 · 2.2.1</div>
        <div className="mt-1 text-[10px] text-emerald-800/75">19.08.2026–25.08.2026 · обе границы включительно</div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {["План задач", "Факт задач", "План бюджета", "Стоимость 1%"].map((label) => (
            <div key={label} className="rounded border border-emerald-200 bg-white px-2 py-2">
              <div className="text-[9px] text-slate-500">{label}</div>
              <div className="mt-1 text-xs font-semibold">—</div>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 text-[9px] text-slate-500">Если текущей недели нет, selector безопасно остаётся на «Весь проект».</div>
    </div>
  </Surface>
);

const CurrentVisual = ({ itemId }: { itemId: string }) =>
  itemId === "saved-plan-discovery" ? <CurrentSavedPlanVisual /> : <CurrentKpiVisual />;

const OptionVisual = ({ itemId }: { itemId: string }) =>
  itemId === "saved-plan-discovery" ? <SelectedSavedPlanVisual /> : <SelectedKpiVisual />;

export default function PmPlanSaveVisibilityReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<PmPlanSaveVisibilityReviewSelection>(
    () => createDefaultPmPlanSaveVisibilityReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PM_PLAN_SAVE_VISIBILITY_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizePmPlanSaveVisibilityReviewSelection(JSON.parse(raw)));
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
        PM_PLAN_SAVE_VISIBILITY_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(
    () => buildPmPlanSaveVisibilityReviewPrompt(selection),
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
    setStatusMessage(enabled ? "Решение добавлено в prompt." : "Решение исключено из prompt.");
  };

  const resetSelection = () => {
    setSelection(createDefaultPmPlanSaveVisibilityReviewSelection());
    setStatusMessage("Выбор и комментарии очищены.");
  };

  const copyPrompt = async () => {
    const textarea = promptRef.current;
    if (!textarea || selectedCount === 0) return;
    textarea.focus();
    textarea.select();
    try {
      await navigator.clipboard.writeText(prompt);
      textarea.focus();
      textarea.select();
      setStatusMessage("Prompt скопирован и оставлен выделенным целиком.");
    } catch {
      textarea.focus();
      textarea.select();
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f5f6f8] text-slate-950">
      <a href="#pm-plan-save-review-main" className="sr-only fixed left-3 top-3 z-50 rounded bg-black px-3 py-2 text-sm text-white focus:not-sr-only">
        Перейти к содержанию
      </a>
      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-[1220px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src={`${basePath}/logo-bb.png`}
              alt="Business Booster Logo"
              width={84}
              height={38}
              priority
              className="h-auto w-[84px] shrink-0 outline outline-1 outline-black/10"
            />
            <div className="min-w-0 border-l border-slate-200 pl-3">
              <div className="truncate text-sm font-semibold">Design review · сохранение PM-плана</div>
              <div className="text-[11px] text-slate-500">MBA RUS · 19.08.2026 · данные проекта не меняются</div>
            </div>
          </div>
          <a
            href={`${basePath}/p/project-1787139316746-sqk4b/?new=1&name=MBA+RUS`}
            className={`inline-flex min-h-11 items-center rounded-md border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}
          >
            Открыть текущий проект
          </a>
        </div>
      </header>

      <main id="pm-plan-save-review-main" className="mx-auto max-w-[1220px] space-y-5 px-4 py-6 sm:px-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="max-w-4xl">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700">Продуктовый checkpoint · рабочий UI ещё не изменён</div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">План после фиксации виден сразу, KPI открывается на текущей неделе</h1>
            <p className="mt-3 text-sm leading-6 text-slate-700">
              Связь с charter: PM должен безопасно сохранить обещание, сразу увидеть его неизменяемую версию и перейти к контролю актуального периода без поиска по длинной странице.
            </p>
          </div>
          <div className="mt-4 grid gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-3"><b>Сохранение:</b> существующий immutable lifecycle</div>
            <div className="rounded-lg bg-slate-50 p-3"><b>Навигация:</b> exact version и period scope</div>
            <div className="rounded-lg bg-slate-50 p-3"><b>KPI default:</b> текущая canonical week</div>
          </div>
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-950">
            <FileLock2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Review сохраняет только ваш выбор и комментарии в localStorage этого браузера. SQLite, PM-версии, KPI и production не меняются.
          </div>
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-950">
            <b>Уже согласовано владельцем:</b> исправить обнаруживаемость результата и сделать текущую неделю первоначальным KPI scope. Здесь выбирается точное поведение интерфейса.
          </div>
        </section>

        {pmPlanSaveVisibilityReviewItems.map((item, index) => {
          const enabled = selection.enabledItemIds.includes(item.id);
          const selectedOption = selection.optionByItemId[item.id];
          return (
            <article key={item.id} className={`overflow-hidden rounded-xl border bg-white shadow-sm ${enabled ? "border-amber-400 ring-1 ring-amber-300" : "border-slate-200"}`}>
              <div className="border-b border-slate-200 p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение {index + 1} из {pmPlanSaveVisibilityReviewItems.length}</div>
                    <h2 className="mt-2 text-lg font-semibold">{item.title}</h2>
                    <p className="mt-2 max-w-4xl text-xs leading-5 text-slate-600"><b>Scope:</b> {item.scope}</p>
                  </div>
                  <label className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs font-semibold ${enabled ? "border-amber-400 bg-[#fff3a3]" : "border-slate-300 bg-white"}`}>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(event) => updateEnabled(item.id, event.target.checked)}
                      className={`h-5 w-5 accent-black ${focusRing}`}
                    />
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
                {item.options.map((option) => (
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
                          <span className="text-sm font-semibold">{option.title}</span>
                          {option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase">Рекомендую</span>}
                        </div>
                        <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                      </div>
                    </div>
                    <div className="min-w-0 border-y border-slate-200 bg-slate-50 p-3 sm:p-4">
                      <OptionVisual itemId={item.id} />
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
                  placeholder="Можно оставить пустым"
                  className={`mt-2 w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-base leading-6 text-black sm:text-sm ${focusRing}`}
                />
              </div>
            </article>
          );
        })}

        <section className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="prompt-title">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">Ваш выбор · {selectedCount} из {pmPlanSaveVisibilityReviewItems.length}</div>
              <h2 id="prompt-title" className="mt-2 text-xl font-semibold text-black">Готовый prompt для нового чата</h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-700">Включите оба решения, при необходимости добавьте комментарии и скопируйте prompt для реализации в этом же worktree.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={resetSelection} className={`min-h-11 rounded-md border border-slate-300 px-3 text-xs font-semibold active:scale-[0.96] transition-transform ${focusRing}`}>Очистить</button>
              <button type="button" onClick={copyPrompt} disabled={selectedCount === 0} className={`min-h-11 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black active:scale-[0.96] transition-transform disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}>Скопировать prompt</button>
            </div>
          </div>
          <label htmlFor="implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea
            id="implementation-prompt"
            ref={promptRef}
            readOnly
            value={prompt}
            rows={Math.min(30, Math.max(12, prompt.split("\n").length))}
            className={`mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-base leading-6 text-black shadow-inner sm:text-sm ${focusRing}`}
          />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">
            {statusMessage || (hydrated ? "Выбор и комментарии сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}
          </div>
        </section>
      </main>
    </div>
  );
}

