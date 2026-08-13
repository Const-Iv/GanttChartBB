"use client";

import Image from "next/image";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clipboard,
  Link2,
  RotateCcw,
  Search,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildScenarioDependencyPickerReviewPrompt,
  createDefaultScenarioDependencyPickerReviewSelection,
  normalizeScenarioDependencyPickerReviewSelection,
  SCENARIO_DEPENDENCY_PICKER_REVIEW_STORAGE_KEY,
  scenarioDependencyPickerReviewItems,
  type ScenarioDependencyPickerReviewItem,
  type ScenarioDependencyPickerReviewSelection,
} from "@/lib/design-review/scenarioDependencyPickerReview";

const focusClassName =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const pressClassName =
  "transition-transform active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100";

const repeatedTasks = [
  "Перевод",
  "Слайды перевод",
  "Вычитка",
  "Слайды вычитка",
  "Слайды",
  "Монтаж",
  "Проверка видео",
  "Правки монтаж",
];

function PreviewFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden bg-[#f5f6f8] p-2 text-[10px] text-slate-700 sm:p-3">
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="grid grid-cols-[minmax(120px,1fr)_minmax(190px,1.15fr)_56px_48px] gap-2 border-b border-slate-200 bg-slate-100 px-2 py-2 font-semibold text-slate-500">
          <span>Задача</span>
          <span>Зависимость</span>
          <span>Тип</span>
          <span>Ед.</span>
        </div>
        <div className="grid min-h-11 grid-cols-[minmax(120px,1fr)_minmax(190px,1.15fr)_56px_48px] items-center gap-2 px-2 py-2">
          <span className="truncate rounded border border-slate-200 px-2 py-1 font-medium text-slate-950">Слайды перевод</span>
          {children}
          <span className="rounded border border-slate-200 bg-white px-2 py-1 text-center">FS</span>
          <span className="rounded border border-slate-200 bg-white px-2 py-1 text-center">7</span>
        </div>
      </div>
    </div>
  );
}

