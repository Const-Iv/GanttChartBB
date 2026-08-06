"use client";

import Image from "next/image";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clipboard,
  MoreHorizontal,
  PencilLine,
  RotateCcw,
  Rows3,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildTeamTableDensityReviewPrompt,
  createDefaultTeamTableDensityReviewSelection,
  normalizeTeamTableDensityReviewSelection,
  TEAM_TABLE_DENSITY_PLAN_PATH,
  TEAM_TABLE_DENSITY_REVIEW_STORAGE_KEY,
  teamTableDensityReviewItems,
  type TeamTableDensityReviewItem,
  type TeamTableDensityReviewSelection,
} from "@/lib/design-review/teamTableDensityReview";

const focusClassName =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const pressClassName =
  "transition-transform active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100";

const previewRows = [
  {
    color: "bg-[#ffd200]",
    name: "Екатерина Кругляк",
    role: "Эксперт",
    load: "15:00",
    rate: "$25.0",
    total: "54:50 · $1,370.9",
    interval: "54:50 · $1,370.9",
    paid: "$1,150.0",
    balance: "$220.9",
    balanceLabel: "Долг",
    balanceClass: "text-red-600",
  },
  {
    color: "bg-red-600",
    name: "Полина Ефремова",
    role: "Методист",
    load: "35:00",
    rate: "$12.0",
    total: "297:51 · $3,574.2",
    interval: "295:27 · $3,545.4",
    paid: "$2,911.0",
    balance: "$634.4",
    balanceLabel: "Долг",
    balanceClass: "text-red-600",
  },
  {
    color: "bg-slate-400",
    name: "Гудзовский Игорь",
    role: "Без роли",
    load: "40:00",
    rate: "$15.0",
    total: "0:00 · $0.0",
    interval: "0:00 · $0.0",
    paid: "$58.0",
    balance: "-$58.0",
    balanceLabel: "Переплата",
    balanceClass: "text-emerald-700",
  },
];

function MetricPair({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[8px] uppercase tracking-wide text-slate-400">{label}</div>
      <div className="truncate font-semibold tabular-nums text-slate-900">{value}</div>
    </div>
  );
}

function CurrentTablePreview() {
  return (
    <div className="bg-[#f5f6f8] p-2 text-[9px] text-slate-700 sm:p-3" aria-hidden="true">
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="grid grid-cols-[1.1fr_.7fr_1.45fr_1.45fr_1fr] gap-2 border-b border-slate-200 bg-slate-100 px-2 py-2 font-semibold text-slate-500">
          <span>Сотрудник</span><span>Роль</span><span>Загрузка</span><span>Ставка</span><span>Интервал</span>
        </div>
        {previewRows.slice(0, 2).map((row) => (
          <div key={row.name} className="grid min-h-24 grid-cols-[1.1fr_.7fr_1.45fr_1.45fr_1fr] items-center gap-2 border-b border-slate-100 px-2 py-2 last:border-b-0">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className={`h-3 w-3 shrink-0 rounded ${row.color}`} />
                <span className="truncate font-semibold text-slate-950">{row.name}</span>
              </div>
              <div className="mt-2 flex gap-1">
                <span className="rounded border border-slate-200 px-1.5 py-1">TD ник</span>
                <span className="rounded border border-slate-200 px-1.5 py-1">Telegram</span>
              </div>
            </div>
            <span className="rounded border border-slate-300 bg-white px-1.5 py-1">{row.role}</span>
            <div>
              <div className="text-[8px] text-slate-400">Текущая: {row.load} ч/нед</div>
              <div className="mt-1 flex gap-1">
                <span className="flex-1 rounded border border-slate-300 px-1 py-1 text-slate-400">Новая</span>
                <span className="rounded border border-slate-300 px-1 py-1">05.08.26</span>
              </div>
              <span className="mt-1 inline-block rounded border border-[#d4af00] px-1.5 py-1">Обновить</span>
            </div>
            <div>
              <div className="text-[8px] text-slate-400">Текущая: {row.rate}/ч</div>
              <div className="mt-1 flex gap-1">
                <span className="flex-1 rounded border border-slate-300 px-1 py-1 text-slate-400">Новая</span>
                <span className="rounded border border-slate-300 px-1 py-1">05.08.26</span>
              </div>
              <span className="mt-1 inline-block rounded border border-[#d4af00] px-1.5 py-1">Обновить</span>
            </div>
            <div className="space-y-1">
              <MetricPair label="Часы · сумма" value={row.interval} />
              <MetricPair label="Выплачено" value={row.paid} />
            </div>
          </div>
        ))}
        <div className="border-t border-red-200 bg-red-50 px-3 py-2 text-red-700">
          Факт runtime: 140px на строку · 21 control · 2017px ширины.
        </div>
      </div>
    </div>
  );
}

