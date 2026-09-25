"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { buildWorkReviewPrompt, checkStoredReviewEstimate, formatReviewHours, normalizeWorkReviewSelection,
  resolveWorkReviewExample, workEstimatesDecisions, workEstimatesPlan, workEstimatesReviewStorageKey,
  type WorkDecisionId, type WorkReviewSelection } from "@/lib/design-review/workEstimatesReview";

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const button = `min-h-11 rounded-md border border-gray-400 px-3 py-2 text-sm disabled:opacity-50 ${focus}`;
const field = `w-full min-w-0 rounded-md border border-gray-400 bg-white p-2 text-base text-black ${focus}`;
const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 border-b border-gray-200 py-2"><dt className="text-xs text-gray-600">{label}</dt><dd className="mt-1 font-semibold">{value}</dd></div>;
}

function WorkExample() {
  const [source, setSource] = useState<"norm" | "manual">("norm");
  const [minutes, setMinutes] = useState(42);
  const [actual, setActual] = useState(0);
  const [remaining, setRemaining] = useState(2);
  const result = resolveWorkReviewExample(source, minutes, actual, remaining);
  return <div className="grid min-w-0 gap-4 lg:grid-cols-2">
    <section className="min-w-0 rounded border border-gray-300 bg-gray-50 p-3"><h3 className="font-semibold">Сейчас · фрагмент карточки</h3>
      <p className="mt-2 text-sm">4.1 Проверка заданий · 9 сентября</p><dl className="mt-3 grid grid-cols-2 gap-x-4">
        <Metric label="Количество" value="1 задание" /><Metric label="План" value="0:42" />
        <Metric label="Сегмент 1 · Часы" value="0:00" /><Metric label="Факт" value="0:00" /></dl>
      <p className="mt-3 text-xs leading-5">Подтверждено в карточке и API, версия проекта 15. Норматив в каталоге — две минуты за задание. Это сохранённый пример, не новый ручной ввод.</p>
    </section>
    <section className="min-w-0 rounded border border-gray-400 bg-white p-3"><h3 className="font-semibold">Предлагается · работа с планом</h3>
      <p className="mt-2 text-sm">Изолированный пример на том же объёме: одно задание. Поля ниже меняют только макет.</p>
      <label className="mt-3 block text-sm font-medium">Источник плана<select className={`${field} mt-1`} value={source} onChange={event => setSource(event.target.value === "manual" ? "manual" : "norm")}><option value="norm">По нормативу</option><option value="manual">Вручную</option></select></label>
      {source === "manual" && <label className="mt-3 block text-sm">Ручной план, минут<input aria-label="Ручной план, минут" className={`${field} mt-1`} type="number" min="0" step="any" value={Number.isFinite(minutes) ? minutes : ""} onChange={event => setMinutes(event.target.valueAsNumber)} /></label>}
      <div className="mt-3 grid grid-cols-2 gap-3"><label className="text-sm">Факт, минут<input className={`${field} mt-1`} type="number" min="0" step="any" value={Number.isFinite(actual) ? actual : ""} onChange={event => setActual(event.target.valueAsNumber)} /></label>
        <label className="text-sm">Осталось, минут<input className={`${field} mt-1`} type="number" min="0" step="any" value={Number.isFinite(remaining) ? remaining : ""} onChange={event => setRemaining(event.target.valueAsNumber)} /></label></div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4" aria-live="polite"><Metric label="План задачи" value={formatReviewHours(result.estimate.hours)} />
        <Metric label="Источник" value={source === "norm" ? "По нормативу" : "Вручную"} />
        <Metric label="План сегмента" value={formatReviewHours(result.estimate.hours)} /><Metric label="Факт сегмента" value={formatReviewHours(actual / 60)} />
        <Metric label="Осталось по сегменту" value={formatReviewHours(result.remaining.hours)} /><Metric label="Прогноз полного труда" value={formatReviewHours(result.remaining.forecastHours)} /></dl>
      <p className="mt-3 text-xs leading-5">Норматив: 1 задание × 2 минуты. Остаток в этом примере задан явно. Изменение факта сохраняет оценку остатка.</p>
    </section>
  </div>;
}

