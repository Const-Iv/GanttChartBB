"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildEpicReplacementReviewPrompt,
  createDefaultEpicReplacementReviewSelection,
  EPIC_REPLACEMENT_REVIEW_STORAGE_KEY,
  epicReplacementReviewItems,
  normalizeEpicReplacementReviewSelection,
  type EpicReplacementReviewSelection,
} from "@/lib/design-review/epicAssigneeReplacementReview";

const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function DrawerFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[330px] rounded-lg border border-slate-300 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
        <span className="text-xs font-semibold text-slate-950">Research wave</span>
        <span aria-hidden="true" className="text-sm text-slate-500">×</span>
      </div>
      <div className="space-y-3 p-3">{children}</div>
    </div>
  );
}

function ActionButton({ children, accent = false }: { children: React.ReactNode; accent?: boolean }) {
  return (
    <div className={`rounded-md border px-3 py-2 text-center text-[11px] font-semibold ${accent ? "border-amber-400 bg-[#ffd200] text-black" : "border-slate-300 bg-white text-slate-800"}`}>
      {children}
    </div>
  );
}

function CurrentPreview({ itemId }: { itemId: string }) {
  if (itemId === "entry-point") {
    return (
      <DrawerFrame>
        <div>
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">Сотрудники</div>
          <div className="flex gap-1.5"><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px]">Игорь С.</span><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px]">Мира В.</span></div>
        </div>
        <div className="space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Действия</div>
          <ActionButton>Добавить подзадачу</ActionButton>
          <ActionButton>Дублировать эпик…</ActionButton>
        </div>
      </DrawerFrame>
    );
  }
  if (itemId === "preview-flow") {
    return (
      <div className="mx-auto max-w-[360px] rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
        <div className="text-xs font-semibold">Текущий путь: по одной задаче</div>
        {["Stakeholder interviews", "Map user flows", "Prototype sign-off"].map((task, index) => (
          <div key={task} className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[10px]">
            <span className="truncate">{task}</span><span className="shrink-0 rounded-full bg-slate-100 px-2 py-1">{index === 0 ? "Игорь С." : "Мира В."}</span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-[360px] rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
      <div className="text-xs font-semibold">Задача обновлена</div>
      <p className="mt-2 text-[10px] leading-4 text-slate-500">После одиночного изменения общий итог по эпику и действие отмены не показываются.</p>
    </div>
  );
}

function OptionPreview({ itemId, optionId }: { itemId: string; optionId: string }) {
  if (itemId === "entry-point") {
    return optionId === "drawer-action" ? (
      <DrawerFrame>
        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Действия</div>
        <ActionButton>Добавить подзадачу</ActionButton>
        <ActionButton>Дублировать эпик…</ActionButton>
        <ActionButton accent>Заменить сотрудника…</ActionButton>
        <p className="text-[9px] leading-4 text-slate-500">Сначала покажем задачи, которые можно изменить безопасно.</p>
      </DrawerFrame>
    ) : (
      <DrawerFrame>
        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Сотрудники</div>
        <div className="flex gap-1.5"><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px]">Игорь С.</span><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px]">Мира В.</span></div>
        <div className="border-t border-slate-200 pt-2 text-center text-[10px] font-semibold underline decoration-slate-400 underline-offset-2">Заменить в задачах эпика…</div>
      </DrawerFrame>
    );
  }

  if (itemId === "preview-flow") {
    return (
      <div className="mx-auto max-w-[390px] rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
        <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">Заменить сотрудника</span><span className="text-[9px] text-slate-500">Research wave</span></div>
        {optionId === "two-step-preview" && <div className="mt-2 flex gap-1 text-[9px]"><span className="rounded-full bg-slate-950 px-2 py-1 text-white">1 Выбор</span><span className="rounded-full bg-slate-100 px-2 py-1">2 Проверка</span></div>}
        <div className="mt-3 grid grid-cols-2 gap-2 text-[9px]"><div className="rounded border border-slate-200 p-2">Кого: <b>Игорь С.</b></div><div className="rounded border border-slate-200 p-2">На кого: <b>Мира В.</b></div></div>
        {optionId === "full-preview" ? (
          <>
            <div className="mt-2 grid grid-cols-3 gap-1 text-center text-[9px]"><span className="rounded bg-emerald-50 p-1.5 text-emerald-800"><b>4</b><br />изменить</span><span className="rounded bg-slate-100 p-1.5"><b>2</b><br />пропустить</span><span className="rounded bg-amber-50 p-1.5 text-amber-800"><b>1</b><br />конфликт</span></div>
            <div className="mt-2 rounded border border-slate-200 px-2 py-1.5 text-[9px]">▾ Показать 3 причины исключения</div>
            <ActionButton accent>Заменить в 4 из 7 задач</ActionButton>
          </>
        ) : (
          <div className="mt-3 flex justify-end"><span className="rounded-md bg-[#ffd200] px-3 py-2 text-[10px] font-semibold text-black">Проверить задачи →</span></div>
        )}
      </div>
    );
  }

  return optionId === "modal-result" ? (
    <div className="mx-auto max-w-[390px] rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
      <div className="text-xs font-semibold">Замена выполнена</div>
      <div className="mt-2 rounded-md bg-emerald-50 p-2 text-[10px] text-emerald-900">Изменено 4 из 7 задач. Факт и завершённые назначения сохранены.</div>
      <div className="mt-3 flex flex-wrap justify-end gap-2"><span className="rounded border border-slate-300 px-3 py-2 text-[10px] font-semibold">Закрыть</span><span className="rounded bg-slate-950 px-3 py-2 text-[10px] font-semibold text-white">Отменить замену</span></div>
    </div>
  ) : (
    <div className="mx-auto max-w-[420px] rounded-md border border-emerald-300 bg-emerald-50 p-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]"><span><b>Сотрудник заменён:</b> 4 из 7 задач</span><span className="font-semibold underline underline-offset-2">Отменить</span></div>
    </div>
  );
}

export default function EpicAssigneeReplacementReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [selection, setSelection] = useState<EpicReplacementReviewSelection>(() => createDefaultEpicReplacementReviewSelection());
  const [hydrated, setHydrated] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(EPIC_REPLACEMENT_REVIEW_STORAGE_KEY);
      if (raw) setSelection(normalizeEpicReplacementReviewSelection(JSON.parse(raw)));
    } catch {
      setStatusMessage("Сохранённый выбор не удалось прочитать. Показаны рекомендуемые варианты.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(EPIC_REPLACEMENT_REVIEW_STORAGE_KEY, JSON.stringify(selection));
    } catch {
      setStatusMessage("Браузер запретил локальное сохранение. Выбор действует до закрытия страницы.");
    }
  }, [hydrated, selection]);

  const prompt = useMemo(() => buildEpicReplacementReviewPrompt(selection), [selection]);
  const selectedCount = selection.enabledItemIds.length;

  const updateEnabled = (itemId: string, enabled: boolean) => {
    setSelection((current) => ({ ...current, enabledItemIds: enabled ? [...new Set([...current.enabledItemIds, itemId])] : current.enabledItemIds.filter((id) => id !== itemId) }));
    setStatusMessage(enabled ? "Решение взято в работу." : "Решение исключено из prompt.");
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
      setStatusMessage("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-[#f5f6f8] text-slate-950">
      <a href="#epic-review-main" className="sr-only fixed left-3 top-3 z-50 rounded bg-black px-3 py-2 text-sm text-white focus:not-sr-only">Перейти к содержанию</a>
      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Image src={`${basePath}/logo-bb.png`} alt="Business Booster Logo" width={84} height={38} priority className="h-auto w-[84px] shrink-0" />
            <div className="min-w-0 border-l border-slate-200 pl-3"><div className="truncate text-sm font-semibold">Design review · замена сотрудника</div><div className="text-[11px] text-slate-500">task preview · 04.08.2026</div></div>
          </div>
          <a href={`${basePath}/p/codex-demo-budget-playground-20260423/`} className={`inline-flex min-h-11 items-center rounded-md border border-slate-300 px-3 text-xs font-semibold hover:bg-slate-50 ${focusRing}`}>Открыть текущий Gantt</a>
        </div>
      </header>

      <main id="epic-review-main" className="mx-auto max-w-[1180px] space-y-5 px-4 py-6 sm:px-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="max-w-4xl">
            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-700">Product plan утверждён · UI ещё не реализован</div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Как безопасно заменить сотрудника во всех задачах эпика</h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">Связь с charter: ускоряем ресурсное планирование, сохраняя факт, завершённые назначения и прозрачность изменений. Выберите только интерфейсные решения; product scope уже зафиксирован.</p>
          </div>
          <div className="mt-4 grid gap-2 text-xs sm:grid-cols-3"><div className="rounded-lg bg-slate-50 p-3"><b>Сейчас:</b> замена по одной задаче</div><div className="rounded-lg bg-slate-50 p-3"><b>Безопасность:</b> done и факт не переносим</div><div className="rounded-lg bg-slate-50 p-3"><b>Источник:</b> local task-preview + source + SQLite snapshot</div></div>
        </section>

        {epicReplacementReviewItems.map((item, index) => {
          const enabled = selection.enabledItemIds.includes(item.id);
          const selectedOption = selection.optionByItemId[item.id];
          return (
            <article key={item.id} className={`rounded-xl border bg-white shadow-sm ${enabled ? "border-amber-400 ring-1 ring-amber-300" : "border-slate-200"}`}>
              <div className="border-b border-slate-200 p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Решение {index + 1} из {epicReplacementReviewItems.length}</div><h2 className="mt-2 text-lg font-semibold">{item.title}</h2><p className="mt-2 max-w-3xl text-xs leading-5 text-slate-600"><b>Scope:</b> {item.scope}</p></div>
                  <label className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-md border px-3 text-xs font-semibold ${enabled ? "border-amber-400 bg-[#fff3a3]" : "border-slate-300 bg-white"} ${focusRing}`}>
                    <input type="checkbox" checked={enabled} onChange={(event) => updateEnabled(item.id, event.target.checked)} className={`h-5 w-5 accent-black ${focusRing}`} />Взять в работу
                  </label>
                </div>
                <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(280px,420px)]">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4"><div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Сейчас</div><p className="mt-2 text-xs leading-5 text-slate-700">{item.current}</p><p className="mt-3 text-[10px] leading-4 text-slate-500"><b>Evidence:</b> {item.source}</p></div>
                  <div className="rounded-lg border border-dashed border-slate-300 bg-[#fafafa] p-3"><CurrentPreview itemId={item.id} /></div>
                </div>
              </div>

              <div className="grid gap-4 p-5 sm:p-6 lg:grid-cols-2">
                {item.options.map((option) => (
                  <label key={option.id} className={`flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-lg border ${selectedOption === option.id ? "border-slate-950 ring-1 ring-slate-950" : "border-slate-200"} ${!enabled ? "opacity-70" : ""}`}>
                    <div className="flex gap-3 p-4"><input type="radio" name={`option-${item.id}`} value={option.id} checked={selectedOption === option.id} disabled={!enabled} onChange={() => setSelection((current) => ({ ...current, optionByItemId: { ...current.optionByItemId, [item.id]: option.id } }))} className={`mt-0.5 h-5 w-5 shrink-0 accent-black ${focusRing}`} /><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">{option.title}</span>{option.recommended && <span className="rounded-full bg-[#fff3a3] px-2 py-0.5 text-[9px] font-bold uppercase">Рекомендую</span>}</div><p className="mt-1 text-xs leading-5 text-slate-600">{option.summary}</p></div></div>
                    <div className="flex min-h-[190px] items-center border-y border-slate-200 bg-slate-50 p-3"><OptionPreview itemId={item.id} optionId={option.id} /></div>
                    <div className="mt-auto p-4 text-[11px] leading-5 text-slate-600"><b>Компромисс:</b> {option.tradeoff}</div>
                  </label>
                ))}
              </div>
              <div className="border-t border-slate-200 px-5 py-4 sm:px-6"><label htmlFor={`comment-${item.id}`} className="text-xs font-semibold">Комментарий владельца к решению</label><textarea id={`comment-${item.id}`} value={selection.commentByItemId[item.id] ?? ""} onChange={(event) => setSelection((current) => ({ ...current, commentByItemId: { ...current.commentByItemId, [item.id]: event.target.value } }))} rows={2} placeholder="Можно оставить пустым" className={`mt-2 w-full resize-y rounded-md border border-slate-300 bg-white p-3 text-sm leading-6 text-black ${focusRing}`} /></div>
            </article>
          );
        })}

        <section className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="prompt-title">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600">Ваш выбор · {selectedCount} из {epicReplacementReviewItems.length}</div><h2 id="prompt-title" className="mt-2 text-xl font-semibold text-black">Готовый prompt для нового чата</h2><p className="mt-1 text-sm leading-6 text-slate-700">Выберите решения, затем скопируйте и отправьте prompt в новом чате этого же worktree.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => { setSelection(createDefaultEpicReplacementReviewSelection()); setStatusMessage("Выбор и комментарии очищены."); }} className={`min-h-11 rounded-md border border-slate-300 px-3 text-xs font-semibold ${focusRing}`}>Очистить</button><button type="button" onClick={copyPrompt} disabled={selectedCount === 0} className={`min-h-11 rounded-md bg-[#ffd200] px-3 text-xs font-semibold text-black disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}>Скопировать prompt</button></div></div>
          <label htmlFor="implementation-prompt" className="mt-5 block text-xs font-semibold text-slate-900">Prompt для реализации</label>
          <textarea id="implementation-prompt" ref={promptRef} readOnly value={prompt} rows={Math.min(30, Math.max(12, prompt.split("\n").length))} className={`mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white p-4 font-mono text-sm leading-6 text-black shadow-inner ${focusRing}`} />
          <div role="status" aria-live="polite" className="mt-3 min-h-5 text-xs text-slate-700">{statusMessage || (hydrated ? "Выбор и комментарии сохраняются локально в этом браузере." : "Загружаю сохранённый выбор…")}</div>
        </section>
      </main>
    </div>
  );
}
