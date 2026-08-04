"use client";

import { ArrowLeft, Check, Clipboard, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildTimeDoctorTaskNameImplementationPrompt,
  createDefaultTimeDoctorTaskNameReviewSelection,
  normalizeTimeDoctorTaskNameReviewSelection,
  TIME_DOCTOR_TASK_NAME_OPTION_ID,
  TIME_DOCTOR_TASK_NAME_REVIEW_STORAGE_KEY,
  type TimeDoctorTaskNameReviewSelection,
} from "@/lib/design-review/timeDoctorTaskNameReview";

const focusClassName =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function ImportTaskCard({ prefixed }: { prefixed: boolean }) {
  const importedName = `${prefixed ? "Курс " : ""}3.3.4 Проверка видео`;

  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 text-sm font-semibold text-slate-950">
          <span aria-hidden="true" className="mr-2 inline-block rounded-sm bg-[#ffd200] px-1">
            ✓
          </span>
          {importedName} — Евгения Баварова
        </div>
        <div className="shrink-0 text-[11px] text-slate-500">2 дн · 0:53 ч</div>
      </div>
      <div className="mt-2 break-words text-xs leading-5 text-slate-600">
        TD: <span className="font-semibold text-slate-800">3.3.4 Проверка видео</span>
        <span aria-hidden="true"> → </span>
        Импорт: <span className="font-semibold text-slate-950">{importedName}</span>
      </div>
      <div className="mt-2 grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(190px,1.15fr)]">
        <input
          aria-label={prefixed ? "Текущее имя импортируемой задачи" : "Предлагаемое имя импортируемой задачи"}
          readOnly
          value={importedName}
          className="min-h-10 min-w-0 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900"
        />
        <div className="flex min-h-10 min-w-0 items-center justify-between rounded-md border border-slate-200 px-3 text-sm text-slate-900">
          <span className="truncate">Создать новую задачу</span>
          <span aria-hidden="true">⌄</span>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2 text-[10px]">
        <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-emerald-700">2 кандидата</span>
        <span className="rounded bg-slate-100 px-2 py-1 text-slate-600">3.3.4 Проверка слайдов</span>
        <span className="rounded bg-slate-100 px-2 py-1 text-slate-600">Проверка видео</span>
      </div>
    </div>
  );
}

export default function TimeDoctorTaskNameReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<TimeDoctorTaskNameReviewSelection>(() =>
    createDefaultTimeDoctorTaskNameReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(TIME_DOCTOR_TASK_NAME_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeTimeDoctorTaskNameReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показан безопасный вариант по умолчанию.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        TIME_DOCTOR_TASK_NAME_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const implementationPrompt = useMemo(
    () => buildTimeDoctorTaskNameImplementationPrompt(selection),
    [selection],
  );
  const latestPromptRef = useRef(implementationPrompt);
  latestPromptRef.current = implementationPrompt;

  const selectPrompt = () => {
    const textarea = promptRef.current;
    if (!textarea) return;
    textarea.focus();
    textarea.setSelectionRange(0, textarea.value.length);
  };

  const copyPrompt = async () => {
    const promptSnapshot = implementationPrompt;
    selectPrompt();
    try {
      await navigator.clipboard.writeText(promptSnapshot);
      if (latestPromptRef.current !== promptSnapshot) {
        selectPrompt();
        setStatusMessage("Выбор изменился после копирования. Обновлённый prompt выделен; скопируйте его заново.");
        return;
      }
      selectPrompt();
      setStatusMessage("Implementation prompt скопирован и оставлен выделенным целиком.");
    } catch {
      selectPrompt();
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  const resetSelection = () => {
    setSelection(createDefaultTimeDoctorTaskNameReviewSelection());
    setStatusMessage("Согласие и комментарий очищены. Рекомендуемый вариант выбран, но не взят в работу.");
  };

  return (
    <div className="bb-design-scope min-h-screen overflow-x-hidden bg-[#f5f6f8] text-slate-950">
      <a
        href="#task-name-review-main"
        className="sr-only fixed left-4 top-4 z-[100] rounded-md bg-black px-3 py-2 text-sm font-semibold text-white focus:not-sr-only"
      >
        Перейти к содержанию
      </a>

      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold">Design review · Time Doctor</div>
            <div className="mt-0.5 text-[11px] text-slate-500">Task scope · импорт названия задачи</div>
          </div>
          <a
            href={`${basePath}/`}
            className={`inline-flex min-h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName}`}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            GanttBB
          </a>
        </div>
      </header>

      <main id="task-name-review-main" className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700">Подтверждённый баг импорта</div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">
            Убирать ли слово «Курс» из имени новой Time Doctor-задачи
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
            Номер уже задаёт курс, урок и локальную задачу. Синтетический префикс удлиняет карточку и меняет исходный нейминг, не добавляя полезной информации.
          </p>
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
            Source snapshot: baseline <code>7175dc69</code>, <code>src/lib/import/timeDoctorTitleRules.ts</code> → <code>timeDoctorImportPlanner</code> → preview/finalize. Runtime evidence: предоставленный import preview и task-scoped browser oracle.
          </div>
        </section>

        <section aria-labelledby="comparison-title" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 id="comparison-title" className="text-lg font-semibold">Сейчас → предлагается</h2>
          <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
            <div className="min-w-0">
              <div className="mb-2 text-xs font-semibold text-red-700">Сейчас</div>
              <ImportTaskCard prefixed />
              <p className="mt-2 text-xs leading-5 text-slate-500">`Курс` добавляется нормализатором и затем попадает и в preview, и в сохранённое имя.</p>
            </div>
            <div className="min-w-0">
              <div className="mb-2 text-xs font-semibold text-emerald-700">Вариант 1 · рекомендую</div>
              <ImportTaskCard prefixed={false} />
              <p className="mt-2 text-xs leading-5 text-slate-500">Меняется только имя новой задачи. Группа `Курс 3.3` и legacy matching сохраняются.</p>
            </div>
          </div>

          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-lg border border-slate-300 p-4">
            <input
              type="checkbox"
              checked={selection.optedIn}
              onChange={(event) => {
                setSelection((current) => ({ ...current, optedIn: event.target.checked }));
                setStatusMessage(event.target.checked ? "Решение взято в работу." : "Решение исключено из реализации.");
              }}
              className="mt-0.5 h-5 w-5 shrink-0 accent-black"
            />
            <span>
              <span className="block text-sm font-semibold text-slate-950">Взять в работу</span>
              <span className="mt-1 block text-xs leading-5 text-slate-600">Opt-in разрешает только выбранный вариант; production и shared data не меняются.</span>
            </span>
          </label>

          <label className="mt-3 flex items-start gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4">
            <input
              type="radio"
              name="task-name-option"
              value={TIME_DOCTOR_TASK_NAME_OPTION_ID}
              checked={selection.optionId === TIME_DOCTOR_TASK_NAME_OPTION_ID}
              onChange={() => {
                setSelection((current) => ({ ...current, optionId: TIME_DOCTOR_TASK_NAME_OPTION_ID }));
                setStatusMessage("Вариант изменён. Скопируйте обновлённый prompt.");
              }}
              className="mt-0.5 h-5 w-5 shrink-0 accent-black"
            />
            <span>
              <span className="block text-sm font-semibold text-slate-950">Только номер и название задачи</span>
              <span className="mt-1 block text-xs leading-5 text-slate-600">`3.3.4 Проверка видео`; без UI-only replace, с backward-compatible aliases на shared title-rule seam.</span>
              <span className="mt-2 block text-[11px] leading-5 text-slate-500"><strong>Scope:</strong> Time Doctor preview/create name. <strong>Компромисс:</strong> новые и старые задачи могут визуально отличаться, но продолжают находиться и склеиваться.</span>
            </span>
          </label>

          <label htmlFor="owner-comment" className="mt-4 block text-xs font-semibold text-slate-800">Комментарий владельца</label>
          <textarea
            id="owner-comment"
            value={selection.comment}
            onChange={(event) => {
              setSelection((current) => ({ ...current, comment: event.target.value }));
              setStatusMessage("Комментарий изменён. Скопируйте обновлённый prompt.");
            }}
            rows={3}
            placeholder="Можно оставить пустым"
            className={`mt-2 w-full rounded-md border border-slate-300 bg-white p-3 text-base leading-6 text-black sm:text-sm ${focusClassName}`}
          />
          <button
            type="button"
            onClick={() => {
              setSelection((current) => ({ ...current, comment: "" }));
              setStatusMessage("Комментарий очищен. Скопируйте обновлённый prompt.");
            }}
            className={`mt-2 min-h-10 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName}`}
          >
            Очистить комментарий
          </button>
        </section>

        <section aria-labelledby="prompt-title" className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-700">Ваш выбор</div>
              <h2 id="prompt-title" className="mt-2 text-xl font-semibold text-black">Готовый prompt для нового чата</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={resetSelection}
                className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-100 ${focusClassName}`}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Очистить
              </button>
              <button
                type="button"
                disabled={!selection.optedIn}
                onClick={copyPrompt}
                className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] disabled:cursor-not-allowed disabled:opacity-50 ${focusClassName}`}
              >
                <Clipboard className="h-4 w-4" aria-hidden="true" />
                Скопировать prompt
              </button>
            </div>
          </div>
          <label htmlFor="implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea
            id="implementation-prompt"
            ref={promptRef}
            readOnly
            value={implementationPrompt}
            rows={Math.min(30, Math.max(12, implementationPrompt.split("\n").length))}
            className="mt-2 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black shadow-inner focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
          />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs leading-5 text-slate-700">
            {statusMessage || (hydrated ? "Выбор и комментарий сохраняются только в этом браузере." : "Загружаю сохранённый выбор…")}
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Отправка prompt в новом чате этого же worktree является approval реализации.
          </div>
        </section>
      </main>
    </div>
  );
}
