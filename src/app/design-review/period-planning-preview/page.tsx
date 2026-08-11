"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  buildPeriodPlanningPreviewReviewPrompt,
  createDefaultPeriodPlanningPreviewReviewSelection,
  normalizePeriodPlanningPreviewReviewSelection,
  PERIOD_PLANNING_PREVIEW_REVIEW_STORAGE_KEY,
  periodPlanningPreviewApprovedRequirements,
  periodPlanningPreviewReviewItems,
  type PeriodPlanningPreviewReviewSelection,
} from "@/lib/design-review/periodPlanningPreviewReview";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

const sampleChanges = [
  {
    task: "1.1.1 Актуализация скриптов",
    owner: "Polina Efremova · 3 ч",
    before: "21.07–22.07",
    after: "22.04",
    shift: "раньше",
  },
  {
    task: "3.4.11 Монтаж",
    owner: "Ilya Chernyshov · 1 ч",
    before: "22.04–23.04",
    after: "30.04",
    shift: "+7 дн.",
  },
  {
    task: "5.1.5 Проверка видео Э",
    owner: "Ekaterina Krugliak · 0,4 ч",
    before: "22.04–23.04",
    after: "15.09",
    shift: "+145 дн.",
  },
] as const;

function ReviewSurface({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
      {children}
    </div>
  );
}

