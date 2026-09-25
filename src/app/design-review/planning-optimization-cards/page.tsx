"use client";

import {
  CheckCircle2,
  ChevronDown,
  FileLock2,
  Info,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import MetricHelpTooltip, {
  planningCounterHelpItems,
} from "@/app/_components/MetricHelpTooltip";
import {
  buildPlanningOptimizationCardsReviewPrompt,
  createDefaultPlanningOptimizationCardsReviewSelection,
  normalizePlanningOptimizationCardsReviewSelection,
  PLANNING_OPTIMIZATION_CARDS_REVIEW_STORAGE_KEY,
  planningOptimizationCardsReviewItems,
  type PlanningOptimizationCardsReviewSelection,
} from "@/lib/design-review/planningOptimizationCardsReview";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

const Surface = ({ children }: { children: React.ReactNode }) => (
  <div className="min-w-0 overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
    {children}
  </div>
);

function Metric({
  label,
  value,
  hint,
  tone = "plain",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "plain" | "good" | "warn";
}) {
  return (
    <div
      className={`min-w-0 rounded-md border p-2.5 ${
        tone === "good"
          ? "border-emerald-200 bg-emerald-50"
          : tone === "warn"
            ? "border-amber-300 bg-amber-50"
            : "border-slate-200 bg-white"
      }`}
    >
      <div className="text-[9px] leading-4 text-slate-500">{label}</div>
      <div className="mt-0.5 text-xs font-semibold text-slate-950">{value}</div>
      {hint ? <div className="mt-0.5 text-[9px] leading-4 text-slate-600">{hint}</div> : null}
    </div>
  );
}

type PreviewMockCardProps = {
  eyebrow: string;
  title: string;
  summary: string;
  finish: string;
  finishDelta: string;
  projectCost: string;
  costDelta: string;
  details: string;
  selected?: boolean;
  current?: boolean;
};

function PreviewMockCard({
  eyebrow,
  title,
  summary,
  finish,
  finishDelta,
  projectCost,
  costDelta,
  details,
  selected = false,
  current = false,
}: PreviewMockCardProps) {
  return (
    <div
      className={`flex min-w-0 flex-col overflow-hidden rounded-lg border bg-white ${
        selected
          ? "border-slate-950 shadow-[inset_4px_0_0_#ffd200]"
          : "border-slate-300"
      }`}
    >
      <div className="p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className={`text-[9px] font-bold uppercase tracking-[0.12em] ${current ? "text-slate-500" : "text-amber-700"}`}>
            {eyebrow}
          </div>
          {selected ? (
            <span className="rounded-full bg-black px-2 py-1 text-[9px] font-semibold text-white">
              Выбран
            </span>
          ) : null}
        </div>
        <h4 className="mt-1.5 text-sm font-semibold leading-5 text-slate-950">{title}</h4>
        <p className="mt-1.5 min-h-12 text-[10px] leading-4 text-slate-600">{summary}</p>
      </div>

      <div className="grid grid-cols-2 gap-2 border-y border-slate-200 bg-slate-50 p-3">
        <Metric label="Финиш проекта" value={finish} hint={finishDelta} tone={current ? "plain" : "good"} />
        <Metric label="Стоимость всего проекта" value={projectCost} hint={costDelta} tone={current ? "plain" : "good"} />
      </div>

      <div className="flex-1 px-3.5 py-3">
        <div className="text-[9px] leading-4 text-slate-500">{details}</div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-3.5 py-2 text-[9px]">
        <span className={current ? "font-semibold text-slate-700" : "font-semibold text-amber-800"}>
          {current ? "Основа сравнения" : "Предварительный результат"}
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
          Подробности <ChevronDown className="h-3 w-3" aria-hidden="true" />
        </span>
      </div>
    </div>
  );
}

function FullPreviewAfterMockup() {
  const [activeCounterHelpId, setActiveCounterHelpId] = useState<string | null>(null);
  const counterValues = [8, 8, 8, 0];
  return (
    <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm" data-preview-mockup="full">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="inline-flex min-h-9 shrink-0 items-center rounded-md border border-slate-300 bg-white px-3 text-[10px] font-semibold">
            ← Назад
          </span>
          <div className="min-w-0">
            <div className="text-base font-semibold text-slate-950">Расчёт плана — Учебный год · 2.2.2</div>
            <div className="mt-0.5 text-[10px] text-slate-500">Проект пока не меняется</div>
          </div>
        </div>
        <div className="flex gap-1.5 text-[9px] font-semibold">
          <span className="rounded border border-slate-300 px-2 py-1.5">По сроку</span>
          <span className="rounded border border-slate-300 px-2 py-1.5">По стоимости</span>
          <span className="rounded bg-black px-2 py-1.5 text-white">Баланс</span>
        </div>
      </div>

      <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold text-amber-950">Пауза: достигнут лимит текущего блока</div>
            <div className="mt-0.5 text-[9px] leading-4 text-amber-900/75">Проверено 8 вариантов. Результат сохранён; следующий блок можно запустить с этой точки.</div>
          </div>
          <span className="rounded-full border border-amber-300 bg-white px-2 py-1 text-[9px] font-semibold text-amber-950">Причина паузы: лимит 8 вариантов</span>
        </div>
        <dl className="mt-2 grid grid-cols-1 gap-1.5 text-[9px] min-[360px]:grid-cols-2 sm:grid-cols-4">
          {planningCounterHelpItems.map((item, index) => (
            <div
              key={item.id}
              className="flex min-w-0 items-center justify-between gap-2 rounded border border-amber-200 bg-white/70 px-2 py-1"
            >
              <div className="min-w-0">
                <dt className="leading-4 text-amber-900/70">{item.label}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-amber-950">
                  {counterValues[index]}
                </dd>
              </div>
              <MetricHelpTooltip
                item={item}
                open={activeCounterHelpId === item.id}
                onOpen={() => setActiveCounterHelpId(item.id)}
                onClose={() => setActiveCounterHelpId((current) =>
                  current === item.id ? null : current)}
              />
            </div>
          ))}
        </dl>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-amber-100">
          <div className="h-full w-full bg-[#ffd200]" />
        </div>
      </div>

      <div className="px-4 py-4 sm:px-5">
        <div className="grid gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-[10px] leading-4 text-blue-950 sm:grid-cols-[auto_1fr]">
          <div className="font-semibold">Что именно рассчитано</div>
          <div>
            Вы выбрали неделю <b>26.08–01.09</b>. Система начинает пересчёт с 26.08 и распределяет все 477 оставшихся задач до финиша проекта.
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">Текущий план и лучшие уникальные варианты</h3>
            <p className="mt-1 text-[10px] leading-4 text-slate-500">Показано 3 уникальных результата. Лимит — максимум 4 роли; совпадающие роли объединяются.</p>
          </div>
          <span className="inline-flex min-h-9 items-center rounded-md border border-slate-300 bg-white px-3 text-[10px] font-semibold">
            Показать все 8 вариантов
          </span>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <PreviewMockCard
            eyebrow="Текущий план"
            title="Текущий план"
            summary="Будущая часть проекта без нового пересчёта. Используется как основа для всех дельт."
            finish="09.10.2026"
            finishDelta="без изменений"
            projectCost="$20 670,72"
            costDelta="без изменений"
            details="477 незавершённых задач входят в область сравнения."
            current
          />
          <PreviewMockCard
            eyebrow="Лучший по балансу · самый быстрый"
            title="План с WIP 13–15"
            summary="Три одинаковых результата объединены. Это лучший balance-score среди 8 проверенных вариантов."
            finish="25.09.2026"
            finishDelta="на 14 дней раньше"
            projectCost="$20 538,76"
            costDelta="на $131,96 меньше"
            details="31 расчётный день · 0 жёстких ошибок · WIP 13, 14 и 15 объединены"
            selected
          />
          <PreviewMockCard
            eyebrow="Самый дешёвый"
            title="План с WIP 1"
            summary="Минимальная плановая стоимость всего проекта среди проверенных вариантов."
            finish="02.10.2026"
            finishDelta="на 7 дней раньше"
            projectCost="$20 528,76"
            costDelta="на $141,96 меньше"
            details="38 расчётных дней · 0 жёстких ошибок · partial run"
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-[9px] text-slate-600">
          <span>Все цифры предварительные: расчёт partial, применить вариант пока нельзя.</span>
          <span className="rounded bg-slate-100 px-2 py-1 font-semibold text-slate-500">Применить вариант — недоступно</span>
        </div>
      </div>
    </div>
  );
}

function SpecificCardAfterMockup() {
  const callouts = [
    ["1", "Что пересчитано", "Прошлое до 26.08 не меняется; пересчитаны 477 незавершённых задач."],
    ["2", "Что изменится в проекте", "Финиш станет раньше на 14 дней, плановая стоимость — меньше на $131,96."],
    ["3", "Можно ли применять", "Пока нет: расчёт частичный. При этом жёстких ошибок в варианте не найдено."],
  ] as const;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]" data-preview-mockup="card">
      <div className="overflow-hidden rounded-xl border border-slate-950 bg-white shadow-[inset_5px_0_0_#ffd200]">
        <div className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.12em] text-amber-700">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-[#ffd200] text-[10px] text-black">1</span>
                Лучший по балансу · самый быстрый
              </div>
              <h3 className="mt-2 text-xl font-semibold">План с WIP 13–15</h3>
            </div>
            <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-[10px] font-semibold text-amber-900">
              Предварительный результат
            </span>
          </div>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-700">
            Прошлое до 26.08 не меняется. Пересчитаны 477 незавершённых задач. Три одинаковых результата WIP объединены в одну карточку.
          </p>
        </div>

        <div className="grid gap-3 border-y border-slate-200 bg-slate-50 p-5 sm:grid-cols-2">
          <div className="rounded-lg border border-emerald-200 bg-white p-4">
            <div className="flex items-center gap-2 text-[10px] text-slate-500"><span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-100 font-bold text-emerald-900">2</span>Финиш проекта</div>
            <div className="mt-2 text-2xl font-semibold tabular-nums">25.09.2026</div>
            <div className="mt-1 text-xs font-semibold text-emerald-800">на 14 дней раньше текущего плана</div>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-white p-4">
            <div className="flex items-center gap-2 text-[10px] text-slate-500"><span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-100 font-bold text-emerald-900">2</span>Плановая стоимость всего проекта</div>
            <div className="mt-2 text-2xl font-semibold tabular-nums">$20 538,76</div>
            <div className="mt-1 text-xs font-semibold text-emerald-800">на $131,96 меньше текущего плана</div>
          </div>
        </div>

        <div className="p-5">
          <div className="grid gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-3"><span className="text-slate-500">Расчётный срок</span><div className="mt-1 font-semibold">31 день</div></div>
            <div className="rounded-lg bg-slate-50 p-3"><span className="text-slate-500">Пересчитанный остаток</span><div className="mt-1 font-semibold">$3 198,60</div></div>
            <div className="rounded-lg bg-slate-50 p-3"><span className="text-slate-500">Жёсткие ошибки</span><div className="mt-1 font-semibold text-emerald-800">0</div></div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-3 text-xs">
          <span className="inline-flex items-center gap-2 font-semibold text-amber-800"><span className="grid h-5 w-5 place-items-center rounded-full bg-amber-100 text-[10px]">3</span>Применить пока нельзя: расчёт не завершён</span>
          <span className="inline-flex items-center gap-1 font-semibold">Показать подробности <ChevronDown className="h-4 w-4" aria-hidden="true" /></span>
        </div>
      </div>

      <aside className="rounded-xl border border-slate-200 bg-slate-50 p-4" aria-label="Как читать карточку">
        <h3 className="text-sm font-semibold">Как читать карточку</h3>
        <ol className="mt-3 space-y-3">
          {callouts.map(([number, title, description]) => (
            <li key={number} className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-black text-[10px] font-bold text-white">{number}</span>
              <div><div className="text-xs font-semibold">{title}</div><p className="mt-1 text-[11px] leading-5 text-slate-600">{description}</p></div>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}

function CurrentLargeCard() {
  return (
    <Surface>
      <div className="border-b border-slate-200 px-3 py-2">
        <div className="text-[9px] font-semibold uppercase text-slate-400">Проверенный вариант</div>
        <div className="mt-1 text-xs font-semibold">План по выбранным ограничениям</div>
        <div className="mt-1 text-[9px] leading-4 text-slate-500">
          Полностью пересчитанный незавершённый хвост; fixed past не изменяется.
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 p-3">
        <Metric label="Срок" value="37 дн." />
        <Metric label="Бюджет" value="$3,199" />
        <Metric label="Финиш" value="01.10.2026" />
      </div>
      <div className="space-y-1 border-t border-slate-200 px-3 py-2 text-[9px] text-slate-600">
        <div className="flex justify-between"><span>Жёсткие блокеры</span><b>0 шт.</b></div>
        <div className="flex justify-between"><span>Запас до дедлайна</span><b>−30 дн.</b></div>
        <div className="flex justify-between"><span>Резерв бюджета</span><b>0 валюта проекта</b></div>
        <div className="flex justify-between"><span>Загрузка ограничителя</span><b>не оценено</b></div>
      </div>
      <div className="border-t border-slate-200 px-3 py-2 text-[9px] leading-4 text-slate-500">
        Расчётный вклад: срок, WIP, бюджет, оптимизатор — внутренние значения без пользовательского вывода.
      </div>
    </Surface>
  );
}

function DecisionFirstCard({ allCosts = false }: { allCosts?: boolean }) {
  return (
    <Surface>
      <div className="border-b border-slate-200 px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-wide text-amber-700">
              Предварительный вариант
            </div>
            <div className="mt-1 text-xs font-semibold">План по выбранным ограничениям</div>
          </div>
          <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-[9px] font-semibold text-amber-900">
            Применить пока нельзя
          </span>
        </div>
        <p className="mt-2 text-[10px] leading-4 text-slate-700">
          Прошлое до 26.08 не меняется. Пересчитаны 477 незавершённых задач: проект закончится раньше и будет стоить немного меньше текущего плана.
        </p>
      </div>
      <div className="grid gap-2 p-3 sm:grid-cols-3">
        <Metric label="Финиш проекта" value="01.10.2026" hint="на 8 дней раньше текущего" tone="good" />
        <Metric label="Плановая стоимость проекта" value="$20 538,76" hint="−$131,96 к текущему плану" tone="good" />
        <Metric label="Статус расчёта" value="Частичный" hint="применить пока нельзя" />
      </div>
      {allCosts ? (
        <div className="grid gap-2 border-t border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
          <Metric label="Пересчитанный остаток" value="$3 198,60" />
          <Metric label="Плановая стоимость в периоде" value="$1 308,04" hint="+$17,26 к текущему" />
          <Metric label="Лимит оптимизатора" value="$850" hint="отдельное ограничение" />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200 px-3 py-2 text-[9px] text-slate-600">
        <span className="font-semibold text-emerald-800">0 жёстких ошибок</span>
        <span>37 расчётных дней</span>
        <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
          Подробности <ChevronDown className="h-3 w-3" aria-hidden="true" />
        </span>
      </div>
    </Surface>
  );
}

function MetricGridCard() {
  return (
    <Surface>
      <div className="border-b border-slate-200 px-3 py-2.5">
        <div className="text-[9px] font-semibold uppercase text-amber-700">Предварительный вариант</div>
        <div className="mt-1 text-xs font-semibold">План по выбранным ограничениям</div>
        <p className="mt-1 text-[9px] leading-4 text-slate-600">Прошлое не меняется; пересчитаны 477 задач.</p>
      </div>
      <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3">
        <Metric label="Финиш" value="01.10.2026" />
        <Metric label="Срок к текущему" value="−8 дней" tone="good" />
        <Metric label="Стоимость проекта" value="$20 538,76" />
        <Metric label="Стоимость к текущей" value="−$132" tone="good" />
        <Metric label="Объём пересчёта" value="477 задач" />
        <Metric label="Статус" value="частичный" />
      </div>
    </Surface>
  );
}

function CurrentBudgetVisual() {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Surface>
        <div className="p-3">
          <div className="text-[9px] uppercase text-slate-400">Текущий план</div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Metric label="Срок" value="477 дн." tone="warn" />
            <Metric label="Бюджет" value="$0" tone="warn" />
          </div>
          <div className="mt-2 text-[9px] text-red-700">Количество строк и fallback выглядят как реальные метрики.</div>
        </div>
      </Surface>
      <CurrentLargeCard />
    </div>
  );
}

function ProjectTotalPrimaryVisual() {
  return (
    <Surface>
      <div className="p-3">
        <div className="text-[9px] font-semibold uppercase text-slate-500">Главное денежное влияние</div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <Metric label="Текущий план · весь проект" value="$20 670,72" />
          <Metric label="Этот вариант · весь проект" value="$20 538,76" hint="−$131,96" tone="good" />
        </div>
        <div className="mt-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-[9px] leading-4 text-slate-600">
          Подробности: пересчитанный остаток $3 198,60 · лимит оптимизатора $850. Если сравнение ещё не готово — «Нет данных сравнения», а не $0.
        </div>
      </div>
    </Surface>
  );
}

function CurrentCardCountVisual() {
  const labels = ["Текущий", "Ограничения", "WIP 1", "WIP 10", "WIP 11", "WIP 12", "WIP 13", "WIP 14", "WIP 15"];
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {labels.map((label, index) => (
        <div key={label} className={`min-h-14 rounded border p-2 text-[9px] ${index === 0 ? "border-amber-400 bg-amber-50" : "border-slate-300 bg-white"}`}>
          <b>{label}</b>
          <div className="mt-1 text-slate-500">{index > 5 ? "31 дн. · $3 199" : "крупная карточка"}</div>
        </div>
      ))}
    </div>
  );
}

function SelectedCardCountVisual({ count }: { count: 3 | 4 | 5 }) {
  const labels = count === 4
    ? ["Текущий план", "Рекомендуемый + самый быстрый", "Самый дешёвый"]
    : ["Текущий план", "Рекомендуемый", "Самый быстрый", "Самый дешёвый", "Последний выбранный"].slice(0, count);
  return (
    <div>
      <div className={`grid gap-2 ${count === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4"}`}>
        {labels.map((label, index) => (
          <div key={label} className={`rounded border p-3 ${index === 1 ? "border-amber-400 bg-amber-50" : "border-slate-300 bg-white"}`}>
            <div className="text-[9px] font-semibold">{label}</div>
            <div className="mt-2 text-[10px]">Финиш · стоимость · дельта</div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[9px] text-slate-600">
        <span>WIP 13, 14 и 15 объединены: пользовательский результат одинаков.</span>
        <span className="rounded border border-slate-300 bg-white px-2 py-1.5 font-semibold text-slate-900">Показать все 8 вариантов</span>
      </div>
    </div>
  );
}

function CurrentPeriodVisual() {
  return (
    <div className="overflow-hidden rounded border border-red-200 bg-red-50 text-[9px]">
      <div className="grid grid-cols-[1fr_1.3fr_1fr] bg-slate-50 px-3 py-2 font-semibold text-slate-600">
        <span>Область</span><span>Что ограничивает</span><span>Следующее действие</span>
      </div>
      <div className="grid grid-cols-[1fr_1.3fr_1fr] items-center px-3 py-3">
        <span>reporting-week-2026-08-26</span>
        <b>Расчёт выходит за конец периода на 30 дн.</b>
        <span className="rounded border border-slate-300 bg-white px-2 py-1">Изменить ограничения</span>
      </div>
    </div>
  );
}

function HideRedundantPeriodVisual() {
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-[10px] leading-4 text-emerald-950">
      <div className="text-xs font-semibold">Отдельного поясняющего блока на карточке нет</div>
      <div className="mt-1">Неделя остаётся в контексте расчёта, а финиш проекта показывается один раз в основной метрике.</div>
    </div>
  );
}

function PeriodDetailsOnlyVisual() {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 text-[10px] leading-4 text-slate-700">
      <div className="font-semibold text-slate-950">Только в «Подробностях»</div>
      <div className="mt-1">Техническая строка: окно расчёта 26.08–01.09. На лицевой стороне карточки дополнительных пояснений нет.</div>
    </div>
  );
}

function CurrentCalculationStatusVisual() {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[10px] text-amber-950">
      <div className="font-semibold">Расчёт остановился после улучшения</div>
      <div className="mt-1 text-amber-900/70">8 вариантов · 8 проверок</div>
      <div className="mt-2">Не видно лимит блока, число проходов и точную причину паузы.</div>
    </div>
  );
}

function ExactCalculationStatusVisual({ compact = false }: { compact?: boolean }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold">Пауза: достигнут лимит текущего блока</div>
          <div className="mt-1 text-[10px] leading-4 text-amber-900/75">Следующий блок можно запустить с сохранённой точки.</div>
        </div>
        <span className="rounded-full border border-amber-300 bg-white px-2 py-1 text-[9px] font-semibold">Лимит: 8 вариантов</span>
      </div>
      <dl className={`mt-2 grid gap-1.5 text-[9px] ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"}`}>
        {[["Варианты", "8"], ["Перестроения", "8"], ["Уплотнения", "8"], ["Продолжения", "0"]].map(([label, value]) => (
          <div key={label} className="rounded border border-amber-200 bg-white/70 px-2 py-1.5"><dt className="text-amber-900/70">{label}</dt><dd className="mt-0.5 font-semibold tabular-nums">{value}</dd></div>
        ))}
      </dl>
    </div>
  );
}

function CurrentRecommendationVisual() {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-[10px]"><div className="font-semibold">Сейчас выбран · текущие ограничения</div><div className="mt-2">01.10 · $20 538,76 · balance 1,816</div></div>
      <div className="rounded-lg border border-slate-300 bg-white p-3 text-[10px]"><div className="font-semibold">WIP 13–15</div><div className="mt-2">25.09 · $20 538,76 · balance 1,683</div></div>
    </div>
  );
}

