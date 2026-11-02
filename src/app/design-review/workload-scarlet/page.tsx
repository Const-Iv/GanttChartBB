"use client";

import { useEffect, useRef, useState } from "react";
import {
  buildWorkloadScarletPrompt, defaultWorkloadScarletSelection,
  normalizeWorkloadScarletSelection, WORKLOAD_SCARLET_STORAGE_KEY,
  type WorkloadScarletSelection,
} from "@/lib/design-review/workloadScarletReview";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

function ColorPreview({ proposed }: { proposed: boolean }) {
  const color = proposed ? "#FF3B30" : "#FEE2E2";
  return (
    <div className="mt-3 space-y-4 rounded-md border border-brand-gray bg-white p-3 text-xs" data-testid={proposed ? "proposed-preview" : "current-preview"}>
      <div className="flex flex-wrap items-center gap-3 text-brand-black/60">
        {[["#DCFCE7", "<60%"], ["#FFF4B3", "60–<80%"], ["#eff1f3", "80–100%"], [color, ">100%"], ["#F8F9FB", "Нерабочий"]].map(([background, label]) => (
          <span key={label} className="inline-flex items-center gap-1">
            <span className="h-3 w-3 rounded border border-brand-gray" style={{ backgroundColor: background }} aria-hidden="true" />{label}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <span>Заливка ячейки &gt;100%:</span>
        <span className="inline-block h-6 w-24 border border-brand-gray" style={{ backgroundColor: color }} aria-label={`Образец заливки ${color}`} />
      </div>
      <p className="leading-5 text-brand-black/60">Образец цвета, без вымышленных часов. В открытом периоде Demo перегруженных ячеек нет.</p>
      <p className="font-mono text-black">{color}{proposed ? " · часы #000000" : " · часы чёрные с прозрачностью 70%"}</p>
    </div>
  );
}

export default function WorkloadScarletReviewPage() {
  const [selection, setSelection] = useState<WorkloadScarletSelection>({ ...defaultWorkloadScarletSelection });
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const prompt = buildWorkloadScarletPrompt(selection);
  const latestPrompt = useRef(prompt);
  latestPrompt.current = prompt;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(WORKLOAD_SCARLET_STORAGE_KEY);
      if (raw) setSelection(normalizeWorkloadScarletSelection(JSON.parse(raw)));
    } catch {
      setStatus("Не удалось прочитать сохранённый выбор. Выберите решение заново.");
    } finally { setHydrated(true); }
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(WORKLOAD_SCARLET_STORAGE_KEY, JSON.stringify(selection)); }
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
      <a className={`text-sm underline ${focus}`} href="/gant/p/codex-demo-budget-playground-20260423/">← Вернуться к проекту</a>
      <h1 className="text-xl font-semibold">Более заметная перегрузка сотрудников</h1>
      <p className="text-sm leading-6">Связь с charter: быстрее замечать конфликты загрузки при планировании. Меняется только цвет «&gt;100%» в легенде и соответствующих ячейках Ганта.</p>
      <p className="text-sm leading-6">Источник: ваш комментарий к Demo и живой интерфейс localhost:3000, 02.11.2026. Подтверждено в браузере: текущий маркер #FEE2E2. Расчёт нагрузки и данные проекта не меняются.</p>
      <article className="space-y-4 rounded-lg border border-brand-gray bg-surface-muted p-4">
        <h2 className="font-semibold">Сейчас → 1 вариант</h2>
        <label className={`flex min-h-11 items-center gap-3 font-semibold ${focus}`}>
          <input className="h-5 w-5 accent-brand-yellow" type="checkbox" checked={selection.enabled} disabled={!hydrated} onChange={e => { setStatus(""); setSelection({ ...selection, enabled: e.target.checked }); }} />Взять в работу
        </label>
        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          <section className="min-w-0"><h3 className="text-sm font-semibold">Сейчас: бледно-розовый</h3><ColorPreview proposed={false} /></section>
          <section className="min-w-0">
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="radio" name="scarlet-option" checked={selection.option === "scarlet"} disabled={!hydrated} onChange={() => setSelection({ ...selection, option: "scarlet" })} />Яркий алый — рекомендую</label>
            <ColorPreview proposed />
            <p className="mt-2 text-xs leading-5">Перегрузка заметнее на фоне остальных диапазонов. Компромисс: ячейки сильнее привлекают внимание; часы будут сплошным чёрным для читаемости.</p>
          </section>
        </div>
        <label className="block text-sm">Комментарий владельца<textarea className={`mt-2 block min-h-20 w-full rounded border border-brand-gray bg-white p-2 text-black ${focus}`} value={selection.comment} disabled={!hydrated} onChange={e => { setStatus(""); setSelection({ ...selection, comment: e.target.value }); }} /></label>
        <button type="button" className={`min-h-11 rounded border border-brand-gray bg-white px-3 text-sm ${focus}`} onClick={() => { setSelection({ ...defaultWorkloadScarletSelection }); setStatus("Выбор и комментарий очищены."); }}>Очистить выбор и комментарий</button>
        <p className="break-words text-xs leading-5 text-brand-black/60">Source: src/app/page.tsx — renderHeatmapResourceRow и resource-load-map-legend; src/app/globals.css — danger-soft. Общий цвет ошибок не меняется.</p>
      </article>
      <section className="min-w-0 space-y-3">
        <h2 className="font-semibold">Готовый prompt для нового чата</h2>
        <p className="text-sm leading-6">Выберите «Взять в работу», скопируйте prompt и отправьте его в новом чате этой же рабочей папки. Это будет командой на реализацию выбранного цвета.</p>
        <label htmlFor="scarlet-prompt" className="block text-sm font-semibold">Prompt для реализации</label>
        <textarea id="scarlet-prompt" ref={promptRef} readOnly value={prompt} rows={14} className={`block w-full min-w-0 max-w-full rounded border border-brand-gray p-3 ${focus}`} style={{ color: "#000000", backgroundColor: "#FFFFFF", fontSize: "14px", lineHeight: "24px" }} />
        <button type="button" disabled={!selection.enabled || !hydrated} onClick={copyPrompt} className={`min-h-11 rounded bg-brand-yellow px-4 text-sm font-semibold disabled:opacity-50 ${focus}`}>Скопировать prompt</button>
        <p role="status" className="text-sm">{status || (!selection.enabled ? "Ни одно решение не взято в работу." : "Выбор сохранён только в этом браузере.")}</p>
      </section>
    </main>
  );
}
