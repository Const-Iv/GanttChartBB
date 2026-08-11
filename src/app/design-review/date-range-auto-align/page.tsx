"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildDateRangeAutoAlignReviewPrompt,
  createDefaultDateRangeAutoAlignReviewSelection,
  dateRangeAutoAlignReviewItems,
  DATE_RANGE_AUTO_ALIGN_REVIEW_STORAGE_KEY,
  normalizeDateRangeAutoAlignReviewSelection,
  type DateRangeAutoAlignReviewSelection,
} from "@/lib/design-review/dateRangeAutoAlignReview";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

const DateField = ({
  label,
  value,
  changed = false,
}: {
  label: string;
  value: string;
  changed?: boolean;
}) => (
  <div className="min-w-0 flex-1">
    <div className="mb-1 text-[10px] font-medium text-slate-600">{label}</div>
    <div
      className={`flex min-h-10 items-center rounded-md border bg-white px-3 text-sm tabular-nums text-slate-950 ${
        changed ? "border-amber-500 ring-1 ring-amber-300" : "border-slate-300"
      }`}
    >
      <span aria-hidden="true" className="mr-2 text-slate-500">▣</span>
      {value}
    </div>
  </div>
);

const CurrentRangePreview = () => (
  <div className="w-full rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
    <div className="text-[11px] font-semibold text-slate-900">Отсутствия сотрудников</div>
    <div className="mt-3 grid grid-cols-2 gap-2">
      <DateField label="С" value="11.08.2026" changed />
      <DateField label="По" value="10.08.2026" />
    </div>
    <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[11px] leading-5 text-red-800">
      <b>Планирование не обновлено.</b> Дата окончания отсутствия должна быть не раньше даты начала.
    </div>
  </div>
);

const SameDayPreview = () => (
  <div className="w-full rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
    <div className="text-[10px] font-medium text-slate-500">После выбора новой «С»</div>
    <div className="mt-2 grid grid-cols-2 gap-2">
      <DateField label="С" value="11.08.2026" changed />
      <DateField label="По" value="11.08.2026" changed />
    </div>
    <div className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] leading-5 text-emerald-800">
      Интервал остаётся валидным. «По» сразу выровнена по новой дате «С».
    </div>
  </div>
);

const PreserveDurationPreview = () => (
  <div className="w-full rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
    <div className="flex flex-wrap items-center gap-1 text-[10px] text-slate-600">
      <span className="rounded bg-slate-100 px-2 py-1 tabular-nums">Было 09.08–10.08</span>
      <span aria-hidden="true">→</span>
      <span className="rounded bg-amber-100 px-2 py-1">выбрана С: 11.08</span>
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2">
      <DateField label="С" value="11.08.2026" changed />
      <DateField label="По" value="12.08.2026" changed />
    </div>
    <div className="mt-3 text-[11px] leading-5 text-slate-600">
      Продукт сохраняет прежние два календарных дня и переносит обе границы.
    </div>
  </div>
);

const BlockLateStartPreview = () => (
  <div className="w-full rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
    <div className="text-[10px] font-medium text-slate-500">Попытка выбрать 11.08.2026</div>
    <div className="mt-2 grid grid-cols-2 gap-2">
      <DateField label="С" value="09.08.2026" />
      <DateField label="По" value="10.08.2026" />
    </div>
    <div className="mt-3 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-[11px] leading-5 text-slate-700">
      11.08 недоступна для «С». Сначала измените дату «По».
    </div>
  </div>
);

const OptionPreview = ({ optionId }: { optionId: string }) => {
  if (optionId === "preserve-duration") return <PreserveDurationPreview />;
  if (optionId === "block-late-start") return <BlockLateStartPreview />;
  return <SameDayPreview />;
};

export default function DateRangeAutoAlignDesignReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<DateRangeAutoAlignReviewSelection>(
    () => createDefaultDateRangeAutoAlignReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(
        DATE_RANGE_AUTO_ALIGN_REVIEW_STORAGE_KEY,
      );
      if (raw) {
        setSelection(normalizeDateRangeAutoAlignReviewSelection(JSON.parse(raw)));
      }
    } catch {
      setStatusMessage(
        "Сохранённый выбор не удалось прочитать. Показан рекомендуемый вариант.",
      );
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        DATE_RANGE_AUTO_ALIGN_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage(
        "Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.",
      );
    }
  }, [hydrated, selection]);

  const prompt = useMemo(
    () => buildDateRangeAutoAlignReviewPrompt(selection),
    [selection],
  );
  const selectedCount = selection.enabledItemIds.length;

  const updateEnabled = (itemId: string, enabled: boolean) => {
    setSelection((current) => ({
      ...current,
      enabledItemIds: enabled
        ? [...new Set([...current.enabledItemIds, itemId])]
        : current.enabledItemIds.filter((id) => id !== itemId),
    }));
    setStatusMessage(
      enabled ? "Решение взято в работу." : "Решение исключено из prompt.",
    );
  };

  const resetSelection = () => {
    setSelection(createDefaultDateRangeAutoAlignReviewSelection());
    setStatusMessage("Выбор и комментарий очищены.");
  };

  const copyPrompt = async () => {
    const textarea = promptRef.current;
    if (!textarea || selectedCount === 0) return;
    textarea.focus();
    textarea.select();
    try {
      await navigator.clipboard.writeText(prompt);
      textarea.focus();
      textarea.select();
      setStatusMessage("Prompt скопирован и оставлен выделенным целиком.");
    } catch {
      textarea.focus();
      textarea.select();
      setStatusMessage(
        "Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.",
      );
    }
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f5f6f8] text-slate-950">
      <a
        href="#date-range-review-main"
        className="sr-only fixed left-3 top-3 z-50 rounded bg-black px-3 py-2 text-sm text-white focus:not-sr-only"
      >
        Перейти к содержанию
      </a>

      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src={`${basePath}/logo-bb.png`}
              alt="Business Booster Logo"
              width={84}
              height={38}
              priority
              className="h-auto w-[84px] shrink-0 outline outline-1 outline-black/10"
            />
            <div className="min-w-0 border-l border-slate-200 pl-3">
              <div className="text-sm font-semibold">Design review · интервалы дат</div>
              <div className="text-[11px] text-slate-500">task preview · 10.08.2026</div>
            </div>
          </div>
          <a
            href={`${basePath}/p/project-1786000342062-hqh9h/`}
            className={`inline-flex min-h-11 items-center rounded-md border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}
          >
            Открыть текущий экран
          </a>
        </div>
      </header>

      <main
        id="date-range-review-main"
        className="mx-auto max-w-[1180px] space-y-5 px-4 py-6 sm:px-6"
      >
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="max-w-4xl">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-700">
              Точное пожелание зафиксировано · рабочее поведение ещё не изменено
            </div>
            <h1 className="mt-3 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
              Интервал остаётся корректным после изменения даты «С»
            </h1>
            <p className="mt-3 max-w-3xl text-pretty text-sm leading-6 text-slate-600">
              Связь с charter: GanttBB помогает собрать реалистичный план с согласованными сроками и календарными ограничениями. Пользователь не должен вручную исправлять зависимую дату после обычного переноса начала интервала.
            </p>
          </div>
          <div className="mt-5 grid gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-3"><b>Сейчас:</b> остаётся `С &gt; По` и появляется ошибка</div>
            <div className="rounded-lg bg-slate-50 p-3"><b>Цель:</b> одно действие оставляет валидный интервал</div>
            <div className="rounded-lg bg-slate-50 p-3"><b>Граница:</b> backend, БД и single-date поля без изменений</div>
          </div>
        </section>

        {dateRangeAutoAlignReviewItems.map((item, index) => {
          const enabled = selection.enabledItemIds.includes(item.id);
          const selectedOption = selection.optionByItemId[item.id];

          return (
            <article
              key={item.id}
              className={`rounded-xl border bg-white shadow-sm ${
                enabled ? "border-amber-400 ring-1 ring-amber-300" : "border-slate-200"
              }`}
            >
              <div className="p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                      Решение {index + 1} из {dateRangeAutoAlignReviewItems.length}
                    </div>
                    <h2 className="mt-2 text-lg font-semibold">{item.title}</h2>
                    <p className="mt-2 max-w-4xl text-pretty text-xs leading-5 text-slate-600">
                      <b>Scope:</b> {item.scope}
                    </p>
                  </div>
                  <label
                    className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs font-semibold ${
                      enabled ? "border-amber-400 bg-[#fff3a3]" : "border-slate-300 bg-white"
                    } ${focusRing}`}
                  >
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(event) => updateEnabled(item.id, event.target.checked)}
                      className={`h-5 w-5 accent-black ${focusRing}`}
                    />
                    Взять в работу
                  </label>
                </div>

                <section className="mt-5" aria-labelledby={`current-${item.id}`}>
                  <h3 id={`current-${item.id}`} className="text-sm font-semibold">Сейчас</h3>
                  <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,440px)]">
                    <div className="rounded-lg bg-slate-50 p-4">
                      <p className="text-xs leading-5 text-slate-700">{item.current}</p>
                      <p className="mt-3 break-words text-[10px] leading-4 text-slate-500">
                        <b>Source/runtime evidence:</b> {item.source}
                      </p>
                    </div>
                    <CurrentRangePreview />
                  </div>
                </section>

                <section className="mt-7" aria-labelledby={`options-${item.id}`}>
                  <h3 id={`options-${item.id}`} className="text-sm font-semibold">Варианты</h3>
                  <div className="mt-3 grid gap-4 lg:grid-cols-3">
                    {item.options.map((option) => (
                      <label
                        key={option.id}
                        className={`flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-lg border ${
                          selectedOption === option.id
                            ? "border-slate-950 ring-1 ring-slate-950"
                            : "border-slate-200"
                        } ${!enabled ? "opacity-70" : ""}`}
                      >
                        <div className="flex gap-3 p-4">
                          <input
                            type="radio"
                            name={`option-${item.id}`}
                            value={option.id}
                            checked={selectedOption === option.id}
                            disabled={!enabled}
                            onChange={() =>
                              setSelection((current) => ({
                                ...current,
                                optionByItemId: {
                                  ...current.optionByItemId,
                                  [item.id]: option.id,
                                },
                              }))
                            }
                            className={`mt-0.5 h-5 w-5 shrink-0 accent-black ${focusRing}`}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold">{option.title}</span>
                              {option.recommended && (
                                <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase">
                                  Рекомендую
                                </span>
                              )}
                            </div>
                            <p className="mt-2 text-pretty text-xs leading-5 text-slate-600">{option.summary}</p>
                          </div>
                        </div>
                        <div className="flex min-h-[220px] items-center bg-slate-50 p-3">
                          <OptionPreview optionId={option.id} />
                        </div>
                        <div className="mt-auto p-4 text-[11px] leading-5 text-slate-600">
                          <b>Компромисс:</b> {option.tradeoff}
                        </div>
                      </label>
                    ))}
                  </div>
                </section>
              </div>

              <div className="border-t border-slate-200 px-5 py-4 sm:px-6">
                <label htmlFor={`comment-${item.id}`} className="text-xs font-semibold">
                  Комментарий владельца к решению
                </label>
                <textarea
                  id={`comment-${item.id}`}
                  value={selection.commentByItemId[item.id] ?? ""}
                  onChange={(event) =>
                    setSelection((current) => ({
                      ...current,
                      commentByItemId: {
                        ...current.commentByItemId,
                        [item.id]: event.target.value,
                      },
                    }))
                  }
                  rows={2}
                  placeholder="Можно оставить пустым"
                  className={`mt-2 w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-base leading-6 text-black sm:text-sm ${focusRing}`}
                />
              </div>
            </article>
          );
        })}

        <section
          className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6"
          aria-labelledby="prompt-title"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">
                Ваш выбор · {selectedCount} из {dateRangeAutoAlignReviewItems.length}
              </div>
              <h2 id="prompt-title" className="mt-2 text-xl font-semibold text-black">
                Готовый prompt для нового чата
              </h2>
              <p className="mt-1 max-w-2xl text-pretty text-sm leading-6 text-slate-700">
                Включите решение, выберите один вариант и скопируйте prompt для реализации в этом же worktree.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={resetSelection}
                className={`min-h-11 rounded-md border border-slate-300 px-3 text-xs font-semibold active:scale-[0.96] transition-transform ${focusRing}`}
              >
                Очистить
              </button>
              <button
                type="button"
                onClick={copyPrompt}
                disabled={selectedCount === 0}
                className={`min-h-11 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black active:scale-[0.96] transition-transform disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
              >
                Скопировать prompt
              </button>
            </div>
          </div>
          <label htmlFor="implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">
            Prompt для реализации
          </label>
          <textarea
            id="implementation-prompt"
            ref={promptRef}
            readOnly
            value={prompt}
            rows={Math.min(30, Math.max(12, prompt.split("\n").length))}
            className={`mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-base sm:text-sm leading-6 text-black shadow-inner ${focusRing}`}
          />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">
            {statusMessage ||
              (hydrated
                ? "Выбор и комментарий сохраняются локально в этом браузере."
                : "Загружаю сохранённый выбор…")}
          </div>
        </section>
      </main>
    </div>
  );
}