function PreviewExample() {
  const [checked, setChecked] = useState(false);
  const estimate = useMemo(() => checked ? checkStoredReviewEstimate() : null, [checked]);
  return <div className="grid gap-4 lg:grid-cols-2"><section className="rounded border border-gray-300 bg-gray-50 p-3"><h3 className="font-semibold">Сейчас · Preview периода</h3>
    <p className="mt-3 text-sm font-medium">Расчёт ещё не запускался</p><p className="mt-2 text-sm">Проверено WIP: 0 из 15</p>
    <span className="mt-3 inline-block rounded border border-yellow-600 bg-yellow-300 px-3 py-2 text-sm">▷ Запустить расчёт</span>
    <p className="mt-4 text-xs leading-5">Не удалось проверить зафиксированные расходы периода «Учебный год · 2.2.4»: есть неизвестная ставка или неполные данные расходов.</p>
    <p className="mt-3 text-xs leading-5">Зафиксированный экран 07.09; элемент показан как цитата текущего интерфейса.</p></section>
    <section className="rounded border border-gray-400 bg-white p-3"><h3 className="font-semibold">Предлагается · автоматическая проверка</h3>
      <p className="mt-2 text-sm leading-6">Откройте Preview. Проверка использует реальную сохранённую пару оценок: 42 минуты и норматив две минуты.</p>
      <button className={`${button} mt-3 bg-yellow-300`} onClick={() => setChecked(true)}>Preview</button>
      {estimate?.issue && <div className="mt-4 rounded border border-amber-500 bg-amber-50 p-3" role="status"><p className="font-semibold">Нужно уточнить источник плана</p>
        <p className="mt-2 text-sm leading-6">«4.1 Проверка заданий»: сохранено 0:42, по нормативу 0:02. Источник сохранённой оценки требует проверки.</p>
        <p className="mt-2 text-sm leading-6">Прежде чем рассчитывать оставшийся объём, восстановим подтверждённый источник. Ручной план имеет приоритет, когда ручной ввод подтверждён.</p>
        <a className={`${button} mt-3 inline-block bg-white`} href="#decision-work">Посмотреть план задачи</a></div>}
      <p className="mt-3 text-xs leading-5">Пример показывает остановку на проверке входа. После её прохождения поиск запускается автоматически; готовые результаты и применение сохраняют согласованный ранее сценарий.</p></section></div>;
}

function DiagnosticExample() {
  const [details, setDetails] = useState(false);
  return <div className="grid gap-4 lg:grid-cols-2"><section className="rounded border border-gray-300 bg-gray-50 p-3"><h3 className="font-semibold">Сейчас · сообщение в Preview</h3>
    <p className="mt-3 text-sm leading-6">Есть неизвестная ставка или неполные данные расходов.</p><p className="mt-3 text-xs leading-5">Карточка завершённой «7.3.8 Актуализация скриптов» показывает план 3:00 и факт 4:35. В сохранённом плане четыре даты, в окне задачи — три.</p></section>
    <section className="rounded border border-gray-400 bg-white p-3"><h3 className="font-semibold">Предлагается · конкретное влияние</h3>
      <p className="mt-3 font-semibold">Историческое распределение требует проверки</p><p className="mt-2 text-sm leading-6">«7.3.8 Актуализация скриптов» завершена в августе. Оставшаяся работа — 0:00. Факт и даты завершения сохраняются.</p>
      <p className="mt-2 text-sm leading-6">Проверка относится к плановым часам августа. Доступность сентябрьского расчёта определяется отдельно по его работам, зависимостям, загрузке и расходам.</p>
      <button className={`${button} mt-3`} aria-expanded={details} onClick={() => setDetails(value => !value)}>Подробности расхождения</button>
      {details && <dl className="mt-3 grid grid-cols-2 gap-x-4"><Metric label="Сохранено в распределении" value="3:00" /><Metric label="Учтено текущей моделью в окне" value="2:44" /><Metric label="За пределами окна модели" value="0:16" /><Metric label="Остаток завершённой работы" value="0:00" /></dl>}
      <p className="mt-3 text-xs leading-5">Исходные часы: 0,91 + 0,91 + 0,91 + 0,27. Показ округлён до минут; точные числа сохранены. Полная готовность сентябрьского плана этим примером не заявляется.</p></section></div>;
}

