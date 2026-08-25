"use client";

import Image from "next/image";
import {
  ArrowLeft,
  CheckCircle2,
  Clipboard,
  RotateCcw,
  ShieldCheck,
  UserRoundCheck,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildTimeDoctorAssigneeReplacementReviewPrompt,
  createDefaultTimeDoctorAssigneeReplacementReviewSelection,
  normalizeTimeDoctorAssigneeReplacementReviewSelection,
  TIME_DOCTOR_ASSIGNEE_REPLACEMENT_PLAN_PATH,
  TIME_DOCTOR_ASSIGNEE_REPLACEMENT_REVIEW_STORAGE_KEY,
  timeDoctorAssigneeReplacementReviewItems,
  type TimeDoctorAssigneeReplacementReviewSelection,
} from "@/lib/design-review/timeDoctorAssigneeReplacementReview";

const focusClassName =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const pressClassName =
  "transition-transform active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100";

function ImportRowFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 text-[11px] text-slate-700 shadow-sm">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 text-xs font-semibold text-slate-950">
          <span aria-hidden="true" className="mr-2 inline-block rounded-sm bg-[#ffd200] px-1">✓</span>
          7.3.1 Актуализация слайдов — Анастасия Борсук
        </div>
        <span className="shrink-0 text-[10px] text-slate-500">1 дн · 1:56 ч · 21.08.26</span>
      </div>
      <div className="mt-2 text-[10px] text-slate-500">
        TD: <b className="text-slate-700">7.3.1 Актуализация слайдов</b> → Импорт: <b className="text-slate-700">7.3.1 Актуализация слайдов</b>
      </div>
      {children}
    </div>
  );
}
function CurrentPreview() {
  return (
    <div className="bg-[#f5f6f8] p-3" aria-hidden="true">
      <ImportRowFrame>
        <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
          <div className="flex min-h-9 items-center rounded-md border border-slate-300 bg-white px-2.5 text-xs">7.3.1 Актуализация слайдов</div>
          <div className="flex min-h-9 items-center justify-between rounded-md border border-slate-300 bg-white px-2.5 text-xs"><span className="truncate">7.3.1 · Элина Самадинова</span><span>⌄</span></div>
        </div>
        <div className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[10px] leading-4 text-red-800">
          <b>Задача была изменена или удалена.</b> Обновите кандидатов перед применением импорта.
        </div>
      </ImportRowFrame>
      <div className="mt-2 text-[10px] leading-4 text-slate-600">Обход сейчас: открыть Гант, вручную заменить Элину на Асю, затем вернуться к импорту.</div>
    </div>
  );
}