function ModeRecommendationVisual({ withhold = false }: { withhold?: boolean }) {
  if (withhold) {
    return <div className="rounded-lg border border-slate-300 bg-white p-3 text-[10px] leading-4"><b>Рекомендация скрыта до полного расчёта.</b><div className="mt-1 text-slate-600">Карточки «самый быстрый» и «самый дешёвый» остаются доступными без общего победителя.</div></div>;
  }
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-[10px] text-emerald-950">
      <div className="font-semibold">Лучший по балансу среди 8 проверенных · WIP 13–15</div>
      <div className="mt-1">25.09 · $20 538,76 · balance 1,683. Роль «самый быстрый» объединена с рекомендацией.</div>
    </div>
  );
}

function CurrentVisual({ itemId }: { itemId: string }) {
  if (itemId === "budget-hierarchy") return <CurrentBudgetVisual />;
  if (itemId === "visible-card-count") return <CurrentCardCountVisual />;
  if (itemId === "calculation-status") return <CurrentCalculationStatusVisual />;
  if (itemId === "recommendation-selection") return <CurrentRecommendationVisual />;
  if (itemId === "period-overrun") return <CurrentPeriodVisual />;
  return <CurrentLargeCard />;
}

function OptionVisual({ optionId }: { optionId: string }) {
  if (optionId === "decision-first-compact") return <DecisionFirstCard />;
  if (optionId === "compact-metric-grid") return <MetricGridCard />;
  if (optionId === "project-total-primary") return <ProjectTotalPrimaryVisual />;
  if (optionId === "all-costs-visible") return <DecisionFirstCard allCosts />;
  if (optionId === "max-three-deduped") return <SelectedCardCountVisual count={3} />;
  if (optionId === "max-four-deduped") return <SelectedCardCountVisual count={4} />;
  if (optionId === "max-five-deduped") return <SelectedCardCountVisual count={5} />;
  if (optionId === "exact-block-pause-status") return <ExactCalculationStatusVisual />;
  if (optionId === "compact-pause-status") return <ExactCalculationStatusVisual compact />;
  if (optionId === "mode-score-dominance") return <ModeRecommendationVisual />;
  if (optionId === "withhold-partial-recommendation") return <ModeRecommendationVisual withhold />;
  if (optionId === "period-details-only") return <PeriodDetailsOnlyVisual />;
  return <HideRedundantPeriodVisual />;
}

