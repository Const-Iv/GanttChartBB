"use client";

import { AlertTriangle, ArrowLeft, CheckCircle2, Clipboard, RotateCcw, TrendingDown } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildTimeDoctorImportTruthfulImplementationPrompt,
  createDefaultTimeDoctorImportTruthfulReviewSelection,
  normalizeTimeDoctorImportTruthfulReviewSelection,
  TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_ITEMS,
  TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_STORAGE_KEY,
  type TimeDoctorImportTruthfulReviewSelection,
} from "@/lib/design-review/timeDoctorImportTruthfulReview";

const focusClassName = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const pressClassName = "active:scale-[0.96] transition-transform";

function Metric({ label, value, emphasis = false }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div className={`min-w-0 rounded-md px-3 py-2 ${emphasis ? "bg-emerald-50" : "bg-slate-50"}`}>
      <div className="text-[11px] leading-4 text-slate-500">{label}</div>
      <div className={`mt-1 break-words text-sm font-semibold tabular-nums ${emphasis ? "text-emerald-800" : "text-slate-950"}`}>
        {value}
      </div>
    </div>
  );
}

function CurrentVisual({ itemId }: { itemId: string }) {
  if (itemId === "source-rows") {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold tabular-nums">
          <span>Добавится: 22</span><span>Часы: 21:35</span><span>$239.4</span>
        </div>
        <div className="mt-3 rounded-md border border-amber-200 bg-white p-3 text-xs">
          <div className="font-semibold">7.1.6 актуализация скриптов — Полина</div>
          <div className="mt-1 text-slate-600">3 дня · 3:12 ч · 29.07–04.08</div>
          <div className="mt-2 text-amber-800">Три строки файла выглядят как одно действие.</div>
        </div>
      </div>
    );
  }

  if (itemId === "truthful-delta") {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <Metric label="Добавится" value="22 задачи" />
          <Metric label="Часы" value="21:35" />
          <Metric label="Начисление" value="$239.4" />
        </div>
        <p className="mt-3 text-xs leading-5 text-amber-900">При replace проект фактически изменился на +16:18 / +$187.5.</p>
      </div>
    );
  }

  if (itemId === "progress-forecast") {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="text-xs font-semibold">Подтвердить задачи</div>
        <p className="mt-2 text-xs leading-5 text-slate-600">Прогноз выполнения отсутствует. После импорта показатель неожиданно меняется с 69.99% на 69.74%.</p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
      <div className="flex items-start gap-2 font-semibold"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Сохранение проекта</div>
      <code className="mt-2 block break-words rounded bg-white px-2 py-2 text-[11px] leading-5">UNIQUE constraint failed: index “uq_resource_rates_natural”</code>
    </div>
  );
}

