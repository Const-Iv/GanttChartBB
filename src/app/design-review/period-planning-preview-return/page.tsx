"use client";

import { ArrowLeft, CheckCircle2, Cloud, HardDrive, Monitor, RotateCcw } from "lucide-react";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import {
  buildPeriodPlanningPreviewReturnPrompt,
  createDefaultPeriodPlanningPreviewReturnSelection,
  normalizePeriodPlanningPreviewReturnSelection,
  PERIOD_PLANNING_PREVIEW_RETURN_STORAGE_KEY,
  periodPlanningPreviewReturnItems,
  type PeriodPlanningPreviewReturnSelection,
} from "@/lib/design-review/periodPlanningPreviewReturnReview";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function Surface({ children }: { children: ReactNode }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
      {children}
    </div>
  );
}

function ProjectTabs({ planningBadge = false }: { planningBadge?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-white p-2 text-[9px] font-medium">
      <span className="rounded bg-[#ffd200] px-2 py-1 font-semibold">Гант</span>
      <span className="rounded px-2 py-1 text-slate-500">Таймлайн</span>
      <span className="rounded px-2 py-1 text-slate-500">Каталог</span>
      <span className="rounded px-2 py-1 text-slate-500">Бюджет</span>
      <span className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-600">
        Планирование
        {planningBadge && <span className="rounded-full bg-slate-950 px-1.5 py-0.5 text-[8px] text-white">Preview</span>}
      </span>
    </div>
  );
}

