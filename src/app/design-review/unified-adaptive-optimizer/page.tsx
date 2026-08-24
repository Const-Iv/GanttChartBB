"use client";

import Image from "next/image";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Eye,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  buildUnifiedAdaptiveOptimizerReviewPrompt,
  createDefaultUnifiedAdaptiveOptimizerReviewSelection,
  normalizeUnifiedAdaptiveOptimizerReviewSelection,
  UNIFIED_ADAPTIVE_OPTIMIZER_REVIEW_STORAGE_KEY,
  unifiedAdaptiveOptimizerReviewItems,
  type UnifiedAdaptiveOptimizerReviewItem,
  type UnifiedAdaptiveOptimizerReviewSelection,
} from "@/lib/design-review/unifiedAdaptiveOptimizerReview";

const focusClassName =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const pressClassName =
  "transition-transform active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100";

type PreviewContext = "scenario" | "period";

function StaticButton({
  children,
  primary = false,
  disabled = false,
}: {
  children: React.ReactNode;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <span
      className={`inline-flex min-h-8 items-center justify-center rounded-md px-3 text-[11px] font-semibold ${
        disabled
          ? "border border-slate-200 bg-slate-100 text-slate-400"
          : primary
            ? "bg-[#ffd200] text-black"
            : "border border-slate-300 bg-white text-slate-800"
      }`}
    >
      {children}
    </span>
  );
}

function AppChrome({
  context,
  basePath,
}: {
  context: PreviewContext;
  basePath: string;
}) {
  const tabs = ["Гант", "Таймлайн", "Каталог", "Бюджет", "Планирование", "Аналитика"];
  return (
    <div className="absolute inset-0 overflow-hidden bg-white text-[11px] text-slate-700">
      <div className="grid h-[102px] grid-cols-[210px_1fr] border-b border-slate-200 bg-white">
        <div className="row-span-2 flex items-center gap-3 border-r border-slate-100 px-5">
          <Image
            src={`${basePath}/logo-bb.png`}
            alt=""
            width={96}
            height={38}
            className="h-10 w-auto object-contain"
          />
          <div className="min-w-0 text-base font-bold text-black">MBA RUS</div>
        </div>
        <div className="flex items-center justify-between gap-3 px-4 pt-2">
          <div className="flex h-10 flex-1 items-center rounded-md border border-slate-200 px-1">
            {tabs.map((tab) => {
              const active = context === "period" ? tab === "Планирование" : false;
              return (
                <span
                  key={tab}
                  className={`rounded px-3 py-2 ${active ? "bg-[#ffd200] font-semibold text-black" : ""}`}
                >
                  {tab}
                </span>
              );
            })}
          </div>
          <div className="flex h-10 items-center rounded-md border border-slate-200 px-1">
            {context === "scenario" && (
              <span className="rounded bg-[#ffd200] px-3 py-2 font-semibold text-black">
                Сценарии
              </span>
            )}
            {context === "period" && <span className="px-3 py-2">Сценарии</span>}
          </div>
        </div>
        <div className="flex items-center gap-2 px-4 pb-2">
          <span className="rounded bg-emerald-100 px-3 py-2 font-semibold text-emerald-900">
            ✓ Расчёт актуален
          </span>
          <span className="text-slate-500">✓ Сохранено</span>
          <span className="ml-3">Старт: <b className="text-black">23.04.2026</b></span>
          <span className="rounded bg-red-50 px-3 py-2 text-red-700">
            Дедлайн: <b>16.09.2026</b>
          </span>
        </div>
      </div>

      {context === "scenario" ? <ScenarioBackdrop /> : <PeriodBackdrop />}
    </div>
  );
}