function SummaryRow({ row, showEdit = true }: { row: (typeof previewRows)[number]; showEdit?: boolean }) {
  return (
    <div className="grid min-h-12 grid-cols-[1.45fr_.8fr_1.15fr_1.15fr_1.1fr_auto] items-center gap-2 border-b border-slate-100 px-2 py-1.5 last:border-b-0">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className={`h-3 w-3 shrink-0 rounded ${row.color}`} />
          <span className="truncate font-semibold text-slate-950">{row.name}</span>
        </div>
        <div className="mt-0.5 truncate text-[8px] text-slate-400">{row.role} · TD / Telegram</div>
      </div>
      <div className="min-w-0">
        <div className="font-semibold tabular-nums text-slate-950">{row.load} ч</div>
        <div className="text-[8px] tabular-nums text-slate-400">{row.rate}/ч</div>
      </div>
      <MetricPair label="Проект" value={row.total} />
      <MetricPair label="Интервал" value={row.interval} />
      <div className="min-w-0">
        <div className="truncate font-semibold tabular-nums text-slate-950">{row.paid}</div>
        <div className={`truncate text-[8px] font-semibold tabular-nums ${row.balanceClass}`}>
          {row.balanceLabel} {row.balance}
        </div>
      </div>
      {showEdit ? (
        <div className="flex items-center gap-1">
          <span className="flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 font-semibold text-slate-700">
            <PencilLine className="h-3 w-3" /> Изменить
          </span>
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white"><MoreHorizontal className="h-3.5 w-3.5" /></span>
        </div>
      ) : (
        <MoreHorizontal className="h-4 w-4 text-slate-400" />
      )}
    </div>
  );
}

