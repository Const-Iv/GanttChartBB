"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import {
  buildPeriodPlanningPreviewFollowupPrompt,
  createDefaultPeriodPlanningPreviewFollowupSelection,
  normalizePeriodPlanningPreviewFollowupSelection,
  PERIOD_PLANNING_PREVIEW_FOLLOWUP_STORAGE_KEY,
  periodPlanningPreviewFollowupItems,
  type PeriodPlanningPreviewFollowupSelection,
} from "@/lib/design-review/periodPlanningPreviewFollowupReview";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function Surface({ children }: { children: ReactNode }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
      {children}
    </div>
  );
}

function CompactSummary() {
  return (
    <div className="grid grid-cols-2 gap-1 border-b border-slate-200 bg-slate-50 p-2 sm:grid-cols-4">
      {["Задачи 177 → 145", "Срок +202 дн.", "Бюджет +$33.58", "Команда 9 → 10"].map((item) => (
        <div key={item} className="border-l-2 border-[#ffd200] bg-white px-2 py-1.5 text-[9px] font-semibold text-slate-800">
          {item}
        </div>
      ))}
    </div>
  );
}

function RegistryRows({ count = 4 }: { count?: number }) {
  return (
    <div className="divide-y divide-slate-200">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 px-2 py-1.5 text-[9px]">
          <span className="truncate font-medium text-slate-800">
            {index + 1}. {index % 2 === 0 ? "Коррекция заданий" : "Проверка видео"}
          </span>
          <span className="tabular-nums text-slate-500">+{235 + index} дн.</span>
        </div>
      ))}
    </div>
  );
}

function CurrentPreviewHeight() {
  return (
    <Surface>
      <div className="border-b border-slate-200 px-3 py-2 text-[10px] font-semibold">Preview · текущая высота</div>
      <CompactSummary />
      <div className="grid grid-cols-[minmax(0,1.15fr)_minmax(120px,0.85fr)] gap-2 p-2">
        <div className="border border-slate-200"><RegistryRows count={3} /></div>
        <div className="border border-slate-200 p-2 text-[9px] text-slate-600">Выбранная задача<br /><b className="text-slate-800">Коррекция заданий</b></div>
      </div>
      <div className="flex h-20 items-center justify-center border-y border-dashed border-red-300 bg-[repeating-linear-gradient(-45deg,#fff_0,#fff_7px,#fff1f2_7px,#fff1f2_14px)] px-3 text-center text-[10px] font-semibold text-red-800">
        ≈297 px не используются
      </div>
      <div className="bg-white px-3 py-2 text-[9px] text-slate-500">Название версии · Почему утверждаем · Утвердить план</div>
    </Surface>
  );
}

function StretchWorkArea() {
  return (
    <Surface>
      <div className="border-b border-slate-200 px-3 py-2 text-[10px] font-semibold">Preview · вся доступная высота занята данными</div>
      <CompactSummary />
      <div className="grid min-h-52 grid-cols-[minmax(0,1.15fr)_minmax(120px,0.85fr)] gap-2 p-2">
        <div className="overflow-hidden border border-slate-200">
          <div className="border-b border-slate-200 bg-slate-50 px-2 py-1.5 text-[9px] font-semibold">Что конкретно изменится</div>
          <RegistryRows count={7} />
        </div>
        <div className="border border-slate-200 p-2 text-[9px] text-slate-600">
          Выбранная задача<br /><b className="text-slate-800">Коррекция заданий</b>
          <div className="mt-3 h-2 border border-slate-500 bg-white" />
          <div className="mt-2 h-2 bg-[#ffd200]" />
        </div>
      </div>
      <div className="border-t border-slate-200 bg-white px-3 py-2 text-[9px] text-slate-500">Sticky: название · причина · утвердить</div>
    </Surface>
  );
}

function ContentHeightDialog() {
  return (
    <div className="mx-auto max-w-xl">
      <Surface>
        <div className="border-b border-slate-200 px-3 py-2 text-[10px] font-semibold">Preview · высота только по содержимому</div>
        <CompactSummary />
        <div className="grid grid-cols-[minmax(0,1.15fr)_minmax(120px,0.85fr)] gap-2 p-2">
          <div className="border border-slate-200"><RegistryRows count={3} /></div>
          <div className="border border-slate-200 p-2 text-[9px] text-slate-600">Detail выбранной задачи</div>
        </div>
        <div className="border-t border-slate-200 px-3 py-2 text-[9px] text-slate-500">Форма утверждения идёт сразу после cockpit</div>
      </Surface>
    </div>
  );
}

