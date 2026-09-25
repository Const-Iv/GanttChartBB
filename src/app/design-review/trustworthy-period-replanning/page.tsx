"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import PlanningOptimizationWorkspace from "@/app/_components/PlanningOptimizationWorkspace";
import { getPlanningOptimizationStatusCopy } from "@/lib/planning-optimization/cardPresentation";
import type { PlanningOptimizationMode } from "@/lib/planning-optimization/types";
import { readPeriodExplanationTaskChanges } from "@/lib/period-planning/candidateExplanations";
import { buildTrustworthyReviewExample, buildTrustworthyReviewPrompt, normalizeTrustworthySelection,
  trustworthyPlan, trustworthyReviewStorageKey, type TrustworthyReviewSelection } from "@/lib/design-review/trustworthyPeriodReview";

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const button = `min-h-11 rounded-md border border-gray-400 px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;
const money = (value: number | null | undefined) => value == null ? "Неизвестно" : new Intl.NumberFormat("ru-RU", {
  style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
const date = (value: string | null) => value ? value.split("-").reverse().join(".") : "Неизвестно";
const days = (value: number | null) => value == null ? "Не измерено" : value === 0 ? "0 дней" : `${value > 0 ? "+" : ""}${value} дн.`;

function Example({ data }: { data: ReturnType<typeof buildTrustworthyReviewExample> }) {
  const [selectedId, setSelectedId] = useState(data.result.selectedCandidateId ?? data.explanations[0]?.candidateId);
  const [showAll, setShowAll] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [mode, setMode] = useState<PlanningOptimizationMode>("balance");
  const [notice, setNotice] = useState("");
  const [phase, setPhase] = useState(data.receipt.executionState === "complete" ? "complete" : "searching");
  const unique = new Map<string, typeof data.explanations[number]>();
  for (const item of data.explanations.filter(item => item.explanation.status === "ready")) {
    if (!unique.has(item.explanation.candidateSemanticHash) || item.candidateId === selectedId) unique.set(item.explanation.candidateSemanticHash, item);
  }
  const eligible = [...unique.values()];
  const selected = data.explanations.find(item => item.candidateId === selectedId) ?? eligible[0];
  if (!selected) return <p role="alert">Проверяемый пример не получил готового объяснения. Макет нельзя согласовать до исправления расчёта.</p>;
  const explanation = selected.explanation;
  const taskChanges = readPeriodExplanationTaskChanges(data.cache, explanation);
  const oldState = data.cache.states[explanation.publishedKey];
  const newState = data.cache.states[explanation.candidateKey];
  const baseIds = new Set(Object.values(data.receipt.selectedByMode ?? {}).filter((id): id is string => typeof id === "string"));
  if (!baseIds.size && eligible[0]) baseIds.add(eligible[0].candidateId);
  baseIds.add(selected.candidateId);
  const displayed = showAll ? eligible : eligible.filter(item => baseIds.has(item.candidateId));
  const currentCopy = getPlanningOptimizationStatusCopy(data.receipt, false, false, "balance");
  const improved = eligible.some(item => item.explanation.reconciliation.total.calendarDays! < 0 || item.explanation.reconciliation.total.fullCost! < 0);
  const taskName = (id: string) => data.source.tasksData.find(task => task.id === id)?.name ?? id;
  const profile = (value: Record<string, number>) => Object.entries(value).filter(([, hours]) => hours > 0)
    .map(([key, hours]) => `${date(key)}: ${hours} ч`).join("; ");
  return <>
    <div className="grid min-w-0 gap-5 xl:grid-cols-2">
      <section className="min-w-0 rounded-md border border-gray-300 bg-gray-50 p-3" aria-label="Сейчас">
        <h3 className="font-semibold">Сейчас · настоящий компонент</h3>
        <p className="mt-3 font-medium">{currentCopy.title}</p><p className="mt-2 text-sm leading-6">{currentCopy.detail}</p>
        <p className="mt-3 text-sm leading-6">В подробностях текущей карточки — стоимость остатка, лимит периода, WIP, ошибки и расчётный вклад. Полное сохранённое объяснение не показано.</p>
        <button className={`${button} mt-3`} onClick={() => setShowCurrent(true)}>Открыть текущий экран на этом примере</button>
        <p className="mt-2 text-xs leading-5 text-gray-600">Откроется существующий PlanningOptimizationWorkspace с результатом того же расчёта. Действия ограничены локальным примером.</p>
      </section>
      <section className="min-w-0 rounded-md border border-gray-400 bg-white p-3" aria-label="Вариант">
        <h3 className="font-semibold">Вариант · один итог и готовые причины</h3>
        <label className="mt-3 block text-xs font-medium" htmlFor="review-phase">Проверить поведение макета</label>
        <select id="review-phase" value={phase} onChange={event => setPhase(event.target.value)} className={`${button} mt-1 w-full`}>
          <option value="complete">Поиск завершён</option><option value="searching">Поиск продолжается, готовые варианты доступны</option>
          <option value="stale">После расчёта изменены исходные данные</option>
        </select>
        <p className="mt-1 text-xs leading-5 text-gray-600">Переключатель демонстрирует состояния интерфейса на уже проверенном примере.</p>
        <div className="mt-3 rounded-md border border-gray-300 bg-gray-50 p-3" role="status" data-testid="review-result-status">
          <p className="font-semibold">{phase === "stale" ? "Расчёт устарел. Нужен пересчёт" : phase === "searching" ? "Поиск продолжается. Готовые варианты можно выбирать"
            : improved ? "Расчёт завершён. Найдено улучшение" : "Расчёт завершён. Улучшение не найдено"}</p>
          <p className="mt-2 text-sm leading-6">{eligible.length} вариантов прошли проверку расписания и причин. Исходный план остаётся основой сравнения. Отпуск редактора 7 сентября требует переноса его работ.</p>
        </div>
        <div className="mt-3 rounded-md border border-gray-300 p-3 text-sm leading-6"><b>Исходный план</b><br />Финиш {date(oldState.outcome.deadline)} · полная стоимость {money(oldState.outcome.forecastAtCompletion)}.<br />Не соответствует новому условию: работы редактора попадают на 7 сентября, день отпуска.</div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">Планы с готовым объяснением</p>
          <button className={button} aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>{showAll ? "Показать лучшие варианты" : "Показать все варианты"}</button></div>
        <div className="mt-2 grid min-w-0 gap-2 sm:grid-cols-2" data-testid="review-candidates">
          {displayed.map(item => { const state = data.cache.states[item.explanation.candidateKey]; return <button key={item.candidateId}
            aria-pressed={item.candidateId === selected.candidateId} onClick={() => { setSelectedId(item.candidateId); setNotice(""); }}
            className={`${button} min-w-0 text-left ${item.candidateId === selected.candidateId ? "border-2 border-black bg-gray-100" : ""}`}>
            <b>WIP {item.explanation.policy.activeBlockLimitPerResource}</b><br />{date(state.outcome.deadline)} · {money(state.outcome.forecastAtCompletion)}<br />
            <span className="text-xs">{item.candidateId === selected.candidateId ? "Выбран · " : ""}Готов к применению</span>
          </button>; })}
        </div>
        <p className="mt-2 text-xs leading-5 text-gray-600">WIP — число одновременно открытых этапов на сотрудника. Одинаковое расписание с той же политикой показано один раз. Совпадение дат не объединяет планы с разными применяемыми ограничениями.</p>
        <details className="mt-4 rounded-md border border-gray-300 p-3" open>
          <summary className={`cursor-pointer font-semibold ${focus}`}>Подробности выбранного варианта</summary>
          <section className="mt-3" aria-label="Срок"><h4 className="font-semibold">Срок · {days(explanation.reconciliation.total.calendarDays)}</h4>
            <p className="text-sm leading-6">{date(oldState.outcome.deadline)} → {date(newState.outcome.deadline)}</p></section>
          <section className="mt-3 border-t border-gray-200 pt-3" aria-label="Стоимость"><h4 className="font-semibold">Стоимость · {money(explanation.reconciliation.total.fullCost)}</h4>
            <p className="text-sm leading-6">Полная стоимость: {money(oldState.outcome.forecastAtCompletion)} → {money(newState.outcome.forecastAtCompletion)}.</p>
            <p className="text-sm leading-6">Записанный факт {money(newState.outcome.actualCost)} + прогноз остатка {money(newState.outcome.remainingForecastCost)}.</p>
            <p className="text-xs leading-5 text-gray-600">Плановые расходы: {money(newState.outcome.plannedCost)}. Лимит периода в этом примере не задан.</p>
            <p className="mt-2 text-sm leading-6">{explanation.accountingCorrection.corrections.length ? `Коррекция старого учёта: ${money(explanation.accountingCorrection.accountingCostDelta)}. Это отдельное исправление базы.` : "Коррекция старого учёта не требуется."}</p>
          </section>
          <section className="mt-3 border-t border-gray-200 pt-3" aria-label="Причины"><h4 className="font-semibold">Почему изменился результат</h4>
            <p className="mt-2 text-xs leading-5 text-gray-600">Последовательные изменения складываются в общий итог. Порядок сохранён в расчёте.</p>
            <ol className="mt-2 space-y-2 text-sm leading-6">{explanation.chain.map((step, index) => <li key={index}>
              {index + 1}. {step.kind === "rebuild" ? "Пересборка прежней очереди" : step.kind === "optimization" ? "Изменение очереди и размещения" : step.inputIds.map(id => explanation.changedInputs.find(item => item.id === id)?.label).join(", ")}: {days(step.delta?.calendarDays ?? null)}; {money(step.delta?.fullCost)}.
            </li>)}</ol>
            <p className="mt-2 text-sm font-medium">Итого: {days(explanation.reconciliation.sum.calendarDays)}; {money(explanation.reconciliation.sum.fullCost)}. Сумма сверена.</p>
            <details className="mt-3"><summary className={`cursor-pointer text-sm font-medium ${focus}`}>Сравнения с одним отменённым условием</summary>
              <p className="mt-2 text-xs leading-5 text-gray-600">Эти эффекты могут зависеть друг от друга и не суммируются.</p>
              {explanation.marginalEffects.map(effect => <div className="mt-3 text-sm leading-6" key={effect.inputId}>
                <b>{explanation.changedInputs.find(item => item.id === effect.inputId)?.label}</b>
                <p>С условием: {date(data.cache.states[effect.withKey].outcome.deadline)}. Без него: {date(data.cache.states[effect.withoutKey].outcome.deadline)}. Разница {days(effect.delta?.calendarDays ?? null)}.</p>
                {effect.absence && <p>Потеря доступного времени: {effect.absence.lostCapacityHours} ч. Затронуты: {effect.absence.tasks.map(task => `${taskName(task.taskId)} (${task.beforeHours} → ${task.afterHours} ч в день отсутствия)`).join("; ") || "назначенных работ на эти дни нет"}.</p>}
              </div>)}
            </details>
          </section>
          <details className="mt-3 border-t border-gray-200 pt-3"><summary className={`cursor-pointer font-semibold ${focus}`}>Изменения работ · {taskChanges.filter(task => task.change !== "unchanged").length}</summary>
            <p className="mt-2 text-sm leading-6">Состав сохранён: {taskChanges.length} работы, {explanation.work.remainingHours} ч остатка. Новых и удалённых задач нет.</p>
            {taskChanges.map(task => <div className="mt-3 text-sm leading-6" key={task.taskId}><b>{task.name}</b><p>Было: {profile(task.before)}.</p><p>Стало: {profile(task.after)}.</p><p>Оценка {task.estimateHours} ч · факт {task.actualHours} ч · остаток {task.remainingHours} ч.</p></div>)}
            <p className="mt-2 text-xs leading-5 text-gray-600">Все задачи уже были в исходном проекте. Сведения об авторе в истории примера не сохранены.</p>
          </details>
          <details className="mt-3 border-t border-gray-200 pt-3"><summary className={`cursor-pointer font-semibold ${focus}`}>Что проверено</summary>
            <p className="mt-2 text-sm leading-6">Состав и объём работ, зависимости, календари, мощность ресурсов, WIP, бюджет и фиксация прошлого. Нарушений выбранного расписания: {newState.validation.violations.length}.</p>
            <p className="mt-2 text-sm leading-6">Проверено {data.receipt.searchQuality?.checkedCandidateCount} вариантов поиска. Результат — лучший среди проверенных по выбранному приоритету; глобальный оптимум не доказан. Контрольные сравнения ограничены сохранёнными очередями.</p>
          </details>
        </details>
        <button className={`${button} mt-3 bg-black text-white`} disabled={phase === "stale" || explanation.status !== "ready"}
          onClick={() => setNotice("В макете выбран проверенный вариант. Рабочий проект не изменён. В приложении далее откроется существующее подтверждение применения.")}>Применить вариант · пример действия</button>
        <p className="mt-2 text-sm leading-6" role="status">{notice}</p>
      </section>
    </div>
    {showCurrent && <PlanningOptimizationWorkspace title="Текущий экран · изолированный пример" sourceLabel="Три работы, 16 часов" mode={mode}
      cards={data.cards} selectedCardId={selectedId ?? "baseline"} issues={[]} diagnostics={data.receipt.checkpoint.evaluations.flatMap(item => item.diagnostics)} receipt={data.receipt}
      loading={false} autoContinue={false} onClose={() => setShowCurrent(false)} onModeChange={setMode} onSelectCard={setSelectedId}
      onStart={() => setNotice("Результат примера уже рассчитан.")} onContinue={() => setNotice("Пример завершён.")}
      onAutoContinueChange={() => {}} onStop={() => {}} onSaveDraft={() => setNotice("Рабочие данные не сохраняются в макете.")}
      onApply={() => { setNotice("Действие текущего экрана показано только в макете."); setShowCurrent(false); }} />}
  </>;
}

export default function TrustworthyPeriodReviewPage() {
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const [edited, setEdited] = useState<TrustworthyReviewSelection | null>(null);
  const [status, setStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const saved = useMemo(() => {
    if (!hydrated) return normalizeTrustworthySelection(null);
    try { return normalizeTrustworthySelection(JSON.parse(localStorage.getItem(trustworthyReviewStorageKey) ?? "null")); }
    catch { return normalizeTrustworthySelection(null); }
  }, [hydrated]);
  const selection = edited ?? saved;
  const data = useMemo(() => hydrated ? buildTrustworthyReviewExample() : null, [hydrated]);
  const prompt = buildTrustworthyReviewPrompt(selection);
  const update = (next: TrustworthyReviewSelection) => {
    setEdited(next);
    try { localStorage.setItem(trustworthyReviewStorageKey, JSON.stringify(next)); }
    catch { setStatus("Не удалось сохранить выбор. Скопируйте prompt до закрытия страницы."); }
  };
  const selectPrompt = () => { const field = promptRef.current; if (field) { field.focus(); field.select(); field.setSelectionRange(0, field.value.length); } };
  const copy = async () => {
    selectPrompt();
    try { await navigator.clipboard.writeText(prompt); selectPrompt(); setStatus("Prompt скопирован и выделен целиком."); }
    catch { selectPrompt(); setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать вручную."); }
  };
  return <main className="min-h-screen bg-gray-100 px-3 py-5 text-black sm:px-6"><div className="mx-auto max-w-6xl space-y-5">
    <header className="rounded-lg border border-gray-300 bg-white p-4"><p className="text-xs font-semibold">GanttBB · точное решение интерфейса</p>
      <h1 className="mt-2 text-2xl font-semibold">Выбрать план с готовым объяснением</h1>
      <p className="mt-3 text-sm leading-6"><a href="#review-sources" className={`underline ${focus}`}>Связь с charter</a>: реалистичный план, понятные сроки и стоимость, одинаковый результат в preview и сохранённом проекте.</p>
      <p className="mt-2 text-sm leading-6">Полный продуктовый план уже утверждён. Здесь согласуется конкретный вид оставшегося интерфейса. Изолированный пример: три работы, 16 часов, два сотрудника по $10/ч, отпуск редактора 7 сентября. Все показатели получены рабочим расчётом; это не данные Учебный проект.</p>
    </header>
    <section className="rounded-lg border border-gray-300 bg-white p-4" aria-labelledby="decision-title">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="decision-title" className="text-lg font-semibold">Сейчас → 1 вариант</h2>
        <label className={`${button} flex items-center gap-2 font-medium`}><input type="checkbox" checked={selection.enabled} onChange={event => update({ ...selection, enabled: event.target.checked })} className={`h-5 w-5 accent-black ${focus}`} />Взять в работу</label></div>
      <label className="mt-3 flex gap-2 text-sm leading-6"><input type="radio" checked={selection.enabled} disabled={!selection.enabled} name="trustworthy-option" value="ready-result" onChange={() => update({ ...selection, option: "ready-result" })} className={`mt-1 h-4 w-4 shrink-0 accent-black ${focus}`} />
        <span><b>Рекомендую: один итог, компактные карточки и готовые причины в подробностях.</b> Список сворачивается, выбранный план остаётся видимым. Компромисс: полный список работ занимает место внутри раскрывающегося блока.</span></label>
      <div className="mt-5">{data ? <Example data={data} /> : <p>Подготавливается проверяемый пример.</p>}</div>
      <label htmlFor="trustworthy-comment" className="mt-5 block text-sm font-semibold">Комментарий владельца</label>
      <textarea id="trustworthy-comment" rows={3} value={selection.comment} onChange={event => update({ ...selection, comment: event.target.value })} className={`mt-2 w-full min-w-0 rounded border border-gray-400 bg-white p-3 text-base leading-6 text-black ${focus}`} />
      <details id="review-sources" className="mt-4 text-xs leading-5"><summary className={`cursor-pointer font-semibold ${focus}`}>Источники и область изменения</summary>
        <p className="mt-2 break-words">{trustworthyPlan}; .memory-bank/product-charter.md; PlanningOptimizationWorkspace.tsx; PeriodPlanningPreviewDialog.tsx; candidateExplanations.ts. Текущая сторона открывает настоящий компонент, вариант использует сохранённые результаты того же вызова calculatePeriodPlanScenarioSchedule. Выбор карточек не вызывает расчёт повторно.</p>
        <p className="mt-2">Проверки backend уже сохраняют подтверждённый результат операции и защищают возврат. Кнопка отмены согласуется отдельно: <a className={`underline ${focus}`} href="/gant/design-review/period-plan-rollback/">макет возврата последнего применения</a>.</p>
      </details>
    </section>
    <section className="rounded-lg border border-gray-300 bg-white p-4"><h2 className="text-xl font-semibold">Готовый prompt для нового чата</h2>
      <p className="mt-2 text-sm leading-6">Выбор и копирование сохраняют решение. Отправка prompt в чат этого worktree разрешает выбранные UI-изменения; полный план и проверки остаются обязательными.</p>
      <label htmlFor="trustworthy-prompt" className="mt-4 block text-sm font-semibold">Prompt для реализации</label>
      <textarea id="trustworthy-prompt" ref={promptRef} value={prompt} readOnly rows={selection.enabled ? 15 : 3} spellCheck={false}
        className={`mt-2 block w-full min-w-0 max-w-full resize-y rounded border border-gray-400 bg-white p-3 text-[14px] leading-6 text-black ${focus}`}
        style={{ color: "#000", backgroundColor: "#fff", overflowWrap: "anywhere" }} />
      <div className="mt-3 flex flex-wrap gap-2"><button className={`${button} bg-black text-white`} disabled={!selection.enabled} onClick={() => void copy()}>Скопировать prompt</button>
        <button className={button} onClick={() => { update(normalizeTrustworthySelection(null)); setStatus("Выбор и комментарий очищены."); }}>Очистить выбор и комментарий</button></div>
      <p className="mt-2 min-h-6 text-sm leading-6" role="status">{status}</p>
    </section>
  </div></main>;
}
