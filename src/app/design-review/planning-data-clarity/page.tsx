"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import evidence from "@/lib/design-review/planningDataReviewEvidence.json";
import { buildPlanningDataReviewPrompt, defaultPlanningDataSelection, normalizePlanningDataSelection,
  planningDataDecisions, planningDataReviewStorageKey, type PlanningDataSelection } from "@/lib/design-review/planningDataReview";
import { formatWorkHours } from "@/lib/workHoursFormat";

const control = "min-h-11 rounded-md border border-brand-gray bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const panel = "min-w-0 rounded-lg border border-brand-gray bg-white p-4";

function CurrentList() {
  return <div className={panel}>
    <h3 className="font-semibold">Вопросы к данным: {evidence.blockers.length} · Предупреждения: {evidence.warningCount}</h3>
    <p className="mt-2 text-sm">Открытие записи не закрывает вопрос. После сохранения проверьте данные снова.</p>
    <label className="mt-3 block text-sm">Поиск по задаче и параметру<input className={`${control} mt-1 w-full`} disabled /></label>
    <p className="my-3 text-sm text-brand-black/70">Найдено параметров: 1553 из 1553. Записей: 1553.</p>
    <div className="rounded border border-brand-gray p-3 text-sm">
      <b>{evidence.historySample.name} · 1</b><p className="mt-2 font-medium">История плана</p>
      <p>Есть расхождение старого планового распределения. Остаток завершённой задачи равен нулю.</p>
      <p className="mt-2">План: 3:00 · Остаток: Нет данных · Количество: 1</p>
      <p>Предупреждение · не блокирует расчёт</p>
      <span className="mt-2 inline-block underline decoration-brand-yellow underline-offset-4">Открыть поле задачи →</span>
    </div>
    <p className="mt-2 text-xs text-brand-black/60">Показана первая реальная запись. В текущем списке первые 20 записей относятся к истории.</p>
  </div>;
}

function ProposedList() {
  const [search, setSearch] = useState("");
  const matched = evidence.blockers.filter(task => task.name.toLocaleLowerCase("ru").includes(search.toLocaleLowerCase("ru")));
  return <div className={panel}>
    <h3 className="font-semibold">Для расчёта нужно уточнить: {evidence.blockers.length}</h3>
    <p className="mt-2 text-sm">Укажите остаток работы у незавершённых задач. После сохранения проверьте данные снова.</p>
    <label className="mt-3 block text-sm">Поиск среди вопросов к расчёту<input aria-label="Поиск в предлагаемом списке" className={`${control} mt-1 w-full`} value={search} onChange={event => setSearch(event.target.value)} /></label>
    <p className="my-3 text-sm text-brand-black/70">Найдено вопросов: {matched.length} из {evidence.blockers.length}</p>
    <ul className="divide-y divide-brand-gray text-sm">{matched.map(task => <li key={task.id} className="py-2"><b>{task.name}</b><p>План: {formatWorkHours(task.plan)} · Факт: {formatWorkHours(task.actual)}</p><p>Укажите, сколько часов осталось.</p></li>)}</ul>
    {!matched.length && <p className="text-sm">По этому запросу вопросов нет. <button className={control} onClick={() => setSearch("")}>Очистить поиск</button></p>}
    <details className="mt-5 rounded border border-brand-gray bg-surface-muted p-3">
      <summary className="cursor-pointer text-sm font-semibold focus-visible:outline-2 focus-visible:outline-black">История завершённых задач · {evidence.warningCount} записей</summary>
      <p className="mt-2 text-sm">Не мешает расчёту. Исправлять завершённые задачи для будущего плана не требуется.</p>
      <ul className="mt-2 space-y-1 text-sm"><li>Старые даты вне рабочего окна: {evidence.historyGroups.dates}</li><li>Часы по дням отличаются от плана: {evidence.historyGroups.hours}</li><li>Оба расхождения: {evidence.historyGroups["dates+hours"]}</li></ul>
      <p className="mt-2 text-xs">История остаётся доступной для отдельной сверки; принятие требует отдельного подтверждения.</p>
    </details>
  </div>;
}

