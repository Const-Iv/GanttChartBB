"use client";

import { ArrowRight, Calculator, FileLock2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  ADMIN_WORKLOAD_MINUTE_INPUTS_STORAGE_KEY,
  buildAdminWorkloadMinuteInputsPrompt,
  createDefaultAdminWorkloadMinuteInputsSelection,
  normalizeAdminWorkloadMinuteInputsSelection,
  type AdminWorkloadMinuteInputsSelection,
} from "@/lib/design-review/adminWorkloadMinuteInputsReview";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

const WorkloadFields = ({ minutes }: { minutes: boolean }) => (
  <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div><div className="text-xs font-semibold">Евгения Б.</div><div className="text-[9px] text-slate-500">Методист · режим «Подробно»</div></div>
      <span className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[9px]">Действует с 23.04.2026</span>
    </div>
    <div className="grid gap-2 sm:grid-cols-3">
      <label className="min-w-0 text-[10px] text-slate-600">
        <span>{minutes ? "Daily, мин/раб. день" : "Daily, ч/раб. день"}</span>
        <input readOnly value={minutes ? "30" : "0,5"} className="mt-1 h-9 w-full rounded border border-slate-300 bg-white px-2 text-xs text-black" />
      </label>
      <label className="min-w-0 text-[10px] text-slate-600">
        <span>{minutes ? "Weekly, мин/нед." : "Weekly, ч/нед."}</span>
        <input readOnly value={minutes ? "90" : "1,5"} className="mt-1 h-9 w-full rounded border border-slate-300 bg-white px-2 text-xs text-black" />
      </label>
      <label className="min-w-0 text-[10px] text-slate-600">
        <span>Прочая, ч/нед.</span>
        <input readOnly value="1" className="mt-1 h-9 w-full rounded border border-slate-300 bg-white px-2 text-xs text-black" />
      </label>
    </div>
    {minutes && (
      <div className="mt-3 flex items-start gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-[10px] leading-4 text-emerald-900">
        <Calculator className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        UI сохранит 30 мин как 0,5 ч и 90 мин как 1,5 ч. Расчёты, история и API продолжат работать в часах.
      </div>
    )}
  </div>
);

export default function AdminWorkloadMinuteInputsReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<AdminWorkloadMinuteInputsSelection>(
    () => createDefaultAdminWorkloadMinuteInputsSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(ADMIN_WORKLOAD_MINUTE_INPUTS_STORAGE_KEY);
      if (raw) setSelection(normalizeAdminWorkloadMinuteInputsSelection(JSON.parse(raw)));
    } catch {
      setStatus("Сохранённый выбор не удалось прочитать. Показан рекомендуемый вариант.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(ADMIN_WORKLOAD_MINUTE_INPUTS_STORAGE_KEY, JSON.stringify(selection));
    } catch {
      setStatus("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildAdminWorkloadMinuteInputsPrompt(selection), [selection]);

  const copyPrompt = async () => {
    const textarea = promptRef.current;
    if (!textarea || !selection.enabled) return;
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const promptSnapshot = textarea.value;
    try {
      await navigator.clipboard.writeText(promptSnapshot);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, textarea.value.length);
      setStatus("Prompt скопирован и оставлен выделенным целиком.");
    } catch {
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, textarea.value.length);
      setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f5f6f8] text-slate-950">
      <a href="#minute-review-main" className="sr-only fixed left-3 top-3 z-50 rounded bg-black px-3 py-2 text-sm text-white focus:not-sr-only">Перейти к содержанию</a>
      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3">
          <div><div className="text-sm font-semibold">Design review · минуты Daily / Weekly</div><div className="mt-0.5 text-[11px] text-slate-500">MBA RUS · рабочие данные не меняются</div></div>
          <a href={`${basePath}/p/project-1787139316746-sqk4b/?new=1&name=MBA+RUS`} className={`inline-flex min-h-11 items-center gap-1 rounded border border-slate-300 bg-white px-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}>Открыть текущий проект <ArrowRight className="h-3.5 w-3.5" /></a>
        </div>
      </header>

      <main id="minute-review-main" className="mx-auto max-w-[1180px] space-y-5 px-4 py-6 sm:px-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700">Продуктовый checkpoint · рабочий UI ещё не изменён</div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Короткие нормы вводятся в минутах, система продолжает считать часы</h1>
          <p className="mt-3 max-w-4xl text-sm leading-6 text-slate-700">Связь с charter: PM получает естественный ввод для коротких интервалов без второго источника истины и без изменения существующих расчётов административной нагрузки.</p>
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-950"><FileLock2 className="mt-0.5 h-4 w-4 shrink-0" />Review хранит только выбор и комментарий в localStorage. Проект, backend и SQLite не меняются.</div>
        </section>

        <article className={`overflow-hidden rounded-xl border bg-white shadow-sm ${selection.enabled ? "border-amber-400 ring-1 ring-amber-300" : "border-slate-200"}`}>
          <div className="flex flex-col gap-4 border-b border-slate-200 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
            <div><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение 1 из 1</div><h2 className="mt-2 text-lg font-semibold">Как вводить короткие нормы Daily и Weekly</h2><p className="mt-2 max-w-3xl text-xs leading-5 text-slate-600">Только два поля подробного режима. `Прочая`, остальные режимы, данные и формулы остаются без изменений.</p></div>
            <label className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded border px-3 text-xs font-semibold ${selection.enabled ? "border-amber-400 bg-[#fff3a3]" : "border-slate-300 bg-white"}`}><input type="checkbox" checked={selection.enabled} onChange={(event) => setSelection((current) => ({ ...current, enabled: event.target.checked }))} className={`h-5 w-5 accent-black ${focusRing}`} />Взять в работу</label>
          </div>

          <div className="grid min-w-0 gap-4 p-5 lg:grid-cols-2 sm:p-6">
            <section className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
              <div className="mb-3"><div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Сейчас</div><p className="mt-1 text-xs leading-5 text-slate-600">Подписи и значения — в часах; draft напрямую сохраняется в часовые поля.</p></div>
              <WorkloadFields minutes={false} />
              <div className="mt-3 text-[10px] leading-4 text-slate-500">Evidence: `page.tsx` напрямую читает и записывает `dailyHoursPerWorkingDay` / `weeklyCategoryHours`; текущей минутной конвертации нет.</div>
            </section>

            <label className={`block min-w-0 cursor-pointer rounded-xl border bg-slate-50 p-3 sm:p-4 ${selection.enabled ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200 opacity-75"}`}>
              <div className="mb-3 flex gap-3"><input type="radio" name="minute-option" checked readOnly disabled={!selection.enabled} className={`mt-0.5 h-5 w-5 shrink-0 accent-black ${focusRing}`} /><div><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">Минуты на UI-границе, часы внутри системы</span><span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase">Рекомендую</span></div><p className="mt-1 text-xs leading-5 text-slate-600">Загрузка: часы × 60. Сохранение: минуты ÷ 60. Контракт данных остаётся часовым.</p></div></div>
              <WorkloadFields minutes />
              <div className="mt-3 text-[10px] leading-4 text-slate-600"><b>Компромисс:</b> UI получает явную boundary-конверсию и два теста round-trip, зато ни один downstream-расчёт не меняется.</div>
            </label>
          </div>

          <div className="border-t border-slate-200 px-5 py-4 sm:px-6"><label className="text-xs font-semibold" htmlFor="minute-owner-comment">Комментарий владельца</label><textarea id="minute-owner-comment" value={selection.comment} onChange={(event) => setSelection((current) => ({ ...current, comment: event.target.value.slice(0, 2000) }))} rows={3} maxLength={2000} placeholder="Например: разрешить только целые минуты" className={`mt-2 w-full max-w-full resize-y rounded border border-slate-300 bg-white p-3 text-[14px] leading-6 text-black ${focusRing}`} /></div>
        </article>

        <section className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="minute-prompt-title">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">Ваш выбор · {selection.enabled ? "1 из 1" : "0 из 1"}</div><h2 id="minute-prompt-title" className="mt-2 text-xl font-semibold text-black">Готовый prompt для нового чата</h2></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => setSelection(createDefaultAdminWorkloadMinuteInputsSelection())} className={`min-h-11 rounded border border-slate-300 px-3 text-xs font-semibold active:scale-[0.96] transition-transform ${focusRing}`}>Очистить</button><button type="button" onClick={copyPrompt} disabled={!selection.enabled} className={`min-h-11 rounded bg-[#ffd200] px-3 text-xs font-semibold text-black active:scale-[0.96] transition-transform disabled:opacity-50 ${focusRing}`}>Скопировать prompt</button></div></div>
          <label htmlFor="minute-implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea id="minute-implementation-prompt" aria-label="Prompt для реализации" ref={promptRef} readOnly value={prompt} rows={Math.min(28, Math.max(12, prompt.split("\n").length))} className={`mt-2 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black shadow-inner ${focusRing}`} />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">{status || (hydrated ? "Выбор и комментарий сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}</div>
        </section>
      </main>
    </div>
  );
}