export default function PlanningOptimizationCardsReviewPage() {
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<PlanningOptimizationCardsReviewSelection>(
    () => createDefaultPlanningOptimizationCardsReviewSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PLANNING_OPTIMIZATION_CARDS_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizePlanningOptimizationCardsReviewSelection(JSON.parse(raw)));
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
        PLANNING_OPTIMIZATION_CARDS_REVIEW_STORAGE_KEY,
        JSON.stringify(selection),
      );
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(
    () => buildPlanningOptimizationCardsReviewPrompt(selection),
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
    setStatusMessage(enabled ? "Решение добавлено в prompt." : "Решение исключено из prompt.");
  };

  const resetSelection = () => {
    setSelection(createDefaultPlanningOptimizationCardsReviewSelection());
    setStatusMessage("Согласованные решения сохранены; остальные выборы и комментарии очищены.");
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
    const textarea = selectEntirePrompt();
    if (!textarea || selectedCount === 0) return;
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
    <div className="min-h-screen overflow-x-clip bg-[#f5f6f8] text-slate-950">
      <a
        href="#planning-optimization-cards-review-main"
        className="sr-only fixed left-3 top-3 z-50 rounded bg-black px-3 py-2 text-sm text-white focus:not-sr-only"
      >
        Перейти к содержанию
      </a>

      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold">GanttBB · согласование карточек расчёта</div>
            <div className="mt-0.5 text-[11px] text-slate-500">Учебный проект · run planning-demo-cards</div>
          </div>
          <p className="text-xs text-slate-500">Обезличенный исторический пример; ссылка на реальный проект не публикуется.</p>
        </div>
      </header>

      <main id="planning-optimization-cards-review-main" className="mx-auto max-w-[1240px] space-y-5 px-4 py-6 sm:px-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="max-w-4xl">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700">
              Продуктовый checkpoint · рабочий UI ещё не изменён
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              Компактная карточка показывает влияние варианта на весь проект
            </h1>
            <p className="mt-3 text-sm leading-6 text-slate-700">
              Связь с charter: руководитель должен до применения понять срок, стоимость, ограничения и безопасность варианта. Здесь согласуются только вид карточки и число результатов на первом экране.
            </p>
          </div>
          <div className="mt-4 grid gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-3"><b>Человеческий итог:</b> что изменится и что останется прежним</div>
            <div className="rounded-lg bg-slate-50 p-3"><b>Одинаковый scope:</b> весь проект и дельта к текущему плану</div>
            <div className="rounded-lg bg-slate-50 p-3"><b>Первый экран:</b> только уникальные варианты для решения</div>
          </div>
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-950">
            <FileLock2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Review сохраняет только ваш выбор и комментарии в localStorage этого браузера. Проект, SQLite, расчёт и production не меняются.
          </div>
          <nav className="mt-4 flex flex-wrap gap-2" aria-label="Перейти к макету">
            <a href="#full-preview-mockup" className={`inline-flex min-h-11 items-center rounded-md bg-black px-4 text-xs font-semibold text-white ${focusRing}`}>Посмотреть весь preview</a>
            <a href="#specific-card-mockup" className={`inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold ${focusRing}`}>Посмотреть конкретную карточку</a>
          </nav>
        </section>

        <section id="full-preview-mockup" className="scroll-mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="full-preview-title">
          <div className="mb-4 max-w-4xl">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-700">Макет после изменения · весь preview</div>
            <h2 id="full-preview-title" className="mt-2 text-xl font-semibold">Так будет выглядеть весь экран расчёта</h2>
            <p className="mt-2 text-xs leading-5 text-slate-600">Сохранены реальная шапка, точный статус расчёта и режим «Баланс». Четыре роли свернулись в три карточки, потому что рекомендация одновременно является самым быстрым вариантом.</p>
          </div>
          <FullPreviewAfterMockup />
        </section>

        <section id="specific-card-mockup" className="scroll-mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="specific-card-title">
          <div className="mb-4 max-w-4xl">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-700">Макет после изменения · одна карточка</div>
            <h2 id="specific-card-title" className="mt-2 text-xl font-semibold">Так будет выглядеть выбранный вариант крупно</h2>
            <p className="mt-2 text-xs leading-5 text-slate-600">Карточка отвечает только на три вопроса: что пересчитано, что изменится и можно ли применять результат.</p>
          </div>
          <SpecificCardAfterMockup />
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="verified-figures-title">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <div>
              <h2 id="verified-figures-title" className="text-lg font-semibold">Проверка цифр</h2>
              <p className="mt-1 text-xs leading-5 text-slate-600">Цифры ниже воспроизведены из revision 10 и dry-run того же выбранного schedule. Run частичный, поэтому это точный preview, но ещё не применяемый план.</p>
            </div>
          </div>
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr><th className="px-3 py-2">Что сравниваем</th><th className="px-3 py-2">Текущий план</th><th className="px-3 py-2">Вариант</th><th className="px-3 py-2">Дельта / смысл</th></tr>
              </thead>
              <tbody>
                <tr className="border-t border-slate-200"><td className="px-3 py-2 font-semibold">Плановая стоимость всего проекта</td><td className="px-3 py-2">$20 670,72</td><td className="px-3 py-2">$20 538,76</td><td className="px-3 py-2 text-emerald-800">−$131,96</td></tr>
                <tr className="border-t border-slate-200"><td className="px-3 py-2 font-semibold">Плановая стоимость в выбранном интервале</td><td className="px-3 py-2">$1 290,78</td><td className="px-3 py-2">$1 311,34</td><td className="px-3 py-2">+$20,56 · отдельный scope</td></tr>
                <tr className="border-t border-slate-200"><td className="px-3 py-2 font-semibold">Пересчитанный остаток</td><td className="px-3 py-2">—</td><td className="px-3 py-2">$3 198,60</td><td className="px-3 py-2">не является полной стоимостью проекта</td></tr>
                <tr className="border-t border-slate-200"><td className="px-3 py-2 font-semibold">Выбор режима «Баланс»</td><td className="px-3 py-2">Текущая политика · 1,816</td><td className="px-3 py-2">WIP 13–15 · 1,683</td><td className="px-3 py-2 text-emerald-800">WIP 13–15 быстрее при той же основной стоимости</td></tr>
                <tr className="border-t border-slate-200"><td className="px-3 py-2 font-semibold">Объём пересчёта</td><td className="px-3 py-2">—</td><td className="px-3 py-2">477 задач</td><td className="px-3 py-2">это не длительность</td></tr>
              </tbody>
            </table>
          </div>
          <details className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <summary className={`cursor-pointer font-semibold ${focusRing}`}>Техническое основание проверки</summary>
            <p className="mt-2 leading-5 text-slate-600">Fresh isolated checkpoint: paused_progress / partial_valid / partial; capWasPauseReason=true; 8 кандидатов, 8 попыток перестроения, 8 проходов уплотнения, 0 продолжений. WIP 13 имеет balance-score 1,683 против 1,816 у period-current-policy. Реализация выбирает WIP 13–15 через общий mode-selector, а не жёсткий fallback.</p>
          </details>
        </section>

        <section aria-label="Решения для согласования" className="space-y-5">
          {planningOptimizationCardsReviewItems.map((item, index) => {
            const enabled = selection.enabledItemIds.includes(item.id);
            const selectedOption = selection.optionByItemId[item.id];
            return (
              <article key={item.id} className={`overflow-hidden rounded-xl border bg-white shadow-sm ${enabled ? "border-amber-400 ring-1 ring-amber-300" : "border-slate-200"}`}>
                <div className="border-b border-slate-200 p-5 sm:p-6">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение {index + 1} из {planningOptimizationCardsReviewItems.length}</div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-semibold">{item.title}</h2>
                        {item.ownerApproved ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-1 text-[9px] font-bold uppercase text-emerald-900"><CheckCircle2 className="h-3 w-3" aria-hidden="true" />Согласовано</span> : null}
                      </div>
                      <p className="mt-2 max-w-4xl text-xs leading-5 text-slate-600"><b>Что затронет:</b> {item.scope}</p>
                      {item.ownerApprovalNote ? <p className="mt-2 max-w-4xl text-[10px] leading-4 text-emerald-800">{item.ownerApprovalNote}</p> : null}
                    </div>
                    <label className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs font-semibold ${enabled ? "border-amber-400 bg-[#fff3a3]" : "border-slate-300 bg-white"}`}>
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(event) => updateEnabled(item.id, event.target.checked)}
                        className={`h-5 w-5 accent-black ${focusRing}`}
                      />
                      Взять в работу
                    </label>
                  </div>
                  <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(260px,0.42fr)_minmax(0,1.58fr)]">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Сейчас</div>
                      <p className="mt-2 text-xs leading-5 text-slate-700">{item.current}</p>
                      <details className="mt-3 text-[10px] leading-4 text-slate-500">
                        <summary className={`cursor-pointer font-semibold ${focusRing}`}>Источник/runtime evidence</summary>
                        <p className="mt-1">{item.source}</p>
                      </details>
                    </div>
                    <div className="min-w-0 rounded-lg border border-dashed border-slate-300 bg-[#fafafa] p-3 sm:p-4">
                      <CurrentVisual itemId={item.id} />
                    </div>
                  </div>
                </div>

                <div className="space-y-4 p-5 sm:p-6">
                  {item.options.map((option, optionIndex) => (
                    <label key={option.id} className={`block min-w-0 cursor-pointer overflow-hidden rounded-lg border ${selectedOption === option.id ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200"} ${!enabled ? "opacity-75" : ""}`}>
                      <div className="flex gap-3 p-4">
                        <input
                          type="radio"
                          name={`planning-optimization-cards-${item.id}`}
                          value={option.id}
                          checked={selectedOption === option.id}
                          disabled={!enabled}
                          onChange={() => setSelection((current) => ({
                            ...current,
                            optionByItemId: { ...current.optionByItemId, [item.id]: option.id },
                          }))}
                          className={`mt-0.5 h-5 w-5 shrink-0 accent-black ${focusRing}`}
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold">Вариант {optionIndex + 1}: {option.title}</span>
                            {option.recommended ? <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase">Рекомендую</span> : null}
                          </div>
                          <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                        </div>
                      </div>
                      <div className="min-w-0 border-y border-slate-200 bg-slate-50 p-3 sm:p-4">
                        <OptionVisual optionId={option.id} />
                      </div>
                      <div className="grid gap-2 p-4 text-[11px] leading-5 text-slate-600 sm:grid-cols-2">
                        <div><b>Плюс:</b> {option.benefit}</div>
                        <div><b>Компромисс:</b> {option.tradeoff}</div>
                      </div>
                    </label>
                  ))}
                </div>

                <div className="border-t border-slate-200 px-5 py-4 sm:px-6">
                  <label htmlFor={`comment-${item.id}`} className="text-xs font-semibold">Комментарий владельца к решению</label>
                  <textarea
                    id={`comment-${item.id}`}
                    value={selection.commentByItemId[item.id] ?? ""}
                    onChange={(event) => setSelection((current) => ({
                      ...current,
                      commentByItemId: { ...current.commentByItemId, [item.id]: event.target.value },
                    }))}
                    rows={2}
                    maxLength={2000}
                    placeholder="Можно оставить пустым"
                    className={`mt-2 w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-base leading-6 text-black sm:text-sm ${focusRing}`}
                  />
                </div>
              </article>
            );
          })}
        </section>

        <section className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="prompt-title">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">Ваш выбор · {selectedCount} из {planningOptimizationCardsReviewItems.length}</div>
              <h2 id="prompt-title" className="mt-2 text-xl font-semibold text-black">Готовый prompt для нового чата</h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-700">Отметьте «Взять в работу» у нужных решений, выберите ровно один вариант и при необходимости добавьте комментарий.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={resetSelection} className={`min-h-11 rounded-md border border-slate-300 px-3 text-xs font-semibold transition-transform active:scale-[0.96] ${focusRing}`}>Очистить</button>
              <button type="button" onClick={copyPrompt} disabled={selectedCount === 0} className={`min-h-11 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black transition-transform active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}>Скопировать prompt</button>
            </div>
          </div>
          <label htmlFor="implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea
            id="implementation-prompt"
            aria-label="Prompt для реализации"
            ref={promptRef}
            readOnly
            value={prompt}
            rows={Math.min(30, Math.max(12, prompt.split("\n").length))}
            className={`mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black shadow-inner ${focusRing}`}
          />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">
            {statusMessage || (hydrated ? "Выбор и комментарии сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}
          </div>
        </section>

        <section className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs leading-5 text-slate-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span><b>Следующий шаг:</b> скопированный prompt является точным scope реализации. До его отправки меняется только этот review-экран.</span>
        </section>
      </main>
    </div>
  );
}
