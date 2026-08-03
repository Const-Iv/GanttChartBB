"use client";

import Image from "next/image";
import { ArrowLeft, Check, Clipboard, RotateCcw, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildInterfaceReviewBrief,
  createDefaultInterfaceReviewSelection,
  interfaceReviewItems,
  INTERFACE_REVIEW_STORAGE_KEY,
  normalizeInterfaceReviewSelection,
  type InterfaceReviewItem,
  type InterfaceReviewSelection,
} from "@/lib/design-review/interfaceReview";

const stageMeta = {
  details: {
    index: "01",
    title: "Мелкие детали",
    description: "Радиусы, focus, размеры полей — минимальный риск и быстрый визуальный эффект.",
  },
  clarity: {
    index: "02",
    title: "Ясность интерфейса",
    description: "Терминология, пустые состояния и привычное browser behavior.",
  },
  behavior: {
    index: "03",
    title: "Поведение и адаптивность",
    description: "Исправления, которые предотвращают потерю контекста и блокировки сценария.",
  },
} as const;

const domainCoverage = [
  ["Accessibility", "Modal, focus, navigation", "3 findings"],
  ["Layout", "390 px + desktop", "1 finding"],
  ["Writing", "Actions + empty states", "2 findings"],
  ["Typography", "Inputs + density", "1 finding"],
  ["Colors", "Rendered focus pair", "Secondary evidence"],
  ["UI", "Radius + elevation", "1 finding"],
] as const;

const rejectedCandidates = [
  ["Перевести всю палитру в OKLCH", "Текущие semantic tokens уже едины; isolated migration создаст второй color system без продуктовой пользы."],
  ["Убрать линии и заменить таблицы карточками", "Spreadsheet-like сетка — зафиксированный инвариант GanttBB, а не визуальный долг."],
  ["Сделать все controls высотой 44 px", "Для compact desktop tool это разрушит плотность; 44 px остаётся touch-целью, 24 px — проверяемым hard floor."],
  ["Добавить scale-анимацию каждой кнопке", "Tabs, table rows и фильтры — high-frequency controls; глобальная motion-полировка будет повторяющимся шумом."],
] as const;

const severityClassName = {
  HIGH: "border-red-200 bg-red-50 text-red-700",
  MEDIUM: "border-amber-200 bg-amber-50 text-amber-800",
  LOW: "border-slate-200 bg-slate-50 text-slate-600",
} as const;

