"use client";

import { Filter, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ACTIVE_FILTER_OPTIONS, ACTIVE_FILTER_STORAGE, buildActiveFilterPrompt, defaultActiveFilterSelection, normalizeActiveFilterSelection, type ActiveFilterOption } from "@/lib/design-review/activeFilterReview";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const button = `min-h-10 rounded-md border border-gray-300 bg-white px-3 text-sm ${focus}`;

function FilterIcon({ option, active }: { option: ActiveFilterOption; active: boolean }) {
  return <span aria-hidden="true" className="relative inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center">
    {active && option === "tile" && <span className="absolute -inset-[3px] rounded bg-[#ffd200]" />}
    <Filter className={`relative h-3.5 w-3.5 ${active && (option === "filled" || option === "tile") ? "text-black" : ""}`} fill={active && (option === "filled" || option === "tile") ? "currentColor" : "none"} />
    {active && option === "dot" && <span className="absolute right-0 top-0 h-2 w-2 rounded-full border border-white bg-black" />}
    {active && option === "check" && <svg viewBox="0 0 10 10" className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-sm bg-white" fill="none" stroke="black" strokeWidth="2"><path d="m1 5 2.5 2.5L9 2" /></svg>}
  </span>;
}

function Toolbar({ option, active, current = false }: { option: ActiveFilterOption; active: boolean; current?: boolean }) {
  const [notice, setNotice] = useState("");
  return <>
    <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-white p-2 text-[12px]">
      <div className="inline-flex items-center rounded-md border border-[#e5e7eb] bg-white p-1">
        <span className="inline-flex h-7 items-center gap-1.5 rounded px-2.5 font-medium text-black/65"><Plus className="h-3.5 w-3.5" aria-hidden="true" />Добавить группу</span>
        <button type="button" onClick={() => setNotice("Это пример оформления. Рабочее окно фильтра и данные проекта не меняются.")} title={current ? "Сейчас подсказки о состоянии нет" : active ? "Фильтр: активен" : "Фильтр: ограничений нет"} aria-label={current ? "Фильтр — текущая кнопка" : `Фильтр: ${active ? "активен" : "ограничений нет"}`} className={`inline-flex h-7 items-center justify-center gap-1.5 whitespace-nowrap rounded px-2.5 font-medium text-black/65 hover:bg-gray-100 ${focus}`}>
          {current ? <Filter className="h-3.5 w-3.5" aria-hidden="true" /> : <FilterIcon option={option} active={active} />}
          <span>Фильтр</span>
        </button>
      </div>
    </div>
    <p role="status" className="mt-1 min-h-5 text-xs leading-5 text-gray-600">{notice}</p>
  </>;
}

export default function ActiveFilterReviewPage() {
  const [selection, setSelection] = useState(defaultActiveFilterSelection);
  const [hydrated, setHydrated] = useState(false);
  const [active, setActive] = useState(true);
  const [status, setStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const prompt = buildActiveFilterPrompt(selection);
  const latestPrompt = useRef(prompt);
  latestPrompt.current = prompt;
  useEffect(() => {
    try { const raw = localStorage.getItem(ACTIVE_FILTER_STORAGE); if (raw) setSelection(normalizeActiveFilterSelection(JSON.parse(raw))); }
    catch { setStatus("Не удалось прочитать сохранённый выбор. Выберите вариант заново."); }
    finally { setHydrated(true); }
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(ACTIVE_FILTER_STORAGE, JSON.stringify(selection)); }
    catch { setStatus("Выбор не удалось сохранить; он действует до закрытия страницы."); }
  }, [hydrated, selection]);
  function selectPrompt() { promptRef.current?.focus(); promptRef.current?.setSelectionRange(0, promptRef.current.value.length); }
  async function copyPrompt() {
    const snapshot = prompt;
    selectPrompt();
    try {
      await navigator.clipboard.writeText(snapshot);
      selectPrompt();
      setStatus(latestPrompt.current === snapshot ? "Prompt скопирован и выделен целиком." : "Выбор изменился. Новый prompt выделен; скопируйте его заново.");
    } catch { selectPrompt(); setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать вручную."); }
  }
  return <main className="bb-design-scope min-h-screen bg-[#f5f6f8] px-4 py-6 text-black sm:px-6">
    <div className="mx-auto max-w-5xl space-y-5">
      <header>
        <p className="text-xs text-gray-600">GanttBB · Согласование оформления · 09.11.2026</p>
        <h1 className="mt-2 text-2xl font-semibold">Как показать, что фильтр включён</h1>
        <p className="mt-2 text-sm leading-6">Четыре варианта изменения самой иконки. Подпись «Фильтр» и действие кнопки сохраняются.</p>
      </header>
      <section aria-labelledby="current-title" className="rounded-lg border border-gray-300 bg-white p-4">
        <h2 id="current-title" className="font-semibold">Сейчас</h2>
        <p className="my-2 text-sm leading-6">В MBA RUS скрыты завершённые задачи и выбран не весь список сотрудников. Кнопка выглядит так же, как без фильтров.</p>
        <Toolbar current option="filled" active />
        <details className="text-xs leading-5 text-gray-600"><summary className={`cursor-pointer ${focus}`}>Основание сравнения</summary><p className="mt-2 break-words">Живой экран: localhost:3000/gant/p/project-1785321373650-1145a/, 09.11.2026. Проверено окно «Фильтр задач», затем закрыто через «Отмена». Source: src/app/page.tsx, три кнопки openTaskViewFilter, applyTaskViewFilter; src/lib/gantt/filters.ts; src/lib/projectViewState.ts. База: 8138d657. Ниже — макет фрагмента этой панели, без вымышленных задач и чисел.</p></details>
      </section>
      <section aria-labelledby="variants-title">
        <h2 id="variants-title" className="text-lg font-semibold">Сейчас → четыре варианта</h2>
        <label className="my-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} className={`h-5 w-5 accent-black ${focus}`} />В примерах фильтр включён</label>
        <p className="mb-3 text-xs leading-5 text-gray-600">Снимите галочку, чтобы сравнить с обычной иконкой. Это демонстрация, фильтры проекта не меняются.</p>
        <fieldset disabled={!hydrated} className="grid min-w-0 gap-3 lg:grid-cols-2">
          <legend className="sr-only">Вариант активной иконки</legend>
          {ACTIVE_FILTER_OPTIONS.map((option, index) => <div key={option.id} className={`min-w-0 rounded-lg border bg-white p-4 ${selection.optionId === option.id ? "border-black" : "border-gray-300"}`}>
            <label className="mb-3 flex cursor-pointer items-start gap-2 text-sm font-semibold"><input type="radio" name="filter-option" checked={selection.optionId === option.id} onChange={() => { setSelection(s => ({ ...s, optionId: option.id })); setStatus("Вариант изменён. Prompt обновлён."); }} className={`mt-0.5 h-4 w-4 shrink-0 accent-black ${focus}`} />{index + 1}. {option.title}{option.id === "tile" && " · рекомендую"}</label>
            <Toolbar option={option.id} active={active} />
            <p className="text-sm leading-6">{option.summary}</p>
            <p className="mt-2 text-xs leading-5 text-gray-600">Компромисс: {option.tradeoff}</p>
            <p className="mt-2 text-xs leading-5 text-gray-600">Где: иерархический и плоский Гант, Таймлайн. Размер и положение кнопки сохраняются.</p>
          </div>)}
        </fieldset>
      </section>
      <section className="rounded-lg border border-gray-300 bg-white p-4" aria-labelledby="plan-title">
        <h2 id="plan-title" className="font-semibold">План реализации</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6">
          <li>Определять активность по применённым ограничениям: группы, сотрудники и «Без сотрудника», скрытие завершённых. Полный выбор — без ограничения, пустой выбор — активное ограничение.</li>
          <li>Применить выбранную иконку во всех трёх местах. Добавить подсказку и доступное описание состояния; не менять размеры кнопки, подпись и окно фильтра.</li>
          <li>Проверить «Применить», «Отмена», «Сбросить → Применить», комбинации, ноль результатов и восстановление после перезагрузки. При обходе фильтров в специальном режиме просмотра не показывать их как действующие.</li>
          <li>Пройти тесты и реальную проверку интерфейса на обычном и узком экране. Цель: каждое применённое ограничение заметно, ложных индикаторов нет.</li>
        </ol>
        <p className="mt-3 text-xs leading-5 text-gray-600">Связь с charter: понятное отображение рабочего плана и его ограничений. Подробный продуктовый план: plans/2026-11-09-0955-active-filter-indicator.md. Изменения рабочей кнопки ещё не реализованы.</p>
        <label className="mt-4 flex items-center gap-2 font-semibold"><input disabled={!hydrated} type="checkbox" checked={selection.optedIn} onChange={e => setSelection(s => ({ ...s, optedIn: e.target.checked }))} className={`h-5 w-5 accent-black ${focus}`} />Взять в работу</label>
        <label htmlFor="filter-owner-comment" className="mt-4 block text-sm font-medium">Комментарий владельца</label>
        <textarea id="filter-owner-comment" disabled={!hydrated} value={selection.comment} onChange={e => setSelection(s => ({ ...s, comment: e.target.value }))} rows={3} className={`mt-2 w-full min-w-0 rounded border border-gray-300 bg-white p-3 text-base leading-6 text-black ${focus}`} />
        <p className="mt-2 text-xs leading-5 text-gray-600">Выбор и комментарий сохраняются только в этом браузере. Чтобы согласовать план и реализацию, отправьте готовый prompt в новом чате этого же worktree.</p>
      </section>
      <section className="rounded-lg border border-gray-300 bg-white p-4" aria-labelledby="prompt-title">
        <h2 id="prompt-title" className="text-lg font-semibold">Готовый prompt для нового чата</h2>
        <div className="my-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => { setSelection(defaultActiveFilterSelection()); setStatus("Выбор и комментарий очищены; решение не взято в работу."); }} className={button}>Очистить выбор и комментарий</button>
          <button type="button" disabled={!hydrated || !selection.optedIn} onClick={copyPrompt} className={`${button} border-black bg-[#ffd200] font-semibold disabled:opacity-50`}>Скопировать prompt</button>
        </div>
        <label htmlFor="filter-implementation-prompt" className="block text-sm font-medium">Prompt для реализации</label>
        <textarea ref={promptRef} id="filter-implementation-prompt" value={prompt} readOnly rows={16} className={`mt-2 block w-full min-w-0 max-w-full resize-y rounded border border-gray-400 bg-white p-3 font-mono text-[14px] leading-6 text-black ${focus}`} style={{ color: "#000", backgroundColor: "#fff", fontSize: "14px", lineHeight: "24px" }} />
        <p role="status" className="mt-3 min-h-6 text-sm leading-6">{status || "Сначала выберите один вариант и включите «Взять в работу»."}</p>
      </section>
    </div>
  </main>;
}
