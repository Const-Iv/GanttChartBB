"use client";

import Image from "next/image";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Clipboard,
  LayoutDashboard,
  MoreHorizontal,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { InterfaceReviewSelection } from "@/lib/design-review/interfaceReview";
import {
  buildSystemReviewBrief,
  createDefaultSystemReviewSelection,
  normalizeSystemReviewSelection,
  SYSTEM_REVIEW_STORAGE_KEY,
  systemReviewItems,
  type SystemReviewItem,
  type SystemReviewStage,
  type SystemReviewStatus,
} from "@/lib/design-review/systemReview";

const stageMeta: Record<SystemReviewStage, { index: string; title: string; description: string }> = {
  foundation: {
    index: "01",
    title: "Фундамент дизайн-системы",
    description: "Шрифт, цвет, поверхности и primitives — общий язык, который убирает локальный drift.",
  },
  shell: {
    index: "02",
    title: "Каркас и навигация",
    description: "Один порядок чтения, ясная иерархия действий и устойчивый narrow layout.",
  },
  workspaces: {
    index: "03",
    title: "Рабочие пространства",
    description: "Разные модули сохраняют общую систему, но адаптируются к своей реальной работе.",
  },
};

const domainCoverage = [
  ["Accessibility", "DOM order, landmarks, overlays", "1 systemic finding"],
  ["Layout", "Shell + 4 workspaces", "5 systemic findings"],
  ["Writing", "Analytics + state grammar", "2 systemic findings"],
  ["Typography", "Font runtime + 21 TSX files", "1 systemic finding"],
  ["Colors", "Tokens + rendered emphasis", "1 systemic finding"],
  ["UI", "Surfaces, primitives, icons/motion", "3 systemic findings"],
] as const;

const reassessmentSummary = [
  ["Реализовано", "8 точечных решений", "Focus, mobile inputs, ссылки, empty states, русский header, Budget toolbar и native dialog."],
  ["Частично продвинуто", "6 из 13 направлений", "Новый фундамент уже появился, но пока не распространён на весь продукт."],
  ["Остаётся системным", "7 из 13 направлений", "AppShell, цветовые роли и модели Gantt, Planning, Analytics и data views."],
] as const;

const rejectedCandidates = [
  ["Подключить новую component library", "Текущий Tailwind достаточен; библиотека добавит второй visual language и миграционную стоимость без необходимости."],
  ["Превратить таблицы в SaaS-карточки", "Плотная spreadsheet/Gantt-модель — продуктовый инвариант. Меняется иерархия и адаптивность, а не природа рабочего инструмента."],
  ["Сделать 16 px radius повсюду", "Крупные мягкие поверхности съедят плотность и конфликтуют с уже выбранной шкалой controls 6 / panels 8 / dialogs 10 px."],
  ["Добавить выразительные page transitions", "Высокочастотный рабочий UI выигрывает от мгновенной реакции; motion остаётся коротким функциональным feedback."],
] as const;

const severityClassName = {
  HIGH: "border-red-200 bg-red-50 text-red-700",
  MEDIUM: "border-amber-200 bg-amber-50 text-amber-800",
  LOW: "border-slate-200 bg-slate-50 text-slate-600",
} as const;

const reviewStatusMeta: Record<SystemReviewStatus, { label: string; className: string }> = {
  open: { label: "Остаётся", className: "border-slate-200 bg-slate-50 text-slate-600" },
  partial: { label: "Частично улучшено", className: "border-blue-200 bg-blue-50 text-blue-700" },
};

const focusClassName = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function MiniButton({ children, active = false, dark = false }: { children: React.ReactNode; active?: boolean; dark?: boolean }) {
  return (
    <span
      className={`inline-flex min-h-7 items-center justify-center rounded-md px-2 text-[10px] font-semibold ${
        dark ? "bg-slate-950 text-white" : active ? "bg-[#ffd200] text-black" : "border border-slate-200 bg-white text-slate-600"
      }`}
    >
      {children}
    </span>
  );
}

