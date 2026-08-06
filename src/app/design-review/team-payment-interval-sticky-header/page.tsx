"use client";

import Image from "next/image";
import {
  ArrowLeft,
  CalendarRange,
  CheckCircle2,
  Clipboard,
  DollarSign,
  RotateCcw,
  TableProperties,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildTeamPaymentIntervalReviewPrompt,
  createDefaultTeamPaymentIntervalReviewSelection,
  normalizeTeamPaymentIntervalReviewSelection,
  TEAM_PAYMENT_INTERVAL_PLAN_PATH,
  TEAM_PAYMENT_INTERVAL_REVIEW_STORAGE_KEY,
  teamPaymentIntervalReviewItems,
  type TeamPaymentIntervalReviewItem,
  type TeamPaymentIntervalReviewSelection,
} from "@/lib/design-review/teamPaymentIntervalReview";

const focusClassName =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const pressClassName =
  "transition-transform active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100";

function DateChip({ label, value, active = false }: { label: string; value: string; active?: boolean }) {
  return (
    <div
      className={`rounded-md border px-2 py-1.5 ${
        active
          ? "border-emerald-300 bg-emerald-50 text-emerald-900"
          : "border-slate-300 bg-white text-slate-800"
      }`}
    >
      <div className="text-[9px] text-slate-500">{label}</div>
      <div className="mt-0.5 font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function IntervalPreview({ variantId }: { variantId: string }) {
  const proposed = variantId !== "current";
  return (
    <div className="flex min-h-64 items-center justify-center bg-[#f5f6f8] p-3 sm:p-5" aria-hidden="true">
      <div className="w-full max-w-[520px] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-3 py-2 text-[10px] font-semibold text-slate-500">
          Каталог → Команда · Интервал сверки
        </div>
        <div className="flex flex-wrap items-end gap-2 p-3 text-[10px]">
          <DateChip label="С" value="23.04.26" active={proposed} />
          <DateChip label="По" value={proposed ? "05.08.26" : "23.04.26"} active={proposed} />
          <div className={`rounded-md border px-2.5 py-2 font-semibold ${proposed ? "border-[#d4af00] bg-[#fff7c2] text-black" : "border-slate-300 bg-white text-slate-700"}`}>
            С начала проекта
          </div>
        </div>
        <div className="border-t border-slate-200 p-3">
          <div className="grid min-w-[330px] grid-cols-[1fr_110px] items-center gap-3 text-[10px]">
            <div>
              <div className="font-semibold text-slate-950">Гудзовский Игорь</div>
              <div className="mt-1 text-slate-500">Выплаты 17.07 и 31.07 · всего $58</div>
            </div>
            <div className={`text-right text-base font-bold tabular-nums ${proposed ? "text-emerald-700" : "text-slate-950"}`}>
              {proposed ? "$58.0" : "$0.0"}
              <div className="text-[9px] font-normal text-slate-500">Выплачено интервал</div>
            </div>
          </div>
        </div>
        <div className={`border-t px-3 py-2 text-[10px] leading-4 ${proposed ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>
          {proposed
            ? "Одно действие выставило обе включительные границы по проектной дате UTC+3."
            : "Сейчас кнопка меняет только начало; конец остаётся старым и выплаты не попадают в диапазон."}
        </div>
      </div>
    </div>
  );
}

function ModalMetric({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0 rounded-md border border-slate-200 bg-white px-2 py-2 text-center">
      <div className="truncate text-sm font-bold tabular-nums text-slate-950">{value}</div>
      <div className="mt-0.5 text-[9px] text-slate-600">{label}</div>
      {note && <div className="mt-0.5 text-[8px] text-slate-400">{note}</div>}
    </div>
  );
}

function PaymentModalPreview({ variantId }: { variantId: string }) {
  const current = variantId === "current";
  const withCount = variantId === "payment-total-with-count";
  return (
    <div className="flex min-h-64 items-center justify-center bg-[#eef0f3] p-3 sm:p-5" aria-hidden="true">
      <div className="w-full max-w-[390px] rounded-lg border border-slate-300 bg-white p-4 shadow-lg">
        <div className="text-sm font-bold text-slate-950">Удаление сотрудника</div>
        <div className="mt-1 text-[10px] text-slate-500">Гудзовский Игорь</div>
        <div className="mt-3 rounded-md border border-red-200 bg-red-50 p-2 text-[9px] leading-4 text-red-700">
          <b>Удаление запрещено</b><br />Связанные задачи, факт и выплаты должны быть сохранены.
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <ModalMetric label="Задачи" value="0" />
          <ModalMetric label="Факт" value="0:00 ч" />
          <ModalMetric
            label={current ? "Выплаты" : "Сумма выплат"}
            value={current ? "2" : "$58"}
            note={!current && withCount ? "2 операции" : undefined}
          />
        </div>
        <div className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 p-2 text-[9px] leading-4 text-emerald-800">
          На основной карточке сохранятся все выплаты на {current ? "$58" : "показанную сумму"}.
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2 text-[9px] font-semibold">
          <span className="rounded-md border border-slate-300 px-3 py-2">Отмена</span>
          <span className="rounded-md bg-slate-950 px-3 py-2 text-white">Деактивировать</span>
          <span className="rounded-md bg-[#ffd200] px-3 py-2 text-black">Объединить</span>
        </div>
      </div>
    </div>
  );
}

const tableColumns = ["Цвет", "Имя", "Роль", "Часы", "Начислено", "Выплачено", "Разница"];

function StickyHeaderPreview({ variantId }: { variantId: string }) {
  const current = variantId === "current";
  const bounded = variantId === "bounded-table-scroll";
  return (
    <div className="min-h-64 bg-[#f5f6f8] p-3 text-[9px] text-slate-700 sm:p-5" aria-hidden="true">
      <div className="mx-auto max-w-[580px] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
          <span className="font-bold text-slate-950">Команда · нижние строки</span>
          <span>17 столбцов</span>
        </div>
        <div className={bounded ? "max-h-48 overflow-auto" : "overflow-x-auto"}>
          <div className="min-w-[520px]">
            {current ? (
              <div className="border-b border-dashed border-red-200 bg-red-50 px-3 py-2 text-center font-semibold text-red-700">
                Заголовки остались выше viewport
              </div>
            ) : (
              <div className="sticky top-0 z-10 grid grid-cols-7 gap-2 border-b border-slate-300 bg-slate-100 px-3 py-2 font-semibold text-slate-700 shadow-[0_1px_0_rgb(0_0_0_/_0.05)]">
                {tableColumns.map((column) => <span key={column}>{column}</span>)}
              </div>
            )}
            {Array.from({ length: bounded ? 8 : 5 }, (_, index) => (
              <div key={index} className="grid grid-cols-7 gap-2 border-b border-slate-100 px-3 py-3 last:border-b-0">
                <span className="h-3 w-3 rounded bg-[#ffd200]" />
                <span>{index === 3 ? "Гудзовский" : `Сотрудник ${index + 8}`}</span>
                <span>Без роли</span>
                <span>{index === 3 ? "0:00" : "12:30"}</span>
                <span>{index === 3 ? "$0" : "$112"}</span>
                <span>{index === 3 ? "$58" : "$40"}</span>
                <span>{index === 3 ? "-$58" : "$72"}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="border-t border-slate-200 px-3 py-2 text-slate-500">
          {current
            ? "Смысл чисел приходится вспоминать, возвращаясь вверх."
            : bounded
              ? "Строки прокручиваются внутри отдельного окна под фиксированной шапкой."
              : "Шапка остаётся в текущем page scroll и движется вместе с горизонтальными колонками."}
        </div>
      </div>
    </div>
  );
}

function Preview({ itemId, variantId }: { itemId: string; variantId: string }) {
  if (itemId === "project-start-through-today") return <IntervalPreview variantId={variantId} />;
  if (itemId === "deletion-payment-total") return <PaymentModalPreview variantId={variantId} />;
  if (itemId === "team-table-sticky-header") return <StickyHeaderPreview variantId={variantId} />;
  return null;
}

function DecisionCard({
  item,
  index,
  selection,
  onEnabledChange,
  onOptionChange,
  onCommentChange,
}: {
  item: TeamPaymentIntervalReviewItem;
  index: number;
  selection: TeamPaymentIntervalReviewSelection;
  onEnabledChange: (enabled: boolean) => void;
  onOptionChange: (optionId: string) => void;
  onCommentChange: (comment: string) => void;
}) {
  const enabled = selection.enabledItemIds.includes(item.id);
  return (
    <article id={item.id} className="scroll-mt-24 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение {index + 1} · Сейчас → {item.options.length === 1 ? "вариант 1" : `${item.options.length} варианта`}</div>
          <h2 className="mt-2 text-lg font-semibold tracking-tight text-slate-950">{item.title}</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">{item.why}</p>
        </div>
        <label className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${enabled ? "border-[#d4af00] bg-[#fff7c2]" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
          <input type="checkbox" checked={enabled} onChange={(event) => onEnabledChange(event.target.checked)} className="h-5 w-5 accent-[#ffd200]" />
          Взять в работу
        </label>
      </div>

      <div className="grid min-w-0 gap-4 p-4 lg:grid-cols-2 sm:p-5">
        <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
          <div className="border-b border-slate-200 px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Сейчас</div>
            <p className="mt-1 text-sm leading-5 text-slate-700">{item.current}</p>
          </div>
          <Preview itemId={item.id} variantId="current" />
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
                  <input type="radio" name={`team-payment-${item.id}`} value={option.id} checked={checked} onChange={() => onOptionChange(option.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-black" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-950">Вариант {optionIndex + 1}. {option.title}</span>
                      {option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-700">Рекомендую</span>}
                    </div>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                  </div>
                </div>
                <Preview itemId={item.id} variantId={option.id} />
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
              placeholder="Уточнение к выбранному варианту…"
              className={`mt-2 w-full max-w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-[14px] font-normal leading-6 text-black ${focusClassName}`}
            />
          </label>
        </div>
      </div>
    </article>
  );
}

export default function TeamPaymentIntervalStickyHeaderReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<TeamPaymentIntervalReviewSelection>(() =>
    createDefaultTeamPaymentIntervalReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(TEAM_PAYMENT_INTERVAL_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeTeamPaymentIntervalReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показаны рекомендуемые варианты.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        TEAM_PAYMENT_INTERVAL_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildTeamPaymentIntervalReviewPrompt(selection), [selection]);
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
    setSelection(createDefaultTeamPaymentIntervalReviewSelection());
    setStatusMessage("Выбор и комментарии очищены. Рекомендуемые варианты оставлены по умолчанию.");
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
    <div className="bb-design-scope min-h-screen overflow-x-hidden bg-[#f5f6f8] text-slate-950">
      <a href="#team-payment-review-main" className="sr-only fixed left-3 top-3 z-50 rounded-md bg-black px-3 py-2 text-sm font-semibold text-white focus:not-sr-only">Перейти к содержанию</a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Image src={`${basePath}/logo-bb.png`} alt="Business Booster Logo" width={88} height={40} priority className="h-auto w-[76px] shrink-0 object-contain sm:w-[88px]" />
            <div className="min-w-0 border-l border-slate-200 pl-3">
              <div className="truncate text-sm font-semibold">Срез выплат и таблица команды</div>
              <div className="text-[11px] text-slate-500">Design review · MBA RUS · 05.08.2026</div>
            </div>
          </div>
          <a href={`${basePath}/`} className={`inline-flex min-h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName} ${pressClassName}`}><ArrowLeft className="h-4 w-4" />GanttBB</a>
        </div>
      </header>

      <main id="team-payment-review-main" className="mx-auto max-w-[1280px] space-y-5 px-3 py-5 sm:px-6 sm:py-8">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:p-7">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-800"><CheckCircle2 className="h-3.5 w-3.5" />Рабочий UI и данные не меняются</div>
              <h1 className="mt-4 max-w-3xl text-2xl font-semibold tracking-tight sm:text-3xl">Проверьте три решения для среза выплат</h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base sm:leading-7">Слева показано реальное текущее поведение, справа — 1–2 конкретных варианта. Отметьте «Взять в работу», выберите ровно один вариант, добавьте комментарий и скопируйте готовый prompt в новый чат этого же worktree.</p>
            </div>
            <aside className="rounded-xl border border-slate-200 bg-[#f8f9fb] p-4">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Связь с charter</div>
              <div className="mt-2 text-sm font-semibold">Сохраняем единый понятный контур ресурсов и финансовых фактов без ручной сверки экранов.</div>
              <div className="mt-3 text-xs leading-5 text-slate-600"><span className="font-semibold">План:</span> <code className="[overflow-wrap:anywhere]">{TEAM_PAYMENT_INTERVAL_PLAN_PATH}</code></div>
              <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">Этот экран сохраняет только ваш выбор в localStorage и не меняет проект, выплаты или SQLite.</div>
            </aside>
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-3" aria-label="Проверенные факты">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><CalendarRange className="h-5 w-5 text-slate-600" /><div className="mt-3 text-sm font-semibold">23.04.26 → сегодня</div><div className="mt-1 text-xs text-slate-500">Обе даты включительно · UTC+3</div></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><DollarSign className="h-5 w-5 text-emerald-700" /><div className="mt-3 text-sm font-semibold">$47 + $11 = $58</div><div className="mt-1 text-xs text-slate-500">2 сохранённые выплаты</div></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><TableProperties className="h-5 w-5 text-slate-600" /><div className="mt-3 text-sm font-semibold">17 столбцов</div><div className="mt-1 text-xs text-slate-500">Шапка нужна на всех 12 строках</div></div>
        </section>

        {teamPaymentIntervalReviewItems.map((item, index) => (
          <DecisionCard
            key={item.id}
            item={item}
            index={index}
            selection={selection}
            onEnabledChange={(enabled) => updateEnabled(item.id, enabled)}
            onOptionChange={(optionId) => updateOption(item.id, optionId)}
            onCommentChange={(comment) => updateComment(item.id, comment)}
          />
        ))}

        <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="team-payment-prompt-title">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-700">Ваш выбор</div>
              <h2 id="team-payment-prompt-title" className="mt-2 text-xl font-semibold tracking-tight text-black">Готовый prompt для нового чата</h2>
              <p className="mt-1 text-sm leading-6 text-slate-700">Выбрано: {selectedCount} из {teamPaymentIntervalReviewItems.length}. Prompt включает только отмеченные решения, выбранные варианты и комментарии.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={resetSelection} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-100 ${focusClassName} ${pressClassName}`}><RotateCcw className="h-4 w-4" />Очистить</button>
              <button type="button" onClick={copyPrompt} className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] ${focusClassName} ${pressClassName}`}><Clipboard className="h-4 w-4" />Скопировать prompt</button>
            </div>
          </div>
          <label htmlFor="team-payment-implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea
            id="team-payment-implementation-prompt"
            data-testid="team-payment-implementation-prompt"
            ref={promptRef}
            readOnly
            value={prompt}
            rows={Math.min(34, Math.max(12, prompt.split("\n").length))}
            className={`mt-2 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black shadow-inner ${focusClassName}`}
          />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">{statusMessage || (hydrated ? "Выбор и комментарии сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}</div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 px-1 pb-4 text-[11px] text-slate-500">
          <span>Source: current MBA RUS UI + local API read-back</span>
          <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" />Production data untouched</span>
        </footer>
      </main>
    </div>
  );
}
