"use client";

import { ArrowLeft, Clipboard, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import InlineDatePicker from "@/app/_components/InlineDatePicker";
import {
  buildTimeDoctorFactsImplementationPrompt,
  createDefaultTimeDoctorFactsReviewSelection,
  normalizeTimeDoctorFactsReviewSelection,
  TIME_DOCTOR_FACTS_OPTIONS,
  TIME_DOCTOR_FACTS_REVIEW_STORAGE_KEY,
  type TimeDoctorFactsReviewSelection,
} from "@/lib/design-review/timeDoctorFactsReview";

const focusClassName = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function FactCard({ proposed }: { proposed: boolean }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-semibold text-slate-500">Задача · 7.1.6 актуализация скриптов</div>
      <div className="mt-3 grid grid-cols-[auto_1fr_1fr] items-center gap-2 text-xs">
        <span className="text-slate-500">Часы</span>
        <div className="rounded-md border border-slate-200 bg-slate-50 px-2 py-2 text-center text-slate-600">План 12:00</div>
        <div className="rounded-md border border-orange-300 bg-orange-50 px-2 py-2 text-center text-slate-950">{proposed ? "Факт 02:13" : "02:13"}</div>
      </div>
      {proposed ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-[150px_minmax(0,1fr)]">
          <label className="text-xs text-slate-600">Дата факта<InlineDatePicker ariaLabel="Дата факта" value={new Date(2026, 6, 30)} onChange={() => undefined} format="iso" disabled className="mt-1 w-full" triggerClassName="h-10 w-full justify-start text-sm" textClassName="text-sm" /></label>
          <p className="self-end text-xs leading-5 text-emerald-700">Однодневная запись выбирает дату автоматически; при нескольких датах выбор обязателен.</p>
        </div>
      ) : (
        <p className="mt-3 text-xs leading-5 text-red-700">Сейчас дата не видна: положительный `actualHours` может попасть в общий факт, но не в канонический бюджет.</p>
      )}
    </div>
  );
}

export default function TimeDoctorFactsReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<TimeDoctorFactsReviewSelection>(() => createDefaultTimeDoctorFactsReviewSelection());
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(TIME_DOCTOR_FACTS_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeTimeDoctorFactsReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать; показан безопасный вариант по умолчанию.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(TIME_DOCTOR_FACTS_REVIEW_STORAGE_KEY, JSON.stringify(selection));
    } catch {
      setStatusMessage("Локальное сохранение недоступно; выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildTimeDoctorFactsImplementationPrompt(selection), [selection]);
  const selectPrompt = () => {
    const textarea = promptRef.current;
    if (!textarea) return;
    textarea.focus();
    textarea.setSelectionRange(0, textarea.value.length);
  };
  const copyPrompt = async () => {
    selectPrompt();
    try {
      await navigator.clipboard.writeText(prompt);
      selectPrompt();
      setStatusMessage("Prompt скопирован и оставлен выделенным целиком.");
    } catch {
      selectPrompt();
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  return (
    <div className="bb-design-scope min-h-screen overflow-x-hidden bg-[#f5f6f8] text-slate-950">
      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div><div className="text-sm font-semibold">Design review · Time Doctor</div><div className="mt-0.5 text-[11px] text-slate-500">Task scope · датированный ручной факт</div></div>
          <a href={`${basePath}/`} className={`inline-flex min-h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold ${focusClassName}`}><ArrowLeft className="h-4 w-4" aria-hidden="true" />GanttBB</a>
        </div>
      </header>
      <main id="time-doctor-facts-review-main" className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700">Подтверждённая системная ошибка</div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight">Как вводить ручной факт, чтобы бюджет видел дату</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">Текущий экран редактирует агрегат часов и очищает `actualDaily`. Поэтому часы видны в общем факте, но датированный бюджет не получает новую запись.</p>
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">Источники: `src/app/page.tsx` → `updateAssignmentActualHours`; `src/lib/metrics/actualWorkLedger.ts`; `src/lib/budget/actualHours.ts`; `backend/src/db.js`.</div>
        </section>
        <section aria-labelledby="facts-comparison-title" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 id="facts-comparison-title" className="text-lg font-semibold">Сейчас → 1–3 конкретных варианта</h2>
          <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2"><div><div className="mb-2 text-xs font-semibold text-red-700">Сейчас</div><FactCard proposed={false} /></div><div><div className="mb-2 text-xs font-semibold text-emerald-700">Вариант 1 · рекомендуемый</div><FactCard proposed /></div></div>
          <div className="mt-4 grid gap-3 lg:grid-cols-3">{TIME_DOCTOR_FACTS_OPTIONS.map((option) => <label key={option.id} className={`block rounded-lg border p-3 ${selection.optionId === option.id ? "border-slate-950 bg-slate-50" : "border-slate-200 bg-white"}`}><span className="flex items-start gap-2"><input type="radio" name="facts-option" checked={selection.optionId === option.id} onChange={() => setSelection((current) => ({ ...current, optionId: option.id }))} className="mt-1 h-4 w-4" /> <span className="text-sm font-semibold">{option.title}</span></span><span className="mt-2 block text-xs leading-5 text-slate-600">{option.summary}</span><span className="mt-2 block text-[11px] leading-5 text-slate-500">Компромисс: {option.tradeoff}</span></label>)}</div>
          <label className="mt-4 flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={selection.optedIn} onChange={(event) => setSelection((current) => ({ ...current, optedIn: event.target.checked }))} className="h-5 w-5" />Взять в работу</label>
          <label className="mt-3 block text-xs font-semibold text-slate-700">Комментарий владельца<textarea value={selection.comment} onChange={(event) => setSelection((current) => ({ ...current, comment: event.target.value }))} rows={3} className="mt-1 w-full rounded-md border border-slate-300 bg-white p-3 text-sm text-slate-950 focus-visible:outline-2 focus-visible:outline-black" placeholder="Что важно сохранить?" /></label>
        </section>
        <section aria-labelledby="facts-prompt-title" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Готовый prompt для нового чата</div><h2 id="facts-prompt-title" className="mt-2 text-xl font-semibold">Prompt для реализации</h2></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => { setSelection(createDefaultTimeDoctorFactsReviewSelection()); setStatusMessage("Выбор и комментарий очищены."); }} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold ${focusClassName}`}><RotateCcw className="h-4 w-4" aria-hidden="true" />Очистить</button><button type="button" onClick={copyPrompt} disabled={!selection.optedIn} className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${focusClassName}`}><Clipboard className="h-4 w-4" aria-hidden="true" />Скопировать prompt</button></div></div><textarea ref={promptRef} readOnly value={prompt} rows={Math.min(30, Math.max(12, prompt.split("\n").length))} className="mt-4 w-full max-w-full overflow-x-hidden rounded-md border border-slate-300 bg-white p-3 text-[14px] leading-6 text-black focus-visible:outline-2 focus-visible:outline-black" />{statusMessage && <p role="status" className="mt-3 text-xs leading-5 text-slate-700">{statusMessage}</p>}</section>
      </main>
    </div>
  );
}