function ScenarioBackdrop() {
  return (
    <div className="space-y-4 p-6">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-black">Сценарии оценки</h3>
        <div className="flex gap-2">
          <StaticButton>Текущий проект как план</StaticButton>
          <StaticButton primary>+ Новый сценарий</StaticButton>
        </div>
      </div>
      <div className="text-xs font-medium text-slate-600">
        Сохранённые сценарии (выберите для сравнения)
      </div>
      {["Demo / дедлайн к запуску", "Demo / мягкий бюджет"].map((name) => (
        <div
          key={name}
          className="flex items-center justify-between rounded-md border border-[#d4b000] bg-[#fff8cc] px-4 py-3"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-4 w-4 items-center justify-center rounded-sm bg-[#d4b000] text-[10px] text-white">
              ✓
            </span>
            <div>
              <div className="font-semibold text-black">{name}</div>
              <div className="text-[10px] text-slate-500">23.04.2026</div>
            </div>
          </div>
          <div className="flex gap-2 text-slate-500">
            <span>▣</span><span>□</span><span>＋</span><span>♲</span>
          </div>
        </div>
      ))}
      <div className="overflow-hidden rounded-md border border-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
          <b className="text-black">Сравнение</b>
          <StaticButton>Оптимизировать выбранный</StaticButton>
        </div>
        <div className="grid grid-cols-[1.4fr_repeat(4,1fr)] bg-slate-100 px-4 py-2 text-[10px] font-semibold text-slate-600">
          <span>Сценарий</span><span>Финиш</span><span>Раб. дни</span><span>Бюджет</span><span>Команда</span>
        </div>
        <div className="grid grid-cols-[1.4fr_repeat(4,1fr)] px-4 py-3 text-black">
          <b>Demo / дедлайн к запуску</b><span>12.05.26</span><span>7</span><span>$11,105</span><span>8 чел</span>
        </div>
      </div>
    </div>
  );
}

function PeriodBackdrop() {
  return (
    <div className="space-y-4 p-6">
      <h3 className="text-base font-semibold text-black">Планирование периода</h3>
      <div className="grid grid-cols-4 gap-1">
        {["1 Период", "2 Ограничения", "3 Preview", "4 Утверждение"].map((step, index) => (
          <div
            key={step}
            className={`rounded-md border px-3 py-2 font-semibold ${index < 2 ? "border-[#ffd200] bg-[#ffd200] text-black" : "border-slate-200 bg-white text-slate-400"}`}
          >
            {step}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[1.35fr_.95fr] gap-3 rounded-md border border-slate-200 p-3">
        <div>
          <div className="flex gap-2">
            <span className="rounded border border-slate-200 px-2 py-1">Отчётная неделя</span>
            <span className="rounded bg-black px-2 py-1 text-white">Отчётный цикл</span>
            <span className="rounded border border-slate-200 px-2 py-1">Отчётный квартал</span>
          </div>
          <div className="mt-3 rounded bg-slate-50 px-3 py-2">
            Диапазон&nbsp;&nbsp; <b className="text-black">29.04.2026 — 26.05.2026</b>
          </div>
        </div>
        <div className="rounded border border-slate-200 p-3">
          <b className="text-black">☑ Фиксировать всё до выбранной даты</b>
          <p className="mt-1 text-[10px] text-slate-500">Прошлое остаётся без изменений.</p>
        </div>
      </div>
      <div className="rounded-md border border-slate-200 p-4">
        <div className="flex justify-between"><b className="text-black">Правило потока (WIP)</b><span className="rounded bg-black px-2 py-1 text-white">Текущий WIP: 5</span></div>
        <div className="mt-3 h-9 rounded border border-slate-200 bg-slate-50" />
      </div>
      <div className="rounded-md border border-slate-200 p-4">
        <b className="text-black">Бюджет периода</b>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {["29.04—05.05", "06.05—12.05", "13.05—19.05"].map((period) => (
            <div key={period} className="rounded bg-slate-50 px-3 py-3">{period}</div>
          ))}
        </div>
      </div>
    </div>
  );
}

function DialogHeader({ context, separate }: { context: PreviewContext; separate: boolean }) {
  return (
    <div className="flex min-h-16 items-center justify-between border-b border-slate-200 px-5 py-3">
      <div>
        <div className="text-base font-semibold text-black">
          {separate
            ? "Расчёт плана"
            : context === "scenario"
              ? "Оптимизация сценария: Demo / дедлайн к запуску"
              : "Проверка плана перед утверждением"}
        </div>
        <div className="mt-1 text-[11px] text-slate-500">
          {context === "scenario"
            ? "Изменяется только копия сценария. Каталог, ставки и доступность остаются прежними."
            : "Прошлые и завершённые задачи зафиксированы. Активный проект пока не меняется."}
        </div>
      </div>
      <StaticButton>{separate ? "← Назад" : "Закрыть"}</StaticButton>
    </div>
  );
}

function CurrentMockup({ itemId, context }: { itemId: string; context: PreviewContext }) {
  if (itemId === "calculation-place") {
    return context === "scenario" ? (
      <div className="space-y-3 p-4">
        <div className="grid grid-cols-3 gap-2">
          {["По сроку", "По бюджету", "Баланс"].map((label, index) => (
            <div key={label} className={`rounded-md border p-3 ${index === 2 ? "border-black bg-black text-white" : "border-slate-200"}`}>
              <b>{label}</b><div className="mt-1 text-[10px] opacity-70">{index === 0 ? "Ищет более ранний финиш" : index === 1 ? "Снижает стоимость команды" : "Компромисс бюджета и срока"}</div>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between rounded-md border border-slate-200 p-3">
          <span className="text-slate-500">Сначала выберите цель, затем запустите расчёт.</span>
          <StaticButton primary>Оптимизировать</StaticButton>
        </div>
        <div className="rounded-md border border-slate-200 p-4 text-slate-500">Результаты появятся после запуска оптимизации.</div>
      </div>
    ) : (
      <PeriodCurrentSummary />
    );
  }

  if (itemId === "progress-and-pause") {
    return (
      <div className="space-y-3 p-4">
        <div className="rounded-md border border-slate-200 p-4 text-slate-500">
          {context === "scenario" ? "Идёт оптимизация…" : "Строим preview плана…"}
        </div>
        <div className="rounded-md border border-slate-200 p-4 text-slate-500">
          Отдельного прогресса, паузы и продолжения с того же места сейчас нет.
        </div>
      </div>
    );
  }

  if (itemId === "no-better-result") {
    return (
      <div className="p-4">
        <div className="rounded-md border border-slate-200 p-4 leading-5 text-slate-600">
          Альтернативы, улучшающие баланс срока и бюджета, не найдены. Главный ограничитель:
          Контент; доступные без изменения каталога рычаги уже проверены.
        </div>
      </div>
    );
  }

  if (itemId === "compare-results") {
    return (
      <div className="space-y-3 p-4">
        <div className="grid grid-cols-3 gap-2">
          {["По сроку", "По бюджету", "Баланс"].map((label, index) => (
            <div key={label} className={`rounded-md border p-3 ${index === 2 ? "border-black bg-black text-white" : "border-slate-200"}`}>
              <b>{label}</b>
            </div>
          ))}
        </div>
        <div className="rounded-md border border-slate-200 p-4 text-slate-500">
          Цель выбирается до запуска. Единого сравнения с текущим планом пока нет.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4">
      <div className="rounded-md border border-slate-200 p-4 text-slate-600">
        Результат показан, но экран не объясняет единым правилом, завершён ли поиск и изменится ли проект.
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
        <StaticButton>Отмена</StaticButton>
        <StaticButton primary>{context === "scenario" ? "Копировать вариант в сценарии" : "Утвердить план периода"}</StaticButton>
      </div>
    </div>
  );
}

function PeriodCurrentSummary() {
  return (
    <div className="space-y-3 p-4">
      <div className="flex items-center gap-2 border-y border-amber-200 bg-amber-50 px-3 py-3 text-amber-900">
        <TriangleAlert className="h-4 w-4" aria-hidden="true" />
        <b>Есть риски</b><span>План можно утвердить, но сначала проверьте отмеченные риски.</span>
      </div>
      <div className="grid grid-cols-4 divide-x divide-slate-200 rounded-md border border-slate-200">
        {[
          ["Задачи", "8 → 9"],
          ["Срок проекта", "12.06.26 → 03.06.26"],
          ["Бюджет", "$10,297.86 → $12,703.20"],
          ["Команда", "7 → 8"],
        ].map(([label, value]) => (
          <div key={label} className="p-3"><div className="text-[9px] uppercase text-slate-500">{label}</div><b className="mt-1 block text-black">{value}</b></div>
        ))}
      </div>
      <div className="rounded-md border border-slate-200 p-4"><b className="text-black">Почему изменился весь хвост</b><p className="mt-1 text-slate-600">Пересчитаны 16 незавершённых задач.</p></div>
    </div>
  );
}

function ProposedMockup({
  itemId,
  optionId,
  context,
}: {
  itemId: string;
  optionId: string;
  context: PreviewContext;
}) {
  if (itemId === "calculation-place") {
    const separate = optionId === "separate-workspace";
    return (
      <div className="grid min-h-[350px] grid-cols-[190px_1fr]">
        {separate && (
          <div className="border-r border-slate-200 bg-slate-50 p-4">
            <div className="text-[10px] uppercase tracking-wide text-slate-500">Расчёт плана</div>
            {["1. Исходные условия", "2. Ход расчёта", "3. Варианты", "4. Проверка"].map((step, index) => (
              <div key={step} className={`mt-2 rounded-md px-3 py-2 ${index === 1 ? "bg-black text-white" : "bg-white text-slate-600"}`}>{step}</div>
            ))}
          </div>
        )}
        <div className={separate ? "p-4" : "col-span-2 p-4"}>
          <div className="rounded-md border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div><b className="text-black">Расчёт будущего плана</b><div className="mt-1 text-[10px] text-slate-500">{context === "scenario" ? "Сценарий: Demo / дедлайн к запуску" : "Период: 29.04—26.05 · прошлое зафиксировано"}</div></div>
              <span className="rounded bg-sky-50 px-2 py-1 text-sky-800">Готов к запуску</span>
            </div>
            <div className="grid grid-cols-3 gap-2 p-4">
              {[["1", "Проверяем ограничения"], ["2", "Ищем допустимые варианты"], ["3", "Сравниваем результат"]].map(([n, text]) => (
                <div key={n} className="rounded-md bg-slate-50 p-3"><b className="text-black">{n}</b><div className="mt-1 text-slate-600">{text}</div></div>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 p-4">
              <span className="text-slate-500">Проект не изменится, пока вы не подтвердите готовый результат.</span>
              <StaticButton primary>Начать расчёт</StaticButton>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (itemId === "progress-and-pause") {
    const compact = optionId === "compact-status-with-details";
    return (
      <div className="space-y-3 p-4">
        <div className="rounded-md border border-sky-200 bg-sky-50 p-4">
          <div className="flex items-start justify-between gap-4">
            <div><b className="text-sky-950">Расчёт остановился после улучшения</b><p className="mt-1 text-sky-800">Результат сохранён. Продолжение начнётся с этого же места.</p></div>
            <span className="rounded bg-white px-2 py-1 text-sky-900">Пауза</span>
          </div>
          {compact ? (
            <div className="mt-4 flex items-center gap-3"><div className="h-2 flex-1 overflow-hidden rounded bg-sky-100"><div className="h-full w-[68%] bg-sky-600" /></div><b className="text-sky-950">68%</b><span className="underline">Как шёл расчёт</span></div>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded bg-white p-3"><div className="flex justify-between"><span>Проверка перестроений</span><b>50 из 50</b></div><div className="mt-2 h-2 overflow-hidden rounded bg-slate-100"><div className="h-full w-full bg-sky-600" /></div></div>
              <div className="rounded bg-white p-3"><div className="flex justify-between"><span>Уплотнение плана</span><b>8 из 8</b></div><div className="mt-2 h-2 overflow-hidden rounded bg-slate-100"><div className="h-full w-full bg-sky-600" /></div></div>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between rounded-md border border-slate-200 p-3">
          <label className="flex items-center gap-2"><span className="h-4 w-4 rounded border border-slate-400 bg-white" /> Продолжать автоматически, пока есть улучшение</label>
          <div className="flex gap-2"><StaticButton><Pause className="mr-1 h-3 w-3" aria-hidden="true" />Остановить</StaticButton><StaticButton primary><Play className="mr-1 h-3 w-3" aria-hidden="true" />Продолжить расчёт</StaticButton></div>
        </div>
        <div className="text-[10px] text-slate-500">Числа 50/50 и 8/8 взяты из согласованных граничных сценариев плана, а не придуманы для макета.</div>
      </div>
    );
  }

  if (itemId === "no-better-result") {
    const table = optionId === "highlight-inside-table";
    return table ? (
      <div className="p-4">
        <div className="overflow-hidden rounded-md border border-slate-200">
          <div className="grid grid-cols-[1.4fr_1fr_1fr_.8fr] bg-slate-100 px-3 py-2 font-semibold"><span>Что ограничивает</span><span>Где видно</span><span>Влияние</span><span>Действие</span></div>
          {["Контент · 2 задачи", "Дизайн · 1 задача"].map((name, index) => (
            <div key={name} className={`grid grid-cols-[1.4fr_1fr_1fr_.8fr] items-center px-3 py-3 ${index === 0 ? "border-l-4 border-amber-400 bg-amber-50" : "border-t border-slate-200"}`}><b className="text-black">{name}</b><span>{index === 0 ? "Нет свободной мощности" : "Зависимость не завершена"}</span><span>{index === 0 ? "Срок не сокращается" : "Ожидание"}</span><span className="underline">Открыть</span></div>
          ))}
        </div>
      </div>
    ) : (
      <div className="p-4">
        <div className="rounded-md border border-amber-300 bg-amber-50 p-4">
          <div className="flex gap-3"><TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" /><div><b className="text-base text-amber-950">Лучше не получилось из-за загрузки команды «Контент»</b><p className="mt-2 leading-5 text-amber-900">Две задачи стоят в одной очереди у недоступного исполнителя. Все разрешённые перестановки уже проверены; дополнительный запуск без изменения ограничения не даст нового результата.</p><div className="mt-3 flex gap-2"><StaticButton primary>Открыть загрузку команды</StaticButton><StaticButton>Посмотреть затронутые задачи</StaticButton></div></div></div>
        </div>
      </div>
    );
  }

  if (itemId === "compare-results") {
    const cards = optionId === "result-cards";
    const scenarioRows = [
      ["Текущий план", "12.05.26", "$11,105", "Узкое место: Контент"],
      ["Demo / мягкий бюджет", "12.05.26", "$11,105", "Без улучшения"],
    ];
    const periodRows = [
      ["Текущий план", "12.06.26", "$10,297.86", "Команда: 7"],
      ["Preview периода", "03.06.26", "$12,703.20", "Команда: 8"],
    ];
    const rows = context === "scenario" ? scenarioRows : periodRows;
    return (
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between"><div className="flex gap-1">{["Срок", "Бюджет", "Баланс"].map((mode, index) => <span key={mode} className={`rounded px-3 py-2 ${index === 2 ? "bg-black text-white" : "border border-slate-200 bg-white"}`}>{mode}</span>)}</div><span className="text-slate-500">Переключатель не запускает новый расчёт</span></div>
        {cards ? (
          <div className="grid grid-cols-2 gap-3">{rows.map((row, index) => <div key={row[0]} className={`rounded-md border p-4 ${index === 1 ? "border-[#d4b000] bg-[#fff8cc]" : "border-slate-200"}`}><div className="flex justify-between"><b className="text-black">{row[0]}</b>{index === 1 && <span className="rounded bg-[#ffd200] px-2 py-1">Рекомендуем</span>}</div><div className="mt-4 grid grid-cols-2 gap-3"><div><span className="text-slate-500">Финиш</span><b className="mt-1 block text-black">{row[1]}</b></div><div><span className="text-slate-500">Бюджет</span><b className="mt-1 block text-black">{row[2]}</b></div></div><div className="mt-3 border-t border-slate-200 pt-3">{row[3]}</div></div>)}</div>
        ) : (
          <div className="overflow-hidden rounded-md border border-slate-200"><div className="grid grid-cols-[1.3fr_.8fr_.9fr_1.2fr_.7fr] bg-slate-100 px-3 py-2 font-semibold"><span>Вариант</span><span>Финиш</span><span>Бюджет</span><span>Риск / изменение</span><span></span></div>{rows.map((row, index) => <div key={row[0]} className={`grid grid-cols-[1.3fr_.8fr_.9fr_1.2fr_.7fr] items-center px-3 py-3 ${index === 1 ? "border-l-4 border-[#d4b000] bg-[#fff8cc]" : "border-b border-slate-200"}`}><b className="text-black">{row[0]}</b><span>{row[1]}</span><span>{row[2]}</span><span>{row[3]}</span><span>{index === 1 ? "Выбрано" : "Основа"}</span></div>)}</div>
        )}
        <div className="text-[10px] text-slate-500">Значения перенесены из текущего task-preview. Макет предлагает расположение, а не новые расчётные данные.</div>
      </div>
    );
  }

  const separateCheck = optionId === "separate-final-check";
  return separateCheck ? (
    <div className="p-4">
      <div className="mx-auto max-w-2xl rounded-md border border-slate-200 p-5">
        <h4 className="text-base font-semibold text-black">Финальная проверка результата</h4>
        <p className="mt-1 text-slate-500">Перед применением система ещё раз проверит три условия.</p>
        <div className="mt-4 space-y-2">{[["✓", "Результат относится к текущей версии проекта"], ["✓", "Все ограничения соблюдены"], ["—", "Поиск полностью завершён"]].map(([mark, text], index) => <div key={text} className={`flex items-center gap-3 rounded-md p-3 ${index === 2 ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900"}`}><b>{mark}</b><span>{text}</span></div>)}</div>
        <div className="mt-5 flex justify-end gap-2"><StaticButton>Вернуться к черновику</StaticButton><StaticButton disabled>{context === "scenario" ? "Создать сценарий" : "Утвердить план периода"}</StaticButton></div>
      </div>
    </div>
  ) : (
    <div className="flex min-h-[350px] flex-col justify-between p-4">
      <div className="rounded-md border border-amber-300 bg-amber-50 p-4"><b className="text-amber-950">Есть допустимый черновик, но поиск ещё не завершён</b><p className="mt-1 text-amber-900">Активный проект не изменён. Черновик можно открыть с другого устройства и продолжить с этой точки.</p></div>
      <div className="grid grid-cols-3 gap-3">{[["Актуальность", "Текущая версия"], ["Ограничения", "Соблюдены"], ["Полнота", "Поиск не завершён"]].map(([label, value], index) => <div key={label} className={`rounded-md border p-3 ${index === 2 ? "border-amber-200 bg-amber-50" : "border-emerald-200 bg-emerald-50"}`}><span className="text-slate-500">{label}</span><b className="mt-1 block text-black">{value}</b></div>)}</div>
      <div className="flex items-center justify-between border-t border-slate-200 pt-4"><div><b className="text-black">Проект не изменён</b><div className="mt-1 text-slate-500">Применение станет доступно после полной проверки.</div></div><div className="flex gap-2"><StaticButton>Сохранить черновик</StaticButton><StaticButton primary>Продолжить расчёт</StaticButton><StaticButton disabled>{context === "scenario" ? "Создать сценарий" : "Утвердить план"}</StaticButton></div></div>
    </div>
  );
}

function GanttMockup({
  item,
  previewChoice,
  context,
  basePath,
}: {
  item: UnifiedAdaptiveOptimizerReviewItem;
  previewChoice: string;
  context: PreviewContext;
  basePath: string;
}) {
  const current = previewChoice === "current";
  const separate = previewChoice === "separate-workspace";
  return (
    <div className="overflow-x-auto overscroll-x-contain rounded-xl border border-slate-300 bg-slate-200 shadow-[0_10px_30px_rgba(15,23,42,0.12)]" aria-label={`Макет GanttBB: ${current ? "как сейчас" : "предлагаемый вариант"}`}>
      <div className="flex min-w-[1080px] items-center justify-between border-b border-slate-300 bg-white px-4 py-2 text-[11px]">
        <b className="text-black">{current ? "Как выглядит сейчас" : "Предлагаемый вид"}</b>
        <span className="text-slate-500">Каркас и значения сверены с текущим task-preview GanttBB</span>
      </div>
      <div className="relative h-[650px] min-w-[1080px] overflow-hidden bg-white">
        <AppChrome context={context} basePath={basePath} />
        <div className="absolute inset-0 bg-black/35" />
        <section
          className={`absolute overflow-hidden bg-white shadow-[0_18px_50px_rgba(0,0,0,0.28)] ${
            context === "period" || separate
              ? "inset-x-4 bottom-4 top-[118px] rounded-lg"
              : "inset-x-[11%] top-[155px] rounded-lg"
          }`}
        >
          <DialogHeader context={context} separate={separate} />
          {current ? (
            <CurrentMockup itemId={item.id} context={context} />
          ) : (
            <ProposedMockup itemId={item.id} optionId={previewChoice} context={context} />
          )}
        </section>
      </div>
    </div>
  );
}

function ReviewDecision({
  item,
  index,
  selection,
  previewChoice,
  context,
  basePath,
  onEnabledChange,
  onOptionChange,
  onPreviewChange,
  onContextChange,
  onCommentChange,
}: {
  item: UnifiedAdaptiveOptimizerReviewItem;
  index: number;
  selection: UnifiedAdaptiveOptimizerReviewSelection;
  previewChoice: string;
  context: PreviewContext;
  basePath: string;
  onEnabledChange: (enabled: boolean) => void;
  onOptionChange: (optionId: string) => void;
  onPreviewChange: (choice: string) => void;
  onContextChange: (context: PreviewContext) => void;
  onCommentChange: (comment: string) => void;
}) {
  const enabled = selection.enabledItemIds.includes(item.id);
  const selectedOptionId = selection.optionByItemId[item.id];

  return (
    <article className="space-y-5">
      <section className="grid gap-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:grid-cols-[minmax(0,1.3fr)_minmax(300px,.7fr)]">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение {index + 1} из {unifiedAdaptiveOptimizerReviewItems.length}</div>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-black">{item.question}</h2>
          <p className="mt-3 text-sm leading-6 text-slate-700"><b>Ситуация:</b> {item.situation}</p>
          <div className="mt-4 rounded-lg border-l-4 border-red-400 bg-red-50 p-4 text-sm leading-6 text-red-950"><b>Что сейчас мешает:</b> {item.problem}</div>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-950">
          <div className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />Что должно стать понятнее</div>
          <p className="mt-2">{item.desiredOutcome}</p>
        </div>
        <details className="lg:col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <summary className="cursor-pointer font-semibold text-slate-800">Техническое основание</summary>
          <p className="mt-3"><b>Текущий экран:</b> {item.currentScreen}</p>
          <p className="mt-2 break-words"><b>Источник:</b> {item.source}</p>
          <p className="mt-2"><b>Что подтверждено:</b> {item.evidence}</p>
        </details>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-black"><Eye className="h-4 w-4" aria-hidden="true" />Посмотрите решение внутри настоящего интерфейса GanttBB</div>
            <p className="mt-1 text-xs leading-5 text-slate-500">На узком экране сам макет прокручивается внутри рамки; страница целиком не уезжает по горизонтали.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-1" aria-label="Контекст макета">
              {(["scenario", "period"] as const).map((value) => (
                <button type="button" key={value} onClick={() => onContextChange(value)} className={`rounded-md px-3 py-2 text-xs font-semibold ${context === value ? "bg-black text-white" : "text-slate-600"} ${focusClassName}`}>{value === "scenario" ? "Сценарии" : "Планирование периода"}</button>
              ))}
            </div>
            <div className="flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-1">
              <button type="button" onClick={() => onPreviewChange("current")} className={`rounded-md px-3 py-2 text-xs font-semibold ${previewChoice === "current" ? "bg-black text-white" : "text-slate-600"} ${focusClassName}`}>Как сейчас</button>
              {item.options.map((option, optionIndex) => (
                <button key={option.id} type="button" onClick={() => onPreviewChange(option.id)} className={`rounded-md px-3 py-2 text-xs font-semibold ${previewChoice === option.id ? "bg-[#ffd200] text-black" : "text-slate-600"} ${focusClassName}`}>Вариант {optionIndex + 1}</button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-4"><GanttMockup item={item} previewChoice={previewChoice} context={context} basePath={basePath} /></div>
      </section>

      <section className="grid gap-3 lg:grid-cols-2">
        {item.options.map((option, optionIndex) => {
          const checked = selectedOptionId === option.id;
          return (
            <label key={option.id} className={`block cursor-pointer rounded-xl border bg-white p-4 shadow-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${checked ? "border-black ring-1 ring-black" : "border-slate-200"}`}>
              <div className="flex gap-3">
                <input type="radio" name={`unified-adaptive-optimizer-${item.id}`} value={option.id} checked={checked} onChange={() => onOptionChange(option.id)} className="mt-1 h-5 w-5 shrink-0 accent-black" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-black">Вариант {optionIndex + 1}. {option.title}</span>{option.recommended && <span className="rounded bg-[#fff3a3] px-2 py-1 text-[10px] font-bold text-slate-700">РЕКОМЕНДУЮ</span>}</div>
                  <p className="mt-2 text-sm leading-6 text-slate-700">{option.summary}</p>
                  <div className="mt-3 grid gap-2 text-xs leading-5 sm:grid-cols-2"><div className="rounded-md bg-emerald-50 p-3 text-emerald-950"><b>Плюс:</b> {option.benefit}</div><div className="rounded-md bg-slate-50 p-3 text-slate-700"><b>Минус:</b> {option.tradeoff}</div></div>
                  <button type="button" onClick={(event) => { event.preventDefault(); onPreviewChange(option.id); }} className={`mt-3 text-xs font-semibold underline underline-offset-4 ${focusClassName}`}>Показать этот макет</button>
                </div>
              </div>
            </label>
          );
        })}
      </section>

      <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:grid-cols-[minmax(280px,.8fr)_minmax(0,1.2fr)]">
        <label className={`flex min-h-20 cursor-pointer items-center gap-3 rounded-lg border p-4 ${enabled ? "border-emerald-400 bg-emerald-50" : "border-slate-300 bg-slate-50"} has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black`}>
          <input type="checkbox" checked={enabled} onChange={(event) => onEnabledChange(event.target.checked)} className="h-5 w-5 shrink-0 accent-black" />
          <span><span className="block text-sm font-semibold text-black">Утвердить выбранный вариант</span><span className="mt-1 block text-xs leading-5 text-slate-600">Только после этой отметки решение попадёт в prompt для реализации.</span></span>
        </label>
        <label className="block rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-800">Что уточнить для реализации <span className="font-normal text-slate-500">(необязательно)</span><textarea value={selection.commentByItemId[item.id] ?? ""} onChange={(event) => onCommentChange(event.target.value)} rows={3} maxLength={2000} placeholder="Например: оставить название кнопки «Продолжить расчёт»." className={`mt-2 w-full max-w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-[14px] font-normal leading-6 text-black ${focusClassName}`} /></label>
      </section>
    </article>
  );
}

export default function UnifiedAdaptiveOptimizerReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<UnifiedAdaptiveOptimizerReviewSelection>(() => createDefaultUnifiedAdaptiveOptimizerReviewSelection());
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [context, setContext] = useState<PreviewContext>("scenario");
  const [previewByItemId, setPreviewByItemId] = useState<Record<string, string>>(() => Object.fromEntries(unifiedAdaptiveOptimizerReviewItems.map((item) => [item.id, item.options.find((option) => option.recommended)?.id ?? item.options[0]?.id ?? "current"])));

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(UNIFIED_ADAPTIVE_OPTIMIZER_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeUnifiedAdaptiveOptimizerReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показаны рекомендации.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(UNIFIED_ADAPTIVE_OPTIMIZER_REVIEW_STORAGE_KEY, JSON.stringify(selection));
    } catch {
      setStatusMessage("Локальное сохранение недоступно. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildUnifiedAdaptiveOptimizerReviewPrompt(selection), [selection]);
  const selectedCount = selection.enabledItemIds.length;
  const activeItem = unifiedAdaptiveOptimizerReviewItems[activeIndex] ?? unifiedAdaptiveOptimizerReviewItems[0];

  const updateEnabled = (itemId: string, enabled: boolean) => {
    setSelection((current) => ({ ...current, enabledItemIds: enabled ? [...new Set([...current.enabledItemIds, itemId])] : current.enabledItemIds.filter((id) => id !== itemId) }));
    setStatusMessage(enabled ? "Решение утверждено и добавлено в prompt." : "Решение исключено из prompt.");
  };

  const updateOption = (itemId: string, optionId: string) => {
    setSelection((current) => ({ ...current, optionByItemId: { ...current.optionByItemId, [itemId]: optionId } }));
    setPreviewByItemId((current) => ({ ...current, [itemId]: optionId }));
    setStatusMessage("Выбранный вариант обновлён и сохранён в этом браузере.");
  };

  const updateComment = (itemId: string, comment: string) => {
    setSelection((current) => ({ ...current, commentByItemId: { ...current.commentByItemId, [itemId]: comment } }));
    setStatusMessage("Комментарий сохранён локально в этом браузере.");
  };

  const resetSelection = () => {
    const defaults = createDefaultUnifiedAdaptiveOptimizerReviewSelection();
    setSelection(defaults);
    setPreviewByItemId(Object.fromEntries(unifiedAdaptiveOptimizerReviewItems.map((item) => [item.id, defaults.optionByItemId[item.id] ?? "current"])));
    setActiveIndex(0);
    setStatusMessage("Выбор и комментарии очищены. Рекомендации оставлены по умолчанию.");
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
      setStatusMessage("Сначала утвердите хотя бы одно решение.");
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
      <a href="#unified-adaptive-optimizer-review-main" className="sr-only fixed left-3 top-3 z-50 rounded-md bg-black px-3 py-2 text-sm font-semibold text-white focus:not-sr-only">Перейти к содержанию</a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3"><a href={`${basePath}/design-review/`} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 ${focusClassName} ${pressClassName}`} aria-label="Назад к design review"><ArrowLeft className="h-4 w-4" aria-hidden="true" /></a><Image src={`${basePath}/logo-bb.png`} alt="Business Booster" width={96} height={38} className="h-9 w-auto object-contain" priority /><div className="min-w-0"><div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">GanttBB · согласование интерфейса</div><div className="truncate text-sm font-semibold text-black">Как будет выглядеть расчёт лучшего плана</div></div></div>
          <div className="flex flex-wrap items-center gap-2 text-[10px]"><span className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5">5 понятных решений</span><span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-emerald-800">Данные проекта не меняются</span></div>
        </div>
      </header>

      <main id="unified-adaptive-optimizer-review-main" className="mx-auto max-w-[1360px] space-y-5 px-3 py-5 sm:px-6 sm:py-7">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(320px,.65fr)] sm:p-6"><div><div className="flex items-center gap-2 text-xs font-semibold text-emerald-800"><ShieldCheck className="h-4 w-4" aria-hidden="true" />Метод расчёта уже согласован</div><h1 className="mt-3 text-2xl font-semibold tracking-tight text-black sm:text-3xl">Здесь вы выбираете только то, как он будет выглядеть и вести себя</h1><p className="mt-3 max-w-3xl text-sm leading-6 text-slate-700">Для каждого решения сначала объяснена реальная проблема, затем показаны два варианта прямо внутри нынешних экранов GanttBB. Внутренние термины спрятаны под «Техническим основанием».</p></div><div className="rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm leading-6 text-sky-950"><b>Как пройти:</b><ol className="mt-2 list-decimal space-y-1 pl-5"><li>Выберите решение сверху.</li><li>Переключите «Сценарии» и «Планирование периода».</li><li>Посмотрите «Как сейчас» и оба варианта.</li><li>Утвердите подходящий вариант.</li></ol></div></div>
        </section>

        <nav className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-2 shadow-sm" aria-label="Решения для согласования"><div className="flex min-w-max gap-2">{unifiedAdaptiveOptimizerReviewItems.map((item, index) => { const active = index === activeIndex; const approved = selection.enabledItemIds.includes(item.id); return <button key={item.id} type="button" onClick={() => setActiveIndex(index)} className={`flex max-w-[260px] items-center gap-3 rounded-lg px-3 py-3 text-left ${active ? "bg-black text-white" : "bg-slate-50 text-slate-700 hover:bg-slate-100"} ${focusClassName}`}><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${approved ? "bg-emerald-500 text-white" : active ? "bg-white text-black" : "bg-white text-slate-700"}`}>{approved ? <Check className="h-4 w-4" aria-hidden="true" /> : index + 1}</span><span className="line-clamp-2 text-xs font-semibold leading-5">{item.question}</span></button>; })}</div></nav>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"><div className="flex rounded-lg border border-slate-200 bg-slate-50 p-1" aria-label="Контекст всех макетов">{(["scenario", "period"] as const).map((value) => <button key={value} type="button" onClick={() => setContext(value)} className={`rounded-md px-4 py-2 text-xs font-semibold ${context === value ? "bg-black text-white" : "text-slate-600"} ${focusClassName}`}>{value === "scenario" ? "Показать в сценариях" : "Показать в планировании периода"}</button>)}</div><div className="text-xs text-slate-500">Выбрано для реализации: <b className="text-black">{selectedCount} из {unifiedAdaptiveOptimizerReviewItems.length}</b></div></div>

        <ReviewDecision item={activeItem} index={activeIndex} selection={selection} previewChoice={previewByItemId[activeItem.id] ?? "current"} context={context} basePath={basePath} onEnabledChange={(enabled) => updateEnabled(activeItem.id, enabled)} onOptionChange={(optionId) => updateOption(activeItem.id, optionId)} onPreviewChange={(choice) => setPreviewByItemId((current) => ({ ...current, [activeItem.id]: choice }))} onContextChange={setContext} onCommentChange={(comment) => updateComment(activeItem.id, comment)} />

        <div className="flex items-center justify-between gap-3"><button type="button" disabled={activeIndex === 0} onClick={() => setActiveIndex((current) => Math.max(0, current - 1))} className={`flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${focusClassName} ${pressClassName}`}><ChevronLeft className="h-4 w-4" aria-hidden="true" />Предыдущее решение</button><button type="button" disabled={activeIndex === unifiedAdaptiveOptimizerReviewItems.length - 1} onClick={() => setActiveIndex((current) => Math.min(unifiedAdaptiveOptimizerReviewItems.length - 1, current + 1))} className={`flex min-h-11 items-center gap-2 rounded-lg bg-black px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40 ${focusClassName} ${pressClassName}`}>Следующее решение<ChevronRight className="h-4 w-4" aria-hidden="true" /></button></div>

        <details className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <summary className={`flex cursor-pointer list-none items-center justify-between gap-3 p-5 ${focusClassName}`}><div><div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"><CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />Готовый prompt для нового чата</div><h2 className="mt-2 text-lg font-semibold text-black">Prompt для реализации</h2><p className="mt-1 text-xs leading-5 text-slate-500">Этот технический текст нужен следующему агенту. Открывайте его после того, как утвердите нужные решения.</p></div><span className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold">Показать</span></summary>
          <div className="space-y-3 border-t border-slate-200 p-5"><textarea ref={promptRef} readOnly value={prompt} aria-label="Prompt для реализации" className={`min-h-96 w-full max-w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-[14px] leading-6 text-black ${focusClassName}`} /><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-h-5 text-xs text-slate-600" role="status" aria-live="polite">{statusMessage || (selectedCount === 0 ? "Пока не утверждено ни одного решения." : `В prompt добавлено решений: ${selectedCount} из ${unifiedAdaptiveOptimizerReviewItems.length}.`)}</div><div className="flex gap-2"><button type="button" onClick={resetSelection} className={`flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold ${focusClassName} ${pressClassName}`}><RotateCcw className="h-4 w-4" aria-hidden="true" />Сбросить выбор</button><button type="button" onClick={() => void copyPrompt()} disabled={selectedCount === 0} className={`flex min-h-11 items-center gap-2 rounded-lg bg-[#ffd200] px-4 py-2 text-sm font-semibold text-black disabled:cursor-not-allowed disabled:opacity-45 ${focusClassName} ${pressClassName}`}><Clipboard className="h-4 w-4" aria-hidden="true" />Скопировать prompt</button></div></div></div>
        </details>
      </main>
    </div>
  );
}
