"use client";

import {
  ArrowLeft,
  CalendarRange,
  CheckCircle2,
  Clipboard,
  Clock3,
  DollarSign,
  RotateCcw,
  UsersRound,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  ADMIN_WORKLOAD_REVIEW_STORAGE_KEY,
  adminWorkloadReviewItems,
  buildAdminWorkloadReviewPrompt,
  createDefaultAdminWorkloadReviewSelection,
  normalizeAdminWorkloadReviewSelection,
  type AdminWorkloadReviewItem,
  type AdminWorkloadReviewSelection,
} from "@/lib/design-review/adminWorkloadReview";

const focusClassName =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const pressClassName =
  "transition-transform active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100";

function CurrentAdminTasksPreview() {
  const rows = [
    ["Daily · 01.09", "Константин", "01.09", "0:30", "0%"],
    ["Daily · 02.09", "Константин", "02.09", "0:30", "0%"],
    ["Weekly · 05.09", "Константин", "05.09", "1:00", "0%"],
  ];
  return (
    <div className="min-h-64 bg-[#f5f6f8] p-3 text-[10px] text-slate-700 sm:p-5" aria-hidden="true">
      <div className="mx-auto max-w-[700px] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
          <span className="font-bold text-slate-950">Gantt · группа «Админка»</span>
          <span className="rounded-full bg-slate-100 px-2 py-1 text-[9px] font-semibold">3 задачи за неделю</span>
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[620px]">
            <div className="grid grid-cols-[1.5fr_1fr_70px_70px_70px] gap-2 border-b border-slate-200 bg-slate-100 px-3 py-2 font-semibold text-slate-600">
              <span>Задача</span><span>Исполнитель</span><span>Дата</span><span>План</span><span>Прогресс</span>
            </div>
            {rows.map((row, index) => (
              <div key={row[0]} className="grid grid-cols-[1.5fr_1fr_70px_70px_70px] items-center gap-2 border-b border-slate-100 px-3 py-2.5 last:border-b-0">
                <span className="flex items-center gap-2 font-semibold text-slate-950"><span className="h-2.5 w-2.5 rounded-sm bg-[#ffd200]" />{row[0]}</span>
                <span>{row[1]}</span><span className="tabular-nums">{row[2]}</span><span className="tabular-nums">{row[3]}</span><span>{row[4]}</span>
                {index === 0 ? null : null}
              </div>
            ))}
          </div>
        </div>
        <div className="border-t border-red-200 bg-red-50 px-3 py-2 text-[10px] leading-4 text-red-700">
          Каждая встреча остаётся task lifecycle: создать → назначить → передвинуть → закрыть.
        </div>
      </div>
    </div>
  );
}

