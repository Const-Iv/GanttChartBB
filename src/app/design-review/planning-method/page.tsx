"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildPlanningMethodReviewPrompt,
  createDefaultPlanningMethodReviewSelection,
  normalizePlanningMethodReviewSelection,
  PLANNING_METHOD_REVIEW_STORAGE_KEY,
  planningMethodReviewItems,
  type PlanningMethodReviewOption,
  type PlanningMethodReviewSelection,
} from "@/lib/design-review/planningMethodReview";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function CurrentWipSurface() {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-3 py-2.5">
        <div className="text-xs font-semibold text-slate-950">Планирование периода · шаг «Ограничения»</div>
        <div className="mt-0.5 text-[10px] text-slate-500">Фактическая структура task preview MBA Rus · 11.08.2026</div>
      </div>
      <div className="space-y-2 p-3 text-[11px]">
        <div className="rounded-md border border-slate-200 p-2">
          <div className="font-semibold">Фиксировать всё до 01.04.2026</div>
          <div className="mt-1 text-slate-500">Прошлое остаётся как есть, пересчёт начинается с границы.</div>
        </div>
        <div className="rounded-md border border-slate-200 p-2">
          <div className="font-semibold">Бюджет периода</div>
          <div className="mt-1 text-slate-500">4 недельные строки · общая сумма $1,065.45</div>
        </div>
        <div className="rounded-md border border-slate-200 p-2">
          <div className="font-semibold">Отсутствия сотрудников</div>
          <div className="mt-1 text-slate-500">Draft-отсутствия попадут в календарь только после Apply.</div>
        </div>
        <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-amber-950">
          <b>Сейчас WIP не показан.</b> Нельзя понять, какое значение действует в проекте и какое будет проверено в Preview.
        </div>
      </div>
    </div>
  );
}

function WipVariant({ option }: { option: PlanningMethodReviewOption }) {
  const inline = option.id === "inline-freeze-row";
  if (inline) {
    return (
      <div className="rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
        <div className="text-[10px] font-semibold text-slate-500">Граница и правило потока</div>
        <div className="mt-2 flex flex-wrap items-end gap-3 text-[11px]">
          <span><b>Фиксация:</b> до 11.08.2026</span>
          <label className="grid gap-1">
            <span className="font-semibold">WIP проекта: 5 → проверяем</span>
            <input aria-label="Проверяемый WIP в строке" type="number" value="6" readOnly className="h-9 w-20 rounded border border-slate-400 bg-white px-2 text-sm text-black" />
          </label>
          <button type="button" className={`min-h-9 rounded border border-slate-400 px-3 font-semibold ${focusRing}`}>Вернуть WIP 5</button>
        </div>
        <p className="mt-2 text-[10px] leading-4 text-slate-600">WIP 6 сохранится только после утверждения соответствующего расписания.</p>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-950">Правило потока (WIP)</div>
          <div className="mt-0.5 text-[10px] text-slate-500">Текущее значение проекта: 5 · источник: сценарий</div>
        </div>
        <span className="rounded-full bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white">Утверждено: 5</span>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,180px)_auto_1fr] sm:items-end">
        <label className="grid gap-1 text-[11px] font-semibold">
          Проверить WIP
          <input aria-label="Проверить WIP" type="number" value="6" readOnly className="h-10 rounded-md border border-slate-400 bg-white px-3 text-base text-black" />
        </label>
        <button type="button" className={`min-h-10 rounded-md border border-slate-400 px-3 text-[11px] font-semibold ${focusRing}`}>Вернуть WIP 5</button>
        <div className="rounded-md border border-blue-200 bg-blue-50 p-2 text-[10px] leading-4 text-blue-950">
          <b>Проверяем: 5 → 6.</b> Проект пока остаётся на WIP 5. WIP 6 сохранится вместе с расписанием только после Apply.
        </div>
      </div>
    </div>
  );
}

function CurrentCausalSurface() {
  return (
    <div className="rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
      <div className="text-xs font-semibold">Почему изменился срок</div>
      <div className="mt-2 rounded border border-slate-200 p-2 text-[11px]">
        <b>Узкое место:</b> Задача была сдвинута из-за исчерпания бюджета цикла.
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <div className="rounded border border-slate-200 p-2"><b>Дедлайн</b><br /><span className="text-slate-500">15.09 → 19.11</span></div>
        <div className="rounded border border-slate-200 p-2"><b>Scope</b><br /><span className="text-slate-500">616 задач</span></div>
        <div className="rounded border border-slate-200 p-2"><b>Бюджет</b><br /><span className="text-slate-500">+$690</span></div>
      </div>
      <div className="mt-2 rounded border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-950">
        Не видно, что дало +65 дней: общая переукладка, отпуск, WIP, бюджет или их взаимодействие.
      </div>
    </div>
  );
}