function OptionVisual({ itemId, optionId }: { itemId: string; optionId: string }) {
  if (itemId === "source-rows" && optionId === "row-cards") {
    return (
      <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-xs">
        {[
          ["Строка 14", "29.07.2026", "0:48"],
          ["Строка 15", "03.08.2026", "1:12"],
          ["Строка 16", "04.08.2026", "1:12"],
        ].map(([row, date, hours]) => (
          <div key={row} className="rounded-md border border-slate-200 bg-white p-2">
            <div className="flex flex-wrap justify-between gap-2 font-semibold"><span>{row} · 7.1.6</span><span className="tabular-nums">{hours}</span></div>
            <div className="mt-1 text-slate-600">{date} · Полина Ефремова</div>
          </div>
        ))}
      </div>
    );
  }

  if (itemId === "source-rows") {
    return (
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white text-[11px]">
        <div className="grid grid-cols-[54px_1fr_52px] bg-slate-100 px-2 py-2 font-semibold"><span>Строка</span><span>Дата · задача</span><span>Часы</span></div>
        {[["14", "29.07 · 7.1.6", "0:48"], ["15", "03.08 · 7.1.6", "1:12"], ["16", "04.08 · 7.1.6", "1:12"]].map((row) => (
          <div key={row[0]} className="grid grid-cols-[54px_1fr_52px] border-t border-slate-100 px-2 py-2 tabular-nums"><span>{row[0]}</span><span>{row[1]}</span><span>{row[2]}</span></div>
        ))}
      </div>
    );
  }

  if (itemId === "truthful-delta" && optionId === "net-first") {
    return (
      <div className="rounded-lg bg-slate-50 p-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <Metric label="Изменение проекта" value="+16:18 · +$187.5" emphasis />
          <Metric label="В файле" value="21:35 · $239.4" />
          <Metric label="Станет на датах" value="21:35 · $239.4" />
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Metric label="В файле" value="0:43" /><Metric label="Уже есть" value="2:43" /><Metric label="Станет" value="0:43" /><Metric label="Изменение" value="-2:00" emphasis />
        </div>
      </div>
    );
  }

  if (itemId === "truthful-delta") {
    return (
      <div className="rounded-lg bg-slate-50 p-3 text-xs">
        <div className="font-semibold">Replace · Даша · 4.4.6</div>
        <div className="mt-3 flex flex-wrap items-center gap-2 tabular-nums"><span className="rounded bg-white px-2 py-1">Было 2:43</span><span aria-hidden="true">→</span><span className="rounded bg-white px-2 py-1">Станет 0:43</span><span className="rounded bg-emerald-50 px-2 py-1 font-semibold text-emerald-800">Δ -2:00</span></div>
      </div>
    );
  }

  if (itemId === "progress-forecast" && optionId === "forecast-with-reasons") {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
        <div className="flex flex-wrap items-center gap-2"><TrendingDown className="h-4 w-4 text-rose-700" aria-hidden="true" /><span className="text-sm font-semibold tabular-nums">69.99% → 69.74%</span><span className="text-xs font-semibold text-rose-700">−0.25 п.п.</span></div>
        <div className="mt-2 flex flex-wrap gap-2 text-[11px]"><span className="rounded bg-white px-2 py-1">Новых задач с 0%: 6</span><span className="rounded bg-white px-2 py-1">Переоткрывается: 1</span></div>
      </div>
    );
  }

  if (itemId === "progress-forecast") {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold tabular-nums">Выполнение 69.99% → 69.74%</span><span className="text-xs text-rose-700">−0.25 п.п.</span></div>
        <button type="button" className={`mt-2 min-h-10 rounded-md border border-slate-300 px-3 text-xs font-semibold ${focusClassName}`}>Показать причины</button>
      </div>
    );
  }

  if (itemId === "rate-normalization" && optionId === "inline-notice") {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs">
        <div className="flex items-start gap-2 font-semibold text-amber-900"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Нормализованы ставки за 2 даты</div>
        <ul className="mt-2 space-y-1 leading-5 text-slate-700"><li>Евгения · 23.04.2026 → $7</li><li>Игорь · 07.07.2026 → $15</li></ul>
        <p className="mt-2 leading-5 text-slate-600">На каждую дату сохранена последняя legacy-запись. Новая вторая ставка дня будет заблокирована в форме.</p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-300 bg-white p-3 text-xs">
      <div className="font-semibold">Проверить нормализацию ставок</div>
      <p className="mt-2 leading-5 text-slate-600">2 даты · последняя ставка дня уже выбрана. Просмотрите список перед первым сохранением.</p>
      <button type="button" className={`mt-2 min-h-10 rounded-md bg-slate-950 px-3 font-semibold text-white ${focusClassName} ${pressClassName}`}>Применить нормализацию</button>
    </div>
  );
}