function PreviewCanvas({ itemId, variantId }: { itemId: string; variantId: string }) {
  const isCurrent = variantId === "current";
  const shellBackground = "flex min-h-48 items-center justify-center bg-[#f5f6f8] p-4";

  if (itemId === "semantic-app-shell") {
    const lightweight = variantId === "landmarks-first";
    return (
      <div className={shellBackground} aria-hidden="true">
        <div className="w-full max-w-[330px] overflow-hidden rounded-lg bg-white shadow-sm">
          {isCurrent ? (
            <>
              <div className="m-3 rounded border border-red-200 bg-red-50 p-3 text-[10px] text-red-700">DOM: content first</div>
              <div className="border-y border-slate-200 bg-white px-3 py-2 text-[10px] font-semibold">Visual order: header first</div>
              <div className="px-3 py-3 text-[10px] text-slate-500">CSS order visually swaps both blocks</div>
            </>
          ) : (
            <>
              <div className="border-b border-slate-200 px-3 py-2 text-[10px] font-semibold">Header · navigation</div>
              <div className="m-3 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-[10px] text-emerald-800">
                {lightweight ? "<main> added · visual order preserved" : "DOM and visual order: header → <main>"}
              </div>
              <div className="px-3 pb-3 text-[10px] text-slate-500">Skip link · route focus · one primary landmark</div>
            </>
          )}
        </div>
      </div>
    );
  }

  if (itemId === "adaptive-navigation") {
    const rail = variantId === "desktop-rail-mobile-tabs";
    return (
      <div className={shellBackground} aria-hidden="true">
        <div className={`w-full max-w-[350px] overflow-hidden rounded-lg border border-slate-200 bg-white ${rail && !isCurrent ? "grid grid-cols-[70px_1fr]" : ""}`}>
          {rail && !isCurrent ? (
            <>
              <div className="space-y-2 border-r border-slate-200 bg-slate-50 p-2 text-[9px] text-slate-600">
                <div className="rounded bg-[#ffd200] p-2 font-semibold text-black">Гант</div>
                <div className="p-2">Бюджет</div>
                <div className="p-2">Аналитика</div>
              </div>
              <div>
                <div className="border-b px-3 py-2 text-[11px] font-semibold">Разработка нового ББ</div>
                <div className="grid grid-cols-3 gap-1 p-3 text-center text-[9px]"><span>40%</span><span>54%</span><span className="text-red-600">−14 п.п.</span></div>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
                <div className="min-w-0 flex-1 truncate text-[11px] font-semibold">Разработка нового ББ</div>
                {!isCurrent && <MiniButton>Действия</MiniButton>}
              </div>
              <div className={`flex gap-1 overflow-hidden border-b p-1 ${isCurrent ? "whitespace-nowrap" : "[scrollbar-width:none]"}`}>
                {["Гант", "Таймлайн", "Каталог", "Бюджет", "Планирование", "Аналитика"].map((label, index) => (
                  <span key={label} className={`shrink-0 rounded px-2 py-1.5 text-[9px] ${index === 4 ? "bg-[#ffd200] font-semibold" : "text-slate-500"}`}>{label}</span>
                ))}
              </div>
              <div className="flex gap-1 p-2 text-[9px]">
                <span className="rounded bg-emerald-50 px-2 py-1 text-emerald-700">Расчёт актуален</span>
                <span className="rounded bg-slate-50 px-2 py-1">40% · −14 п.п.</span>
                {isCurrent && <span className="truncate rounded bg-red-50 px-2 py-1 text-red-600">Дедлайн 10.12</span>}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  if (itemId === "compact-type-system") {
    const comfortable = variantId === "comfortable-scale";
    const systemFont = variantId === "system-compact";
    return (
      <div className={shellBackground} aria-hidden="true">
        <div className={`w-full max-w-[330px] rounded-lg bg-white p-4 shadow-sm ${systemFont ? "font-sans" : "font-[var(--font-geist-sans)]"}`}>
          <div className={`${isCurrent ? "text-sm" : comfortable ? "text-xl" : "text-lg"} font-semibold`}>Анализ проекта</div>
          <div className={`mt-2 ${isCurrent ? "text-[9px] leading-tight text-black/40" : comfortable ? "text-sm leading-5 text-slate-600" : "text-xs leading-5 text-slate-600"}`}>
            Факт до последней даты ввода, далее план по загрузке и ставкам.
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {["40%", "54,48%", "−14,48"].map((value, index) => (
              <div key={value} className="rounded-md bg-slate-50 p-2">
                <div className={isCurrent ? "text-[8px] text-black/40" : "text-xs text-slate-500"}>{["Прогресс", "Время", "Дельта"][index]}</div>
                <div className={`${comfortable ? "text-lg" : "text-sm"} mt-1 font-semibold tabular-nums`}>{value}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (itemId === "semantic-color-roles") {
    const yellowAction = variantId === "yellow-action-ink-selection";
    return (
      <div className={shellBackground} aria-hidden="true">
        <div className="w-full max-w-[340px] rounded-lg bg-white p-4 shadow-sm">
          <div className="flex flex-wrap gap-2">
            {isCurrent ? (
              ["Гант", "CP", "Иерархия", "Карта загрузки", "+ Группа"].map((label) => <MiniButton key={label} active>{label}</MiniButton>)
            ) : (
              <>
                <MiniButton active={!yellowAction}>Гант</MiniButton>
                <MiniButton>CP</MiniButton>
                <MiniButton>Иерархия</MiniButton>
                <MiniButton dark={!yellowAction} active={yellowAction}>Добавить группу</MiniButton>
                <MiniButton><MoreHorizontal className="h-3 w-3" /></MiniButton>
              </>
            )}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[9px]">
            <div className="rounded bg-emerald-50 p-2 text-emerald-700">Готово</div>
            <div className="rounded bg-amber-50 p-2 text-amber-800">Внимание</div>
            <div className="rounded bg-red-50 p-2 text-red-700">Ошибка</div>
          </div>
        </div>
      </div>
    );
  }

  if (itemId === "surface-hierarchy") {
    const flat = variantId === "flat-workbench";
    return (
      <div className={shellBackground} aria-hidden="true">
        <div className="w-full max-w-[340px] rounded-lg bg-white p-3">
          {isCurrent ? (
            <div className="space-y-2">
              {["Период", "Бюджет", "Отсутствия"].map((label, index) => <div key={label} className={`${index === 1 ? "rounded-xl shadow-md" : "rounded-md border"} border-slate-200 p-3 text-[10px] font-semibold`}>{label}</div>)}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="text-[11px] font-semibold">Canvas · без рамки</div>
              <div className={`${flat ? "border-t border-slate-200 pt-3" : "rounded-lg border border-slate-200 p-3"} text-[10px]`}>Section · данные и controls</div>
              <div className="rounded-[10px] bg-white p-3 text-[10px] shadow-[0_0_0_1px_rgb(0_0_0_/_0.06),0_8px_24px_rgb(0_0_0_/_0.10)]">Overlay · только поднятая поверхность</div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (itemId === "lean-ui-primitives") {
    const tokensOnly = variantId === "tokens-only";
    return (
      <div className={shellBackground} aria-hidden="true">
        <div className="w-full max-w-[350px] rounded-lg bg-white p-4 shadow-sm">
          {isCurrent ? (
            <div className="space-y-2 text-[10px]">
              {["Dialog z-70", "Dialog z-1500", "Dialog z-2100", "Button recipe × many"].map((label, index) => <div key={label} className={`rounded border px-3 py-2 ${index % 2 ? "border-amber-200 bg-amber-50" : "border-red-200 bg-red-50"}`}>{label}</div>)}
            </div>
          ) : (
            <div>
              <div className="mb-3 text-[11px] font-semibold">{tokensOnly ? "CSS recipes" : "Lean primitives"}</div>
              <div className="grid grid-cols-3 gap-2 text-center text-[9px]">
                {(tokensOnly ? ["focus", "surface", "button", "field", "radius", "shadow"] : ["Button", "Field", "Tabs", "Panel", "Dialog", "Table"]).map((label) => <div key={label} className="rounded-md border border-slate-200 bg-slate-50 p-2">{label}</div>)}
              </div>
              <div className="mt-3 rounded-md bg-emerald-50 p-2 text-center text-[9px] text-emerald-800">one contract · many screens</div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (itemId === "action-hierarchy") {
    const contextual = variantId === "contextual-toolbars";
    return (
      <div className={shellBackground} aria-hidden="true">
        <div className="w-full max-w-[360px] rounded-lg bg-white p-4 shadow-sm">
          {isCurrent ? (
            <div className="flex flex-wrap gap-1">{["Старт", "Сегодня", "Дедлайн", "+ Группа", "Фильтр", "CP", "Дни", "Недели", "Циклы", "Ранее", "Группы"].map((label, index) => <MiniButton key={`${label}-${index}`} active={index === 5 || index === 6}>{label}</MiniButton>)}</div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2"><div className="flex gap-1"><MiniButton>Старт</MiniButton><MiniButton>Сегодня</MiniButton></div><MiniButton dark>Добавить группу</MiniButton></div>
              <div className="flex items-center gap-2 border-t border-slate-200 pt-3"><MiniButton active>Дни</MiniButton><MiniButton>Фильтры</MiniButton>{!contextual && <MiniButton>Вид</MiniButton>}<MiniButton><MoreHorizontal className="h-3 w-3" /></MiniButton></div>
              {contextual && <div className="rounded-md bg-slate-50 p-2 text-[9px] text-slate-600">После выбора задачи: назначить · даты · зависимости</div>}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (itemId === "responsive-data-views") {
    const pinned = variantId === "pinned-scroll-table";
    return (
      <div className={shellBackground} aria-hidden="true">
        <div className="w-full max-w-[350px] overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="grid grid-cols-[1.4fr_.8fr_.8fr] bg-slate-50 px-3 py-2 text-[9px] font-semibold"><span>Проект</span><span>Старт</span><span>Статус</span></div>
          {isCurrent ? (
            <div className="grid grid-cols-[1.4fr_.8fr_.8fr] gap-1 px-3 py-3 text-[9px]"><span>Разработка нового ББ</span><span>23.02.26</span><span className="truncate">Активный · Удалить</span></div>
          ) : pinned ? (
            <div>
              <div className="grid grid-cols-[1.4fr_.8fr_.8fr] px-3 py-3 text-[9px]"><span className="font-semibold">Разработка нового ББ</span><span>23.02.26</span><span>Активный</span></div>
              <div className="border-t bg-gradient-to-r from-white to-slate-100 px-3 py-1.5 text-[8px] text-slate-500">Закреплено · прокрутите таблицу →</div>
            </div>
          ) : (
            <div className="px-3 py-3">
              <div className="flex items-center justify-between text-[10px] font-semibold"><span>Разработка нового ББ</span><ChevronDown className="h-3 w-3" /></div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[9px] text-slate-600"><span>Старт · 23.02.26</span><span>Статус · Активный</span></div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (itemId === "gantt-adaptive-workspace") {
    const minimap = variantId === "same-canvas-minimap";
    return (
      <div className={shellBackground} aria-hidden="true">
        <div className="w-full max-w-[360px] overflow-hidden rounded-lg border border-slate-200 bg-white">
          {isCurrent ? (
            <>
              <div className="flex flex-wrap gap-1 border-b p-2"><MiniButton>Старт</MiniButton><MiniButton>Сегодня</MiniButton><MiniButton>Фильтр</MiniButton><MiniButton active>CP</MiniButton><MiniButton active>Дни</MiniButton></div>
              <div className="grid grid-cols-[150px_repeat(3,70px)] text-[9px]"><div className="border-r p-3 font-semibold">Новая задача 1</div>{["23.02", "24.02", "25.02"].map((d) => <div key={d} className="border-r p-3 text-center">{d}</div>)}</div>
            </>
          ) : minimap ? (
            <>
              <div className="flex items-center justify-between border-b p-2"><MiniButton>Сегодня</MiniButton><span className="text-[9px] text-slate-500">viewport 23–25.02</span></div>
              <div className="h-5 bg-slate-100 p-1"><div className="ml-10 h-3 w-20 rounded bg-[#ffd200]" /></div>
              <div className="grid grid-cols-[140px_repeat(3,70px)] text-[9px]"><div className="border-r p-3 font-semibold">Новая задача 1</div>{["23.02", "24.02", "25.02"].map((d) => <div key={d} className="border-r p-3 text-center">{d}</div>)}</div>
            </>
          ) : (
            <div className="grid grid-cols-[1fr_140px]">
              <div className="space-y-2 border-r p-3 text-[9px]"><div className="font-semibold">Задачи</div><div className="rounded bg-[#fff9db] p-2">Новая задача 1</div><div className="p-2">Новая задача 2</div></div>
              <div className="p-3 text-[9px]"><div className="font-semibold">Выбрано</div><div className="mt-2 text-slate-600">03.12–10.12</div><div className="mt-2 h-2 rounded bg-[#ffd200]" /><div className="mt-3 text-slate-500">CP · 5 дней</div></div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (itemId === "planning-guided-flow") {
    const collapsible = variantId === "collapsible-sections";
    return (
      <div className={shellBackground} aria-hidden="true">
        <div className="w-full max-w-[350px] rounded-lg bg-white p-3 shadow-sm">
          {isCurrent ? (
            <div className="space-y-2">{["Период", "Версия плана", "Бюджет", "Отсутствия", "Preview", "История"].map((label) => <div key={label} className="rounded border border-slate-200 px-3 py-2 text-[9px] font-semibold">{label}</div>)}</div>
          ) : collapsible ? (
            <div className="space-y-2">{["✓ Период · Цикл 1", "✓ Ограничения · $0", "3 Preview · не построен"].map((label, index) => <div key={label} className={`rounded-md border px-3 py-2 text-[9px] ${index < 2 ? "border-emerald-200 bg-emerald-50" : "border-slate-200"}`}>{label}</div>)}<div className="flex justify-end"><MiniButton dark>Построить preview</MiniButton></div></div>
          ) : (
            <div className="grid grid-cols-[110px_1fr] gap-3"><div className="space-y-2 text-[9px]">{["1 Период", "2 Ограничения", "3 Preview", "4 Применить"].map((label, index) => <div key={label} className={`rounded px-2 py-2 ${index === 2 ? "bg-[#ffd200] font-semibold" : "bg-slate-50"}`}>{label}</div>)}</div><div className="rounded-md border border-slate-200 p-3 text-[9px]"><div className="font-semibold">Preview</div><p className="mt-2 text-slate-500">Новый дедлайн, дефициты и список изменений.</p><div className="mt-4"><MiniButton dark>Построить</MiniButton></div></div></div>
          )}
        </div>
      </div>
    );
  }

  if (itemId === "analytics-decision-first") {
    const tableFirst = variantId === "table-saved-views";
    return (
      <div className={shellBackground} aria-hidden="true">
        <div className="w-full max-w-[360px] overflow-hidden rounded-lg border border-slate-200 bg-white">
          {isCurrent || tableFirst ? (
            <>
              {!isCurrent && <div className="flex gap-1 border-b p-2"><MiniButton active>Отклонения</MiniButton><MiniButton>Текущий цикл</MiniButton><MiniButton>Все данные</MiniButton></div>}
              <div className="grid grid-cols-4 bg-slate-50 p-2 text-[8px] font-semibold"><span>Период</span><span>Бюджет</span><span>Часы</span><span>Факт</span></div>
              {["4.2.3", "4.2.4", "4.3.1", "4.3.2"].map((row) => <div key={row} className="grid grid-cols-4 border-t px-2 py-2 text-[8px] text-slate-500"><span>{row}</span><span>$0,0</span><span>0:00</span><span>—</span></div>)}
            </>
          ) : (
            <div className="p-3">
              <div className="grid grid-cols-3 gap-2 text-center text-[9px]"><div className="rounded bg-red-50 p-2 text-red-700"><strong className="block text-sm">−14,48</strong>отставание</div><div className="rounded bg-amber-50 p-2 text-amber-800"><strong className="block text-sm">2</strong>узких места</div><div className="rounded bg-emerald-50 p-2 text-emerald-800"><strong className="block text-sm">0</strong>ошибок</div></div>
              <div className="mt-3 rounded-md border border-red-200 p-3 text-[9px]"><div className="font-semibold">Что требует внимания</div><div className="mt-1 text-slate-500">Дельта прогресса ниже плана · открыть причины</div></div>
              <div className="mt-3 text-right"><MiniButton>Показать все данные</MiniButton></div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (itemId === "state-language") {
    const compact = variantId === "compact-status-line";
    return (
      <div className={shellBackground} aria-hidden="true">
        <div className="w-full max-w-[340px] rounded-lg bg-white p-4 shadow-sm">
          {isCurrent ? (
            <div className="space-y-2 text-[9px]"><div className="rounded bg-emerald-100 px-2 py-1 text-emerald-800">Расчёт актуален</div><div className="rounded border px-2 py-2 text-slate-400">Открыть текст отчёта</div><div className="py-2 text-center text-slate-400">История replan пока пуста.</div></div>
          ) : compact ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-[9px] text-amber-900"><strong>Preview не построен</strong> · Сначала проверьте ограничения. <u>Построить preview</u></div>
          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3"><div className="text-[11px] font-semibold text-amber-900">Preview не построен</div><div className="mt-1 text-[9px] leading-4 text-amber-800">Проверьте период и ограничения, чтобы увидеть новый дедлайн.</div><div className="mt-3"><MiniButton dark>Построить preview</MiniButton></div></div>
          )}
        </div>
      </div>
    );
  }

  if (itemId === "icon-motion-language") {
    const staticControls = variantId === "fully-static-controls";
    return (
      <div className={shellBackground} aria-hidden="true">
        <div className="w-full max-w-[330px] rounded-lg bg-white p-4 shadow-sm">
          <div className="grid grid-cols-4 gap-3 text-center">
            {(isCurrent ? ["▶", "⋯", "↦", "✅"] : ["Play", "More", "Jump", "Check"]).map((label, index) => (
              <div key={label} className="rounded-md border border-slate-200 p-3 text-[9px] text-slate-600">
                {isCurrent ? <div className="text-lg text-black">{label}</div> : index === 1 ? <MoreHorizontal className="mx-auto h-5 w-5" strokeWidth={1.5} /> : <Check className="mx-auto h-5 w-5" strokeWidth={index === 3 ? 2 : 1.5} />}
                <div className="mt-1">{label}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 rounded bg-slate-50 px-3 py-2 text-center text-[9px] text-slate-500">{isCurrent ? "glyphs + transition-all" : staticControls ? "instant state feedback" : "color / opacity · 100–150 ms · motion-safe"}</div>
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
  item: SystemReviewItem;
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
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide ${severityClassName[item.severity]}`}>{item.severity}</span>
            <span className="text-xs font-semibold text-slate-500">{item.domain}</span>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${reviewStatusMeta[item.status].className}`}>{reviewStatusMeta[item.status].label}</span>
          </div>
          <h3 className="text-balance text-lg font-semibold tracking-tight text-slate-950">{item.title}</h3>
          <p className="mt-1 max-w-3xl text-pretty text-sm leading-6 text-slate-600">{item.why}</p>
          <p className="mt-2 max-w-4xl rounded-md border border-blue-100 bg-blue-50/60 px-3 py-2 text-xs leading-5 text-blue-900"><span className="font-semibold">После реализации 8 деталей: </span>{item.reassessment}</p>
        </div>
        <label className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${enabled ? "border-[#d4af00] bg-[#fff7c2] text-slate-950" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
          <input type="checkbox" checked={enabled} onChange={(event) => onEnabledChange(event.target.checked)} className="h-5 w-5 accent-[#ffd200]" />
          Взять в работу
        </label>
      </div>

      <div className="overflow-x-auto p-4 sm:p-5">
        <div className="grid gap-3 xl:grid-flow-col xl:auto-cols-[minmax(280px,1fr)]">
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            <div className="min-h-[118px] border-b border-slate-200 px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Сейчас после полировки</div>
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
              <label key={option.id} className={`relative cursor-pointer overflow-hidden rounded-xl border bg-white transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-black ${checked ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200 hover:border-slate-400"}`}>
                <div className="flex min-h-[118px] gap-3 border-b border-slate-200 px-4 py-3">
                  <input type="radio" name={`system-option-${item.id}`} value={option.id} checked={checked} onChange={() => onOptionChange(option.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-black" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-950">{option.title}</span>
                      {option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-700">Рекомендую</span>}
                    </div>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                  </div>
                </div>
                <PreviewCanvas itemId={item.id} variantId={option.id} />
                <div className="border-t border-slate-200 px-4 py-3 text-[11px] leading-5 text-slate-500"><span className="font-semibold text-slate-700">Компромисс: </span>{option.tradeoff}</div>
              </label>
            );
          })}
        </div>
      </div>
    </article>
  );
}

export default function SystemDesignReviewPage() {
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const [selection, setSelection] = useState<InterfaceReviewSelection>(() => createDefaultSystemReviewSelection());
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SYSTEM_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeSystemReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показаны рекомендуемые варианты.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(SYSTEM_REVIEW_STORAGE_KEY, JSON.stringify(selection));
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const brief = useMemo(() => buildSystemReviewBrief(selection), [selection]);
  const enabledCount = selection.enabledItemIds.length;

  const updateEnabled = (itemId: string, enabled: boolean) => {
    setSelection((current) => ({
      ...current,
      enabledItemIds: enabled ? [...new Set([...current.enabledItemIds, itemId])] : current.enabledItemIds.filter((id) => id !== itemId),
    }));
    setStatusMessage(enabled ? "Системное изменение добавлено в выбор." : "Системное изменение исключено из выбора.");
  };

  const updateOption = (itemId: string, optionId: string) => {
    setSelection((current) => ({ ...current, optionByItemId: { ...current.optionByItemId, [itemId]: optionId } }));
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
    setSelection(createDefaultSystemReviewSelection());
    setStatusMessage("Выбор очищен. Рекомендации оставлены как варианты по умолчанию.");
  };

  return (
    <div className="bb-design-scope min-h-screen bg-[#f5f6f8] text-slate-950">
      <a href="#system-review-main" className="sr-only fixed left-4 top-4 z-[100] rounded-md bg-black px-3 py-2 text-sm font-semibold text-white focus:not-sr-only">Перейти к содержанию</a>

      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Image src={`${basePath}/logo-bb.png`} alt="Business Booster Logo" width={88} height={40} priority className="h-auto w-[88px] shrink-0 object-contain" />
            <div className="min-w-0 border-l border-slate-200 pl-3">
              <div className="truncate text-sm font-semibold">Design review</div>
              <div className="text-xs text-slate-500">Повторная системная оценка · 31.07.2026</div>
            </div>
          </div>
          <nav aria-label="Разделы design review" className="flex flex-wrap items-center gap-2">
            <a href={`${basePath}/design-review/`} className={`inline-flex min-h-10 items-center rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName}`}>Детали</a>
            <span aria-current="page" className="inline-flex min-h-10 items-center rounded-md bg-slate-950 px-3 text-xs font-semibold text-white">Система</span>
            <a href={`${basePath}/`} className={`inline-flex min-h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${focusClassName}`}><ArrowLeft className="h-4 w-4" aria-hidden="true" />GanttBB</a>
          </nav>
        </div>
      </header>

      <main id="system-review-main" className="mx-auto max-w-[1500px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:p-7">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#fff3a3] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-700"><ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />Повторно проверено после реализации</div>
              <h1 className="mt-4 max-w-4xl text-balance text-2xl font-semibold tracking-[-0.02em] text-slate-950 sm:text-3xl">Системный дизайн GanttBB после реализации 8 точечных улучшений</h1>
              <p className="mt-3 max-w-3xl text-pretty text-sm leading-6 text-slate-600 sm:text-base sm:leading-7">Предложения пересобраны по финальному коду и живому интерфейсу. В каждой карточке теперь видно, что уже улучшилось, что осталось локальным и какой следующий шаг действительно нужен всей платформе.</p>
              <div className="mt-5 flex flex-wrap gap-2 text-[11px] font-semibold text-slate-600">
                <span className="rounded-full border border-slate-200 px-2.5 py-1">better-interface · full re-audit</span>
                <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-blue-700">6 PARTIAL</span>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1">7 OPEN</span>
                <span className="rounded-full border border-slate-200 px-2.5 py-1">Verdict: Block</span>
              </div>
            </div>
            <aside className="rounded-xl border border-slate-200 bg-[#f8f9fb] p-4">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Scope</div>
              <p className="mt-2 text-sm font-semibold text-slate-950">Финальный snapshot после задачи 019fb847…</p>
              <p className="mt-2 text-xs leading-5 text-slate-600">Повторно проверены 21 TSX-файл, globals.css и живые Проекты, Gantt, Budget и Analytics на 1440×1000 и 390×844. Реализованные детали считаются новым baseline, а не прежним finding.</p>
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">0 runtime errors · root 390/390 · внутренний header 700/390 и data overflow подтверждены отдельно</div>
              <a href={`${basePath}/design-review/`} className={`mt-4 inline-flex min-h-10 items-center gap-2 text-xs font-semibold text-slate-700 underline decoration-slate-300 underline-offset-4 ${focusClassName}`}><LayoutDashboard className="h-4 w-4" aria-hidden="true" />Открыть 8 выбранных деталей</a>
            </aside>
          </div>
        </section>

        <section aria-labelledby="system-coverage-title" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 id="system-coverage-title" className="text-lg font-semibold tracking-tight">Покрытие шести навыков</h2><p className="mt-1 text-xs leading-5 text-slate-500">13 systemic findings: один root cause — одна карточка, secondary effects не дублируются.</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-600">source + browser evidence</span></div>
          <div className="mt-4 grid gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-2 xl:grid-cols-3">{domainCoverage.map(([domain, evidence, result]) => <div key={domain} className="bg-white p-3"><div className="text-xs font-semibold text-slate-950">{domain}</div><div className="mt-1 text-[11px] text-slate-500">{evidence}</div><div className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-600">{result}</div></div>)}</div>
        </section>

        <section aria-labelledby="system-reassessment-title" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="max-w-3xl">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-blue-700">Delta review</div>
            <h2 id="system-reassessment-title" className="mt-2 text-lg font-semibold tracking-tight">Что изменилось после работы предыдущего агента</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">Ни одно применённое улучшение не предлагается второй раз. Системные карточки показывают только оставшийся масштаб и новый статус.</p>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {reassessmentSummary.map(([title, value, description]) => <div key={title} className="rounded-lg border border-slate-200 bg-slate-50 p-4"><div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{title}</div><div className="mt-2 text-base font-semibold text-slate-950">{value}</div><p className="mt-1 text-xs leading-5 text-slate-600">{description}</p></div>)}
          </div>
        </section>

        {(["foundation", "shell", "workspaces"] as const).map((stage) => {
          const meta = stageMeta[stage];
          const items = systemReviewItems.filter((item) => item.stage === stage);
          return (
            <section key={stage} aria-labelledby={`system-stage-${stage}`} className="space-y-4">
              <div className="flex items-start gap-4 px-1"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-950 text-xs font-bold text-white">{meta.index}</div><div><h2 id={`system-stage-${stage}`} className="text-xl font-semibold tracking-tight text-slate-950">{meta.title}</h2><p className="mt-1 text-sm leading-6 text-slate-600">{meta.description}</p></div></div>
              {items.map((item) => <ReviewItemCard key={item.id} item={item} selection={selection} onEnabledChange={(enabled) => updateEnabled(item.id, enabled)} onOptionChange={(optionId) => updateOption(item.id, optionId)} />)}
            </section>
          );
        })}

        <section aria-labelledby="system-rejected-title" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 id="system-rejected-title" className="text-lg font-semibold tracking-tight">Рассмотрено и сознательно отклонено</h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">Современный стиль не требует превращать GanttBB в другой продукт или добавлять тяжёлую UI-инфраструктуру.</p>
          <div className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200">{rejectedCandidates.map(([candidate, reason]) => <div key={candidate} className="grid gap-1 px-4 py-3 sm:grid-cols-[280px_1fr] sm:gap-4"><div className="text-xs font-semibold text-slate-900">{candidate}</div><div className="text-xs leading-5 text-slate-600">{reason}</div></div>)}</div>
        </section>

        <section aria-labelledby="system-brief-title" className="rounded-xl border border-slate-300 bg-white p-5 text-slate-950 shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between"><div><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-700">Ваш выбор</div><h2 id="system-brief-title" className="mt-2 text-xl font-semibold tracking-tight text-black">Готовый prompt для нового чата</h2><p className="mt-1 text-sm leading-6 text-slate-700">Выбрано: {enabledCount} из {systemReviewItems.length}. Скопируйте prompt в новый чат этого же worktree и отправьте его, когда будете готовы запустить реализацию.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={resetSelection} className={`inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-100 ${focusClassName} focus-visible:outline-black`}><RotateCcw className="h-4 w-4" aria-hidden="true" />Очистить</button><button type="button" onClick={copyBrief} className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] ${focusClassName} focus-visible:outline-black`}><Clipboard className="h-4 w-4" aria-hidden="true" />Скопировать prompt</button></div></div>
          <label className="mt-5 block text-xs font-semibold text-slate-900" htmlFor="system-implementation-brief">Prompt для реализации</label>
          <textarea id="system-implementation-brief" ref={promptRef} readOnly value={brief} rows={Math.min(30, Math.max(12, brief.split("\n").length))} className="mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-sm leading-6 text-black shadow-inner focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black" />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">{statusMessage || (hydrated ? "Выбор сохраняется отдельно от review мелких деталей." : "Загружаю сохранённый выбор…")}</div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 px-1 pb-4 text-[11px] text-slate-500"><span>Методика: 7 better-* skills · full re-audit</span><span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5" aria-hidden="true" />Рабочий UI повторным аудитом не менялся</span></footer>
      </main>
    </div>
  );
}