const ScaleControls = () => (
  <div className="flex flex-wrap gap-1 text-[9px]">
    <span className="rounded bg-[#ffd200] px-2 py-1 font-semibold">Недели</span>
    <span className="rounded border border-slate-200 px-2 py-1">Циклы</span>
    <span className="rounded border border-slate-200 px-2 py-1">Кварталы</span>
    <span className="rounded border border-slate-200 px-2 py-1">Ранее</span>
    <span className="rounded border border-slate-200 px-2 py-1">Эпики</span>
    <span className="rounded border border-slate-200 px-2 py-1">Зависимости</span>
  </div>
);

function CurrentGanttMoreRow() {
  return (
    <Surface>
      <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-[10px] font-semibold">▾ Ещё</div>
      <div className="p-2"><ScaleControls /></div>
      <div className="h-16 border-t border-slate-200 bg-[linear-gradient(to_right,#f8fafc_1px,transparent_1px)] bg-[length:48px_100%]" />
    </Surface>
  );
}

function FlatSecondaryRow() {
  return (
    <Surface>
      <div className="flex flex-wrap items-center justify-between gap-2 p-2"><ScaleControls /></div>
      <div className="h-20 border-t border-slate-200 bg-[linear-gradient(to_right,#f8fafc_1px,transparent_1px)] bg-[length:48px_100%]" />
    </Surface>
  );
}

function NamedDisclosure() {
  return (
    <Surface>
      <div className="flex items-center justify-between gap-2 p-2">
        <span className="rounded border border-slate-300 bg-white px-3 py-2 text-[10px] font-semibold">Вид и масштаб <span aria-hidden="true">▾</span></span>
        <span className="text-[9px] text-slate-500">На narrow раскрывается по запросу</span>
      </div>
      <div className="h-20 border-t border-slate-200 bg-[linear-gradient(to_right,#f8fafc_1px,transparent_1px)] bg-[length:48px_100%]" />
    </Surface>
  );
}

function PreviewHeader({ action }: { action: ReactNode }) {
  return (
    <Surface>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 px-3 py-2">
        <div>
          <div className="text-[10px] font-semibold">Проверка плана перед утверждением</div>
          <div className="text-[9px] text-slate-500">ОГ 26/27 · 1.1</div>
        </div>
        {action}
      </div>
      <div className="bg-amber-50 px-3 py-2 text-[9px] text-amber-900">Есть риски · сначала проверьте отмеченные последствия</div>
    </Surface>
  );
}

function CurrentPreviewExit() {
  return <PreviewHeader action={<span className="rounded border border-slate-300 px-3 py-2 text-[10px] font-semibold">× Закрыть</span>} />;
}

function ReturnToSettings() {
  return <PreviewHeader action={<span className="rounded border border-slate-900 bg-white px-3 py-2 text-[10px] font-semibold">← Вернуться к настройкам периода</span>} />;
}

function ReturnToPlanning() {
  return <PreviewHeader action={<span className="rounded border border-slate-900 bg-white px-3 py-2 text-[10px] font-semibold">← Назад к планированию</span>} />;
}

function CurrentVisual({ itemId }: { itemId: string }) {
  if (itemId === "preview-height") return <CurrentPreviewHeight />;
  if (itemId === "gantt-more-row") return <CurrentGanttMoreRow />;
  return <CurrentPreviewExit />;
}

function OptionVisual({ itemId, optionId }: { itemId: string; optionId: string }) {
  if (itemId === "preview-height") {
    return optionId === "stretch-work-area" ? <StretchWorkArea /> : <ContentHeightDialog />;
  }
  if (itemId === "gantt-more-row") {
    return optionId === "flat-secondary-row" ? <FlatSecondaryRow /> : <NamedDisclosure />;
  }
  return optionId === "return-to-settings" ? <ReturnToSettings /> : <ReturnToPlanning />;
}