function TaskExample({ proposed }: { proposed: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const remainingInput = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<"remaining" | "history">("history");
  const [draft, setDraft] = useState("");
  const open = (next: "remaining" | "history") => {
    setKind(next);
    dialog.current?.showModal();
    if (next === "remaining") window.requestAnimationFrame(() => remainingInput.current?.focus());
  };
  return <div className={panel}>
    {proposed ? <><p className="text-sm">Действие зависит от причины записи:</p><div className="mt-3 flex flex-wrap gap-2">
      <button className={control} onClick={() => open("remaining")}>Указать остаток · 5.1.11</button>
      <button className={control} onClick={() => open("history")}>Посмотреть историю · 4.4.6</button>
    </div><p className="mt-3 text-xs text-brand-black/70">Это интерактивный пример на реальных задачах. Ввод остаётся только в макете.</p></> : <>
      <h3 className="font-semibold">{evidence.historySample.name}</h3><p className="my-2 text-sm">Прогресс: 100%</p>
      <label className="block text-sm">Источник плана<select disabled className={`${control} mt-1 w-full`}><option>Сохранённая оценка задачи</option></select></label>
      <label className="mt-3 block text-sm">План задачи<input disabled className={`${control} mt-1 w-full`} value="3:00" readOnly /></label>
      <label className="mt-3 block text-sm">Осталось, часы<input disabled className={`${control} mt-1 w-full`} placeholder="Ч:ММ или часы" /></label>
      <p className="mt-2 text-sm">Остаток работы: 0:00</p><p className="mt-2 text-xs text-brand-black/60">Сейчас переход подсвечивает этот блок, но не объясняет, почему поля отключены.</p>
    </>}
    <dialog ref={dialog} className="m-auto w-[calc(100%_-_32px)] max-w-lg rounded-lg border border-brand-gray bg-white p-5 text-brand-black backdrop:bg-black/30">
      <h3 className="font-semibold">{kind === "history" ? evidence.historySample.name : evidence.blockers[0].name}</h3>
      {kind === "history" ? <><p className="mt-3 text-sm">Задача завершена. Остаток работы — 0:00.</p><p className="mt-2 text-sm">Сохранённые плановые даты находятся вне текущего рабочего окна. План задачи и сумма часов по дням совпадают: 3:00.</p><p className="mt-2 text-sm">Даты и факт сохраняются. Это историческое замечание: менять план для запуска расчёта не требуется.</p></> : <>
        <p className="mt-3 text-sm">Задача в работе. План: {formatWorkHours(evidence.blockers[0].plan)} · Факт: {formatWorkHours(evidence.blockers[0].actual)}.</p>
        <label className="mt-3 block text-sm">Осталось, часы<input ref={remainingInput} className={`${control} mt-1 w-full`} value={draft} onChange={event => setDraft(event.target.value)} placeholder="Ч:ММ или часы" /></label>
        <p className="mt-2 text-xs">Остаток оценивает исполнитель. Макет не сохраняет его в проект.</p>
      </>}
      <button className={`${control} mt-4`} onClick={() => dialog.current?.close()}>Вернуться к списку</button>
    </dialog>
  </div>;
}

export default function PlanningDataClarityReview() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const [selection, setSelection] = useState<PlanningDataSelection>(defaultPlanningDataSelection);
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try { const saved = localStorage.getItem(planningDataReviewStorageKey); if (saved) setSelection(normalizePlanningDataSelection(JSON.parse(saved))); }
      catch { setStatus("Сохранённый выбор недоступен. Можно выбрать решения заново."); }
      setHydrated(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(planningDataReviewStorageKey, JSON.stringify(selection)); }
    catch { queueMicrotask(() => setStatus("Выбор не сохраняется после закрытия страницы: браузер запретил локальное сохранение.")); }
  }, [selection, hydrated]);
  const prompt = buildPlanningDataReviewPrompt(selection);
  const copy = async () => {
    const field = promptRef.current;
    if (!field || !selection.enabled.length) return;
    field.focus(); field.select();
    try { await navigator.clipboard.writeText(prompt); field.focus(); field.select(); setStatus("Prompt скопирован и выделен целиком."); }
    catch { field.focus(); field.select(); setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C для копирования."); }
  };
  return <main className="mx-auto min-w-0 max-w-6xl space-y-6 px-4 py-5 text-brand-black">
    <header className="flex flex-wrap items-center gap-4"><Image src={`${basePath}/logo-bb.png`} alt="Business Booster" width={100} height={45} /><div><h1 className="text-xl font-semibold">Вопросы к расчёту и история плана</h1><p className="text-sm">Макет решений · данные проекта не меняются</p></div></header>
    <section className={panel}><h2 className="font-semibold">Связь с charter</h2><p className="mt-2 text-sm">GanttBB помогает PM получить реалистичный план, увидеть конфликтные места и сохранить историю. Здесь отделяем необходимые исправления от замечаний к завершённой работе.</p>
      <p className="mt-2 break-words text-xs">Источник: MBA RUS · revision {evidence.revision} · снимок {evidence.capturedAt}. Период {evidence.range}.</p>
      <a className="mt-3 inline-block underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-black" href={`${basePath}/p/${evidence.projectId}/`}>Открыть исходный проект</a>
    </section>
    {planningDataDecisions.map((item, index) => <section key={item.id} className="space-y-3" aria-labelledby={`title-${item.id}`}>
      <h2 id={`title-${item.id}`} className="text-lg font-semibold">{index + 1}. {item.title}</h2>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2"><div className="min-w-0"><h3 className="mb-2 font-medium">Сейчас</h3>{index === 0 ? <CurrentList /> : <TaskExample proposed={false} />}</div>
        <div className="min-w-0"><h3 className="mb-2 font-medium">Предлагаемый вариант · рекомендую</h3>{index === 0 ? <ProposedList /> : <TaskExample proposed />}</div></div>
      <div className={panel}><p className="text-sm"><b>Почему:</b> {item.tradeoff}</p><p className="mt-2 text-sm"><b>Область:</b> {item.scope}</p>
        <p className="mt-2 break-words text-xs text-brand-black/70">Evidence: PlanningDataIssues.tsx → dataIssueNavigation.ts → TaskWorkFields.tsx; live GET /api/state, revision {evidence.revision}.</p>
        <label className="mt-3 flex min-h-11 items-center gap-2"><input type="checkbox" aria-label={`Взять в работу: ${item.title}`} checked={selection.enabled.includes(item.id)} onChange={event => setSelection(current => ({ ...current, enabled: event.target.checked ? [...new Set([...current.enabled, item.id])] : current.enabled.filter(id => id !== item.id), options: { ...current.options, [item.id]: "recommended" } }))} />Взять в работу</label>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" name={`variant-${item.id}`} value="recommended" checked={selection.options[item.id] === "recommended"} onChange={() => setSelection(current => ({ ...current, options: { ...current.options, [item.id]: "recommended" } }))} />{item.option}</label>
        <label className="mt-2 block text-sm">Комментарий владельца<textarea aria-label={`Комментарий: ${item.title}`} className={`${control} mt-1 w-full`} rows={2} value={selection.comments[item.id] ?? ""} onChange={event => setSelection(current => ({ ...current, comments: { ...current.comments, [item.id]: event.target.value } }))} /></label>
      </div>
    </section>)}
    <section className={panel}><h2 className="font-semibold">Проверка истории · отдельно от изменений UI</h2><p className="mt-2 text-sm">Подготовлен пакет принятия {evidence.warningCount} исторических замечаний. В памяти после принятия: {evidence.validation.afterQuestions} вопросов, {evidence.validation.afterWarnings} исторических предупреждений. Даты, часы, факт и статусы не меняются; повторная операция ничего не добавляет.</p><p className="mt-2 text-sm">Это отметка о принятии сохранённой истории, а не подтверждение достоверности всех старых значений. Пакет не применён. Применение к базе требует отдельного подтверждения и свежей проверки версии проекта.</p></section>
    <section className={panel}><h2 className="text-lg font-semibold">Готовый prompt для нового чата</h2><p className="my-2 text-sm">Выберите решения. Скопируйте и отправьте prompt в новом чате этой рабочей папки — это будет разрешением на реализацию выбранного UI.</p>
      <label className="block text-sm">Prompt для реализации<textarea ref={promptRef} aria-label="Prompt для реализации" className="mt-2 block w-full min-w-0 rounded border border-brand-gray bg-white p-3 text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black" style={{ fontSize: 14, lineHeight: "24px", overflowWrap: "anywhere" }} rows={12} readOnly value={prompt} /></label>
      <div className="mt-3 flex flex-wrap gap-3"><button className={`${control} bg-brand-yellow disabled:opacity-50`} disabled={!hydrated || !selection.enabled.length} onClick={() => void copy()}>Скопировать prompt</button><button className={control} onClick={() => { setSelection(defaultPlanningDataSelection()); setStatus("Выбор и комментарии очищены."); }}>Очистить выбор и комментарии</button></div><p role="status" className="mt-3 text-sm">{status}</p>
    </section>
  </main>;
}
