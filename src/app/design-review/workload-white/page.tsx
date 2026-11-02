"use client";

import { useEffect, useRef, useState } from "react";
import {
  buildWorkloadWhitePrompt, defaultWorkloadWhiteSelection,
  normalizeWorkloadWhiteSelection, WORKLOAD_WHITE_STORAGE_KEY,
  type WorkloadWhiteSelection,
} from "@/lib/design-review/workloadWhiteReview";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function ColorPreview({ proposed }: { proposed: boolean }) {
  const color = proposed ? "#FFFFFF" : "#eff1f3";
  return (
    <div className="mt-3 space-y-4 rounded-md border border-brand-gray bg-white p-3 text-xs" data-testid={proposed ? "proposed-preview" : "current-preview"}>
      <div className="flex flex-wrap items-center gap-3 text-brand-black/60">
        {[["#DCFCE7", "<60%"], ["#FFF4B3", "60–<80%"], [color, "80–100%"], ["#FF3B30", ">100%"], ["#F8F9FB", "Нерабочий"]].map(([background, label]) => (
          <span key={label} className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded border border-brand-gray" style={{ backgroundColor: background }} aria-hidden="true" />{label}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-2 border-l border-t border-brand-gray">
        <span className="border-b border-r border-brand-gray p-2">Илья Ветров · 29.09</span>
        <span data-testid="load-cell" className="border-b border-r border-brand-gray p-2 text-center font-semibold text-brand-black/70" style={{ backgroundColor: color }} title="Загрузка: 4:00 (91%) · 29.09–29.09">4:00</span>
        <span className="border-b border-r border-brand-gray p-2">Анна Соколова · 23.09</span>
        <span data-testid="load-cell" className="border-b border-r border-brand-gray p-2 text-center font-semibold text-brand-black/70" style={{ backgroundColor: color }} title="Загрузка: 4:00 (91%) · 23.09–23.09">4:00</span>
      </div>
      <p className="leading-5 text-brand-black/60">Реальные значения Demo из открытой карты. Показан фрагмент рабочих дней, без календарных маркеров.</p>
      <p className="font-mono text-black">{color}{proposed ? " · белый фон" : " · серый фон, визуально ≈ #eff1f3"}</p>
    </div>
  );
}

export default function WorkloadWhiteReviewPage() {
  const [selection, setSelection] = useState<WorkloadWhiteSelection>({ ...defaultWorkloadWhiteSelection });
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const prompt = buildWorkloadWhitePrompt(selection);
  const latestPrompt = useRef(prompt);
  latestPrompt.current = prompt;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(WORKLOAD_WHITE_STORAGE_KEY);
      if (raw) setSelection(normalizeWorkloadWhiteSelection(JSON.parse(raw)));
    } catch {
      setStatus("Не удалось прочитать сохранённый выбор. Выберите решение заново.");
    } finally { setHydrated(true); }
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(WORKLOAD_WHITE_STORAGE_KEY, JSON.stringify(selection)); }
    catch { setStatus("Браузер запретил сохранение: выбор действует до закрытия страницы."); }
  }, [selection, hydrated]);

  function selectPrompt() {
    promptRef.current?.focus();
    promptRef.current?.select();
  }
  async function copyPrompt() {
    const snapshot = prompt;
    selectPrompt();
    try {
      await navigator.clipboard.writeText(snapshot);
      selectPrompt();
      setStatus(latestPrompt.current === snapshot ? "Prompt скопирован и выделен целиком." : "Выбор изменился. Скопируйте обновлённый prompt ещё раз.");
    } catch {
      selectPrompt();
      setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  }

  return (
    <main className="mx-auto max-w-4xl space-y-5 p-4 text-black sm:p-6">
      <a className={`text-sm underline ${focus}`} href="/gant/p/project-1793618093862-ik2cm/">← Вернуться к проекту</a>
      <h1 className="text-xl font-semibold">Белый фон обычной загрузки</h1>
      <p className="text-sm leading-6">Связь с charter: понятная карта загрузки для планирования. Цель: белый фон диапазона 80–100% в карте и её легенде.</p>
      <p className="text-sm leading-6">Источник: ваш комментарий к Demo и живой интерфейс localhost:3002, 02.11.2026. Подтверждено: серые ячейки 4:00 (91%) и серый маркер 80–100%. Меняется только оформление этого диапазона; расчёт нагрузки сохраняется.</p>
      <article className="space-y-4 rounded-lg border border-brand-gray bg-surface-muted p-4">
        <h2 className="font-semibold">Сейчас → 1 вариант</h2>
        <label className={`flex min-h-11 items-center gap-3 font-semibold ${focus}`}>
          <input className="h-5 w-5 accent-brand-yellow" type="checkbox" checked={selection.enabled} disabled={!hydrated} onChange={e => { setStatus(""); setSelection({ ...selection, enabled: e.target.checked }); }} />Взять в работу
        </label>
        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          <section className="min-w-0"><h3 className="text-sm font-semibold">1. Сейчас: светло-серый</h3><ColorPreview proposed={false} /></section>
          <section className="min-w-0">
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="radio" name="white-option" checked={selection.option === "white"} disabled={!hydrated} onChange={() => setSelection({ ...selection, option: "white" })} />2. Белый фон — рекомендую</label>
            <ColorPreview proposed />
            <p className="mt-2 text-xs leading-5">Обычная загрузка не выделяется заливкой. Компромисс: диапазон 80–100% читается по часам и подсказке, без цветового акцента. Сетка, остальные диапазоны и календарные маркеры сохраняются.</p>
          </section>
        </div>
        <label className="block text-sm">Комментарий владельца<textarea className={`mt-2 block min-h-20 w-full rounded border border-brand-gray bg-white p-2 text-black ${focus}`} value={selection.comment} disabled={!hydrated} onChange={e => { setStatus(""); setSelection({ ...selection, comment: e.target.value }); }} /></label>
        <button type="button" className={`min-h-11 rounded border border-brand-gray bg-white px-3 text-sm ${focus}`} onClick={() => { setSelection({ ...defaultWorkloadWhiteSelection }); setStatus("Выбор и комментарий очищены."); }}>Очистить выбор и комментарий</button>
        <p className="break-words text-xs leading-5 text-brand-black/60">Source: src/app/page.tsx — renderHeatmapResourceRow и resource-load-map-legend, bg-brand-gray/60. Аналитика и общая карта проектов вне этого решения.</p>
      </article>
      <section className="min-w-0 space-y-3">
        <h2 className="font-semibold">Готовый prompt для нового чата</h2>
        <p className="text-sm leading-6">Выберите «Взять в работу», скопируйте prompt и отправьте его в новом чате этой же рабочей папки. Это будет командой на реализацию белого фона.</p>
        <label htmlFor="white-prompt" className="block text-sm font-semibold">Prompt для реализации</label>
        <textarea id="white-prompt" ref={promptRef} readOnly value={prompt} rows={14} className={`block w-full min-w-0 max-w-full rounded border border-brand-gray p-3 ${focus}`} style={{ color: "#000000", backgroundColor: "#FFFFFF", fontSize: "14px", lineHeight: "24px" }} />
        <button type="button" disabled={!selection.enabled || !hydrated} onClick={copyPrompt} className={`min-h-11 rounded bg-brand-yellow px-4 text-sm font-semibold disabled:opacity-50 ${focus}`}>Скопировать prompt</button>
        <p role="status" className="text-sm">{status || (!selection.enabled ? "Ни одно решение не взято в работу." : "Выбор сохранён только в этом браузере.")}</p>
      </section>
    </main>
  );
}
