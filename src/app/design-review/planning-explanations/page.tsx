"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  explanationCandidates,
  explanationEvidence as evidence,
  explanationReviewStorageKey,
  normalizeExplanationSelection,
  type ExplanationReviewSelection,
} from "@/lib/design-review/planningExplanationReview";

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const subscribeHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;
const money = (value: number) => `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
type Candidate = typeof explanationCandidates[number];

function PlanCard({ candidate, proposed }: { candidate: Candidate; proposed: boolean }) {
  const [open, setOpen] = useState(true);
  const baseline = candidate.id === "baseline";
  const wipDays = candidate.days - 11;
  return (
    <article className="min-w-0 rounded-md border border-slate-300 bg-white text-sm leading-6">
      <div className="p-4">
        <div className="text-[10px] uppercase tracking-wide text-slate-500">{baseline ? "Текущий план" : "Проверенный вариант"}</div>
        <h3 className="mt-1 font-semibold">{candidate.title}</h3>
        <p className="mt-2 text-xs text-slate-600">{proposed ? "Сравнение с исходным планом этого расчёта." : "Будущая часть проекта. Пересчитаны 726 незавершённых задач."}</p>
        <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 min-[380px]:grid-cols-2">
          <div><dt className="text-xs text-slate-500">Финиш проекта</dt><dd className="font-semibold">{candidate.finish}</dd><dd className="text-xs text-slate-500">{baseline ? "без изменений" : `на ${candidate.days} дн. позже`}</dd></div>
          <div><dt className="text-xs text-slate-500">Плановая стоимость проекта</dt><dd className="font-semibold">{money(baseline ? evidence.currentCost : evidence.nextCost)}</dd><dd className="text-xs text-slate-500">{baseline ? "без изменений" : "на $504.93 больше"}</dd></div>
        </dl>
      </div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`w-full border-t border-slate-200 px-4 py-3 text-left font-medium ${focus}`}>Подробности {open ? "⌃" : "⌄"}</button>
      {open && <div className="space-y-4 border-t border-slate-200 bg-slate-50 p-4">
        {!proposed ? <>
          <dl className="grid grid-cols-2 gap-2 text-xs"><div><dt>Стоимость пересчитанного остатка</dt><dd>{baseline ? "Нет данных" : "$5,589.54"}</dd></div><div><dt>Лимит выбранного периода</dt><dd>$850.00</dd></div><div><dt>WIP</dt><dd>{candidate.wip ?? "Нет данных"}</dd></div><div><dt>Жёсткие ошибки</dt><dd>{baseline ? "Нет данных" : "0"}</dd></div></dl>
          {!baseline && <div className="border-t border-slate-200 pt-3 text-[10px] leading-4 text-slate-600"><b>Расчётный вклад</b><p>Срок: входы PM {candidate.days} · оптимизатор 0 · совместно 0 дн.</p><p>Бюджет: входы PM $504.93 · оптимизатор $0.00 · совместно $0.00</p></div>}
        </> : baseline ? <p>Это основа сравнения. Срок и стоимость каждого нового варианта сопоставляются с этим планом. Изменение: 0 дней и $0.</p> : <>
          <section aria-label="Причины изменения срока">
            <h4 className="font-semibold">Срок · на {candidate.days} дн. позже</h4>
            <p className="text-xs text-slate-600">09.10.2026 → {candidate.finish}</p>
            <p className="mt-2"><b>Лимит недели — $850.</b> В расчёте есть переносы работ из-за исчерпания этого лимита. Для плана по выбранным ограничениям зафиксировано 9 таких задач.</p>
            <p className="mt-2"><b>Отпуск 4 сентября учтён.</b> Сам по себе добавленный выходной ещё не доказывает, что он отодвинул финиш проекта.</p>
            {candidate.wip !== 10 && <p className="mt-2 rounded border border-slate-200 bg-white p-3"><b>Что дал WIP {candidate.wip}.</b> При тех же ограничениях этот вариант {wipDays === 0 ? "завершается в тот же день" : `${Math.abs(wipDays)} дн. ${wipDays < 0 ? "раньше" : "позже"}`} плана с WIP 10 (20.10). Полная стоимость одинаковая. Это сравнение двух новых вариантов; общий итог выше сравнивается с исходным планом.</p>}
            <p className="mt-2 rounded border border-amber-200 bg-amber-50 p-3 text-amber-950"><b>Вклад в общий срок пока не измерен.</b> Сохранённый расчёт не отделяет влияние бюджета, отсутствий, зависимостей и перестроения очереди. Приписывать им все {candidate.days} дней нельзя.</p>
          </section>
          <section className="border-t border-slate-200 pt-3" aria-label="Причины изменения стоимости">
            <h4 className="font-semibold">Стоимость · на $504.93 больше</h4>
            <p className="text-xs text-slate-600">$20,546.39 → $21,051.32 · весь проект</p>
            <p className="mt-2"><b>В плане стало на 51,14 часа больше.</b> Разница сосредоточена в 39 задачах: «Админ МБА» +32 ч / +$256; остальные 38 задач вместе +19,14 ч / +$248.93.</p>
            <p className="mt-2">При проверке сохранённых данных прибавка стоимости остаётся и без нового лимита, и без отпуска. Уменьшение расходов недели не означает уменьшения полной стоимости проекта.</p>
            <p className="mt-2 rounded border border-amber-200 bg-amber-50 p-3 text-amber-950"><b>Нужна проверка пересчитанных часов.</b> Причина увеличения объёма работ ещё не подтверждена. Это нельзя объяснять бюджетом или отпуском.</p>
          </section>
          <details className="border-t border-slate-200 pt-3 text-xs">
            <summary className={`cursor-pointer font-semibold ${focus}`}>На каких данных основано пояснение</summary>
            <p className="mt-2">Исторический расчёт от 03.09.2026, его сохранённые варианты и исходный снимок. На экране исходный срок — 09.10, в сохранённом снимке — 24.09. Для точного разложения дней сначала нужно согласовать базу сравнения. Этот макет показывает найденное расхождение явно.</p>
          </details>
        </>}
      </div>}
    </article>
  );
}

export default function PlanningExplanationsReviewPage() {
  const [editedSelection, setEditedSelection] = useState<ExplanationReviewSelection | null>(null);
  const hydrated = useSyncExternalStore(subscribeHydration, clientSnapshot, serverSnapshot);
  const [candidateId, setCandidateId] = useState<string>("period-current-policy");
  const [status, setStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const persisted = useMemo(() => {
    const fallback = { selection: normalizeExplanationSelection(null), error: "" };
    if (!hydrated) return fallback;
    try {
      const raw = localStorage.getItem(explanationReviewStorageKey);
      return raw ? { selection: normalizeExplanationSelection(JSON.parse(raw)), error: "" } : fallback;
    } catch { return { ...fallback, error: "Не удалось загрузить выбор. Его можно задать заново." }; }
  }, [hydrated]);
  const selection = editedSelection ?? persisted.selection;
  const setSelection = (next: ExplanationReviewSelection) => {
    setEditedSelection(next);
    try { localStorage.setItem(explanationReviewStorageKey, JSON.stringify(next)); }
    catch { setStatus("Браузер не сохранил выбор. Скопируйте prompt до закрытия страницы."); }
  };
  const prompt = "Это предложение заменено единым планом plans/2026-09-03-1200-trustworthy-period-replanning.md. Старый вариант пояснений не согласован и не должен использоваться как команда на реализацию.";
  const candidate = explanationCandidates.find(item => item.id === candidateId) ?? explanationCandidates[1];
  const selectPrompt = () => {
    const field = promptRef.current;
    if (!field) return;
    field.focus(); field.select(); field.setSelectionRange(0, field.value.length);
  };
  const copy = async () => {
    if (!selection.enabled) return;
    selectPrompt();
    try { await navigator.clipboard.writeText(prompt); selectPrompt(); setStatus("Prompt скопирован и выделен целиком."); }
    catch { selectPrompt(); setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать вручную."); }
  };
  return (
    <main className="min-h-screen bg-[#f4f5f7] px-3 py-6 text-slate-950 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Архив предложения · согласование закрыто</p>
          <p role="status" className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-sm leading-6">Предложение заменено единым планом перепланирования. Проверка часов и готовые причины теперь обязательны до применения. Тексты согласуются без отдельного макета. <a className={`font-semibold underline ${focus}`} href="/gant/design-review/period-plan-rollback/">Открыть новый макет отмены применения</a>.</p>
          <h1 className="mt-2 text-2xl font-semibold">Почему каждый план стал быстрее или дороже</h1>
          <p className="mt-3 text-sm leading-6">Связь с charter GanttBB: руководитель понимает сроки, стоимость и ограничения до переноса варианта в рабочий план.</p>
          <p className="mt-2 text-sm leading-6 text-slate-600">Любой вариант, любой WIP: выигрыш и потери объясняются отдельно по сроку и стоимости. В примере — сохранённый расчёт с вашего скриншота. Позже вы применили один вариант; это историческое сравнение.</p>
          <p className="mt-2 text-xs leading-5 text-slate-600">Выбор и комментарий сохраняются только на этой странице. Она не пересчитывает и не применяет план.</p>
        </header>
        <fieldset disabled className="min-w-0 space-y-5" aria-label="Архивное предложение, не для реализации">
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6" aria-labelledby="decision-title">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 id="decision-title" className="text-lg font-semibold">Причины в «Подробностях» каждого плана</h2>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded border border-slate-300 px-3 text-sm font-semibold"><input className={`h-5 w-5 accent-black ${focus}`} type="checkbox" checked={selection.enabled} onChange={event => setSelection({ ...selection, enabled: event.target.checked })} />Взять в работу</label>
          </div>
          <label className="mt-4 flex items-start gap-2 text-sm leading-6"><input type="radio" name="explanation-option" checked value="per-plan-explanations" readOnly disabled={!selection.enabled} className={`mt-1 h-4 w-4 accent-black ${focus}`} /><span><b>Один вариант: факты + измеренный вклад + что пока неизвестно.</b> Рекомендую: каждый вывод можно проверить. Компромисс: подробности длиннее, а для точного вклада нужны дополнительные контрольные расчёты.</span></label>
          <p className="mt-3 text-sm leading-6 text-slate-600">Срок: за счёт чего раньше или позже. Стоимость: за счёт чего дешевле или дороже. Если эффект нулевой — сказать это. Если причин не хватает — показать пробел, сохраняя доступные объяснения.</p>
          <label htmlFor="review-plan" className="mt-5 block text-sm font-semibold">Посмотреть пояснения другого плана</label>
          <select id="review-plan" value={candidateId} onChange={event => setCandidateId(event.target.value)} className={`mt-2 min-h-11 w-full min-w-0 max-w-full rounded border border-slate-300 bg-white px-2 text-sm ${focus}`}>
            {explanationCandidates.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
          <p className="mt-2 text-xs leading-5 text-slate-600">Например, WIP 5 экономит 4 дня относительно WIP 10, но всё ещё на 7 дней позже исходного плана. Нельзя скрывать одно сравнение за другим.</p>
          <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-2">
            <section className="min-w-0" aria-label="Сейчас"><h2 className="mb-2 text-sm font-semibold">Сейчас · причины не раскрыты</h2><PlanCard candidate={candidate} proposed={false} /></section>
            <section className="min-w-0" aria-label="Предлагаемый вариант"><h2 className="mb-2 text-sm font-semibold">Вариант · понятная связь с результатом</h2><PlanCard candidate={candidate} proposed /></section>
          </div>
          <details className="mt-5 text-xs leading-5 text-slate-600"><summary className={`cursor-pointer font-semibold ${focus}`}>Источники и область изменения</summary><p className="mt-2 break-words">Карточки PlanningOptimizationWorkspace и данные расчёта {evidence.runId}. Источник причин — общий расчёт, а не подпись «самый быстрый». Подписи, применение и сортировка вариантов не получают новых правил. Все числа здесь взяты из сохранённого расчёта и отдельной проверки его снимка.</p></details>
          <label htmlFor="review-comment" className="mt-5 block text-sm font-semibold">Комментарий владельца</label>
          <textarea id="review-comment" rows={3} value={selection.comment} onChange={event => setSelection({ ...selection, comment: event.target.value })} className={`mt-2 w-full rounded border border-slate-300 bg-white p-3 text-sm leading-6 text-black ${focus}`} />
        </section>
        <section className="rounded-xl border border-slate-300 bg-white p-4 sm:p-6">
          <h2 className="text-xl font-semibold">Готовый prompt для нового чата</h2>
          <p className="mt-2 text-sm leading-6">Выбор и копирование старого предложения отключены. Актуальный scope находится в едином плане перепланирования.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button className={`min-h-11 rounded bg-[#ffd200] px-4 text-sm font-semibold disabled:opacity-40 ${focus}`} type="button" disabled={!selection.enabled} onClick={copy}>Скопировать prompt</button>
            <button className={`min-h-11 rounded border border-slate-300 px-4 text-sm ${focus}`} type="button" onClick={() => { setSelection(normalizeExplanationSelection(null)); setStatus("Выбор и комментарий очищены."); }}>Очистить</button>
          </div>
          <label htmlFor="implementation-prompt" className="mt-5 block text-sm font-semibold">Prompt для реализации</label>
          <textarea id="implementation-prompt" ref={promptRef} readOnly value={prompt} rows={16} className={`mt-2 w-full min-w-0 max-w-full rounded border border-slate-300 bg-white p-3 font-mono text-[14px] leading-6 text-black ${focus}`} />
          <p role="status" className="mt-2 min-h-6 text-sm leading-6">{status || persisted.error || (hydrated ? "Выбор и комментарий сохраняются в этом браузере." : "Загрузка выбора…")}</p>
        </section>
        </fieldset>
      </div>
    </main>
  );
}