function ReplacementPreview() {
  return (
    <div className="bg-[#f5f6f8] p-3" aria-hidden="true">
      <ImportRowFrame>
        <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
          <div className="flex min-h-9 items-center rounded-md border border-slate-300 bg-white px-2.5 text-xs">7.3.1 Актуализация слайдов</div>
          <div className="rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-2 text-[10px] leading-4 text-emerald-900">
            <b>После импорта: Ася</b><br />Элина остаётся только в сохранённом факте, если у неё уже есть часы.
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-[#fff9d9] px-3 py-2 text-[10px] text-slate-800">
          <span>Текущий исполнитель будет заменён при подтверждении.</span>
          <span className="rounded bg-[#ffd200] px-2 py-1 font-semibold">Подтвердить задачи</span>
        </div>
      </ImportRowFrame>
      <div className="mt-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[10px] leading-4 text-emerald-900">
        План однозначен, а фактические часы и начисления других сотрудников не удаляются.
      </div>
    </div>
  );
}

export default function TimeDoctorAssigneeReplacementReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<TimeDoctorAssigneeReplacementReviewSelection>(() =>
    createDefaultTimeDoctorAssigneeReplacementReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(
        TIME_DOCTOR_ASSIGNEE_REPLACEMENT_REVIEW_STORAGE_KEY,
      );
      if (raw) {
        setSelection(normalizeTimeDoctorAssigneeReplacementReviewSelection(JSON.parse(raw)));
      }
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показан рекомендуемый вариант.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        TIME_DOCTOR_ASSIGNEE_REPLACEMENT_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(
    () => buildTimeDoctorAssigneeReplacementReviewPrompt(selection),
    [selection],
  );
  const latestPromptRef = useRef(prompt);
  latestPromptRef.current = prompt;
  const item = timeDoctorAssigneeReplacementReviewItems[0];
  const enabled = selection.enabledItemIds.includes(item.id);
  const selectedCount = enabled ? 1 : 0;

  const updateEnabled = (nextEnabled: boolean) => {
    setSelection((current) => ({
      ...current,
      enabledItemIds: nextEnabled ? [item.id] : [],
    }));
    setStatusMessage(
      nextEnabled ? "Решение добавлено в prompt для реализации." : "Решение исключено из prompt.",
    );
  };

  const resetSelection = () => {
    setSelection(createDefaultTimeDoctorAssigneeReplacementReviewSelection());
    setStatusMessage("Выбор и комментарий очищены. Рекомендация не взята в работу.");
  };

  const selectEntirePrompt = () => {
    const textarea = promptRef.current;
    if (!textarea) return null;
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    return textarea;
  };

  const copyPrompt = async () => {
    if (!enabled) {
      setStatusMessage("Сначала отметьте решение «Взять в работу».");
      return;
    }
    const textarea = selectEntirePrompt();
    if (!textarea) return;
    const promptSnapshot = textarea.value;
    try {
      await navigator.clipboard.writeText(promptSnapshot);
      if (latestPromptRef.current !== promptSnapshot) {
        selectEntirePrompt();
        setStatusMessage("Выбор изменился после копирования. Обновлённый prompt выделен; скопируйте его заново.");
        return;
      }
      selectEntirePrompt();
      setStatusMessage("Prompt скопирован и оставлен выделенным целиком.");
    } catch {
      selectEntirePrompt();
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  return (
    <div className="bb-design-scope min-h-screen overflow-x-hidden bg-[#f5f6f8] text-slate-950">
      <a href="#time-doctor-assignee-review-main" className="sr-only fixed left-3 top-3 z-50 rounded-md bg-black px-3 py-2 text-sm font-semibold text-white focus:not-sr-only">Перейти к содержанию</a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <a href={`${basePath}/design-review/`} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 ${focusClassName} ${pressClassName}`} aria-label="Назад к design review"><ArrowLeft className="h-4 w-4" /></a>
            <Image src={`${basePath}/logo-bb.png`} alt="Business Booster" width={96} height={38} className="h-9 w-auto object-contain" priority />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">GanttBB · focused design review</div>
              <div className="truncate text-sm font-semibold">Исполнитель после импорта Time Doctor</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5">1 решение</span>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-emerald-800">Данные не меняются</span>
          </div>
        </div>
      </header>

      <main id="time-doctor-assignee-review-main" className="mx-auto max-w-[1180px] space-y-5 px-3 py-5 sm:px-6 sm:py-7">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(260px,.5fr)] sm:p-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500"><ShieldCheck className="h-4 w-4" /> Связь с charter · безопасный импорт факта</div>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Импорт меняет текущий план, но не стирает историю</h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">Вы уже согласовали возврат замены исполнителя. Здесь фиксируется точное безопасное поведение для задачи, у которой в Ганте указан другой сотрудник.</p>
              <p className="mt-3 text-xs leading-5 text-slate-500">План: <code className="[overflow-wrap:anywhere] text-slate-700">{TIME_DOCTOR_ASSIGNEE_REPLACEMENT_PLAN_PATH}</code></p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-950">
              <div className="flex items-center gap-2 font-semibold"><UserRoundCheck className="h-5 w-5" /> Рекомендация</div>
              <p className="mt-2">Сотрудник Time Doctor становится единственным текущим исполнителем. Старые факты остаются в истории и бюджете.</p>
            </div>
          </div>
        </section>

        <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение 1 · Сейчас → 1 вариант</div>
              <h2 className="mt-2 text-lg font-semibold tracking-tight">{item.title}</h2>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">{item.why}</p>
            </div>
            <label className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${enabled ? "border-[#d4af00] bg-[#fff7c2]" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <input type="checkbox" checked={enabled} onChange={(event) => updateEnabled(event.target.checked)} className="h-5 w-5 accent-[#ffd200]" />
              Взять в работу
            </label>
          </div>

          <div className="grid min-w-0 gap-4 p-4 lg:grid-cols-2 sm:p-5">
            <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              <div className="border-b border-slate-200 px-4 py-3">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Сейчас</div>
                <p className="mt-1 text-sm leading-5 text-slate-700">{item.current}</p>
              </div>
              <CurrentPreview />
              <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500">
                <div><span className="font-semibold text-slate-700">Затронутый scope: </span>{item.scope}</div>
                <div className="mt-2"><span className="font-semibold text-slate-700">Evidence: </span>{item.evidence}</div>
                <code className="mt-2 block [overflow-wrap:anywhere] text-[10px]">{item.source}</code>
              </div>
            </section>

            <div className="min-w-0 space-y-3">
              {item.options.map((option, optionIndex) => {
                const checked = selection.optionByItemId[item.id] === option.id;
                return (
                  <label key={option.id} className={`block cursor-pointer overflow-hidden rounded-xl border bg-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${checked ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200 hover:border-slate-400"}`}>
                    <div className="flex gap-3 border-b border-slate-200 px-4 py-3">
                      <input type="radio" name={`time-doctor-assignee-${item.id}`} value={option.id} checked={checked} onChange={() => setSelection((current) => ({ ...current, optionByItemId: { ...current.optionByItemId, [item.id]: option.id } }))} className="mt-0.5 h-5 w-5 shrink-0 accent-black" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">Вариант {optionIndex + 1}. {option.title}</span>{option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-700">Рекомендую</span>}</div>
                        <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                      </div>
                    </div>
                    <ReplacementPreview />
                    <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500"><span className="font-semibold text-slate-700">Компромисс: </span>{option.tradeoff}</div>
                  </label>
                );
              })}

              <label className="block rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800">
                Комментарий владельца
                <textarea value={selection.commentByItemId[item.id] ?? ""} onChange={(event) => setSelection((current) => ({ ...current, commentByItemId: { ...current.commentByItemId, [item.id]: event.target.value } }))} rows={3} maxLength={2000} placeholder="Например: что обязательно сохранить при замене…" className={`mt-2 w-full max-w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-base font-normal leading-6 text-black sm:text-[14px] ${focusClassName}`} />
              </label>
            </div>
          </div>
        </article>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div>
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> Готовый prompt для нового чата</div>
              <h2 className="mt-2 text-lg font-semibold">Prompt для реализации</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">Отметьте «Взять в работу», при необходимости добавьте комментарий и отправьте полученный prompt в новом чате этого же worktree.</p>
            </div>
            <button type="button" onClick={resetSelection} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName} ${pressClassName}`}><RotateCcw className="h-4 w-4" /> Сбросить выбор</button>
          </div>
          <div className="space-y-3 p-4 sm:p-5">
            <label htmlFor="time-doctor-assignee-implementation-prompt" className="block text-xs font-semibold">Prompt для реализации</label>
            <textarea id="time-doctor-assignee-implementation-prompt" ref={promptRef} readOnly value={prompt} aria-label="Prompt для реализации" className={`min-h-80 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black ${focusClassName}`} />
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-h-5 text-xs leading-5 text-slate-600" role="status" aria-live="polite">{statusMessage || (!hydrated ? "Загружаю сохранённый выбор…" : selectedCount === 0 ? "Решение ещё не добавлено в prompt." : "Prompt готов к копированию.")}</div>
              <button type="button" onClick={() => void copyPrompt()} disabled={!enabled} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#ffd200] px-4 py-2 text-sm font-semibold text-black hover:bg-[#f2c800] disabled:cursor-not-allowed disabled:opacity-45 ${focusClassName} ${pressClassName}`}><Clipboard className="h-4 w-4" /> Скопировать prompt</button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