export default function PeriodPlanningPreviewFollowupReviewPage() {
  const [selection, setSelection] = useState<PeriodPlanningPreviewFollowupSelection>(() =>
    createDefaultPeriodPlanningPreviewFollowupSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(PERIOD_PLANNING_PREVIEW_FOLLOWUP_STORAGE_KEY);
      if (stored) setSelection(normalizePeriodPlanningPreviewFollowupSelection(JSON.parse(stored)));
    } catch {
      setStatusMessage("Не удалось прочитать сохранённый выбор. Можно выбрать варианты заново.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(
      PERIOD_PLANNING_PREVIEW_FOLLOWUP_STORAGE_KEY,
      JSON.stringify(selection),
    );
  }, [hydrated, selection]);

  const prompt = useMemo(
    () => buildPeriodPlanningPreviewFollowupPrompt(selection),
    [selection],
  );
  const enabled = new Set(selection.enabledItemIds);
  const selectedCount = selection.enabledItemIds.length;

  const copyPrompt = async () => {
    if (!promptRef.current || selectedCount === 0) return;
    promptRef.current.focus();
    promptRef.current.select();
    try {
      await navigator.clipboard.writeText(prompt);
      promptRef.current.focus();
      promptRef.current.select();
      setStatusMessage("Prompt скопирован. Полный текст остаётся выделенным.");
    } catch {
      promptRef.current.focus();
      promptRef.current.select();
      setStatusMessage("Автоматическое копирование недоступно. Полный prompt выделен — нажмите Cmd/Ctrl+C.");
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f4f4f1] text-slate-950">
      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <Image
              src="/gant/logo-bb.png"
              alt="Business Booster"
              width={956}
              height={434}
              className="w-[76px] shrink-0"
              style={{ height: "auto" }}
              priority
            />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">GanttBB · follow-up design-review</div>
              <h1 className="mt-1 text-xl font-semibold sm:text-2xl">Preview: высота, строка «Ещё» и понятный выход</h1>
            </div>
          </div>
          <a href="/gant/p/project-1786000342062-hqh9h/" className={`min-h-11 self-start rounded-md border border-slate-300 bg-white px-3 py-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}>
            Открыть текущий проект
          </a>
        </div>
      </header>

      <main className="mx-auto min-w-0 max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <section className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.6fr)]">
          <div className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Связь с charter</div>
            <h2 className="mt-2 text-lg font-semibold">Больше полезных данных, меньше оболочек</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
              GanttBB остаётся плотным рабочим инструментом. Мы не меняем расчёт или применение плана: только используем свободную высоту, убираем неудачную группировку controls и явно показываем возврат к настройкам.
            </p>
          </div>
          <div className="rounded-xl border border-slate-300 bg-slate-950 p-5 text-white shadow-sm">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Проверенная причина</div>
            <div className="mt-2 text-sm font-semibold">965 px рабочей области · 668 px контента</div>
            <div className="mt-1 text-xs leading-5 text-slate-300">Около 297 px пустуют из-за фиксированного ограничения реестра. «Ещё» пришло из 7b0ae57e как группировка редких команд.</div>
          </div>
        </section>

        {periodPlanningPreviewFollowupItems.map((item, itemIndex) => {
          const itemEnabled = enabled.has(item.id);
          const selectedOption = selection.optionByItemId[item.id];
          return (
            <article key={item.id} className="min-w-0 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
              <div className="border-b border-slate-200 p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение {itemIndex + 1} из {periodPlanningPreviewFollowupItems.length}</div>
                    <h2 className="mt-2 text-lg font-semibold">{item.title}</h2>
                    <p className="mt-2 text-sm leading-6 text-slate-700">{item.current}</p>
                    <p className="mt-2 text-[11px] leading-5 text-slate-500"><b>Evidence:</b> {item.source}</p>
                    <p className="mt-1 text-[11px] leading-5 text-slate-500"><b>Граница:</b> {item.scope}</p>
                  </div>
                  <label className={`relative inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs font-semibold ${itemEnabled ? "border-slate-950 bg-slate-950 text-white" : "border-slate-300 bg-white text-slate-950"} ${focusRing}`}>
                    <input
                      type="checkbox"
                      checked={itemEnabled}
                      onChange={(event) => setSelection((current) => ({
                        ...current,
                        enabledItemIds: event.target.checked
                          ? [...new Set([...current.enabledItemIds, item.id])]
                          : current.enabledItemIds.filter((id) => id !== item.id),
                      }))}
                      className="h-5 w-5 accent-[#ffd200]"
                    />
                    Взять в работу
                  </label>
                </div>
              </div>

              <div className="grid min-w-0 gap-4 border-b border-slate-200 bg-[#fafafa] p-4 sm:p-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
                <div className="min-w-0">
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Сейчас</div>
                  <CurrentVisual itemId={item.id} />
                </div>
                <div className="min-w-0 rounded-lg border border-dashed border-slate-300 bg-white p-3">
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Выбранный вариант</div>
                  <OptionVisual itemId={item.id} optionId={selectedOption} />
                </div>
              </div>

              <div className="grid min-w-0 gap-4 p-5 lg:grid-cols-2">
                {item.options.map((option, optionIndex) => (
                  <label key={option.id} className={`block min-w-0 cursor-pointer overflow-hidden rounded-lg border ${selectedOption === option.id ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200"} ${!itemEnabled ? "opacity-75" : ""}`}>
                    <div className="flex gap-3 p-4">
                      <input
                        type="radio"
                        name={`option-${item.id}`}
                        value={option.id}
                        checked={selectedOption === option.id}
                        disabled={!itemEnabled}
                        onChange={() => setSelection((current) => ({
                          ...current,
                          optionByItemId: { ...current.optionByItemId, [item.id]: option.id },
                        }))}
                        className={`mt-0.5 h-5 w-5 shrink-0 accent-black ${focusRing}`}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold">Вариант {optionIndex + 1}. {option.title}</span>
                          {option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase">Рекомендую</span>}
                        </div>
                        <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                      </div>
                    </div>
                    <div className="border-y border-slate-200 bg-slate-50 p-3"><OptionVisual itemId={item.id} optionId={option.id} /></div>
                    <div className="p-4 text-[11px] leading-5 text-slate-600"><b>Компромисс:</b> {option.tradeoff}</div>
                  </label>
                ))}
              </div>

              <div className="border-t border-slate-200 px-5 py-4">
                <label htmlFor={`comment-${item.id}`} className="text-xs font-semibold">Комментарий владельца к решению</label>
                <textarea
                  id={`comment-${item.id}`}
                  value={selection.commentByItemId[item.id] ?? ""}
                  onChange={(event) => setSelection((current) => ({
                    ...current,
                    commentByItemId: { ...current.commentByItemId, [item.id]: event.target.value },
                  }))}
                  rows={2}
                  placeholder="Уточните формулировку или обязательную деталь"
                  className={`mt-2 w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-base leading-6 text-black sm:text-sm ${focusRing}`}
                />
              </div>
            </article>
          );
        })}

        <section className="min-w-0 rounded-xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="followup-prompt-title">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">Ваш выбор · {selectedCount} из {periodPlanningPreviewFollowupItems.length}</div>
              <h2 id="followup-prompt-title" className="mt-2 text-xl font-semibold text-black">Готовый prompt для нового чата</h2>
              <p className="mt-1 text-sm leading-6 text-slate-700">Включите нужные решения, выберите по одному варианту и скопируйте prompt в новый чат этого worktree.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelection(createDefaultPeriodPlanningPreviewFollowupSelection());
                  setStatusMessage("Выбор и комментарии очищены.");
                }}
                className={`min-h-11 rounded-md border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}
              >
                Очистить
              </button>
              <button
                type="button"
                onClick={() => void copyPrompt()}
                disabled={selectedCount === 0}
                className={`min-h-11 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
              >
                Скопировать prompt
              </button>
            </div>
          </div>
          <label htmlFor="period-followup-implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea
            id="period-followup-implementation-prompt"
            ref={promptRef}
            readOnly
            value={prompt}
            rows={Math.min(32, Math.max(12, prompt.split("\n").length))}
            className={`mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-sm leading-6 text-black shadow-inner ${focusRing}`}
          />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">
            {statusMessage || (hydrated ? "Выбор и комментарии сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}
          </div>
        </section>
      </main>
    </div>
  );
}