function InlineEditorPanel({ floating = false }: { floating?: boolean }) {
  return (
    <div className={`${floating ? "mx-3 mb-3 rounded-lg border border-slate-300 bg-white shadow-lg" : "border-b border-slate-200 bg-[#fffdf2]"} grid gap-2 p-2 sm:grid-cols-3`}>
      {[
        ["Загрузка", "35:00 ч/нед"],
        ["Ставка", "$12.0/ч"],
        ["Новая выплата", "Сумма · 05.08.26"],
      ].map(([label, value]) => (
        <div key={label} className="rounded-md border border-slate-200 bg-white p-2">
          <div className="text-[8px] font-semibold text-slate-500">{label}</div>
          <div className="mt-1 flex items-center gap-1">
            <span className="min-w-0 flex-1 truncate rounded border border-slate-300 px-1.5 py-1 text-slate-700">{value}</span>
            <span className="rounded border border-[#d4af00] bg-[#fff7c2] px-1.5 py-1 font-semibold text-black">Сохранить</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function RecommendedPreview() {
  return (
    <div className="bg-[#f5f6f8] p-2 text-[9px] text-slate-700 sm:p-3" aria-hidden="true">
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="grid grid-cols-[1.45fr_.8fr_1.15fr_1.15fr_1.1fr_auto] gap-2 border-b border-slate-300 bg-slate-100 px-2 py-2 font-semibold text-slate-500">
          <span>Сотрудник</span><span>Ресурс</span><span>Проект</span><span>Интервал</span><span>Выплаты · баланс</span><span>Правка</span>
        </div>
        <SummaryRow row={previewRows[0]} />
        <SummaryRow row={previewRows[1]} />
        <InlineEditorPanel />
        <SummaryRow row={previewRows[2]} />
        <div className="border-t border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800">
          Цель: обычная строка 44–52px; редакторы занимают место только у раскрытого сотрудника.
        </div>
      </div>
    </div>
  );
}

function PopoverPreview() {
  return (
    <div className="bg-[#f5f6f8] p-2 text-[9px] text-slate-700 sm:p-3" aria-hidden="true">
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="grid grid-cols-[1.45fr_.75fr_.75fr_1.1fr_1.1fr_1fr_auto] gap-2 border-b border-slate-300 bg-slate-100 px-2 py-2 font-semibold text-slate-500">
          <span>Сотрудник</span><span>Загрузка</span><span>Ставка</span><span>Проект</span><span>Интервал</span><span>Баланс</span><span />
        </div>
        {previewRows.map((row, index) => (
          <div key={row.name} className="relative">
            <div className="grid min-h-12 grid-cols-[1.45fr_.75fr_.75fr_1.1fr_1.1fr_1fr_auto] items-center gap-2 border-b border-slate-100 px-2 py-1.5">
              <div className="flex min-w-0 items-center gap-1.5"><span className={`h-3 w-3 shrink-0 rounded ${row.color}`} /><span className="truncate font-semibold text-slate-950">{row.name}</span></div>
              <span className="flex items-center gap-1 font-semibold tabular-nums">{row.load}<PencilLine className="h-2.5 w-2.5 text-slate-400" /></span>
              <span className="flex items-center gap-1 font-semibold tabular-nums">{row.rate}<PencilLine className="h-2.5 w-2.5 text-slate-400" /></span>
              <span className="truncate tabular-nums">{row.total}</span>
              <span className="truncate tabular-nums">{row.interval}</span>
              <span className={`truncate font-semibold tabular-nums ${row.balanceClass}`}>{row.balance}</span>
              <MoreHorizontal className="h-4 w-4 text-slate-400" />
            </div>
            {index === 1 && <InlineEditorPanel floating />}
          </div>
        ))}
        <div className="border-t border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
          Значения остаются отдельными колонками; редактор привязан к выбранному числу.
        </div>
      </div>
    </div>
  );
}

function ViewEditModePreview() {
  return (
    <div className="bg-[#f5f6f8] p-2 text-[9px] text-slate-700 sm:p-3" aria-hidden="true">
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-2 py-2">
          <span className="font-semibold text-slate-950">Команда</span>
          <div className="flex rounded-md border border-slate-300 bg-white p-0.5">
            <span className="rounded bg-[#ffd200] px-2 py-1 font-semibold text-black">Обзор</span>
            <span className="px-2 py-1 text-slate-500">Редактирование</span>
          </div>
        </div>
        {previewRows.map((row) => <SummaryRow key={row.name} row={row} showEdit={false} />)}
        <div className="border-t border-slate-200 bg-slate-50 p-2">
          <div className="mb-1 flex items-center gap-1 font-semibold text-slate-500"><ChevronDown className="h-3 w-3" /> В режиме «Редактирование»</div>
          <div className="grid grid-cols-3 gap-1 opacity-75">
            {['Загрузка + дата', 'Ставка + дата', 'Выплата + дата'].map((label) => <span key={label} className="rounded border border-slate-300 bg-white px-2 py-1.5 text-center">{label}</span>)}
          </div>
        </div>
        <div className="border-t border-blue-200 bg-blue-50 px-3 py-2 text-blue-800">
          Самый плотный обзор, но пользователь переключает состояние всей таблицы.
        </div>
      </div>
    </div>
  );
}

function Preview({ variantId }: { variantId: string }) {
  if (variantId === "current") return <CurrentTablePreview />;
  if (variantId === "summary-row-with-disclosure") return <RecommendedPreview />;
  if (variantId === "compact-inline-popovers") return <PopoverPreview />;
  if (variantId === "view-edit-mode") return <ViewEditModePreview />;
  return null;
}

function DecisionCard({
  item,
  selection,
  onEnabledChange,
  onOptionChange,
  onCommentChange,
}: {
  item: TeamTableDensityReviewItem;
  selection: TeamTableDensityReviewSelection;
  onEnabledChange: (enabled: boolean) => void;
  onOptionChange: (optionId: string) => void;
  onCommentChange: (comment: string) => void;
}) {
  const enabled = selection.enabledItemIds.includes(item.id);
  return (
    <article id={item.id} className="scroll-mt-24 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение 1 · Сейчас → 3 варианта</div>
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
          <Preview variantId="current" />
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
                  <input type="radio" name={`team-density-${item.id}`} value={option.id} checked={checked} onChange={() => onOptionChange(option.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-black" />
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
              placeholder="Например: какие показатели оставить в обзорной строке…"
              className={`mt-2 w-full max-w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-[14px] font-normal leading-6 text-black ${focusClassName}`}
            />
          </label>
        </div>
      </div>
    </article>
  );
}

export default function TeamTableDensityReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<TeamTableDensityReviewSelection>(() =>
    createDefaultTeamTableDensityReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(TEAM_TABLE_DENSITY_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeTeamTableDensityReviewSelection(JSON.parse(raw)));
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
        TEAM_TABLE_DENSITY_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildTeamTableDensityReviewPrompt(selection), [selection]);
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
    setSelection(createDefaultTeamTableDensityReviewSelection());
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

  const item = teamTableDensityReviewItems[0];

  return (
    <div className="bb-design-scope min-h-screen overflow-x-hidden bg-[#f5f6f8] text-slate-950">
      <a href="#team-density-review-main" className="sr-only fixed left-3 top-3 z-50 rounded-md bg-black px-3 py-2 text-sm font-semibold text-white focus:not-sr-only">Перейти к содержанию</a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <a href={`${basePath}/design-review/`} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 ${focusClassName} ${pressClassName}`} aria-label="Назад к design review"><ArrowLeft className="h-4 w-4" /></a>
            <Image src={`${basePath}/logo-bb.png`} alt="Business Booster" width={96} height={38} className="h-9 w-auto object-contain" priority />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">GanttBB · focused design review</div>
              <div className="truncate text-sm font-semibold text-slate-950">Компактная таблица команды</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5">1 решение</span>
            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5">3 варианта</span>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-emerald-800">Данные не меняются</span>
          </div>
        </div>
      </header>

      <main id="team-density-review-main" className="mx-auto max-w-[1280px] space-y-5 px-3 py-5 sm:px-6 sm:py-7">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,.75fr)] sm:p-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500"><Rows3 className="h-4 w-4" /> Предложение по плотности</div>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Меньше редакторов в обзоре, больше смысла в одной строке</h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">Сохраняем spreadsheet-таблицу и все текущие данные. Убираем постоянный расход места на редактирование: сначала читаем состояние сотрудника, затем раскрываем правки только там, где они нужны.</p>
              <p className="mt-3 text-xs leading-5 text-slate-500">План: <code className="[overflow-wrap:anywhere] text-slate-700">{TEAM_TABLE_DENSITY_PLAN_PATH}</code></p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-center">
              {[
                ["140px", "строка сейчас"],
                ["21", "control в строке"],
                ["2017px", "ширина таблицы"],
                ["≤52px", "целевой обзор"],
              ].map(([value, label]) => (
                <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-3">
                  <div className="text-lg font-bold tabular-nums text-slate-950">{value}</div>
                  <div className="mt-1 text-[9px] text-slate-500">{label}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="border-t border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-900 sm:px-6">
            <b>Рекомендация:</b> вариант 1 — сводная строка с раскрываемым редактированием. Он сокращает обычную строку примерно втрое и одновременно собирает связанные показатели в понятные группы.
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
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> Готовый prompt для нового чата</div>
              <h2 className="mt-2 text-lg font-semibold text-slate-950">Prompt для реализации</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">Отметьте решение, выберите один вариант и при необходимости добавьте комментарий. Только отправка полученного prompt является командой на реализацию.</p>
            </div>
            <button type="button" onClick={resetSelection} className={`flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName} ${pressClassName}`}><RotateCcw className="h-4 w-4" /> Сбросить выбор</button>
          </div>
          <div className="space-y-3 p-4 sm:p-5">
            <textarea ref={promptRef} readOnly value={prompt} aria-label="Prompt для реализации" className={`min-h-80 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black ${focusClassName}`} />
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-h-5 text-xs text-slate-600" role="status" aria-live="polite">{statusMessage || (selectedCount === 0 ? "Выбор ещё не добавлен в prompt." : "Prompt готов к копированию.")}</div>
              <button type="button" onClick={() => void copyPrompt()} disabled={selectedCount === 0} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#ffd200] px-4 py-2 text-sm font-semibold text-black hover:bg-[#f2c800] disabled:cursor-not-allowed disabled:opacity-45 ${focusClassName} ${pressClassName}`}><Clipboard className="h-4 w-4" /> Скопировать prompt</button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