function GanttControls({ toolbarReturn = false }: { toolbarReturn?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white p-2 text-[9px]">
      <div className="flex flex-wrap gap-1">
        {['Недели', 'Циклы', 'Кварталы', 'Ранее', 'Эпики'].map((label, index) => (
          <span key={label} className={`rounded px-2 py-1 ${index === 0 ? "bg-[#ffd200] font-semibold" : "border border-slate-200"}`}>
            {label}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {toolbarReturn && (
          <span className="inline-flex min-h-7 items-center gap-1 rounded border border-slate-950 bg-white px-2 font-semibold text-slate-950">
            <ArrowLeft className="h-3 w-3" aria-hidden="true" /> Preview
          </span>
        )}
        <span className="rounded border border-slate-950 bg-slate-950 px-2 py-1 font-semibold text-white">Сравнить с Preview</span>
      </div>
    </div>
  );
}

function ComparisonLegend({ withReturn = false }: { withReturn?: boolean }) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 ${withReturn ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-slate-50"}`}>
      <div className="min-w-0">
        <div className="text-[10px] font-semibold text-slate-950">Сравнение с Preview · ОГ 26/27 · 1.1</div>
        <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-1 text-[8px] text-slate-600">
          <span>□ Baseline: P1</span>
          <span>■ Новый план</span>
          <span>Затронуто 177 задач</span>
          {withReturn && <span className="font-semibold text-emerald-700">Черновик сохранён</span>}
        </div>
      </div>
      {withReturn && (
        <span className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded bg-[#ffd200] px-3 text-[10px] font-semibold text-black">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Вернуться в Preview
        </span>
      )}
    </div>
  );
}

function GanttGrid() {
  return (
    <div className="grid h-32 grid-cols-[minmax(120px,0.7fr)_minmax(180px,1.3fr)] text-[8px]">
      <div className="divide-y divide-slate-200 border-r border-slate-200 bg-white">
        {['Коррекция заданий', 'Проверка видео', 'Монтаж аватар', 'Озвучка урока'].map((label) => (
          <div key={label} className="h-8 truncate px-2 py-2 text-slate-700">{label}</div>
        ))}
      </div>
      <div className="relative overflow-hidden bg-[linear-gradient(to_right,#e2e8f0_1px,transparent_1px)] bg-[length:42px_100%]">
        {[12, 44, 76, 108].map((top, index) => (
          <div key={top}>
            <span className="absolute h-2 border border-slate-500 bg-white" style={{ top, left: `${10 + index * 5}%`, width: `${27 - index * 2}%` }} />
            <span className="absolute h-2 bg-[#ffd200]" style={{ top: top + 10, left: `${17 + index * 6}%`, width: `${29 - index * 2}%` }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function CurrentGanttComparison() {
  return (
    <Surface>
      <ProjectTabs />
      <GanttControls />
      <ComparisonLegend />
      <GanttGrid />
      <div className="border-t border-red-200 bg-red-50 px-3 py-2 text-[9px] font-semibold text-red-800">
        Обратного действия нет. Возврат через «Планирование» создаёт процесс заново.
      </div>
    </Surface>
  );
}

function ComparisonSessionBar() {
  return (
    <Surface>
      <ProjectTabs />
      <GanttControls />
      <ComparisonLegend withReturn />
      <GanttGrid />
    </Surface>
  );
}

function ToolbarReturn() {
  return (
    <Surface>
      <ProjectTabs />
      <GanttControls toolbarReturn />
      <ComparisonLegend />
      <GanttGrid />
    </Surface>
  );
}

function PlanningTabReturn() {
  return (
    <Surface>
      <ProjectTabs planningBadge />
      <GanttControls />
      <ComparisonLegend />
      <GanttGrid />
      <div className="border-t border-slate-200 bg-white px-3 py-2 text-[9px] text-slate-600">
        Вкладка «Планирование · Preview» возвращает сохранённую проверку.
      </div>
    </Surface>
  );
}

function DraftRow({ label, value, tone = "neutral" }: { label: string; value: string; tone?: "neutral" | "good" | "risk" }) {
  const toneClass = tone === "good" ? "text-emerald-700" : tone === "risk" ? "text-amber-800" : "text-slate-700";
  return (
    <div className="grid grid-cols-[minmax(80px,0.7fr)_minmax(0,1.3fr)] gap-2 border-b border-slate-200 px-3 py-2 text-[9px] last:border-b-0">
      <span className="text-slate-500">{label}</span>
      <span className={`min-w-0 break-words font-semibold ${toneClass}`}>{value}</span>
    </div>
  );
}

function CurrentDraft() {
  return (
    <Surface>
      <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-[10px] font-semibold">Сейчас · state живёт внутри панели</div>
      <DraftRow label="Период" value="ОГ 26/27 · 1.1" />
      <DraftRow label="Ограничения" value="2 отсутствия · boundary freeze" />
      <DraftRow label="Preview" value="Построен · причина введена" />
      <div className="grid grid-cols-3 gap-1 border-t border-slate-200 bg-red-50 p-2 text-center text-[8px] font-semibold text-red-800">
        <span>Gantt</span><span>→ Планирование</span><span>Данные сброшены</span>
      </div>
    </Surface>
  );
}

function ProjectLocalDraft() {
  return (
    <Surface>
      <div className="flex items-center gap-2 border-b border-slate-200 bg-emerald-50 px-3 py-2 text-[10px] font-semibold text-emerald-800">
        <HardDrive className="h-3.5 w-3.5" aria-hidden="true" /> Локальный черновик · проект MBA Rus
      </div>
      <DraftRow label="Этапы 1–2" value="Период, бюджет, отпуска и правила сохранены" tone="good" />
      <DraftRow label="Preview UI" value="Группа, задача, scroll, название и причина сохранены" tone="good" />
      <DraftRow label="Revision совпала" value="Вернуть точную сессию" tone="good" />
      <DraftRow label="Revision изменилась" value="Сохранить ввод · Preview устарел · пересчитать" tone="risk" />
      <div className="flex items-center gap-1 border-t border-slate-200 px-3 py-2 text-[8px] text-slate-500">
        <CheckCircle2 className="h-3 w-3 text-emerald-700" aria-hidden="true" /> Переживает reload · не создаёт утверждённую версию
      </div>
    </Surface>
  );
}

function SessionOnlyDraft() {
  return (
    <Surface>
      <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-[10px] font-semibold">
        <Monitor className="h-3.5 w-3.5" aria-hidden="true" /> Только текущая вкладка
      </div>
      <DraftRow label="Preview ↔ Gantt" value="Сессия сохранена" tone="good" />
      <DraftRow label="Reload" value="Черновик потерян" tone="risk" />
      <DraftRow label="Backend" value="Без изменений" />
    </Surface>
  );
}

function ServerDraft() {
  return (
    <Surface>
      <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-[10px] font-semibold">
        <Cloud className="h-3.5 w-3.5" aria-hidden="true" /> Серверный draft
      </div>
      <DraftRow label="Устройства" value="Продолжить на любом устройстве" tone="good" />
      <DraftRow label="Scope" value="API · SQLite · права · конфликты" tone="risk" />
      <DraftRow label="Риск" value="Смешать draft и утверждённые версии" tone="risk" />
    </Surface>
  );
}

function CurrentVisual({ itemId }: { itemId: string }) {
  return itemId === "gantt-return" ? <CurrentGanttComparison /> : <CurrentDraft />;
}

function OptionVisual({ itemId, optionId }: { itemId: string; optionId: string }) {
  if (itemId === "gantt-return") {
    if (optionId === "comparison-session-bar") return <ComparisonSessionBar />;
    if (optionId === "toolbar-return") return <ToolbarReturn />;
    return <PlanningTabReturn />;
  }
  if (optionId === "project-local-draft") return <ProjectLocalDraft />;
  if (optionId === "session-only-draft") return <SessionOnlyDraft />;
  return <ServerDraft />;
}

export default function PeriodPlanningPreviewReturnReviewPage() {
  const [selection, setSelection] = useState<PeriodPlanningPreviewReturnSelection>(() =>
    createDefaultPeriodPlanningPreviewReturnSelection(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(PERIOD_PLANNING_PREVIEW_RETURN_STORAGE_KEY);
      if (stored) {
        setSelection(normalizePeriodPlanningPreviewReturnSelection(JSON.parse(stored)));
      }
    } catch {
      setStatusMessage("Не удалось прочитать сохранённый выбор. Можно выбрать варианты заново.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(
      PERIOD_PLANNING_PREVIEW_RETURN_STORAGE_KEY,
      JSON.stringify(selection),
    );
  }, [hydrated, selection]);

  const prompt = useMemo(
    () => buildPeriodPlanningPreviewReturnPrompt(selection),
    [selection],
  );
  const enabled = new Set(selection.enabledItemIds);
  const selectedCount = selection.enabledItemIds.length;

  const copyPrompt = async () => {
    if (!promptRef.current || selectedCount === 0) return;
    promptRef.current.focus();
    promptRef.current.select();
    try {
      await navigator.clipboard.writeText(prompt);
      promptRef.current.focus();
      promptRef.current.select();
      setStatusMessage("Prompt скопирован. Полный текст остаётся выделенным.");
    } catch {
      promptRef.current.focus();
      promptRef.current.select();
      setStatusMessage("Автоматическое копирование недоступно. Полный prompt выделен — нажмите Cmd/Ctrl+C.");
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f4f4f1] text-slate-950">
      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <Image
              src="/gant/logo-bb.png"
              alt="Business Booster"
              width={956}
              height={434}
              className="w-[76px] shrink-0"
              style={{ height: "auto" }}
              priority
            />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">GanttBB · focused design-review</div>
              <h1 className="mt-1 text-xl font-semibold sm:text-2xl">Возврат из Gantt и сохранение Preview</h1>
            </div>
          </div>
          <a
            href="/gant/p/project-1786000342062-hqh9h/"
            className={`min-h-11 self-start rounded-md border border-slate-300 bg-white px-3 py-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}
          >
            Открыть текущий проект
          </a>
        </div>
      </header>

      <main className="mx-auto min-w-0 max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <section className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.6fr)]">
          <div className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Связь с charter</div>
            <h2 className="mt-2 text-lg font-semibold">Сравнение остаётся частью одного безопасного процесса</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
              PM может уйти из Preview в реальный Gantt, проверить последствия и вернуться без повторного ввода. Draft хранится отдельно от immutable baseline и никогда сам не применяет план.
            </p>
          </div>
          <div className="rounded-xl border border-slate-300 bg-slate-950 p-5 text-white shadow-sm">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Runtime evidence</div>
            <div className="mt-2 text-sm font-semibold">Preview → Gantt → Планирование</div>
            <div className="mt-1 text-xs leading-5 text-slate-300">
              Dialog исчезает, обратной кнопки нет, а при возврате показывается «Построить preview». Поля утверждения и рассчитанная сессия потеряны.
            </div>
          </div>
        </section>

        {periodPlanningPreviewReturnItems.map((item, itemIndex) => {
          const itemEnabled = enabled.has(item.id);
          const selectedOptionId = selection.optionByItemId[item.id];
          return (
            <article key={item.id} className="min-w-0 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
              <div className="border-b border-slate-200 p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                      Решение {itemIndex + 1} из {periodPlanningPreviewReturnItems.length}
                    </div>
                    <h2 className="mt-2 text-lg font-semibold">{item.title}</h2>
                    <p className="mt-2 text-sm leading-6 text-slate-700">{item.current}</p>
                    <p className="mt-2 break-words text-[11px] leading-5 text-slate-500"><b>Evidence:</b> {item.source}</p>
                    <p className="mt-1 break-words text-[11px] leading-5 text-slate-500"><b>Граница:</b> {item.scope}</p>
                  </div>
                  <label className={`relative inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs font-semibold ${itemEnabled ? "border-slate-950 bg-slate-950 text-white" : "border-slate-300 bg-white text-slate-950"} ${focusRing}`}>
                    <input
                      type="checkbox"
                      checked={itemEnabled}
                      onChange={(event) => setSelection((current) => ({
                        ...current,
                        enabledItemIds: event.target.checked
                          ? [...new Set([...current.enabledItemIds, item.id])]
                          : current.enabledItemIds.filter((id) => id !== item.id),
                      }))}
                      className="h-5 w-5 accent-[#ffd200]"
                    />
                    Взять в работу
                  </label>
                </div>
              </div>

              <div className="grid min-w-0 gap-4 border-b border-slate-200 bg-[#fafafa] p-4 sm:p-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
                <div className="min-w-0">
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Сейчас</div>
                  <CurrentVisual itemId={item.id} />
                </div>
                <div className="min-w-0 rounded-lg border border-dashed border-slate-300 bg-white p-3">
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Выбранный вариант</div>
                  <OptionVisual itemId={item.id} optionId={selectedOptionId} />
                </div>
              </div>

              <div className="grid min-w-0 gap-4 p-5 lg:grid-cols-3">
                {item.options.map((option, optionIndex) => (
                  <label key={option.id} className={`block min-w-0 cursor-pointer overflow-hidden rounded-lg border ${selectedOptionId === option.id ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200"} ${!itemEnabled ? "opacity-75" : ""}`}>
                    <div className="flex gap-3 p-4">
                      <input
                        type="radio"
                        name={`option-${item.id}`}
                        value={option.id}
                        checked={selectedOptionId === option.id}
                        disabled={!itemEnabled}
                        onChange={() => setSelection((current) => ({
                          ...current,
                          optionByItemId: { ...current.optionByItemId, [item.id]: option.id },
                        }))}
                        className={`mt-0.5 h-5 w-5 shrink-0 accent-black ${focusRing}`}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold">Вариант {optionIndex + 1}. {option.title}</span>
                          {option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase">Рекомендую</span>}
                        </div>
                        <p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p>
                      </div>
                    </div>
                    <div className="border-y border-slate-200 bg-slate-50 p-3">
                      <OptionVisual itemId={item.id} optionId={option.id} />
                    </div>
                    <div className="p-4 text-[11px] leading-5 text-slate-600"><b>Компромисс:</b> {option.tradeoff}</div>
                  </label>
                ))}
              </div>

              <div className="border-t border-slate-200 px-5 py-4">
                <label htmlFor={`comment-${item.id}`} className="text-xs font-semibold">Комментарий владельца к решению</label>
                <textarea
                  id={`comment-${item.id}`}
                  value={selection.commentByItemId[item.id] ?? ""}
                  onChange={(event) => setSelection((current) => ({
                    ...current,
                    commentByItemId: { ...current.commentByItemId, [item.id]: event.target.value },
                  }))}
                  rows={2}
                  placeholder="Уточните обязательную деталь поведения"
                  className={`mt-2 w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-base leading-6 text-black sm:text-sm ${focusRing}`}
                />
              </div>
            </article>
          );
        })}

        <section className="min-w-0 rounded-xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="preview-return-prompt-title">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">Ваш выбор · {selectedCount} из {periodPlanningPreviewReturnItems.length}</div>
              <h2 id="preview-return-prompt-title" className="mt-2 text-xl font-semibold text-black">Готовый prompt для нового чата</h2>
              <p className="mt-1 text-sm leading-6 text-slate-700">Включите решения, проверьте выбранные варианты и скопируйте prompt в новый чат этого worktree.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelection(createDefaultPeriodPlanningPreviewReturnSelection());
                  setStatusMessage("Выбор и комментарии очищены.");
                }}
                className={`inline-flex min-h-11 items-center gap-1 rounded-md border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Очистить
              </button>
              <button
                type="button"
                onClick={() => void copyPrompt()}
                disabled={selectedCount === 0}
                className={`min-h-11 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black hover:bg-[#ffe04d] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
              >
                Скопировать prompt
              </button>
            </div>
          </div>
          <label htmlFor="period-preview-return-implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea
            id="period-preview-return-implementation-prompt"
            ref={promptRef}
            readOnly
            value={prompt}
            rows={Math.min(32, Math.max(12, prompt.split("\n").length))}
            className={`mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-sm leading-6 text-black shadow-inner ${focusRing}`}
          />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">
            {statusMessage || (hydrated ? "Выбор и комментарии сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}
          </div>
        </section>
      </main>
    </div>
  );
}