export default function WorkEstimatesReviewPage() {
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const [edited, setEdited] = useState<WorkReviewSelection | null>(null);
  const [status, setStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const saved = useMemo(() => {
    if (!hydrated) return normalizeWorkReviewSelection(null);
    try { return normalizeWorkReviewSelection(JSON.parse(localStorage.getItem(workEstimatesReviewStorageKey) ?? "null")); }
    catch { return normalizeWorkReviewSelection(null); }
  }, [hydrated]);
  const selection = edited ?? saved;
  const prompt = buildWorkReviewPrompt(selection);
  const enabled = workEstimatesDecisions.some(item => selection[item.id].enabled);
  const update = (next: WorkReviewSelection) => {
    setEdited(next);
    try { localStorage.setItem(workEstimatesReviewStorageKey, JSON.stringify(next)); }
    catch { setStatus("Выбор не сохранился. Скопируйте prompt до закрытия страницы."); }
  };
  const change = (id: WorkDecisionId, value: Partial<WorkReviewSelection[WorkDecisionId]>) => update({ ...selection, [id]: { ...selection[id], ...value } });
  const selectPrompt = () => { const field = promptRef.current; if (field) { field.focus(); field.select(); field.setSelectionRange(0, field.value.length); } };
  const copy = async () => {
    selectPrompt();
    try { await navigator.clipboard.writeText(prompt); selectPrompt(); setStatus("Prompt скопирован и выделен целиком."); }
    catch { selectPrompt(); setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать вручную."); }
  };
  return <main className="min-h-screen bg-gray-100 p-3 text-black sm:p-6"><div className="mx-auto max-w-6xl space-y-5">
    <header className="rounded-lg border border-gray-300 bg-white p-4"><p className="text-xs font-semibold">GanttBB · согласованная логика расчётов</p><h1 className="mt-2 text-2xl font-semibold">План, факт и оставшаяся работа</h1>
      <p className="mt-3 text-sm leading-6">Связь с charter: одинаковые часы в плане, интерфейсе и сохранённом проекте. Логика уже утверждена. Здесь показаны три конкретных решения интерфейса перед внедрением.</p>
      <p className="mt-2 text-sm leading-6">Слева — фрагменты подтверждённого интерфейса. Справа — изолированные примеры. Изменения и выбор хранятся только в этом макете.</p></header>
    {workEstimatesDecisions.map(item => <section key={item.id} id={`decision-${item.id}`} className="min-w-0 rounded-lg border border-gray-300 bg-white p-4" aria-labelledby={`title-${item.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 id={`title-${item.id}`} className="text-lg font-semibold">{item.title}</h2>
        <label className={`${button} flex items-center gap-2`}><input className={`h-5 w-5 accent-black ${focus}`} type="checkbox" checked={selection[item.id].enabled} onChange={event => change(item.id, { enabled: event.target.checked })} />Взять в работу</label></div>
      <label className="mt-3 flex gap-2 text-sm leading-6"><input className={`mt-1 h-4 w-4 shrink-0 accent-black ${focus}`} type="radio" name={`option-${item.id}`} value={item.id} disabled={!selection[item.id].enabled} checked={selection[item.id].enabled} onChange={() => change(item.id, { enabled: true })} /><span><b>Рекомендую: {item.option}.</b> {item.tradeoff}</span></label>
      <p className="my-4 text-xs font-semibold uppercase tracking-wide text-gray-600">Сейчас → 1 конкретный вариант</p>
      {item.id === "work" ? <WorkExample /> : item.id === "preview" ? <PreviewExample /> : <DiagnosticExample />}
      <label className="mt-4 block text-sm font-medium" htmlFor={`comment-${item.id}`}>Комментарий владельца</label><textarea id={`comment-${item.id}`} className={`${field} mt-1`} rows={2} value={selection[item.id].comment} onChange={event => change(item.id, { comment: event.target.value })} />
      <details className="mt-3 text-xs leading-5"><summary className={`cursor-pointer ${focus}`}>Область и источник решения</summary><p className="mt-2 break-words">{item.summary}</p><p className="mt-2 break-words">{workEstimatesPlan}; .memory-bank/product-charter.md. Источник текущего состояния: task drawer page.tsx, PeriodPlanningPreviewDialog.tsx, PlanningOptimizationWorkspace.tsx, API проекта project-demo, projectRevision 15, чтение 07.09.2026. Предлагаемые числа карточки вычисляет общий taskWorkEstimate.</p></details>
    </section>)}
    <section className="min-w-0 rounded-lg border border-gray-300 bg-white p-4"><h2 className="text-xl font-semibold">Готовый prompt для нового чата</h2><p className="mt-2 text-sm leading-6">Отметьте решения и отправьте готовый prompt в чат этого worktree. Полный согласованный объём расчётов сохраняется.</p>
      <label htmlFor="work-prompt" className="mt-4 block text-sm font-semibold">Prompt для реализации</label><textarea id="work-prompt" ref={promptRef} readOnly value={prompt} rows={enabled ? 14 : 3} spellCheck={false} className={`mt-2 block w-full min-w-0 max-w-full resize-y rounded border border-gray-400 p-3 text-[14px] leading-6 ${focus}`} style={{ color: "#000", backgroundColor: "#fff", overflowWrap: "anywhere" }} />
      <div className="mt-3 flex flex-wrap gap-2"><button className={`${button} bg-yellow-300`} disabled={!enabled} onClick={() => void copy()}>Скопировать prompt</button><button className={button} onClick={() => { update(normalizeWorkReviewSelection(null)); setStatus("Выбор и комментарии очищены."); }}>Очистить выбор и комментарии</button></div><p className="mt-2 min-h-6 text-sm" role="status">{status}</p>
    </section>
  </div></main>;
}