function CatalogAdminTabPreview() {
  const catalogTabs = ["Роли", "Команда", "Типы задач", "Типы эпиков", "Сервисы", "Админка"];
  const rows = [
    ["Константин", "Процент", "10%", "4:00", "36:00"],
    ["Екатерина", "Часы / нед", "3:00", "3:00", "37:00"],
    ["Алексей", "Подробно", "3 категории", "5:00", "35:00"],
  ];

  return (
    <div className="min-h-64 bg-[#f5f6f8] p-3 text-[10px] text-slate-700 sm:p-5" aria-hidden="true">
      <div className="mx-auto max-w-[780px] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-3 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-slate-950">Каталог</div>
              <div className="mt-1 text-[9px] text-slate-500">Настройки относятся только к текущему проекту</div>
            </div>
            <span className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-semibold text-amber-900">Действует с 18.08.2026 → до конца проекта</span>
          </div>
          <div className="mt-3 flex gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 font-semibold whitespace-nowrap">
            {catalogTabs.map((tab) => (
              <span key={tab} className={`rounded-md px-2.5 py-1.5 ${tab === "Админка" ? "bg-white text-slate-950 shadow-sm" : "text-slate-500"}`}>{tab}</span>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5">
          <div className="flex items-center gap-2 font-bold text-slate-950"><Clock3 className="h-3.5 w-3.5" />Админка сотрудников</div>
          <span className="rounded-md bg-[#ffd200] px-2.5 py-1.5 font-bold text-black">+ Настроить сотрудника</span>
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[700px]">
            <div className="grid grid-cols-[1.2fr_1fr_95px_90px_90px_32px] gap-2 border-b border-slate-200 bg-slate-100 px-3 py-2 font-semibold text-slate-600">
              <span>Сотрудник</span><span>Способ расчёта</span><span>Настройка</span><span>Админ / нед</span><span>На курсы</span><span />
            </div>
            {rows.map((row, index) => (
              <div key={row[0]} className={`grid grid-cols-[1.2fr_1fr_95px_90px_90px_32px] items-center gap-2 px-3 py-2.5 ${index < rows.length - 1 ? "border-b border-slate-100" : ""}`}>
                <span className="font-semibold text-slate-950">{row[0]}</span><span>{row[1]}</span><span className="rounded border border-[#d4af00] bg-[#fff7c2] px-2 py-1.5 font-bold text-black">{row[2]}</span><span className="font-bold tabular-nums text-slate-950">{row[3]}</span><span className="tabular-nums">{row[4]}</span><span className="font-bold text-slate-500">{index === 2 ? "▾" : "›"}</span>
              </div>
            ))}
            <div className="border-y border-slate-200 bg-slate-50 px-3 py-3">
              <div className="mb-2 flex items-center justify-between"><span className="font-bold text-slate-950">Алексей · подробная разбивка</span><span className="text-slate-500">Итого 5:00 / нед</span></div>
              <div className="grid grid-cols-[1fr_130px_120px_80px] gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-500"><span>Вид админки</span><span>Норма</span><span>Распределение</span><span>В неделю</span></div>
              {[["Daily", "0:30 / день", "Пн–Пт", "2:30"], ["Weekly", "1:00", "Вторник", "1:00"], ["Прочая админка", "1:30 / нед", "Резерв недели", "1:30"]].map((item) => (
                <div key={item[0]} className="grid grid-cols-[1fr_130px_120px_80px] gap-2 border-b border-slate-200 px-3 py-2 last:border-b-0"><span className="font-semibold text-slate-950">{item[0]}</span><span>{item[1]}</span><span>{item[2]}</span><span className="font-semibold tabular-nums">{item[3]}</span></div>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50 px-3 py-2 text-[9px] text-emerald-800"><span><b>Будущий план:</b> админка уменьшает доступность для курсов и входит в бюджет</span><span>Прошлые недели не пересчитываются</span></div>
      </div>
    </div>
  );
}

function CurrentReportingPreview() {
  return (
    <div className="flex min-h-64 items-center justify-center bg-[#f5f6f8] p-3 text-[10px] sm:p-5" aria-hidden="true">
      <div className="w-full max-w-[620px] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-3 py-2 font-bold text-slate-950">План недели · Константин</div>
        <div className="grid grid-cols-[1fr_80px_80px] gap-2 border-b border-slate-200 bg-slate-100 px-3 py-2 font-semibold text-slate-600"><span>Задачи</span><span>План</span><span>Факт</span></div>
        {["Методология курса", "Daily · 01.09", "Daily · 02.09", "Weekly · 05.09"].map((name, index) => (
          <div key={name} className="grid grid-cols-[1fr_80px_80px] gap-2 border-b border-slate-100 px-3 py-2.5 last:border-b-0"><span>{name}</span><span>{index === 0 ? "31:00" : index === 3 ? "1:00" : "0:30"}</span><span>{index === 0 ? "29:00" : "—"}</span></div>
        ))}
        <div className="border-t border-red-200 bg-red-50 px-3 py-2 text-red-700">Нет отдельного ответа: сколько всего админки, что осталось на курсы и каково отклонение бюджета.</div>
      </div>
    </div>
  );
}

function AnalyticsAdminOverviewPreview() {
  return (
    <div className="min-h-64 bg-[#f5f6f8] p-3 text-[10px] text-slate-700 sm:p-5" aria-hidden="true">
      <div className="mx-auto max-w-[760px] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-3">
          <div><div className="font-bold text-slate-950">Аналитика → Админка</div><div className="mt-1 text-[9px] text-slate-500">Общая сводка проекта с раскрытием до сотрудника и категории</div></div>
          <span className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-semibold">01–31 августа 2026</span>
        </div>
        <div className="grid grid-cols-2 gap-2 border-b border-slate-200 p-3 sm:grid-cols-4">
          {[["План часов", "52:00"], ["Факт часов", "58:30"], ["Отклонение", "+6:30"], ["Δ бюджета", "+5 200 ₽"]].map(([label, value], index) => (
            <div key={label} className={`rounded-lg border p-3 ${index >= 2 ? "border-red-200 bg-red-50" : "border-slate-200 bg-slate-50"}`}><div className={`text-base font-bold tabular-nums ${index >= 2 ? "text-red-700" : "text-slate-950"}`}>{value}</div><div className="mt-1 text-[9px] text-slate-500">{label}</div></div>
          ))}
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[650px]">
            <div className="grid grid-cols-[32px_1.2fr_90px_90px_90px_110px] gap-2 bg-slate-100 px-3 py-2 font-semibold text-slate-600"><span /><span>Сотрудник</span><span>План</span><span>Факт</span><span>Δ часов</span><span>Δ бюджета</span></div>
            <div className="grid grid-cols-[32px_1.2fr_90px_90px_90px_110px] items-center gap-2 border-b border-slate-200 px-3 py-2.5"><span className="font-bold text-slate-500">▾</span><span className="font-semibold text-slate-950">Константин</span><span>16:00</span><span>19:30</span><span className="font-bold text-red-700">+3:30</span><span className="text-red-700">+2 800 ₽</span></div>
            <div className="bg-slate-50 px-12 py-2.5">
              <div className="grid grid-cols-[1fr_90px_90px_90px] gap-2 rounded-t-md border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-500"><span>Категория</span><span>План</span><span>Факт</span><span>Δ</span></div>
              {[["Daily", "10:00", "11:30", "+1:30"], ["Weekly", "4:00", "5:00", "+1:00"], ["Прочая админка", "2:00", "3:00", "+1:00"]].map((row) => (
                <div key={row[0]} className="grid grid-cols-[1fr_90px_90px_90px] gap-2 border-x border-b border-slate-200 bg-white px-3 py-2"><span className="font-semibold text-slate-950">{row[0]}</span><span>{row[1]}</span><span>{row[2]}</span><span className="text-red-700">{row[3]}</span></div>
              ))}
            </div>
            {[["Екатерина", "12:00", "11:00", "−1:00", "−800 ₽"], ["Алексей", "20:00", "21:00", "+1:00", "+900 ₽"]].map((row) => (
              <div key={row[0]} className="grid grid-cols-[32px_1.2fr_90px_90px_90px_110px] items-center gap-2 border-t border-slate-100 px-3 py-2.5"><span className="font-bold text-slate-500">›</span><span className="font-semibold text-slate-950">{row[0]}</span><span>{row[1]}</span><span>{row[2]}</span><span>{row[3]}</span><span>{row[4]}</span></div>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200 bg-emerald-50 px-3 py-2 text-[9px] text-emerald-800"><span>Админка входит в общий бюджет и загрузку</span><span><b>Прогресс курсов 42%</b> · админка исключена</span></div>
      </div>
    </div>
  );
}

function Preview({ itemId, variantId }: { itemId: string; variantId: string }) {
  if (variantId === "current") {
    return itemId === "admin-workload-entry" ? <CurrentAdminTasksPreview /> : <CurrentReportingPreview />;
  }
  if (variantId === "catalog-admin-tab") return <CatalogAdminTabPreview />;
  if (variantId === "analytics-admin-overview") return <AnalyticsAdminOverviewPreview />;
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
  item: AdminWorkloadReviewItem;
  index: number;
  selection: AdminWorkloadReviewSelection;
  onEnabledChange: (enabled: boolean) => void;
  onOptionChange: (optionId: string) => void;
  onCommentChange: (comment: string) => void;
}) {
  const enabled = selection.enabledItemIds.includes(item.id);
  return (
    <article id={item.id} className="scroll-mt-24 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение {index + 1} · Сейчас → {item.options.length} {item.options.length === 1 ? "вариант" : "варианта"}</div>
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
          <div className="border-b border-slate-200 px-4 py-3"><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Сейчас</div><p className="mt-1 text-sm leading-5 text-slate-700">{item.current}</p></div>
          <Preview itemId={item.id} variantId="current" />
          <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500"><div><span className="font-semibold text-slate-700">Затронутый scope: </span>{item.scope}</div><div className="mt-2"><span className="font-semibold text-slate-700">Evidence: </span>{item.evidence}</div><code className="mt-2 block [overflow-wrap:anywhere] text-[10px]">{item.source}</code></div>
        </section>
        <div className="min-w-0 space-y-3">
          {item.options.map((option, optionIndex) => {
            const checked = selection.optionByItemId[item.id] === option.id;
            return (
              <label key={option.id} className={`block cursor-pointer overflow-hidden rounded-xl border bg-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${checked ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200 hover:border-slate-400"}`}>
                <div className="flex gap-3 border-b border-slate-200 px-4 py-3">
                  <input type="radio" name={`admin-workload-${item.id}`} value={option.id} checked={checked} onChange={() => onOptionChange(option.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-black" />
                  <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold text-slate-950">Вариант {optionIndex + 1}. {option.title}</span>{option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-700">Рекомендую</span>}</div><p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p></div>
                </div>
                <Preview itemId={item.id} variantId={option.id} />
                <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500"><span className="font-semibold text-slate-700">Компромисс: </span>{option.tradeoff}</div>
              </label>
            );
          })}
          <label className="block rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800">Комментарий владельца
            <textarea value={selection.commentByItemId[item.id] ?? ""} onChange={(event) => onCommentChange(event.target.value)} rows={3} maxLength={2000} placeholder="Уточнение к выбранному варианту…" className={`mt-2 w-full max-w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-[14px] font-normal leading-6 text-black ${focusClassName}`} />
          </label>
        </div>
      </div>
    </article>
  );
}

export default function AdminWorkloadDesignReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<AdminWorkloadReviewSelection>(() => createDefaultAdminWorkloadReviewSelection());
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(ADMIN_WORKLOAD_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeAdminWorkloadReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показаны рекомендуемые варианты.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(ADMIN_WORKLOAD_REVIEW_STORAGE_KEY, JSON.stringify(selection));
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildAdminWorkloadReviewPrompt(selection), [selection]);
  const selectedCount = selection.enabledItemIds.length;

  const updateEnabled = (itemId: string, enabled: boolean) => {
    setSelection((current) => ({ ...current, enabledItemIds: enabled ? [...new Set([...current.enabledItemIds, itemId])] : current.enabledItemIds.filter((id) => id !== itemId) }));
    setStatusMessage(enabled ? "Решение добавлено в prompt для реализации." : "Решение исключено из prompt.");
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
    setSelection(createDefaultAdminWorkloadReviewSelection());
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
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать вручную.");
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f5f6f8] text-slate-950">
      <a href="#admin-workload-review-main" className={`fixed start-3 top-3 z-50 -translate-y-20 rounded-md bg-slate-950 px-3 py-2 text-sm font-semibold text-white focus:translate-y-0 ${focusClassName}`}>Перейти к содержанию</a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3"><a href={`${basePath}/design-review/`} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-100 ${focusClassName} ${pressClassName}`}><ArrowLeft className="h-4 w-4" aria-hidden="true" />Все review</a><div className="min-w-0"><div className="truncate text-sm font-semibold">GanttBB · Административная нагрузка</div><div className="text-[10px] text-slate-500">Task-scoped interactive design review</div></div></div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold"><span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-800">Данные проекта не меняются</span><span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-600">2 решения · по вашему комментарию</span></div>
        </div>
      </header>

      <main id="admin-workload-review-main" className="mx-auto max-w-[1500px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-6 p-5 lg:grid-cols-[1.35fr_0.65fr] sm:p-6">
            <div><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Связь с charter</div><h1 className="mt-2 max-w-4xl text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Админка — отдельная проектная нагрузка, а не задачи на Ганте</h1><p className="mt-3 max-w-4xl text-sm leading-6 text-slate-600">Обновлённый макет показывает вашу модель: настройка находится в отдельной вкладке каталога, поддерживает три уровня точности и попадает в будущие планы, бюджет и аналитику. Производство курсов остаётся в текущем task/Gantt-контуре.</p><div className="mt-5 flex flex-wrap gap-2 text-[11px] font-semibold"><span className="rounded-full border border-[#d4af00] bg-[#fff7c2] px-2.5 py-1 text-black">Каталог → Админка</span><span className="rounded-full border border-slate-200 px-2.5 py-1">Только текущий проект</span><span className="rounded-full border border-slate-200 px-2.5 py-1">% · часы · подробно</span><span className="rounded-full border border-slate-200 px-2.5 py-1">Только будущий план</span><span className="rounded-full border border-slate-200 px-2.5 py-1">Без влияния на прогресс курсов</span></div></div>
            <aside className="rounded-xl border border-slate-200 bg-[#f8f9fb] p-4"><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Направление владельца</div><p className="mt-2 text-sm font-semibold text-slate-950">«Каталог → Админка» + общая аналитика с раскрытием</p><p className="mt-2 text-xs leading-5 text-slate-600">Настройка живёт рядом со справочниками сотрудников, а результат читается в аналитике: сначала по проекту, затем по людям и категориям. Дата начала действия защищает уже завершённые недели от пересчёта.</p><div className="mt-4 grid grid-cols-3 gap-2 text-center"><div className="rounded-lg border border-slate-200 bg-white p-2"><CalendarRange className="mx-auto h-4 w-4" aria-hidden="true" /><b className="mt-1 block">с даты</b><span className="text-[9px] text-slate-500">до конца</span></div><div className="rounded-lg border border-slate-200 bg-white p-2"><UsersRound className="mx-auto h-4 w-4" aria-hidden="true" /><b className="mt-1 block">3 режима</b><span className="text-[9px] text-slate-500">на человека</span></div><div className="rounded-lg border border-slate-200 bg-white p-2"><DollarSign className="mx-auto h-4 w-4" aria-hidden="true" /><b className="mt-1 block">план-факт</b><span className="text-[9px] text-slate-500">часов и ₽</span></div></div></aside>
          </div>
        </section>

        {adminWorkloadReviewItems.map((item, index) => <DecisionCard key={item.id} item={item} index={index} selection={selection} onEnabledChange={(enabled) => updateEnabled(item.id, enabled)} onOptionChange={(optionId) => updateOption(item.id, optionId)} onCommentChange={(comment) => updateComment(item.id, comment)} />)}

        <section aria-labelledby="admin-workload-brief-title" className="rounded-xl border border-slate-300 bg-white p-5 text-slate-950 shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between"><div><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-700">Ваш выбор</div><h2 id="admin-workload-brief-title" className="mt-2 text-xl font-semibold tracking-tight text-black">Готовый prompt для нового чата</h2><p className="mt-1 text-sm leading-6 text-slate-700">Выбрано: {selectedCount} из {adminWorkloadReviewItems.length}. Отметьте решения, выберите ровно по одному варианту и при необходимости добавьте комментарий.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={resetSelection} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-100 ${focusClassName} ${pressClassName}`}><RotateCcw className="h-4 w-4" aria-hidden="true" />Очистить</button><button type="button" onClick={copyPrompt} className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] ${focusClassName} ${pressClassName}`}><Clipboard className="h-4 w-4" aria-hidden="true" />Скопировать prompt</button></div></div>
          <label className="mt-5 block text-xs font-semibold text-slate-900" htmlFor="admin-workload-implementation-prompt">Prompt для реализации</label>
          <textarea id="admin-workload-implementation-prompt" aria-label="Prompt для реализации" ref={promptRef} readOnly value={prompt} rows={Math.min(32, Math.max(12, prompt.split("\n").length))} className={`mt-2 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black shadow-inner ${focusClassName}`} />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">{statusMessage || (hydrated ? "Выбор и комментарии сохраняются только локально в этом браузере." : "Загружаю сохранённый выбор…")}</div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 px-1 pb-4 text-[11px] text-slate-500"><span>Источник: текущие Task, progress, resource capacity, Budget и Time Doctor seams</span><span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />Working UI and project data untouched</span></footer>
      </main>
    </div>
  );
}
