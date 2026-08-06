"use client";

import { ArrowLeft, Check, Clipboard, LogOut, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildLogoutScopeImplementationPrompt,
  createDefaultLogoutScopeReviewSelection,
  LOGOUT_SCOPE_OPTION_ID,
  LOGOUT_SCOPE_REVIEW_STORAGE_KEY,
  normalizeLogoutScopeReviewSelection,
  type LogoutScopeReviewSelection,
} from "@/lib/design-review/logoutScopeReview";

const focusClassName =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function LogoutButton() {
  return (
    <div className="absolute bottom-3 right-3 inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 shadow-md">
      <LogOut className="h-4 w-4" aria-hidden="true" />
      Выйти
    </div>
  );
}

function ScreenPreview({
  kind,
  showLogout,
}: {
  kind: "project" | "projects";
  showLogout: boolean;
}) {
  const isProject = kind === "project";

  return (
    <div className="relative min-h-52 overflow-hidden rounded-lg border border-slate-300 bg-[#f7f7f8]">
      <div className="flex h-9 items-center gap-2 border-b border-slate-200 bg-white px-3">
        <span className="h-4 w-4 rounded-sm bg-[#ffd200]" aria-hidden="true" />
        <span className="text-[11px] font-bold text-slate-900">GanttBB</span>
      </div>
      {isProject ? (
        <>
          <div className="flex gap-1 border-b border-slate-200 bg-white px-3 py-2 text-[9px] text-slate-500">
            <span className="rounded px-2 py-1">Гант</span>
            <span className="rounded bg-[#ffd200] px-2 py-1 font-semibold text-black">Бюджет</span>
            <span className="rounded px-2 py-1">Планирование</span>
          </div>
          <div className="grid grid-cols-3 gap-2 p-3">
            {["Часы", "Бюджет", "Выплаты"].map((title) => (
              <div key={title} className="min-w-0 rounded-md border border-slate-200 bg-white p-2">
                <div className="text-[9px] font-semibold text-slate-800">{title}</div>
                <div className="mt-3 h-2 rounded bg-slate-100" />
                <div className="mt-2 h-2 w-2/3 rounded bg-slate-100" />
              </div>
            ))}
          </div>
          <div className="mx-3 space-y-2 rounded-md border border-slate-200 bg-white p-3">
            <div className="h-2 w-2/3 rounded bg-slate-200" />
            <div className="h-2 w-full rounded bg-slate-100" />
            <div className="h-2 w-5/6 rounded bg-slate-100" />
          </div>
        </>
      ) : (
        <div className="p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-slate-950">Проекты</div>
              <div className="mt-1 text-[9px] text-slate-500">Все проекты Business Booster</div>
            </div>
            <div className="rounded bg-black px-2 py-1 text-[9px] font-semibold text-white">Создать проект</div>
          </div>
          <div className="mt-3 overflow-hidden rounded-md border border-slate-200 bg-white">
            {["MBA RUS", "PMS", "Business Booster"].map((title) => (
              <div key={title} className="flex items-center justify-between border-b border-slate-100 px-3 py-2 last:border-b-0">
                <span className="text-[10px] font-medium text-slate-800">{title}</span>
                <span className="text-[9px] text-slate-400">Открыть →</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {showLogout && <LogoutButton />}
      {!showLogout && (
        <div className="absolute bottom-3 right-3 rounded-md border border-dashed border-emerald-400 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800">
          Кнопки нет
        </div>
      )}
    </div>
  );
}

export default function LogoutScopeReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<LogoutScopeReviewSelection>(() =>
    createDefaultLogoutScopeReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LOGOUT_SCOPE_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeLogoutScopeReviewSelection(JSON.parse(raw)));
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
        LOGOUT_SCOPE_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const implementationPrompt = useMemo(
    () => buildLogoutScopeImplementationPrompt(selection),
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
    setSelection(createDefaultLogoutScopeReviewSelection());
    setStatusMessage("Согласие и комментарий очищены. Рекомендуемый вариант выбран, но не взят в работу.");
  };

  return (
    <div className="bb-design-scope min-h-screen overflow-x-hidden bg-[#f5f6f8] text-slate-950">
      <a
        href="#logout-scope-review-main"
        className="sr-only fixed left-4 top-4 z-[100] rounded-md bg-black px-3 py-2 text-sm font-semibold text-white focus:not-sr-only"
      >
        Перейти к содержанию
      </a>

      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold">Design review · авторизация</div>
            <div className="mt-0.5 text-[11px] text-slate-500">Task scope · кнопка «Выйти»</div>
          </div>
          <a
            href={`${basePath}/`}
            className={`inline-flex min-h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName}`}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Все проекты
          </a>
        </div>
      </header>

      <main id="logout-scope-review-main" className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700">Подтверждённое текущее поведение</div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">
            Оставить «Выйти» только на экране всех проектов
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
            Сейчас общий AuthGate рисует кнопку поверх любого авторизованного экрана. На длинном бюджете проекта она перекрывает рабочую область; выход нужен в общей точке перед выбором проекта.
          </p>
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
            Source evidence: предоставленный screenshot; <code>src/app/_components/AuthGate.tsx</code> рендерит <code>auth-logout</code> без проверки маршрута; <code>src/app/page.tsx</code> различает список и проект по pathname/query.
          </div>
        </section>

        <section aria-labelledby="comparison-title" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 id="comparison-title" className="text-lg font-semibold">Сейчас → вариант 1</h2>
          <p className="mt-2 text-xs leading-5 text-slate-600">
            Один безопасный вариант: меняется только видимость. Внешний вид, действие выхода и синхронизация сессии сохраняются.
          </p>

          <div className="mt-5 space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Экран конкретного проекта</h3>
              <div className="mt-3 grid min-w-0 gap-4 lg:grid-cols-2">
                <div className="min-w-0">
                  <div className="mb-2 text-xs font-semibold text-red-700">Сейчас · кнопка поверх проекта</div>
                  <ScreenPreview kind="project" showLogout />
                </div>
                <div className="min-w-0">
                  <div className="mb-2 text-xs font-semibold text-emerald-700">Вариант 1 · кнопки нет</div>
                  <ScreenPreview kind="project" showLogout={false} />
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900">Экран всех проектов</h3>
              <div className="mt-3 grid min-w-0 gap-4 lg:grid-cols-2">
                <div className="min-w-0">
                  <div className="mb-2 text-xs font-semibold text-slate-700">Сейчас · кнопка доступна</div>
                  <ScreenPreview kind="projects" showLogout />
                </div>
                <div className="min-w-0">
                  <div className="mb-2 text-xs font-semibold text-emerald-700">Вариант 1 · остаётся без изменений</div>
                  <ScreenPreview kind="projects" showLogout />
                </div>
              </div>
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
              <span className="mt-1 block text-xs leading-5 text-slate-600">Opt-in разрешает только изменение видимости кнопки; backend, API и данные не меняются.</span>
            </span>
          </label>

          <label className="mt-3 flex items-start gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4">
            <input
              type="radio"
              name="logout-scope-option"
              value={LOGOUT_SCOPE_OPTION_ID}
              checked={selection.optionId === LOGOUT_SCOPE_OPTION_ID}
              onChange={() => {
                setSelection((current) => ({ ...current, optionId: LOGOUT_SCOPE_OPTION_ID }));
                setStatusMessage("Вариант выбран. Скопируйте обновлённый prompt.");
              }}
              className="mt-0.5 h-5 w-5 shrink-0 accent-black"
            />
            <span>
              <span className="block text-sm font-semibold text-slate-950">Только экран всех проектов · рекомендую</span>
              <span className="mt-1 block text-xs leading-5 text-slate-600">Показывать «Выйти» на корневом списке; скрыть на project, workload, design-review и legacy project query.</span>
              <span className="mt-2 block text-[11px] leading-5 text-slate-500"><strong>Scope:</strong> AuthGate visibility. <strong>Компромисс:</strong> для выхода из открытого проекта сначала нужно вернуться к списку проектов.</span>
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