const factorRows = [
  ["Отпуск Екатерины · 11–15.08", "+1 дн.", "$0"],
  ["WIP 5 → 6", "−3 дн.", "+$120"],
  ["Бюджет недели $838.77", "0 дн.", "$0"],
] as const;

function CausalVariant({ option }: { option: PlanningMethodReviewOption }) {
  const tableFirst = option.id === "causal-table-first";
  return (
    <div className="rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
      {!tableFirst && (
        <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-[11px] leading-5 text-blue-950">
          <div className="font-semibold">Почему изменился проект</div>
          <p className="mt-1">Пересчитан весь незавершённый хвост: 616 задач. Главный изолированный эффект — WIP 5 → 6: −3 дня. Отпуск Екатерины добавляет +1 день. Взаимодействие входов: +2 дня.</p>
        </div>
      )}
      <div className={`${tableFirst ? "" : "mt-3"} overflow-x-auto rounded-md border border-slate-200`}>
        <table className="w-full min-w-[520px] text-[10px]">
          <thead className="bg-slate-50 text-slate-600"><tr><th className="px-2 py-2 text-left">Расчёт / вход</th><th className="px-2 py-2 text-right">Дедлайн</th><th className="px-2 py-2 text-right">Бюджет</th></tr></thead>
          <tbody>
            <tr className="border-t border-slate-100"><td className="px-2 py-2 font-semibold">Causal baseline · текущий WIP, без draft-входов</td><td className="px-2 py-2 text-right">19.11</td><td className="px-2 py-2 text-right">$1,430</td></tr>
            {factorRows.map(([label, deadline, budget]) => <tr key={label} className="border-t border-slate-100"><td className="px-2 py-2">{label}</td><td className="px-2 py-2 text-right tabular-nums">{deadline}</td><td className="px-2 py-2 text-right tabular-nums">{budget}</td></tr>)}
            <tr className="border-t border-slate-200 bg-slate-50"><td className="px-2 py-2 font-semibold">Взаимодействие входов</td><td className="px-2 py-2 text-right font-semibold">+2 дн.</td><td className="px-2 py-2 text-right font-semibold">+$40</td></tr>
            <tr className="border-t border-slate-200"><td className="px-2 py-2 font-semibold">Proposal · все входы вместе</td><td className="px-2 py-2 text-right font-semibold">19.11</td><td className="px-2 py-2 text-right font-semibold">$1,590</td></tr>
          </tbody>
        </table>
      </div>
      <div className="mt-3 text-[10px] text-slate-600"><b className="text-slate-900">Дедлайн удерживают:</b> 1.5 Коррекция документов · 5.1 Проверка видео · 7.3 Согласование.</div>
    </div>
  );
}