export default function TimeDoctorImportTruthfulPreviewReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<TimeDoctorImportTruthfulReviewSelection>(() =>
    createDefaultTimeDoctorImportTruthfulReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeTimeDoctorImportTruthfulReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать; показаны безопасные варианты по умолчанию.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_STORAGE_KEY, JSON.stringify(selection));
    } catch {
      setStatusMessage("Локальное сохранение недоступно; выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildTimeDoctorImportTruthfulImplementationPrompt(selection), [selection]);
  const selectedCount = Object.values(selection).filter((item) => item.optedIn).length;

  const updateItem = (
    itemId: keyof TimeDoctorImportTruthfulReviewSelection,
    patch: Partial<TimeDoctorImportTruthfulReviewSelection[keyof TimeDoctorImportTruthfulReviewSelection]>,
  ) => {
    setSelection((current) => ({ ...current, [itemId]: { ...current[itemId], ...patch } }));
  };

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
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div><div className="text-sm font-semibold">Design review · Импорт Time Doctor</div><div className="mt-0.5 text-[11px] text-slate-500">Task scope · правдивый preview и безопасные ставки</div></div>
          <a href={`${basePath}/`} className={`inline-flex min-h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold ${focusClassName}`}><ArrowLeft className="h-4 w-4" aria-hidden="true" />GanttBB</a>
        </div>
      </header>

      <main id="time-doctor-import-review-main" className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700">Реальные данные MBA RUS · 28 строк файла</div>
          <h1 className="mt-3 max-w-4xl text-2xl font-semibold tracking-tight text-balance">Как показать то, что действительно изменится после импорта</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 text-pretty">Сейчас экран смешивает количество карточек, объём файла и абсолютный итог затронутых дат. Ниже каждое решение начинается с воспроизведённого текущего состояния и показывает конкретные варианты на тех же данных.</p>
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">Источники: приложенные CSV/JSON и скриншоты; isolated browser replay: 28 строк → 22 карточки, sum 26:52/$291.4, replace preview 21:35/$239.4, actual +16:18/+$187.5.</div>
        </section>

        {TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_ITEMS.map((item, index) => {
          const itemSelection = selection[item.id];
          return (
            <section key={item.id} aria-labelledby={`${item.id}-title`} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение {index + 1} из {TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_ITEMS.length}</div>
              <h2 id={`${item.id}-title`} className="mt-2 text-xl font-semibold tracking-tight text-balance">{item.title}</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600 text-pretty">{item.currentState}</p>
              <div className="mt-4 min-w-0">
                <div className="mb-2 text-xs font-semibold text-red-700">Сейчас</div>
                <CurrentVisual itemId={item.id} />
              </div>
              <div className="mt-5 grid min-w-0 gap-4 lg:grid-cols-2">
                {item.options.map((option, optionIndex) => {
                  const recommended = "recommended" in option && option.recommended;
                  const selected = itemSelection.optionId === option.id;
                  return (
                    <label key={option.id} className={`block min-w-0 rounded-xl border p-4 ${selected ? "border-slate-950 bg-slate-50" : "border-slate-200 bg-white"}`}>
                      <span className="flex min-w-0 items-start gap-3">
                        <input type="radio" name={`${item.id}-option`} checked={selected} onChange={() => updateItem(item.id, { optionId: option.id })} className={`mt-1 h-5 w-5 shrink-0 accent-black ${focusClassName}`} />
                        <span className="min-w-0"><span className="block text-sm font-semibold">Вариант {optionIndex + 1}{recommended ? " · рекомендуемый" : ""}</span><span className="mt-1 block text-base font-semibold leading-6 text-slate-950">{option.title}</span></span>
                      </span>
                      <span className="mt-3 block"><OptionVisual itemId={item.id} optionId={option.id} /></span>
                      <span className="mt-3 block text-sm leading-6 text-slate-700 text-pretty">{option.summary}</span>
                      <span className="mt-2 block text-xs leading-5 text-slate-600"><strong>Компромисс:</strong> {option.tradeoff}</span>
                      <span className="mt-2 block text-xs leading-5 text-slate-600"><strong>Зона:</strong> {option.affectedScope}</span>
                      <span className="mt-2 block text-[11px] leading-5 text-slate-500"><strong>Evidence:</strong> {option.evidence}</span>
                    </label>
                  );
                })}
              </div>
              <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,220px)_minmax(0,1fr)] lg:items-start">
                <label className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3 text-sm font-semibold"><input type="checkbox" checked={itemSelection.optedIn} onChange={(event) => updateItem(item.id, { optedIn: event.target.checked })} className={`h-5 w-5 accent-black ${focusClassName}`} />Взять в работу</label>
                <label className="block text-xs font-semibold text-slate-700">Комментарий владельца<textarea value={itemSelection.comment} onChange={(event) => updateItem(item.id, { comment: event.target.value })} rows={3} className={`mt-1 w-full rounded-md border border-slate-300 bg-white p-3 text-base leading-6 text-slate-950 sm:text-sm ${focusClassName}`} placeholder="Что важно сохранить или уточнить?" /></label>
              </div>
              <p className="mt-3 text-[11px] leading-5 text-slate-500">Source/runtime evidence: {item.source}</p>
            </section>
          );
        })}

        <section aria-labelledby="time-doctor-import-prompt-title" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div><div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"><CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />Готовый prompt для нового чата</div><h2 id="time-doctor-import-prompt-title" className="mt-2 text-xl font-semibold text-black">Prompt для реализации</h2><p className="mt-1 text-sm leading-6 text-slate-700">Выбрано: {selectedCount} из {TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_ITEMS.length}. Отметьте решения, выберите ровно один вариант в каждом и при необходимости оставьте комментарий.</p></div>
            <div className="flex flex-wrap gap-2"><button type="button" onClick={() => { setSelection(createDefaultTimeDoctorImportTruthfulReviewSelection()); setStatusMessage("Выбор и комментарии очищены."); }} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-100 ${focusClassName} ${pressClassName}`}><RotateCcw className="h-4 w-4" aria-hidden="true" />Очистить</button><button type="button" onClick={copyPrompt} disabled={selectedCount === 0} className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] disabled:cursor-not-allowed disabled:opacity-50 ${focusClassName} ${pressClassName}`}><Clipboard className="h-4 w-4" aria-hidden="true" />Скопировать prompt</button></div>
          </div>
          <textarea ref={promptRef} readOnly value={prompt} rows={Math.min(34, Math.max(12, prompt.split("\n").length))} className={`mt-4 w-full max-w-full overflow-x-hidden rounded-md border border-slate-300 bg-white p-3 text-[14px] leading-6 text-black ${focusClassName}`} />
          <p role="status" className="mt-3 min-h-5 text-xs leading-5 text-slate-700">{statusMessage}</p>
        </section>
      </main>
    </div>
  );
}