function CurrentPreview() {
  return (
    <div aria-label="Текущее поле зависимости с плоским списком одинаковых задач">
      <PreviewFrame>
        <div className="relative">
          <div className="flex items-center justify-between rounded border border-[#d4af00] bg-white px-2 py-1 text-slate-950">
            <span>Перевод</span>
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          </div>
          <div className="mt-1 overflow-hidden rounded border border-slate-400 bg-white shadow-lg">
            <div className="border-l-4 border-emerald-500 px-2 py-1 text-slate-900">Нет</div>
            {["emerald", "cyan", "red"].map((tone, groupIndex) => (
              <div
                key={tone}
                className={`border-l-4 ${
                  tone === "emerald"
                    ? "border-emerald-500"
                    : tone === "cyan"
                      ? "border-cyan-500"
                      : "border-red-500"
                }`}
              >
                {repeatedTasks.slice(0, groupIndex === 2 ? 3 : 8).map((task) => (
                  <div key={`${tone}-${task}`} className="truncate px-2 py-0.5 text-slate-900">
                    {task}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </PreviewFrame>
      <div className="border-t border-red-200 bg-red-50 px-3 py-2 text-[10px] leading-4 text-red-800">
        Цветные рамки здесь повторяют разметку владельца для объяснения. Сам интерфейс не показывает ни курс, ни эпик.
      </div>
    </div>
  );
}

function RecommendedPreview() {
  return (
    <div aria-label="Рекомендуемый выбор зависимости с текущим курсом и раскрытием других курсов">
      <PreviewFrame>
        <div className="relative">
          <div className="flex min-h-7 items-center gap-2 rounded border border-slate-400 bg-white px-2 py-1 text-slate-950">
            <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span className="truncate text-slate-500">Найти задачу или курс…</span>
          </div>
          <div className="mt-1 overflow-hidden rounded border border-slate-300 bg-white shadow-lg">
            <div className="border-b border-slate-200 bg-[#fff8cc] px-2 py-1.5 font-semibold text-slate-950">
              Текущий курс · Курс №5
            </div>
            <div className="px-2 pb-1 pt-1.5 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
              Курс 5
            </div>
            {repeatedTasks.slice(0, 5).map((task, index) => (
              <div
                key={task}
                className={`flex items-center justify-between gap-2 px-2 py-1 ${index === 0 ? "bg-slate-100" : ""}`}
              >
                <span className="truncate font-medium text-slate-950">{task}</span>
                <span className="shrink-0 text-[9px] text-slate-400">строка {index + 1}</span>
              </div>
            ))}
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-2 py-1.5 font-semibold text-slate-700">
              <span>Другие курсы</span>
              <span className="flex items-center gap-1 text-[9px] font-normal text-slate-500">
                3 курса · 24 задачи <ChevronDown className="h-3 w-3 -rotate-90" aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </PreviewFrame>
      <div className="border-t border-emerald-200 bg-emerald-50 px-3 py-2 text-[10px] leading-4 text-emerald-900">
        В обычном действии виден только нужный курс. Внешняя связь остаётся доступной и всегда подписана полным путём.
      </div>
    </div>
  );
}

function NativeGroupsPreview() {
  return (
    <div aria-label="Нативный список зависимости с группами курсов">
      <PreviewFrame>
        <div className="relative">
          <div className="flex items-center justify-between rounded border border-slate-400 bg-white px-2 py-1 text-slate-950">
            <span>Курс №5 · Курс 5 · Перевод</span>
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          </div>
          <div className="mt-1 max-h-52 overflow-y-auto rounded border border-slate-400 bg-white py-1 shadow-lg">
            <div className="px-2 py-1 text-slate-900">Нет</div>
            {["Курс №5 — текущий", "Курс №1", "Курс №2"].map((group, groupIndex) => (
              <div key={group}>
                <div className="bg-slate-100 px-2 py-1 font-semibold text-slate-600">{group}</div>
                {repeatedTasks.slice(0, groupIndex === 0 ? 5 : 3).map((task) => (
                  <div key={`${group}-${task}`} className="truncate px-4 py-0.5 text-slate-900">
                    Курс {groupIndex === 0 ? 5 : groupIndex} · {task}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </PreviewFrame>
      <div className="border-t border-amber-200 bg-amber-50 px-3 py-2 text-[10px] leading-4 text-amber-900">
        Контекст понятен, но браузер всё равно раскрывает длинный список целиком и не даёт полноценный поиск.
      </div>
    </div>
  );
}

function TwoStepPreview() {
  return (
    <div aria-label="Двухэтапный выбор курса и задачи">
      <PreviewFrame>
        <div className="grid gap-1.5 sm:grid-cols-[minmax(92px,.75fr)_minmax(120px,1.25fr)]">
          <div>
            <div className="mb-1 text-[9px] font-semibold text-slate-500">Курс</div>
            <div className="flex items-center justify-between rounded border border-slate-400 bg-white px-2 py-1 text-slate-950">
              <span>Курс №5</span>
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            </div>
          </div>
          <div>
            <div className="mb-1 text-[9px] font-semibold text-slate-500">Задача</div>
            <div className="flex items-center justify-between rounded border border-slate-400 bg-white px-2 py-1 text-slate-950">
              <span className="truncate">Курс 5 · Перевод</span>
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            </div>
          </div>
        </div>
      </PreviewFrame>
      <div className="border-t border-sky-200 bg-sky-50 px-3 py-2 text-[10px] leading-4 text-sky-900">
        Самая явная структура, но для внешней зависимости нужно сначала сменить курс, затем выбрать задачу.
      </div>
    </div>
  );
}

function Preview({ variantId }: { variantId: string }) {
  if (variantId === "current-course-first-disclosure") return <RecommendedPreview />;
  if (variantId === "native-optgroups") return <NativeGroupsPreview />;
  if (variantId === "two-step-course-task") return <TwoStepPreview />;
  return <CurrentPreview />;
}

function DecisionCard({
  item,
  selection,
  onEnabledChange,
  onOptionChange,
  onCommentChange,
}: {
  item: ScenarioDependencyPickerReviewItem;
  selection: ScenarioDependencyPickerReviewSelection;
  onEnabledChange: (enabled: boolean) => void;
  onOptionChange: (optionId: string) => void;
  onCommentChange: (comment: string) => void;
}) {
  const enabled = selection.enabledItemIds.includes(item.id);

  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="grid gap-4 border-b border-slate-200 p-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,.75fr)] sm:p-5">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Сейчас → варианты</div>
          <h2 className="mt-2 text-lg font-semibold text-slate-950">{item.title}</h2>
          <p className="mt-2 text-xs leading-5 text-slate-600">{item.current}</p>
          <p className="mt-2 text-xs leading-5 text-slate-600"><b>Почему это проблема:</b> {item.why}</p>
          <p className="mt-2 text-[11px] leading-5 text-slate-500"><b>Scope:</b> {item.scope}</p>
          <p className="mt-2 text-[10px] leading-4 text-slate-400 [overflow-wrap:anywhere]"><b>Source:</b> {item.source}</p>
        </div>
        <label className={`flex min-h-14 cursor-pointer items-center gap-3 self-start rounded-lg border p-3 ${enabled ? "border-emerald-400 bg-emerald-50" : "border-slate-300 bg-slate-50"} has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black`}>
          <input type="checkbox" checked={enabled} onChange={(event) => onEnabledChange(event.target.checked)} className="h-5 w-5 shrink-0 accent-black" />
          <span>
            <span className="block text-sm font-semibold text-slate-950">Взять в работу</span>
            <span className="mt-0.5 block text-[10px] leading-4 text-slate-600">Только этот opt-in добавит решение в prompt.</span>
          </span>
        </label>
      </div>

      <div className="border-b border-slate-200 bg-slate-50 p-3 sm:p-4">
        <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Реальный текущий паттерн</div>
        <Preview variantId="current" />
      </div>

      <div className="space-y-3 p-3 sm:p-4">
        {item.options.map((option, optionIndex) => {
          const checked = selection.optionByItemId[item.id] === option.id;
          return (
            <label key={option.id} className={`block cursor-pointer overflow-hidden rounded-xl border bg-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${checked ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200 hover:border-slate-400"}`}>
              <div className="flex gap-3 border-b border-slate-200 px-4 py-3">
                <input type="radio" name={`scenario-dependency-${item.id}`} value={option.id} checked={checked} onChange={() => onOptionChange(option.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-black" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-950">Вариант {optionIndex + 1}. {option.title}</span>
                    {option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-700">Рекомендую</span>}
                  </div>
                  <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                </div>
              </div>
              <Preview variantId={option.id} />
              <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500"><span className="font-semibold text-slate-700">Компромисс: </span>{option.tradeoff}</div>
            </label>
          );
        })}

        <label className="block rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800">
          Комментарий владельца
          <textarea
            value={selection.commentByItemId[item.id] ?? ""}
            onChange={(event) => onCommentChange(event.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Например: межкурсовые связи у нас не используются…"
            className={`mt-2 w-full max-w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-[14px] font-normal leading-6 text-black ${focusClassName}`}
          />
        </label>
      </div>
    </article>
  );
}

export default function ScenarioDependencyPickerReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<ScenarioDependencyPickerReviewSelection>(() =>
    createDefaultScenarioDependencyPickerReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SCENARIO_DEPENDENCY_PICKER_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeScenarioDependencyPickerReviewSelection(JSON.parse(raw)));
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
        SCENARIO_DEPENDENCY_PICKER_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildScenarioDependencyPickerReviewPrompt(selection), [selection]);
  const selectedCount = selection.enabledItemIds.length;

  const updateEnabled = (itemId: string, enabled: boolean) => {
    setSelection((current) => ({
      ...current,
      enabledItemIds: enabled
        ? [...new Set([...current.enabledItemIds, itemId])]
        : current.enabledItemIds.filter((id) => id !== itemId),
    }));
    setStatusMessage(enabled ? "Решение добавлено в prompt для реализации." : "Решение исключено из prompt.");
  };

  const updateOption = (itemId: string, optionId: string) => {
    setSelection((current) => ({
      ...current,
      optionByItemId: { ...current.optionByItemId, [itemId]: optionId },
    }));
    setStatusMessage("Вариант обновлён и сохранён в этом браузере.");
  };

  const updateComment = (itemId: string, comment: string) => {
    setSelection((current) => ({
      ...current,
      commentByItemId: { ...current.commentByItemId, [itemId]: comment },
    }));
    setStatusMessage("Комментарий сохранён локально в этом браузере.");
  };

  const resetSelection = () => {
    setSelection(createDefaultScenarioDependencyPickerReviewSelection());
    setStatusMessage("Выбор и комментарий очищены. Рекомендуемый вариант оставлен по умолчанию.");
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
    if (selectedCount === 0) {
      setStatusMessage("Сначала отметьте решение «Взять в работу».");
      return;
    }
    const textarea = selectEntirePrompt();
    if (!textarea) return;
    const promptSnapshot = textarea.value;
    try {
      await navigator.clipboard.writeText(promptSnapshot);
      selectEntirePrompt();
      setStatusMessage("Prompt скопирован и оставлен выделенным целиком.");
    } catch {
      selectEntirePrompt();
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  const item = scenarioDependencyPickerReviewItems[0];

  return (
    <div className="bb-design-scope min-h-screen overflow-x-hidden bg-[#f5f6f8] text-slate-950">
      <a href="#scenario-dependency-review-main" className="sr-only fixed left-3 top-3 z-50 rounded-md bg-black px-3 py-2 text-sm font-semibold text-white focus:not-sr-only">Перейти к содержанию</a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <a href={`${basePath}/design-review/`} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 ${focusClassName} ${pressClassName}`} aria-label="Назад к design review"><ArrowLeft className="h-4 w-4" aria-hidden="true" /></a>
            <Image src={`${basePath}/logo-bb.png`} alt="Business Booster" width={96} height={38} className="h-9 w-auto object-contain" priority />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">GanttBB · focused design review</div>
              <div className="truncate text-sm font-semibold text-slate-950">Зависимости задач в сценарии</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5">1 решение</span>
            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5">3 варианта</span>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-emerald-800">Данные не меняются</span>
          </div>
        </div>
      </header>

      <main id="scenario-dependency-review-main" className="mx-auto max-w-[1280px] space-y-5 px-3 py-5 sm:px-6 sm:py-7">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,.75fr)] sm:p-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500"><Link2 className="h-4 w-4" aria-hidden="true" /> Связь с charter</div>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Выбирать предшественника без угадывания курса</h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">GanttBB должен быстро и безошибочно собирать реальную последовательность работ. Сейчас одинаковые задачи из разных курсов выглядят одинаково, поэтому поле скрывает критичный контекст именно в момент принятия решения.</p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-center">
              {[
                ["1", "плоский список"],
                ["0", "подписей курса"],
                ["3", "варианта решения"],
                ["1", "рекомендация"],
              ].map(([value, label]) => (
                <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-3">
                  <div className="text-lg font-bold tabular-nums text-slate-950">{value}</div>
                  <div className="mt-1 text-[9px] text-slate-500">{label}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="border-t border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-900 sm:px-6">
            <b>Рекомендация:</b> вариант 1 — текущий курс первым, а «Другие курсы» раскрываются только по запросу. Он убирает шум из обычного сценария, но не запрещает редкие межкурсовые связи.
          </div>
        </section>

        {item && (
          <DecisionCard
            item={item}
            selection={selection}
            onEnabledChange={(enabled) => updateEnabled(item.id, enabled)}
            onOptionChange={(optionId) => updateOption(item.id, optionId)}
            onCommentChange={(comment) => updateComment(item.id, comment)}
          />
        )}

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div>
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"><CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" /> Готовый prompt для нового чата</div>
              <h2 className="mt-2 text-lg font-semibold text-slate-950">Prompt для реализации</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">Отметьте решение, выберите ровно один вариант и при необходимости добавьте комментарий. Только отправка полученного prompt является командой на реализацию.</p>
            </div>
            <button type="button" onClick={resetSelection} className={`flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName} ${pressClassName}`}><RotateCcw className="h-4 w-4" aria-hidden="true" /> Сбросить выбор</button>
          </div>
          <div className="space-y-3 p-4 sm:p-5">
            <textarea ref={promptRef} readOnly value={prompt} aria-label="Prompt для реализации" className={`min-h-80 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black ${focusClassName}`} />
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-h-5 text-xs text-slate-600" role="status" aria-live="polite">{statusMessage || (selectedCount === 0 ? "Выбор ещё не добавлен в prompt." : "Prompt готов к копированию.")}</div>
              <button type="button" onClick={() => void copyPrompt()} disabled={selectedCount === 0} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#ffd200] px-4 py-2 text-sm font-semibold text-black hover:bg-[#f2c800] disabled:cursor-not-allowed disabled:opacity-45 ${focusClassName} ${pressClassName}`}><Clipboard className="h-4 w-4" aria-hidden="true" /> Скопировать prompt</button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