const focusClassName =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function PreviewCanvas({ itemId, variantId }: { itemId: string; variantId: string }) {
  const isCurrent = variantId === "current";

  if (itemId === "surface-language") {
    const isSoft = variantId === "soft-surfaces";
    return (
      <div className="flex min-h-36 items-center justify-center bg-[#f8f9fb] p-5" aria-hidden="true">
        <div
          className={`w-full max-w-[260px] bg-white p-3 ${
            isCurrent
              ? "rounded-md border border-slate-200 shadow-sm"
              : isSoft
                ? "rounded-2xl shadow-[0_0_0_1px_rgb(0_0_0_/_0.06),0_8px_24px_rgb(0_0_0_/_0.10)]"
                : "rounded-lg shadow-[0_0_0_1px_rgb(0_0_0_/_0.06),0_2px_6px_rgb(0_0_0_/_0.07)]"
          }`}
        >
          <div className="mb-3 flex items-center justify-between text-xs font-semibold">
            <span>Панель</span>
            <span className="text-[10px] font-normal text-slate-500">рабочая</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-2 flex-1 rounded-full bg-slate-100" />
            <span
              className={`bg-[#ffd200] px-3 py-1.5 text-[11px] font-semibold ${
                isSoft ? "rounded-lg" : "rounded-md"
              }`}
            >
              Действие
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (itemId === "focus-ring") {
    const ringClass = isCurrent
      ? "border-[#ffd200] shadow-[0_0_0_1px_rgb(255_210_0_/_0.42)]"
      : variantId === "dual-ring"
        ? "border-slate-300 shadow-[0_0_0_2px_white,0_0_0_4px_black]"
        : variantId === "brand-ink-ring"
          ? "border-[#ffd200] shadow-[0_0_0_2px_#ffd200,0_0_0_4px_black]"
          : "border-[#ffd200] outline outline-2 outline-offset-2 outline-black";
    return (
      <div className="flex min-h-36 items-center justify-center bg-white p-6" aria-hidden="true">
        <div className="w-full max-w-[270px]">
          <div className="mb-2 text-[11px] font-semibold text-slate-600">Название проекта</div>
          <div className={`rounded-md border bg-white px-3 py-2 text-sm text-slate-900 ${ringClass}`}>
            Разработка нового ББ
          </div>
          <div className="mt-3 text-[10px] text-slate-500">
            {isCurrent ? "1 px · yellow / white" : "2 px perimeter · focus-visible"}
          </div>
        </div>
      </div>
    );
  }

  if (itemId === "mobile-input-type") {
    const fontClass = isCurrent
      ? "text-xs"
      : variantId === "responsive-comfort"
        ? "text-base sm:text-sm"
        : "text-base sm:text-xs";
    return (
      <div className="flex min-h-36 items-center justify-center bg-[#f8f9fb] p-5" aria-hidden="true">
        <div className="w-full max-w-[250px] rounded-xl bg-white p-4 shadow-sm">
          <div className="mb-1.5 text-[11px] font-semibold text-slate-600">Фильтр по названию</div>
          <div className={`rounded-md border border-slate-200 px-3 py-2.5 text-slate-800 ${fontClass}`}>
            Название или ID
          </div>
          <div className="mt-2 text-[10px] font-medium text-slate-500">
            mobile: {isCurrent ? "12 px" : "16 px"} · desktop: {variantId === "responsive-comfort" ? "14 px" : "12 px"}
          </div>
        </div>
      </div>
    );
  }

  if (itemId === "interface-language") {
    const labels = isCurrent
      ? ["Budget", "Save", "Load", "Scenarios"]
      : variantId === "transition-labels"
        ? ["Бюджет", "Сохранить (Save)", "Загрузить (Load)", "Сценарии"]
        : ["Бюджет", "Сохранить", "Загрузить", "Сценарии"];
    return (
      <div className="flex min-h-36 items-center justify-center bg-white p-5" aria-hidden="true">
        <div className="flex max-w-full flex-wrap justify-center gap-1 rounded-md border border-slate-200 p-1">
          {labels.map((label, index) => (
            <span
              key={label}
              className={`rounded px-2.5 py-2 text-[11px] font-medium ${index === 0 ? "bg-[#ffd200]" : "text-slate-600"}`}
            >
              {label}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (itemId === "empty-states") {
    return (
      <div className="flex min-h-36 items-center justify-center bg-white p-5 text-center" aria-hidden="true">
        {isCurrent ? (
          <div className="text-xs text-black/40">Пока нет данных для сверки выплат</div>
        ) : variantId === "compact-empty-link" ? (
          <div className="text-xs text-slate-600">
            Нет начислений. <span className="font-semibold text-slate-950 underline underline-offset-4">Импортировать Time Doctor</span>
          </div>
        ) : (
          <div className="max-w-[260px]">
            <div className="text-sm font-semibold text-slate-950">Нет данных о начислениях</div>
            <div className="mt-1 text-xs leading-5 text-slate-600">Импортируйте фактические часы, чтобы увидеть сверку выплат.</div>
            <div className="mt-3 inline-flex rounded-md bg-[#ffd200] px-3 py-2 text-xs font-semibold">Импортировать Time Doctor</div>
          </div>
        )}
      </div>
    );
  }

  if (itemId === "navigation-semantics") {
    const isLinkedName = variantId === "linked-project-name";
    return (
      <div className="flex min-h-36 items-center justify-center bg-[#f8f9fb] p-5" aria-hidden="true">
        <div className="w-full max-w-[290px] rounded-md border border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className={isLinkedName ? "text-sm font-semibold underline decoration-slate-300 underline-offset-4" : "text-sm font-semibold"}>
                Разработка нового ББ
              </div>
              <div className="mt-1 text-[10px] text-slate-500">project-…-doqac</div>
            </div>
            {!isLinkedName && <div className="rounded bg-[#ffd200] px-2.5 py-2 text-[11px] font-semibold">Открыть</div>}
          </div>
          <div className="mt-3 flex items-center gap-2 text-[10px] text-slate-500">
            <span className="rounded border border-slate-200 px-1.5 py-0.5">{isCurrent ? "button" : "link"}</span>
            {!isCurrent && <span>⌘/Ctrl-click · copy address</span>}
          </div>
        </div>
      </div>
    );
  }

  if (itemId === "budget-mobile-toolbar") {
    return (
      <div className="flex min-h-44 items-center justify-center bg-[#f8f9fb] p-4" aria-hidden="true">
        <div className="w-full max-w-[310px] overflow-hidden rounded-xl border border-slate-200 bg-white p-3">
          {isCurrent ? (
            <div className="flex items-center justify-between gap-4">
              <div className="shrink-0 text-sm font-semibold">Budget · 30.07.26</div>
              <div className="flex items-center gap-2 whitespace-nowrap text-[10px]">
                <span className="rounded border px-2 py-2">Импорт</span>
                <span className="rounded border border-[#ffd200] px-2 py-2">Connect</span>
                <span className="w-20 whitespace-normal text-black/50">Начислено считается по фактическим часам…</span>
              </div>
            </div>
          ) : variantId === "help-disclosure" ? (
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Бюджет · 30.07.26</span>
                <span className="rounded border px-2 py-2 text-[10px]">Как считается?</span>
              </div>
              <div className="mt-3 flex gap-2 text-[10px]">
                <span className="rounded border px-2 py-2">Импорт выплат</span>
                <span className="rounded border border-[#ffd200] px-2 py-2">Подключить TD</span>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between gap-2 text-sm font-semibold"><span>Бюджет</span><span>30.07.26</span></div>
              <div className="mt-3 flex flex-wrap gap-2 text-[10px]">
                <span className="rounded border px-2 py-2">Импорт выплат</span>
                <span className="rounded border border-[#ffd200] px-2 py-2">Подключить Time Doctor</span>
              </div>
              <div className="mt-3 text-[11px] leading-4 text-slate-600">Начислено считается по фактическим часам и ставкам на дату.</div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (itemId === "dialog-behavior") {
    return (
      <div className="relative min-h-44 overflow-hidden bg-slate-100 p-4" aria-hidden="true">
        <div className="flex items-center justify-between text-[10px] text-slate-500">
          <span>Проекты</span>
          <span className={`rounded px-2 py-1 ${isCurrent ? "outline outline-2 outline-black" : ""}`}>Удалить</span>
        </div>
        <div className="absolute inset-0 bg-black/30" />
        <div className="absolute inset-x-6 top-8 rounded-xl bg-white p-4 shadow-xl">
          <div className="text-sm font-semibold">Новый проект</div>
          <div className="mt-3 rounded-md border border-slate-200 px-3 py-2 text-xs text-slate-500">Название проекта</div>
          <div className="mt-3 flex items-center justify-between gap-2 text-[10px]">
            <span className={`rounded px-2 py-1 ${isCurrent ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>
              {isCurrent ? "focus может уйти на фон" : "focus остаётся внутри"}
            </span>
            <span className="rounded bg-[#ffd200] px-2.5 py-1.5 font-semibold">Создать</span>
          </div>
          {!isCurrent && <div className="mt-2 text-[10px] text-slate-500">Esc закрывает · trigger получает focus обратно</div>}
        </div>
      </div>
    );
  }

  return null;
}

function ReviewItemCard({
  item,
  selection,
  onEnabledChange,
  onOptionChange,
}: {
  item: InterfaceReviewItem;
  selection: InterfaceReviewSelection;
  onEnabledChange: (enabled: boolean) => void;
  onOptionChange: (optionId: string) => void;
}) {
  const enabled = selection.enabledItemIds.includes(item.id);

  return (
    <article className="scroll-mt-24 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" id={item.id}>
      <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide ${severityClassName[item.severity]}`}>
              {item.severity}
            </span>
            <span className="text-[11px] font-semibold text-slate-500">{item.domain}</span>
          </div>
          <h3 className="text-balance text-lg font-semibold tracking-tight text-slate-950">{item.title}</h3>
          <p className="mt-1 max-w-3xl text-pretty text-sm leading-6 text-slate-600">{item.why}</p>
        </div>
        <label
          className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${
            enabled ? "border-[#d4af00] bg-[#fff7c2] text-slate-950" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => onEnabledChange(event.target.checked)}
            className="h-5 w-5 accent-[#ffd200]"
          />
          Взять в работу
        </label>
      </div>

      <div className="overflow-x-auto p-4 sm:p-5">
        <div className="grid gap-3 xl:grid-flow-col xl:auto-cols-[minmax(270px,1fr)]">
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            <div className="border-b border-slate-200 px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">До изменения</div>
              <p className="mt-1 text-sm leading-5 text-slate-700">{item.current}</p>
            </div>
            <PreviewCanvas itemId={item.id} variantId="current" />
            <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500">
              <div className="font-semibold text-slate-700">Evidence</div>
              <div>{item.evidence}</div>
              <code className="mt-2 block [overflow-wrap:anywhere] text-[10px] text-slate-500">{item.source}</code>
            </div>
          </section>

          {item.options.map((option) => {
            const checked = selection.optionByItemId[item.id] === option.id;
            return (
              <label
                key={option.id}
                className={`relative cursor-pointer overflow-hidden rounded-xl border bg-white transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${
                  checked ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200 hover:border-slate-400"
                }`}
              >
                <div className="flex min-h-[116px] gap-3 border-b border-slate-200 px-4 py-3">
                  <input
                    type="radio"
                    name={`option-${item.id}`}
                    value={option.id}
                    checked={checked}
                    onChange={() => onOptionChange(option.id)}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-black"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-950">{option.title}</span>
                      {option.recommended && (
                        <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-700">
                          Рекомендую
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                  </div>
                </div>
                <PreviewCanvas itemId={item.id} variantId={option.id} />
                <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500">
                  <span className="font-semibold text-slate-700">Компромисс: </span>
                  {option.tradeoff}
                </div>
              </label>
            );
          })}
        </div>
      </div>
    </article>
  );
}

export default function DesignReviewPage() {
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const [selection, setSelection] = useState<InterfaceReviewSelection>(() => createDefaultInterfaceReviewSelection());
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(INTERFACE_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeInterfaceReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показаны рекомендуемые варианты.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(INTERFACE_REVIEW_STORAGE_KEY, JSON.stringify(selection));
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const brief = useMemo(() => buildInterfaceReviewBrief(selection), [selection]);
  const enabledCount = selection.enabledItemIds.length;

  const updateEnabled = (itemId: string, enabled: boolean) => {
    setSelection((current) => ({
      ...current,
      enabledItemIds: enabled
        ? [...new Set([...current.enabledItemIds, itemId])]
        : current.enabledItemIds.filter((id) => id !== itemId),
    }));
    setStatusMessage(enabled ? "Изменение добавлено в выбор." : "Изменение исключено из выбора.");
  };

  const updateOption = (itemId: string, optionId: string) => {
    setSelection((current) => ({
      ...current,
      optionByItemId: { ...current.optionByItemId, [itemId]: optionId },
    }));
    setStatusMessage("Вариант обновлён и сохранён в этом браузере.");
  };

  const copyBrief = async () => {
    promptRef.current?.focus();
    promptRef.current?.select();
    try {
      await navigator.clipboard.writeText(brief);
      setStatusMessage("Implementation prompt скопирован и оставлен выделенным.");
    } catch {
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  const resetSelection = () => {
    setSelection(createDefaultInterfaceReviewSelection());
    setStatusMessage("Выбор очищен. Рекомендации оставлены как варианты по умолчанию.");
  };

  return (
    <div className="bb-design-scope min-h-screen bg-[#f5f6f8] text-slate-950">
      <a
        href="#design-review-main"
        className="sr-only fixed left-4 top-4 z-[100] rounded-md bg-black px-3 py-2 text-sm font-semibold text-white focus:not-sr-only"
      >
        Перейти к содержанию
      </a>

      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src={`${basePath}/logo-bb.png`}
              alt="Business Booster Logo"
              width={88}
              height={40}
              priority
              className="h-auto w-[88px] shrink-0 object-contain"
            />
            <div className="min-w-0 border-l border-slate-200 pl-3">
              <div className="truncate text-sm font-semibold">Design review</div>
              <div className="text-[11px] text-slate-500">GanttBB · 31.07.2026</div>
            </div>
          </div>
          <nav aria-label="Разделы design review" className="flex flex-wrap items-center gap-2">
            <span
              aria-current="page"
              className="inline-flex min-h-10 items-center rounded-md bg-slate-950 px-3 text-xs font-semibold text-white"
            >
              Детали
            </span>
            <a
              href={`${basePath}/design-review/system/`}
              className={`inline-flex min-h-10 items-center rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName}`}
            >
              Система
            </a>
            <a
              href={`${basePath}/`}
              className={`inline-flex min-h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName}`}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              GanttBB
            </a>
          </nav>
        </div>
      </header>

      <main id="design-review-main" className="mx-auto max-w-[1500px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:p-7">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                8 выбранных улучшений реализованы
              </div>
              <h1 className="mt-4 max-w-4xl text-balance text-2xl font-semibold tracking-[-0.02em] text-slate-950 sm:text-3xl">
                Что улучшить в интерфейсе GanttBB — от мелких деталей к системным сценариям
              </h1>
              <p className="mt-3 max-w-3xl text-pretty text-sm leading-6 text-slate-600 sm:text-base sm:leading-7">
                Слева зафиксировано состояние до изменений, справа — рассмотренные варианты. Выбранные владельцем решения уже применены; новые изменения чекбоксов сохраняются только в этом браузере и по-прежнему требуют отдельного запроса на реализацию.
              </p>
              <div className="mt-5 flex flex-wrap gap-2 text-[11px] font-semibold text-slate-600">
                <span className="rounded-full border border-slate-200 px-2.5 py-1">Full review</span>
                <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-red-700">2 HIGH</span>
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-amber-800">5 MEDIUM</span>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1">1 LOW</span>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-800">Verdict: Applied</span>
              </div>
            </div>

            <aside className="rounded-xl border border-slate-200 bg-[#f8f9fb] p-4">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Scope</div>
              <p className="mt-2 text-sm font-semibold text-slate-950">Основной shell, список проектов, Budget и форма нового проекта</p>
              <p className="mt-2 text-xs leading-5 text-slate-600">
                Проверены desktop 1440×1000 и narrow 390×844, клавиатурный путь модалки, computed styles и console. Остальные 30+ экранов не заявлены как полностью просмотренные.
              </p>
              <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs leading-5 text-emerald-800">
                0 runtime errors · 2 существующих canonical-schedule warnings вне design scope
              </div>
            </aside>
          </div>
        </section>

        <section aria-labelledby="coverage-title" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="coverage-title" className="text-lg font-semibold tracking-tight">Покрытие шести навыков</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">Один root cause указан один раз; secondary effects не дублируются отдельными findings.</p>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-600">better-interface · full</span>
          </div>
          <div className="mt-4 grid gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-2 xl:grid-cols-3">
            {domainCoverage.map(([domain, evidence, result]) => (
              <div key={domain} className="bg-white p-3">
                <div className="text-xs font-semibold text-slate-950">{domain}</div>
                <div className="mt-1 text-[11px] text-slate-500">{evidence}</div>
                <div className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-600">{result}</div>
              </div>
            ))}
          </div>
        </section>

        {(["details", "clarity", "behavior"] as const).map((stage) => {
          const meta = stageMeta[stage];
          const items = interfaceReviewItems.filter((item) => item.stage === stage);
          return (
            <section key={stage} aria-labelledby={`stage-${stage}`} className="space-y-4">
              <div className="flex items-start gap-4 px-1">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-950 text-xs font-bold text-white">{meta.index}</div>
                <div>
                  <h2 id={`stage-${stage}`} className="text-xl font-semibold tracking-tight text-slate-950">{meta.title}</h2>
                  <p className="mt-1 text-sm leading-6 text-slate-600">{meta.description}</p>
                </div>
              </div>
              {items.map((item) => (
                <ReviewItemCard
                  key={item.id}
                  item={item}
                  selection={selection}
                  onEnabledChange={(enabled) => updateEnabled(item.id, enabled)}
                  onOptionChange={(optionId) => updateOption(item.id, optionId)}
                />
              ))}
            </section>
          );
        })}

        <section aria-labelledby="rejected-title" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 id="rejected-title" className="text-lg font-semibold tracking-tight">Рассмотрено и сознательно отклонено</h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">Это не забытые идеи, а решения, которые конфликтуют с локальным design code или добавляют сложность без пользы.</p>
          <div className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200">
            {rejectedCandidates.map(([candidate, reason]) => (
              <div key={candidate} className="grid gap-1 px-4 py-3 sm:grid-cols-[260px_1fr] sm:gap-4">
                <div className="text-xs font-semibold text-slate-900">{candidate}</div>
                <div className="text-xs leading-5 text-slate-600">{reason}</div>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="brief-title" className="rounded-xl border border-slate-300 bg-white p-5 text-slate-950 shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-700">Ваш выбор</div>
              <h2 id="brief-title" className="mt-2 text-xl font-semibold tracking-tight text-black">Готовый prompt для нового чата</h2>
              <p className="mt-1 text-sm leading-6 text-slate-700">
                Выбрано: {enabledCount} из {interfaceReviewItems.length}. Скопируйте prompt в новый чат этого же worktree и отправьте его, когда будете готовы запустить реализацию.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={resetSelection}
                className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-100 ${focusClassName} focus-visible:outline-black`}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Очистить
              </button>
              <button
                type="button"
                onClick={copyBrief}
                className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] disabled:cursor-not-allowed disabled:opacity-60 ${focusClassName} focus-visible:outline-black`}
              >
                <Clipboard className="h-4 w-4" aria-hidden="true" />
                Скопировать prompt
              </button>
            </div>
          </div>
          <label className="mt-5 block text-xs font-semibold text-slate-900" htmlFor="implementation-brief">
            Prompt для реализации
          </label>
          <textarea
            id="implementation-brief"
            ref={promptRef}
            readOnly
            value={brief}
            rows={Math.min(30, Math.max(12, brief.split("\n").length))}
            className="mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-sm leading-6 text-black shadow-inner focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
          />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">
            {statusMessage || (hydrated ? "Выбор сохраняется локально в этом браузере." : "Загружаю сохранённый выбор…")}
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 px-1 pb-4 text-[11px] text-slate-500">
          <span>Источник методики: jakubkrehel/skills · revision a673333</span>
          <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5" aria-hidden="true" /> Working UI untouched</span>
        </footer>
      </main>
    </div>
  );
}
