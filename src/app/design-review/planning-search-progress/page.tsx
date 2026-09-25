"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildSearchProgressReviewPrompt, getSearchProgressReviewFrame, searchProgressEvidence,
  searchProgressReviewStorageKey,
} from "@/lib/design-review/planningSearchProgressReview";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const button = `min-h-10 rounded border border-gray-300 px-3 py-2 text-sm ${focus}`;

type ReviewState = { enabled: boolean; comment: string; step: number; paused: boolean; continuation: boolean };
const initial: ReviewState = { enabled: false, comment: "", step: 89, paused: false, continuation: false };

export default function PlanningSearchProgressReview() {
  const [state, setState] = useState(initial);
  const [status, setStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const hydration = window.requestAnimationFrame(() => {
    try {
      const raw = localStorage.getItem(searchProgressReviewStorageKey);
      const saved: unknown = raw ? JSON.parse(raw) : null;
      if (saved && typeof saved === "object") {
        const value = saved as Record<string, unknown>;
        setState({ enabled: value.enabled === true, comment: typeof value.comment === "string" ? value.comment : "",
          step: typeof value.step === "number" ? Math.max(0, Math.min(value.step, searchProgressEvidence.candidates.length)) : initial.step,
          paused: value.paused === true, continuation: value.continuation === true });
      }
    } catch { setStatus("Сохранённый выбор недоступен. Выберите решение заново."); }
    });
    return () => window.cancelAnimationFrame(hydration);
  }, []);
  const frame = getSearchProgressReviewFrame(state.step, state.continuation);
  const prompt = useMemo(() => state.enabled ? buildSearchProgressReviewPrompt(state.comment) : "", [state.enabled, state.comment]);
  const patch = (change: Partial<ReviewState>) => {
    const next = { ...state, ...change };
    setState(next);
    try { localStorage.setItem(searchProgressReviewStorageKey, JSON.stringify(next)); }
    catch { setStatus("Выбор не удалось сохранить в этом браузере."); }
  };
  const copy = async () => {
    const field = promptRef.current;
    if (!field || !prompt) return;
    field.focus(); field.select(); field.setSelectionRange(0, field.value.length);
    try { await navigator.clipboard.writeText(prompt); setStatus("Prompt скопирован. Весь текст выделен."); }
    catch { setStatus("Автокопирование недоступно. Текст выделен — нажмите Cmd/Ctrl+C."); }
  };
  return <main className="mx-auto max-w-6xl space-y-5 p-4 text-black sm:p-6">
    <header className="space-y-2">
      <p className="text-sm">GanttBB · Согласование исправления</p>
      <h1 className="text-2xl font-semibold">Честный прогресс расчёта плана</h1>
      <p className="text-sm">Связь с charter: понимать полноту проверки вариантов до выбора и применения плана.</p>
      <p className="text-sm text-gray-600">Это отдельный обзор интерфейса. Переключатели ниже показывают этапы на фактическом составе поиска; они не запускают расчёт и не меняют проект.</p>
    </header>
    <section className="rounded border border-gray-300 p-3">
      <h2 className="mb-2 text-lg font-semibold">Сейчас — сообщение владельца</h2>
      <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs">
        <strong>Поиск продолжается. Готовые варианты можно выбирать</strong>
        <p className="mt-1">89 вариантов прошли проверку расписания и причин.</p>
        <div className="mt-2 rounded border border-gray-300 bg-white/70 px-2 py-1.5 font-semibold">Проверено WIP: 15 из 15</div>
        <div className="mt-2 h-1 rounded bg-yellow-400" />
      </div>
      <p className="mt-2 text-sm">Полная полоса обещает завершение, хотя остаются варианты. Обезличенный исторический пример: исходный расчёт уже завершился; ссылка на реальный проект не публикуется.</p>
    </section>
    <section className="space-y-3 rounded border border-gray-300 p-3">
      <h2 className="text-lg font-semibold">Предлагается — три отдельных счётчика</h2>
      <p className="text-sm">Рекомендую этот вариант: общий объём виден по вариантам, пригодность — по результатам, завершённость WIP — по всем связанным проверкам. Компромисс: вместо одного счётчика будет три.</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Пример этапа расчёта">
        {[
          ["Начало", 0], ["Промежуточный шаг", 8], ["Перед концом", frame.total - 2],
          ["Остался контрольный", frame.total - 1], ["Завершено", frame.total],
        ].map(([label, step]) => <button key={label} className={`${button} ${state.step === step ? "bg-yellow-300" : "bg-white"}`}
          aria-pressed={state.step === step} onClick={() => patch({ step: Number(step), paused: false, continuation: false })}>{label}</button>)}
        <button className={button} disabled={frame.complete} onClick={() => patch({ paused: !state.paused })}>{state.paused ? "Продолжить пример" : "Остановить пример"}</button>
      </div>
      <label className="flex items-center gap-2 text-sm"><input className={focus} type="checkbox" checked={state.continuation}
        onChange={event => patch({ continuation: event.target.checked })} />Остаётся незавершённое продолжение</label>
      <div className="space-y-2 rounded border border-emerald-200 bg-emerald-50 p-3" data-testid="proposed-progress">
        <p className="text-sm font-semibold">{frame.complete ? "Проверка всех вариантов завершена" : state.paused ? "Поиск остановлен. Результаты сохранены" : "Поиск продолжается"}</p>
        <div className="grid gap-2 rounded border border-gray-300 bg-white/70 p-2 text-sm sm:grid-cols-3">
          <div>Проверено вариантов<strong className="block tabular-nums">{frame.checked} из {frame.total}</strong></div>
          <div>Допустимых результатов<strong className="block tabular-nums">{frame.valid}</strong></div>
          <div>Полностью проверено WIP<strong className="block tabular-nums">{frame.completeWip} из {frame.totalWip}</strong></div>
        </div>
        <div role="progressbar" aria-label="Общий прогресс проверки вариантов" aria-valuemin={0} aria-valuemax={100} aria-valuenow={frame.percent} className="h-1.5 overflow-hidden rounded bg-gray-200">
          <div className="h-full rounded bg-yellow-400" style={{ width: `${frame.percent}%` }} />
        </div>
        <p className="text-xs text-gray-700">{frame.complete ? "Все запланированные проверки завершены." : state.continuation ? "Есть незавершённая проверка: общий поиск ещё не завершён." : "Счётчики обновляются после завершения проверки варианта."}</p>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li><strong>Проверено вариантов</strong> — законченные проверки, включая неудачные и контрольные. Незавершённая проверка не засчитывается.</li>
        <li><strong>Допустимых результатов</strong> — проверенные планы, которые прошли проверку расписания и причин.</li>
        <li><strong>Полностью проверено WIP</strong> — значения, для которых завершены все запланированные проверки. WIP — число одновременно открытых блоков работ у исполнителя.</li>
      </ul>
      <p className="text-sm">В этом составе поиска контрольный вариант относится к WIP 5. Пока он не проверен, WIP 5 тоже не завершён. Даже если все обычные очереди пройдены, общий прогресс ещё не равен 100%.</p>
      <details className="rounded border border-gray-300 p-2 text-sm">
        <summary className={`cursor-pointer ${focus}`}>Источники и границы решения</summary>
        <p className="mt-2 break-words">Скриншот владельца и сохранённый {searchProgressEvidence.runId}, версия проекта {searchProgressEvidence.projectRevision}. Состав: {frame.total} вариантов, {frame.totalWip} значений WIP. Этапы примера построены из упорядоченного списка этого расчёта; это демонстрация отображения, а не запись его промежуточных экранов.</p>
        <p className="mt-2">Ошибка воспроизведена двумя падающими тестами. Затрагиваются данные прогресса, их сохранение/восстановление и этот блок. Выбор плана, ограничения, бюджет, данные проекта и кнопка применения не меняются. Старые расчёты без полного состава поиска не должны показывать недоказанное завершение.</p>
      </details>
      <div className="space-y-3 border-t border-gray-200 pt-3">
        <label className="flex min-h-10 items-center gap-2 font-semibold"><input type="checkbox" className={focus} checked={state.enabled} onChange={event => patch({ enabled: event.target.checked })} />Взять в работу</label>
        <label className="flex min-h-10 items-center gap-2 text-sm"><input type="radio" className={focus} name="progress-variant" checked={state.enabled} disabled={!state.enabled} onChange={() => patch({ enabled: true })} />Три счётчика и общая полоса по вариантам</label>
        <label className="block text-sm">Комментарий владельца<textarea className={`mt-1 block min-h-20 w-full rounded border border-gray-400 bg-white p-2 text-black ${focus}`}
          value={state.comment} onChange={event => patch({ comment: event.target.value })} /></label>
        <button className={button} onClick={() => { patch(initial); setStatus(""); }}>Очистить выбор и комментарий</button>
      </div>
    </section>
    <section className="space-y-3 rounded border border-gray-300 p-3">
      <h2 className="text-lg font-semibold">Готовый prompt для нового чата</h2>
      <p className="text-sm">После выбора скопируйте prompt и отправьте в новом чате этого worktree. Копирование сохраняет решение; отправка разрешает реализацию.</p>
      <label className="block text-sm">Prompt для реализации<textarea ref={promptRef} readOnly value={prompt}
        className={`mt-1 block min-h-64 w-full min-w-0 rounded border border-gray-400 bg-white p-3 text-black ${focus}`}
        style={{ color: "#000", backgroundColor: "#fff", fontSize: 14, lineHeight: "24px", overflowWrap: "anywhere" }} /></label>
      {!state.enabled && <p className="text-sm">Отметьте «Взять в работу», чтобы получить prompt только для этого решения.</p>}
      <button className={`${button} bg-yellow-300 font-semibold`} disabled={!state.enabled} onClick={() => void copy()}>Скопировать prompt</button>
      <p role="status" className="text-sm">{status}</p>
    </section>
  </main>;
}