export default function PlanningMethodDesignReviewPage() {
  const [selection, setSelection] = useState<PlanningMethodReviewSelection>(
    createDefaultPlanningMethodReviewSelection,
  );
  const [hydrated, setHydrated] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(PLANNING_METHOD_REVIEW_STORAGE_KEY);
      if (stored) setSelection(normalizePlanningMethodReviewSelection(JSON.parse(stored)));
    } catch {
      setSelection(createDefaultPlanningMethodReviewSelection());
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(PLANNING_METHOD_REVIEW_STORAGE_KEY, JSON.stringify(selection));
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildPlanningMethodReviewPrompt(selection), [selection]);
  const enabled = new Set(selection.enabledItemIds);

  const toggleItem = (itemId: string) => setSelection((current) => ({
    ...current,
    enabledItemIds: current.enabledItemIds.includes(itemId)
      ? current.enabledItemIds.filter((id) => id !== itemId)
      : [...current.enabledItemIds, itemId],
  }));

  const copyPrompt = async () => {
    const textarea = promptRef.current;
    if (!textarea) return;
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    try {
      await navigator.clipboard.writeText(textarea.value);
      textarea.focus();
      textarea.select();
      setCopyStatus("Prompt скопирован. Полный текст остаётся выделенным.");
    } catch {
      textarea.focus();
      textarea.select();
      setCopyStatus("Автоматическое копирование недоступно. Полный prompt выделен — нажмите Cmd/Ctrl+C.");
    }
  };

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-100 px-3 py-6 text-slate-950 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="rounded-xl bg-slate-950 p-5 text-white shadow-sm">
          <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-yellow-300">GanttBB · task-scoped design review</div>
          <h1 className="mt-2 text-xl font-semibold">WIP проекта и причинный вывод Preview</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">Charter-связь: PM должен видеть реалистичный план и причину изменения до Apply. Review не меняет проект и сохраняет подтверждённую логику: прошлое фиксируется, весь незавершённый хвост пересчитывается.</p>
          <div className="mt-3 text-[11px] text-slate-400">Runtime evidence: task preview 3374 / backend 4374 · MBA Rus · 11.08.2026 · console 0 errors · screenshot output/playwright/period-planning-wip-causal-review-current.png</div>
        </header>

        {planningMethodReviewItems.map((item, itemIndex) => (
          <section key={item.id} className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm" aria-labelledby={`${item.id}-title`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="max-w-3xl">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Решение {itemIndex + 1}</div>
                <h2 id={`${item.id}-title`} className="mt-1 text-base font-semibold">{item.title}</h2>
                <p className="mt-1 text-xs leading-5 text-slate-600"><b>Scope:</b> {item.scope}</p>
              </div>
              <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-slate-400 px-3 text-xs font-semibold">
                <input type="checkbox" checked={enabled.has(item.id)} onChange={() => toggleItem(item.id)} className={`h-4 w-4 ${focusRing}`} />
                Взять в работу
              </label>
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
              <div>
                <h3 className="text-xs font-semibold">Сейчас</h3>
                <p className="mt-1 text-[11px] leading-5 text-slate-600">{item.current}</p>
                <div className="mt-3">{item.id === "project-wip" ? <CurrentWipSurface /> : <CurrentCausalSurface />}</div>
                <p className="mt-2 break-words text-[10px] leading-4 text-slate-500">Источник: {item.source}</p>
              </div>

              <fieldset className="min-w-0">
                <legend className="text-xs font-semibold">Варианты</legend>
                <div className="mt-2 space-y-3">
                  {item.options.map((option) => {
                    const selected = selection.optionByItemId[item.id] === option.id;
                    return (
                      <div key={option.id} className={`rounded-lg border p-3 ${selected ? "border-slate-950 bg-slate-50" : "border-slate-300 bg-white"}`}>
                        <label className="flex cursor-pointer items-start gap-2">
                          <input type="radio" name={`${item.id}-option`} value={option.id} checked={selected} onChange={() => setSelection((current) => ({ ...current, optionByItemId: { ...current.optionByItemId, [item.id]: option.id } }))} className={`mt-0.5 h-4 w-4 ${focusRing}`} />
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-2 text-xs font-semibold">{option.title}{option.recommended && <span className="rounded-full bg-yellow-300 px-2 py-0.5 text-[9px] text-black">Рекомендую</span>}</span>
                            <span className="mt-1 block text-[11px] leading-5 text-slate-600">{option.summary}</span>
                            <span className="mt-1 block text-[10px] leading-4 text-slate-500"><b>Компромисс:</b> {option.tradeoff}</span>
                          </span>
                        </label>
                        <div className="mt-3">{item.id === "project-wip" ? <WipVariant option={option} /> : <CausalVariant option={option} />}</div>
                      </div>
                    );
                  })}
                </div>
                <label className="mt-3 grid gap-1 text-xs font-semibold">
                  Комментарий владельца
                  <textarea value={selection.commentByItemId[item.id] ?? ""} onChange={(event) => setSelection((current) => ({ ...current, commentByItemId: { ...current.commentByItemId, [item.id]: event.target.value } }))} rows={3} className={`w-full resize-y rounded-md border border-slate-400 bg-white p-2 text-sm font-normal leading-5 text-black ${focusRing}`} placeholder="Что сохранить, изменить или учесть" />
                </label>
              </fieldset>
            </div>
          </section>
        ))}

        <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm" aria-labelledby="implementation-prompt-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Готовый prompt для нового чата</div>
              <h2 id="implementation-prompt-title" className="mt-1 text-base font-semibold">Prompt для реализации</h2>
            </div>
            <button type="button" onClick={copyPrompt} className={`min-h-10 rounded-md bg-slate-950 px-4 text-xs font-semibold text-white active:scale-[0.96] transition-transform ${focusRing}`}>Скопировать prompt</button>
          </div>
          <textarea ref={promptRef} value={prompt} readOnly rows={18} className={`mt-3 w-full max-w-full overflow-auto whitespace-pre-wrap rounded-md border border-slate-400 bg-white p-3 text-[14px] leading-6 text-black ${focusRing}`} aria-label="Prompt для реализации" />
          <div role="status" aria-live="polite" className="mt-2 min-h-5 text-xs text-slate-700">{copyStatus}</div>
          <button type="button" onClick={() => setSelection(createDefaultPlanningMethodReviewSelection())} className={`mt-1 min-h-10 rounded-md border border-slate-400 px-3 text-xs font-semibold ${focusRing}`}>Очистить решения</button>
        </section>
      </div>
    </main>
  );
}
