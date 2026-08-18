"use client";

import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clipboard,
  Clock3,
  Gauge,
  Layers3,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildProjectOpenPerformanceReviewPrompt,
  createDefaultProjectOpenPerformanceReviewSelection,
  normalizeProjectOpenPerformanceReviewSelection,
  PROJECT_OPEN_PERFORMANCE_PLAN,
  PROJECT_OPEN_PERFORMANCE_REVIEW_STORAGE_KEY,
  projectOpenPerformanceReviewItems,
  type ProjectOpenPerformanceReviewSelection,
} from "@/lib/design-review/projectOpenPerformanceReview";

const focusClassName =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const pressClassName =
  "transition-transform active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100";

type StatusTone = "neutral" | "info" | "warning" | "danger";

const statusToneClass: Record<StatusTone, string> = {
  neutral: "border-slate-200 bg-slate-50 text-slate-700",
  info: "border-blue-200 bg-blue-50 text-blue-900",
  warning: "border-amber-300 bg-amber-50 text-amber-950",
  danger: "border-red-300 bg-red-50 text-red-900",
};

function MiniStatus({
  tone,
  title,
  detail,
  action,
  prominent = false,
}: {
  tone: StatusTone;
  title: string;
  detail: string;
  action?: string;
  prominent?: boolean;
}) {
  const Icon = tone === "danger" ? AlertCircle : tone === "warning" ? Clock3 : LoaderCircle;
  return (
    <div className={`${prominent ? "border-y px-3 py-3" : "mx-2 my-2 rounded-md border px-2.5 py-2"} ${statusToneClass[tone]}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${tone === "info" ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-[10px] font-semibold leading-4">{title}</div>
            <div className="text-[8px] leading-4 opacity-80">{detail}</div>
          </div>
        </div>
        {action && (
          <span className="inline-flex min-h-6 items-center rounded border border-current bg-white/80 px-2 text-[8px] font-semibold">
            {action}
          </span>
        )}
      </div>
    </div>
  );
}

function MiniTabs({
  active = "Гант",
  markedTab,
}: {
  active?: string;
  markedTab?: string;
}) {
  return (
    <div className="flex min-w-0 gap-0.5 overflow-hidden border-b border-slate-200 bg-white px-2 py-1.5 text-[8px] font-medium">
      {["Гант", "Таймлайн", "Бюджет", "Планирование", "Аналитика"].map((tab) => (
        <span
          key={tab}
          className={`min-w-0 shrink truncate rounded px-1.5 py-1 ${tab === active ? "bg-[#ffd200] font-semibold text-black" : "text-slate-500"}`}
        >
          {tab}
          {tab === markedTab && <span className="ms-1 text-red-700">●</span>}
        </span>
      ))}
    </div>
  );
}

function MiniGantt({
  virtual = false,
  showProgress = false,
  controlsDisabled = false,
}: {
  virtual?: boolean;
  showProgress?: boolean;
  controlsDisabled?: boolean;
}) {
  const rows = virtual
    ? ["Урок 1180", "Монтаж 1181", "Проверка 1182", "Публикация 1183"]
    : ["Подготовить структуру", "Записать урок", "Проверить монтаж", "Опубликовать модуль"];
  return (
    <div className="bg-white">
      {showProgress && (
        <div className="border-b border-slate-200 px-2 py-1.5">
          <div className="flex items-center justify-between text-[8px] font-semibold text-slate-600">
            <span>Строки 1180–1212 из 2592</span>
            <span>46%</span>
          </div>
          <div className="mt-1 h-1 rounded-full bg-slate-200"><div className="h-1 w-[46%] rounded-full bg-slate-900" /></div>
        </div>
      )}
      <div className={`flex flex-wrap items-center gap-1 border-b border-slate-200 px-2 py-1.5 text-[8px] ${controlsDisabled ? "text-slate-400" : "text-slate-700"}`}>
        {controlsDisabled && <span className="font-semibold">Даты обновляются · </span>}
        <span className="rounded border border-current px-1.5 py-0.5">Недели</span>
        <span className="rounded border border-current px-1.5 py-0.5">Циклы</span>
        <span className="rounded border border-current px-1.5 py-0.5">Фильтры</span>
      </div>
      {virtual && (
        <div className="flex items-center justify-center gap-1 bg-slate-50 py-1 text-[8px] text-slate-500">
          <ArrowDown className="h-3 w-3 rotate-180" aria-hidden="true" />
          spacer 1180 строк · scroll position сохранён
        </div>
      )}
      <div className="grid grid-cols-[minmax(94px,0.75fr)_minmax(130px,1.25fr)] text-[8px]">
        <div className="divide-y divide-slate-200 border-r border-slate-200">
          {rows.map((row) => <div key={row} className="h-7 truncate px-2 py-2 text-slate-700">{row}</div>)}
        </div>
        <div className="relative overflow-hidden bg-[linear-gradient(to_right,#e2e8f0_1px,transparent_1px)] bg-[length:32px_100%]">
          {rows.map((row, index) => (
            <span
              key={row}
              className="absolute h-2 rounded-sm bg-[#ffd200] shadow-sm"
              style={{ top: 10 + index * 28, insetInlineStart: `${10 + index * 8}%`, width: `${36 - index * 3}%` }}
            />
          ))}
          {virtual && (
            <>
              <span className="absolute inset-y-1 start-1 flex items-center rounded bg-white/90 px-1 text-[7px] font-semibold text-slate-700 shadow"><ArrowLeft className="h-2.5 w-2.5" /> 3 связи</span>
              <span className="absolute inset-y-1 end-1 flex items-center rounded bg-white/90 px-1 text-[7px] font-semibold text-slate-700 shadow">2 связи <ArrowRight className="h-2.5 w-2.5" /></span>
            </>
          )}
        </div>
      </div>
      {virtual && (
        <div className="flex items-center justify-center gap-1 bg-blue-50 py-1 text-[8px] font-medium text-blue-800">
          <LoaderCircle className="h-3 w-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          Готовим следующую область…
        </div>
      )}
    </div>
  );
}

function PreparingPanel() {
  return (
    <div className="flex min-h-36 flex-col items-center justify-center bg-white px-4 py-6 text-center">
      <LoaderCircle className="h-6 w-6 animate-spin text-blue-700 motion-reduce:animate-none" aria-hidden="true" />
      <div className="mt-3 text-[11px] font-semibold text-slate-900">Готовим расписание…</div>
      <div className="mt-1 max-w-[250px] text-[8px] leading-4 text-slate-500">Задачи загружены · рассчитываем даты и загрузку</div>
      <div className="mt-3 grid w-full max-w-[260px] grid-cols-3 gap-1 text-[7px]">
        <span className="rounded bg-emerald-100 px-1 py-1 text-emerald-800">Shell готов</span>
        <span className="rounded bg-blue-100 px-1 py-1 text-blue-800">Расписание</span>
        <span className="rounded bg-slate-100 px-1 py-1 text-slate-500">Gantt</span>
      </div>
    </div>
  );
}

function TabLocalPanel({ compact = false }: { compact?: boolean }) {
  return (
    <div className="min-h-36 bg-white px-3 py-4">
      <div className="text-[11px] font-semibold text-slate-900">Бюджет проекта</div>
      <div className="mt-1 text-[8px] text-slate-500">Загружаем ставки и плановую загрузку для revision 42.</div>
      <div className={`${compact ? "mt-3 h-10" : "mt-5 h-16"} rounded-md border border-dashed border-slate-300 bg-slate-50 p-2`}>
        <div className="flex items-center gap-2 text-[8px] font-medium text-slate-600"><LoaderCircle className="h-3 w-3 animate-spin motion-reduce:animate-none" />Загружаем Budget…</div>
        {!compact && <div className="mt-2 h-1.5 w-2/3 rounded bg-slate-200" />}
      </div>
      <div className="mt-2 flex items-center justify-between rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-[8px] text-red-900">
        <span>Не удалось загрузить секцию.</span>
        <span className="rounded border border-red-400 bg-white px-2 py-1 font-semibold">Повторить загрузку</span>
      </div>
    </div>
  );
}

function WorkerRecoveryPanel({ keepLastGood }: { keepLastGood: boolean }) {
  if (keepLastGood) {
    return (
      <>
        <MiniStatus tone="danger" title="Расчёт не обновлён" detail="Показан последний корректный результат · revision 41" action="Повторить расчёт" />
        <MiniGantt controlsDisabled />
      </>
    );
  }
  return (
    <div className="flex min-h-36 flex-col items-center justify-center bg-white px-4 py-5 text-center">
      <AlertCircle className="h-6 w-6 text-red-700" aria-hidden="true" />
      <div className="mt-2 text-[11px] font-semibold text-slate-900">Не удалось рассчитать проект</div>
      <div className="mt-1 max-w-[260px] text-[8px] leading-4 text-slate-500">Shell и данные проекта сохранены. Попробуйте запустить расчёт ещё раз.</div>
      <span className="mt-3 inline-flex min-h-7 items-center gap-1 rounded bg-slate-950 px-2 text-[8px] font-semibold text-white"><RefreshCw className="h-3 w-3" />Повторить расчёт</span>
    </div>
  );
}

function MiniProjectFrame({
  children,
  activeTab = "Гант",
  markedTab,
  footer,
}: {
  children: React.ReactNode;
  activeTab?: string;
  markedTab?: string;
  footer?: string;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm" aria-hidden="true">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950 px-2.5 py-2 text-white">
        <div>
          <div className="text-[10px] font-semibold">MBA RUS</div>
          <div className="text-[7px] text-white/65">2592 задачи · 2426 назначений</div>
        </div>
        <div className="flex gap-1 text-[7px]"><span className="rounded bg-white/10 px-1.5 py-1">Сохранить</span><span className="rounded bg-white/10 px-1.5 py-1">Загрузить</span></div>
      </div>
      <MiniTabs active={activeTab} markedTab={markedTab} />
      {children}
      {footer && <div className="border-t border-slate-200 bg-slate-50 px-2 py-1.5 text-[8px] font-medium text-slate-600">{footer}</div>}
    </div>
  );
}

function CurrentVisual({ itemId }: { itemId: string }) {
  if (itemId === "initial-calculation-state") {
    return <MiniProjectFrame footer="Главный поток занят · отдельного статуса расчёта нет"><MiniGantt /></MiniProjectFrame>;
  }
  if (itemId === "last-good-stale-state") {
    return <MiniProjectFrame footer="После изменения проекта Gantt выглядит актуальным, хотя derived-данные уже устарели"><MiniGantt /></MiniProjectFrame>;
  }
  if (itemId === "virtualized-gantt-state") {
    return <MiniProjectFrame footer="Первые 180 grouped rows · не связано с viewport"><MiniGantt /></MiniProjectFrame>;
  }
  if (itemId === "lazy-tab-section-state") {
    return <MiniProjectFrame activeTab="Бюджет" footer="Full state и optional chunks оплачиваются до реального действия"><TabLocalPanel compact /></MiniProjectFrame>;
  }
  return <MiniProjectFrame footer="Отдельного worker-failure lifecycle пока нет"><WorkerRecoveryPanel keepLastGood={false} /></MiniProjectFrame>;
}

function OptionVisual({ itemId, optionId }: { itemId: string; optionId: string }) {
  if (itemId === "initial-calculation-state") {
    return optionId === "compact-calculation-status" ? (
      <MiniProjectFrame><MiniStatus tone="info" title="Рассчитываем проект…" detail="Shell готов · даты и загрузка обновляются" /><MiniGantt controlsDisabled /></MiniProjectFrame>
    ) : (
      <MiniProjectFrame><PreparingPanel /></MiniProjectFrame>
    );
  }
  if (itemId === "last-good-stale-state") {
    return optionId === "inline-stale-status" ? (
      <MiniProjectFrame><MiniStatus tone="warning" title="Обновляем расчёт" detail="Показан предыдущий результат · revision 41" /><MiniGantt controlsDisabled /></MiniProjectFrame>
    ) : (
      <MiniProjectFrame><MiniStatus tone="warning" title="Расчёт проекта обновляется" detail="Изменены задачи · показан результат 12:04 · revision 41" prominent /><MiniGantt controlsDisabled /></MiniProjectFrame>
    );
  }
  if (itemId === "virtualized-gantt-state") {
    return <MiniProjectFrame footer={optionId === "continuous-window-with-edge-status" ? "Viewport + overscan · DOM ≤ 250 task rows" : "Постоянный диапазон видимых строк и позиция в проекте"}><MiniGantt virtual showProgress={optionId === "visible-window-progress-strip"} /></MiniProjectFrame>;
  }
  if (itemId === "lazy-tab-section-state") {
    return <MiniProjectFrame activeTab="Бюджет" markedTab={optionId === "tab-badge-and-inline-placeholder" ? "Бюджет" : undefined} footer="Header, tabs и загруженные sections остаются на месте"><TabLocalPanel compact={optionId === "tab-badge-and-inline-placeholder"} /></MiniProjectFrame>;
  }
  if (optionId === "contextual-worker-recovery") {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <MiniProjectFrame footer="Есть last-good"><WorkerRecoveryPanel keepLastGood /></MiniProjectFrame>
        <MiniProjectFrame footer="Первого результата ещё нет"><WorkerRecoveryPanel keepLastGood={false} /></MiniProjectFrame>
      </div>
    );
  }
  return <MiniProjectFrame footer="Единая error-поверхность скрывает last-good"><WorkerRecoveryPanel keepLastGood={false} /></MiniProjectFrame>;
}

export default function ProjectOpenPerformanceReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<ProjectOpenPerformanceReviewSelection>(() =>
    createDefaultProjectOpenPerformanceReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PROJECT_OPEN_PERFORMANCE_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeProjectOpenPerformanceReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показаны рекомендуемые варианты без opt-in.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(PROJECT_OPEN_PERFORMANCE_REVIEW_STORAGE_KEY, JSON.stringify(selection));
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildProjectOpenPerformanceReviewPrompt(selection), [selection]);
  const enabled = new Set(selection.enabledItemIds);
  const selectedCount = selection.enabledItemIds.length;

  const updateEnabled = (itemId: string, nextEnabled: boolean) => {
    setSelection((current) => ({
      ...current,
      enabledItemIds: nextEnabled
        ? [...new Set([...current.enabledItemIds, itemId])]
        : current.enabledItemIds.filter((id) => id !== itemId),
    }));
    setStatusMessage(nextEnabled ? "Решение добавлено в prompt для реализации." : "Решение исключено из prompt.");
  };

  const updateOption = (itemId: string, optionId: string) => {
    setSelection((current) => ({ ...current, optionByItemId: { ...current.optionByItemId, [itemId]: optionId } }));
    setStatusMessage("Вариант обновлён и сохранён в этом браузере.");
  };

  const updateComment = (itemId: string, comment: string) => {
    setSelection((current) => ({ ...current, commentByItemId: { ...current.commentByItemId, [itemId]: comment } }));
    setStatusMessage("Комментарий сохранён локально в этом браузере.");
  };

  const resetSelection = () => {
    setSelection(createDefaultProjectOpenPerformanceReviewSelection());
    setStatusMessage("Opt-in и комментарии очищены. Рекомендуемые варианты оставлены выбранными.");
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
      setStatusMessage("Сначала отметьте хотя бы одно решение «Взять в работу».");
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

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f4f4f1] text-slate-950">
      <a href="#project-open-performance-main" className="sr-only fixed start-3 top-3 z-50 rounded bg-black px-3 py-2 text-sm text-white focus:not-sr-only">Перейти к решениям</a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">Большие проекты · opening performance</div>
            <div className="text-[11px] text-slate-500">Focused design review · 18.08.2026</div>
          </div>
          <a href={`${basePath}/`} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName} ${pressClassName}`}><ArrowLeft className="h-4 w-4" aria-hidden="true" />GanttBB</a>
        </div>
      </header>

      <main id="project-open-performance-main" className="mx-auto max-w-[1320px] space-y-6 px-3 py-5 sm:px-6 sm:py-8">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-7">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#fff3a3] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-800"><Gauge className="h-3.5 w-3.5" aria-hidden="true" />UI checkpoint перед реализацией</div>
              <h1 className="mt-4 max-w-4xl text-2xl font-semibold tracking-tight sm:text-3xl">Как проект показывает расчёт, виртуальный scroll и локальную загрузку</h1>
              <p className="mt-3 max-w-4xl text-sm leading-6 text-slate-600 sm:text-base sm:leading-7">Product scope уже согласован. Здесь нужно выбрать только точное отображение пяти состояний. Каждый блок показывает доказанное «Сейчас» и два конкретных варианта. В implementation prompt попадут только решения с отметкой «Взять в работу».</p>
            </div>
            <aside className="rounded-xl bg-slate-950 p-4 text-white">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/60">Связь с charter</div>
              <p className="mt-2 text-sm font-semibold leading-6">Пользователь быстро получает управляемый shell, честный статус и канонический результат без подмены данных.</p>
              <p className="mt-3 text-xs leading-5 text-white/65">Review не меняет `/gant`, API, backend, SQLite или production. Он сохраняет только выбор в localStorage этого браузера.</p>
            </aside>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Большой проект", "2592 задачи · 2426 назначений"],
              ["Clean ready median", "934 ms"],
              ["Dirty experiment", "1248 ms · +34%"],
              ["Full decoded state", "4.14 MB"],
            ].map(([label, value]) => <div key={label} className="rounded-lg bg-slate-100 p-3"><div className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</div><div className="mt-1 text-sm font-semibold">{value}</div></div>)}
          </div>
        </section>

        {projectOpenPerformanceReviewItems.map((item, itemIndex) => {
          const itemEnabled = enabled.has(item.id);
          const selectedOptionId = selection.optionByItemId[item.id];
          return (
            <article key={item.id} data-testid={`review-item-${item.id}`} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение {itemIndex + 1} · Сейчас → {item.options.length} варианта</div>
                  <h2 className="mt-2 text-lg font-semibold tracking-tight">{item.title}</h2>
                  <p className="mt-1 max-w-4xl text-sm leading-6 text-slate-600">{item.why}</p>
                </div>
                <label className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${itemEnabled ? "border-[#d4af00] bg-[#fff7c2]" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                  <input type="checkbox" checked={itemEnabled} onChange={(event) => updateEnabled(item.id, event.target.checked)} className="h-5 w-5 accent-[#ffd200]" />
                  Взять в работу
                </label>
              </div>

              <div className="grid min-w-0 gap-4 border-t border-slate-200 bg-[#fafaf8] p-4 xl:grid-cols-[minmax(260px,0.72fr)_minmax(0,1.28fr)] sm:p-5">
                <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="p-4">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Сейчас</div>
                    <p className="mt-1 text-xs leading-5 text-slate-700">{item.current}</p>
                  </div>
                  <div className="border-y border-slate-200 bg-slate-100 p-3"><CurrentVisual itemId={item.id} /></div>
                  <div className="space-y-2 p-4 text-[11px] leading-5 text-slate-500">
                    <div><span className="font-semibold text-slate-700">Затронутый scope: </span>{item.scope}</div>
                    <div><span className="font-semibold text-slate-700">Evidence: </span>{item.evidence}</div>
                    <code className="block [overflow-wrap:anywhere] text-[10px]">{item.source}</code>
                  </div>
                </section>

                <div className="min-w-0 space-y-3">
                  {item.options.map((option, optionIndex) => {
                    const checked = selectedOptionId === option.id;
                    return (
                      <label key={option.id} data-testid={`review-option-${option.id}`} className={`block cursor-pointer overflow-hidden rounded-xl border bg-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${checked ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200 hover:border-slate-400"}`}>
                        <div className="flex gap-3 p-4">
                          <input type="radio" name={`project-open-performance-${item.id}-option`} value={option.id} checked={checked} onChange={() => updateOption(item.id, option.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-black" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold">Вариант {optionIndex + 1}. {option.title}</span>
                              {option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-700">Рекомендую</span>}
                            </div>
                            <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                          </div>
                        </div>
                        <div className="border-y border-slate-200 bg-slate-100 p-3"><OptionVisual itemId={item.id} optionId={option.id} /></div>
                        <div className="p-4 text-[11px] leading-5 text-slate-500"><span className="font-semibold text-slate-700">Компромисс: </span>{option.tradeoff}</div>
                      </label>
                    );
                  })}

                  <label className="block rounded-xl border border-slate-200 bg-white p-3 text-xs font-semibold text-slate-800">
                    Комментарий владельца
                    <textarea value={selection.commentByItemId[item.id] ?? ""} onChange={(event) => updateComment(item.id, event.target.value)} rows={3} maxLength={2000} placeholder="Например: оставить доступным выбор задачи…" className={`mt-2 w-full max-w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-[16px] font-normal leading-6 text-black sm:text-[14px] ${focusClassName}`} />
                  </label>
                </div>
              </div>
            </article>
          );
        })}

        <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="project-open-performance-prompt-title">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-700">Ваш выбор · {selectedCount} из {projectOpenPerformanceReviewItems.length}</div>
              <h2 id="project-open-performance-prompt-title" className="mt-2 text-xl font-semibold tracking-tight text-black">Готовый prompt для нового чата</h2>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-700">Prompt включает только отмеченные решения, выбранные варианты и комментарии. Его отправка в новом чате этого worktree разрешает реализацию T1–T6.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={resetSelection} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-100 ${focusClassName} ${pressClassName}`}><RotateCcw className="h-4 w-4" aria-hidden="true" />Очистить</button>
              <button type="button" onClick={copyPrompt} className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] ${focusClassName} ${pressClassName}`}><Clipboard className="h-4 w-4" aria-hidden="true" />Скопировать prompt</button>
            </div>
          </div>
          <label htmlFor="project-open-performance-implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea id="project-open-performance-implementation-prompt" data-testid="project-open-performance-implementation-prompt" ref={promptRef} readOnly value={prompt} rows={Math.min(38, Math.max(12, prompt.split("\n").length))} className={`mt-2 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black shadow-inner ${focusClassName}`} />
          <div role="status" aria-live="polite" data-testid="review-status" className="mt-3 min-h-5 text-xs text-slate-700">{statusMessage || (hydrated ? "Выбор и комментарии сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}</div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 px-1 pb-4 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5"><Layers3 className="h-3.5 w-3.5" aria-hidden="true" />Source: {PROJECT_OPEN_PERFORMANCE_PLAN} + current page/runtime evidence</span>
          <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />Production data untouched</span>
        </footer>
      </main>
    </div>
  );
}