function StatusStrip({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`border-b border-red-200 bg-red-50 text-red-900 ${compact ? "px-3 py-2" : "px-4 py-3"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-red-800 px-2 py-0.5 text-[10px] font-bold text-white">
          Нельзя утвердить
        </span>
        <span className="text-xs font-semibold">1 блокер · 3 риска</span>
      </div>
      {!compact && (
        <p className="mt-1 text-xs leading-5">
          Бюджет нужно пересчитать: отображаемое отклонение $0.00 не должно блокировать план.
        </p>
      )}
    </div>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="min-w-0 rounded-md border border-slate-200 bg-white p-3">
      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 break-words text-sm font-semibold tabular-nums text-slate-950">{value}</div>
      <div className="mt-1 text-[11px] leading-4 text-slate-600">{detail}</div>
    </div>
  );
}

function ComparisonToggle() {
  return (
    <div className="inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800">
      <span className="relative h-4 w-7 rounded-full bg-slate-300" aria-hidden="true">
        <span className="absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-white shadow-sm" />
      </span>
      Показать baseline
      <span className="font-normal text-slate-500">выкл.</span>
    </div>
  );
}

function GanttLegend() {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-600">
      <span className="inline-flex items-center gap-1">
        <span className="h-1.5 w-6 rounded-full border border-slate-500 bg-white" /> baseline
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="h-1.5 w-6 rounded-full bg-[#ffd200]" /> новый план
      </span>
    </div>
  );
}

function MiniGantt({ selectedOnly = false }: { selectedOnly?: boolean }) {
  const rows = selectedOnly ? sampleChanges.slice(2) : sampleChanges;
  return (
    <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
      <div className="min-w-[620px]">
        <div className="grid grid-cols-[230px_1fr] border-b border-slate-200 bg-slate-50 text-[10px] text-slate-500">
          <div className="px-3 py-2 font-semibold text-slate-700">Изменённые задачи</div>
          <div className="grid grid-cols-3 px-3 py-2 text-center tabular-nums">
            <span>31.03</span><span>14.04</span><span>28.04</span>
          </div>
        </div>
        {rows.map((change, index) => (
          <div key={change.task} className="grid grid-cols-[230px_1fr] border-b border-slate-100 last:border-b-0">
            <div className="px-3 py-2">
              <div className="truncate text-[11px] font-semibold text-slate-900">{change.task}</div>
              <div className="mt-0.5 text-[10px] text-slate-500">{change.owner}</div>
            </div>
            <div className="relative min-h-12 bg-[linear-gradient(to_right,transparent_33%,#e2e8f0_33%,#e2e8f0_calc(33%+1px),transparent_calc(33%+1px),transparent_66%,#e2e8f0_66%,#e2e8f0_calc(66%+1px),transparent_calc(66%+1px))]">
              <div
                className="absolute top-3 h-1.5 rounded-full border border-slate-500 bg-white"
                style={{ left: `${58 + index * 4}%`, width: `${16 - index * 2}%` }}
              />
              <div
                className="absolute top-7 h-2 rounded-full bg-[#ffd200]"
                style={{ left: `${37 + index * 8}%`, width: `${9 + index * 2}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function CurrentPreview() {
  return (
    <ReviewSurface>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 px-3 py-2.5">
        <div>
          <div className="text-xs font-semibold">Проверка плана перед утверждением</div>
          <div className="mt-0.5 text-[10px] text-slate-500">ОГ 26/27 · 1.1: 31.03–27.04</div>
        </div>
        <span className="rounded border border-slate-300 px-2 py-1 text-[10px]">Readonly до утверждения</span>
      </div>
      <div className="border-b border-red-200 bg-red-50 px-3 py-2 text-[10px] leading-4 text-red-900">
        <b>Заблокирован.</b> Бюджет превышен на $0.00: лимит $683.25, прогноз $683.25.
      </div>
      <div className="flex gap-1 border-b border-slate-200 bg-slate-50 p-2 text-[10px]">
        <span className="rounded bg-black px-2 py-1 text-white">Итог решения</span>
        <span className="rounded border border-slate-300 bg-white px-2 py-1">Что изменится</span>
        <span className="rounded border border-slate-300 bg-white px-2 py-1">Gantt деталей</span>
      </div>
      <div className="space-y-2 p-3">
        <div className="rounded border border-slate-200 px-2 py-1.5 text-[10px] text-slate-600">
          <b className="text-slate-800">Основа сравнения:</b> текущее состояние Gantt · <span className="text-slate-400">формула ожидает расчёта</span>
        </div>
        <div className="grid gap-2 sm:grid-cols-4">
          <Metric label="Задачи" value="—" detail="Сравнение недоступно" />
          <Metric label="Дедлайн" value="16.09 → 27.04" detail="Δ +223 дн." />
          <Metric label="Бюджет" value="—" detail="Дефицит $0" />
          <Metric label="Команда" value="10" detail="затронуто сотрудников" />
        </div>
        <div className="grid gap-2 lg:grid-cols-2">
          <div className="space-y-1.5 rounded border border-slate-200 p-2 text-[10px] leading-4">
            <b>Что требует внимания</b>
            <div className="rounded bg-red-50 p-2 text-red-900">Исправить: бюджет превышен на $0.00.</div>
            <div className="rounded bg-amber-50 p-2 text-amber-900">Проверить: большой срез — 1159 задач.</div>
            <div className="rounded bg-amber-50 p-2 text-amber-900">Проверить: бюджет превышен на $0.00.</div>
          </div>
          <div className="rounded border border-slate-200 p-2 text-[10px] leading-4">
            <b>Почему изменился срок</b>
            <div className="mt-2 rounded border border-slate-200 p-2">
              1.5 Коррекция заданий<br /><span className="text-slate-500">14.08 → 27.04 · пересчитана целиком</span>
            </div>
          </div>
        </div>
      </div>
    </ReviewSurface>
  );
}

function SummaryFirstPreview() {
  return (
    <ReviewSurface>
      <StatusStrip />
      <div className="space-y-3 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold">Итог пересчёта · ОГ 26/27 · 1.1</div>
            <div className="mt-0.5 text-[10px] text-slate-500">Утверждённый baseline → новый план → отклонение</div>
          </div>
          <ComparisonToggle />
        </div>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="Расчёт" value="1 159 задач" detail="полный срез проекта" />
          <Metric label="Дедлайн" value="16.09 → 27.04" detail="на 142 дня раньше" />
          <Metric label="Бюджет" value="$683.25 → $683.25" detail="отклонение $0.00" />
          <Metric label="Команда" value="10 сотрудников" detail="проверить перераспределение" />
        </div>
        <div className="grid gap-3 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-900">
            <div className="font-semibold">Сначала исправить</div>
            <div className="mt-1">Расчёт бюджета вернул нулевое отображаемое отклонение. Перестройте Preview после уточнения точности.</div>
          </div>
          <div className="rounded-md border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold"><span>Главные последствия</span><span className="text-[10px] font-normal text-slate-500">внутри периода · после периода</span></div>
            <div className="mt-2 space-y-1.5">
              {sampleChanges.map((change) => (
                <div key={change.task} className="grid gap-1 border-t border-slate-100 pt-1.5 text-[10px] sm:grid-cols-[1fr_auto]">
                  <span className="font-medium text-slate-800">{change.task}</span>
                  <span className="tabular-nums text-slate-600">{change.before} → {change.after}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <span className="rounded-md border border-slate-300 px-3 py-2 text-[11px] font-semibold">Открыть все изменения</span>
          <span className="rounded-md bg-[#ffd200] px-3 py-2 text-[11px] font-semibold text-black">Сравнить на Gantt</span>
        </div>
      </div>
    </ReviewSurface>
  );
}

function ChangeRegisterPreview() {
  return (
    <ReviewSurface>
      <StatusStrip compact />
      <div className="border-b border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-semibold tabular-nums">1 159 задач · дедлайн 16.09 → 27.04 · бюджет Δ $0.00</div>
          <ComparisonToggle />
        </div>
      </div>
      <div className="space-y-2 p-3">
        <div className="flex flex-wrap gap-1.5 text-[10px]">
          {['Все изменения', 'Только блокеры', 'Влияют на срок', 'Внутри периода', 'После периода', 'По сотруднику'].map((filter, index) => (
            <span key={filter} className={`rounded-md border px-2 py-1.5 ${index === 0 ? "border-black bg-black text-white" : "border-slate-300 bg-white text-slate-700"}`}>{filter}</span>
          ))}
        </div>
        <div className="overflow-x-auto rounded-md border border-slate-200">
          <table className="w-full min-w-[760px] text-[10px]">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-2 py-2 text-left">Задача</th>
                <th className="px-2 py-2 text-left">Почему</th>
                <th className="px-2 py-2 text-left">Было</th>
                <th className="px-2 py-2 text-left">Станет</th>
                <th className="px-2 py-2 text-right">Сдвиг</th>
                <th className="px-2 py-2 text-left">Влияние</th>
              </tr>
            </thead>
            <tbody>
              {sampleChanges.map((change, index) => (
                <tr key={change.task} className="border-t border-slate-100">
                  <td className="px-2 py-2"><div className="font-semibold">{change.task}</div><div className="text-slate-500">{change.owner}</div></td>
                  <td className="px-2 py-2 text-slate-600">{index === 2 ? "каскад зависимости" : "пересчёт загрузки"}</td>
                  <td className="px-2 py-2 tabular-nums text-slate-600">{change.before}</td>
                  <td className="px-2 py-2 tabular-nums font-semibold">{change.after}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{change.shift}</td>
                  <td className="px-2 py-2"><span className={`rounded-full px-2 py-1 ${index === 2 ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>{index === 2 ? "дедлайн" : "период"}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="text-right text-[10px] text-slate-500">Показаны 3 изменения · без изменений 1 156 задач</div>
      </div>
    </ReviewSurface>
  );
}

function DecisionCockpitPreview() {
  return (
    <ReviewSurface>
      <StatusStrip />
      <div className="space-y-3 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold">Решение по периоду · ОГ 26/27 · 1.1</div>
            <div className="mt-0.5 text-[10px] text-slate-500">Краткий итог → причины → проверяемые изменения</div>
          </div>
          <ComparisonToggle />
        </div>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="Задачи" value="1 159 в расчёте" detail="изменённые сгруппированы ниже" />
          <Metric label="Дедлайн" value="16.09 → 27.04" detail="на 142 дня раньше" />
          <Metric label="Бюджет" value="$683.25 → $683.25" detail="отклонение $0.00" />
          <Metric label="Команда" value="10 сотрудников" detail="по нагрузке и отсутствиям" />
        </div>
        <div className="grid gap-3 xl:grid-cols-[280px_minmax(0,1fr)]">
          <div className="space-y-2">
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-[11px] leading-5 text-red-900"><b>1 блокер</b><br />Нулевое отображаемое превышение бюджета требует точного пересчёта.</div>
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-[11px] leading-5 text-amber-950"><b>3 риска</b><br />1 влияет на дедлайн · 2 выходят за границы периода.</div>
            <div className="rounded-md border border-slate-200 p-3 text-[10px] leading-4 text-slate-600"><b className="text-slate-800">Группировка</b><br />В периоде · каскад после периода · без влияния на срок.</div>
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              <span className="rounded-md bg-black px-2 py-1.5 text-white">Требуют решения</span>
              <span className="rounded-md border border-slate-300 px-2 py-1.5">Внутри периода</span>
              <span className="rounded-md border border-slate-300 px-2 py-1.5">После периода</span>
              <span className="rounded-md border border-slate-300 px-2 py-1.5">По сотруднику</span>
            </div>
            <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_250px]">
              <div className="rounded-md border border-slate-200">
                {sampleChanges.map((change, index) => (
                  <div key={change.task} className={`grid cursor-default gap-1 border-b border-slate-100 p-2 text-[10px] last:border-b-0 ${index === 2 ? "bg-[#fff9d9]" : ""}`}>
                    <div className="flex items-start justify-between gap-2"><b>{change.task}</b><span className="shrink-0 tabular-nums">{change.shift}</span></div>
                    <div className="text-slate-500">{change.owner} · {change.before} → {change.after}</div>
                  </div>
                ))}
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Выбранная задача</div>
                <div className="mt-1 text-[11px] font-semibold">5.1.5 Проверка видео Э</div>
                <div className="mt-2 text-[10px] leading-4 text-slate-600">Причина: каскад зависимости сдвигает завершение за выбранный период.</div>
                <div className="mt-3"><GanttLegend /></div>
                <div className="mt-2"><MiniGantt selectedOnly /></div>
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <span className="text-[10px] text-slate-500">Полный baseline остаётся readonly и включается только по запросу.</span>
          <span className="rounded-md bg-[#ffd200] px-3 py-2 text-[11px] font-semibold text-black">Открыть сравнение на Gantt</span>
        </div>
      </div>
    </ReviewSurface>
  );
}

function OptionPreview({ optionId }: { optionId: string }) {
  if (optionId === "summary-first") return <SummaryFirstPreview />;
  if (optionId === "change-register") return <ChangeRegisterPreview />;
  return <DecisionCockpitPreview />;
}

export default function PeriodPlanningPreviewReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<PeriodPlanningPreviewReviewSelection>(
    () => createDefaultPeriodPlanningPreviewReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(
        PERIOD_PLANNING_PREVIEW_REVIEW_STORAGE_KEY,
      );
      if (raw) {
        setSelection(
          normalizePeriodPlanningPreviewReviewSelection(JSON.parse(raw)),
        );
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
        PERIOD_PLANNING_PREVIEW_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage(
        "Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.",
      );
    }
  }, [hydrated, selection]);

  const prompt = useMemo(
    () => buildPeriodPlanningPreviewReviewPrompt(selection),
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
      enabled ? "Решение добавлено в prompt." : "Решение исключено из prompt.",
    );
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
        href="#period-preview-review-main"
        className="sr-only fixed left-3 top-3 z-50 rounded bg-black px-3 py-2 text-sm text-white focus:not-sr-only"
      >
        Перейти к содержанию
      </a>
      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-[1220px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src={`${basePath}/logo-bb.png`}
              alt="Business Booster Logo"
              width={84}
              height={38}
              priority
              className="h-auto w-[84px] shrink-0"
            />
            <div className="min-w-0 border-l border-slate-200 pl-3">
              <div className="truncate text-sm font-semibold">Design review · Preview периода</div>
              <div className="text-[11px] text-slate-500">task preview · 06.08.2026</div>
            </div>
          </div>
          <a
            href={`${basePath}/p/project-1786000342062-hqh9h/`}
            className={`inline-flex min-h-11 items-center rounded-md border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}
          >
            Открыть текущее планирование
          </a>
        </div>
      </header>

      <main
        id="period-preview-review-main"
        className="mx-auto max-w-[1220px] space-y-5 px-4 py-6 sm:px-6"
      >
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="max-w-4xl">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-700">
              Направление согласовано · рабочий Preview ещё не изменён
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              Как показать результат планирования периода до утверждения
            </h1>
            <p className="mt-3 text-sm leading-6 text-slate-700">
              Связь с charter: PM должен быстро понять сроки, риски и критический путь до переноса расчёта в рабочий план. Сравните три компоновки на реальных данных текущего Preview и выберите одну.
            </p>
          </div>
          <div className="mt-4 grid gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-3"><b>Цель:</b> решение за 30–60 секунд</div>
            <div className="rounded-lg bg-slate-50 p-3"><b>Scope:</b> шаг 3 Preview + readonly Gantt overlay</div>
            <div className="rounded-lg bg-slate-50 p-3"><b>Источник:</b> runtime + source + annotations 1–4</div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="approved-requirements-title">
          <h2 id="approved-requirements-title" className="text-lg font-semibold">Уже согласовано</h2>
          <div className="mt-3 grid gap-2 lg:grid-cols-2">
            {periodPlanningPreviewApprovedRequirements.map((requirement) => (
              <div key={requirement} className="flex gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-950">
                <span aria-hidden="true" className="font-bold">✓</span><span>{requirement}</span>
              </div>
            ))}
          </div>
        </section>

        {periodPlanningPreviewReviewItems.map((item, index) => {
          const enabled = selection.enabledItemIds.includes(item.id);
          const selectedOption = selection.optionByItemId[item.id];
          return (
            <article
              key={item.id}
              className={`overflow-hidden rounded-xl border bg-white shadow-sm ${enabled ? "border-amber-400 ring-1 ring-amber-300" : "border-slate-200"}`}
            >
              <div className="border-b border-slate-200 p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                      Решение {index + 1} из {periodPlanningPreviewReviewItems.length}
                    </div>
                    <h2 className="mt-2 text-lg font-semibold">{item.title}</h2>
                    <p className="mt-2 max-w-4xl text-xs leading-5 text-slate-600"><b>Scope:</b> {item.scope}</p>
                  </div>
                  <label className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs font-semibold ${enabled ? "border-amber-400 bg-[#fff3a3]" : "border-slate-300 bg-white"} ${focusRing}`}>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(event) => updateEnabled(item.id, event.target.checked)}
                      className={`h-5 w-5 accent-black ${focusRing}`}
                    />
                    Взять в работу
                  </label>
                </div>

                <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(260px,0.45fr)_minmax(0,1.55fr)]">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Сейчас</div>
                    <p className="mt-2 text-xs leading-5 text-slate-700">{item.current}</p>
                    <p className="mt-3 text-[10px] leading-4 text-slate-500"><b>Evidence:</b> {item.source}</p>
                  </div>
                  <div className="min-w-0 rounded-lg border border-dashed border-slate-300 bg-[#fafafa] p-3">
                    <CurrentPreview />
                  </div>
                </div>
              </div>

              <div className="space-y-4 p-5 sm:p-6">
                {item.options.map((option, optionIndex) => (
                  <label
                    key={option.id}
                    className={`block min-w-0 cursor-pointer overflow-hidden rounded-lg border ${selectedOption === option.id ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200"} ${!enabled ? "opacity-75" : ""}`}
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
                          <span className="text-sm font-semibold">Вариант {optionIndex + 1}. {option.title}</span>
                          {option.recommended && (
                            <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase">Рекомендую</span>
                          )}
                        </div>
                        <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                      </div>
                    </div>
                    <div className="min-w-0 border-y border-slate-200 bg-slate-50 p-3 sm:p-4">
                      <OptionPreview optionId={option.id} />
                    </div>
                    <div className="p-4 text-[11px] leading-5 text-slate-600"><b>Компромисс:</b> {option.tradeoff}</div>
                  </label>
                ))}
              </div>

              <div className="border-t border-slate-200 px-5 py-4 sm:px-6">
                <label htmlFor={`comment-${item.id}`} className="text-xs font-semibold">Комментарий владельца к решению</label>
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
                  placeholder="Например: по умолчанию показывать только блокеры и влияние на дедлайн"
                  className={`mt-2 w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-base leading-6 text-black sm:text-sm ${focusRing}`}
                />
              </div>
            </article>
          );
        })}

        <section className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="period-prompt-title">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">Ваш выбор · {selectedCount} из {periodPlanningPreviewReviewItems.length}</div>
              <h2 id="period-prompt-title" className="mt-2 text-xl font-semibold text-black">Готовый prompt для нового чата</h2>
              <p className="mt-1 text-sm leading-6 text-slate-700">Возьмите решение в работу, выберите вариант, затем скопируйте prompt в новый чат этого же worktree.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelection(createDefaultPeriodPlanningPreviewReviewSelection());
                  setStatusMessage("Выбор и комментарий очищены.");
                }}
                className={`min-h-11 rounded-md border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}
              >
                Очистить
              </button>
              <button
                type="button"
                onClick={copyPrompt}
                disabled={selectedCount === 0}
                className={`min-h-11 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
              >
                Скопировать prompt
              </button>
            </div>
          </div>
          <label htmlFor="period-implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea
            id="period-implementation-prompt"
            ref={promptRef}
            readOnly
            value={prompt}
            rows={Math.min(32, Math.max(12, prompt.split("\n").length))}
            className={`mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-sm leading-6 text-black shadow-inner ${focusRing}`}
          />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">
            {statusMessage || (hydrated ? "Выбор и комментарий сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}
          </div>
        </section>
      </main>
    </div>
  );
}
