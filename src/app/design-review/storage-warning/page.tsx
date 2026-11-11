"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Dialog } from "@/app/_components/ui/Dialog";
import { buildStorageWarningReviewPrompt, defaultStorageWarningChoice, normalizeStorageWarningChoice, STORAGE_WARNING_EXAMPLE_REPORT, STORAGE_WARNING_REVIEW_KEY } from "@/lib/design-review/storageWarningReview";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const button = `min-h-11 rounded-md border border-brand-gray px-3 py-2 text-sm ${focus}`;
const card = "min-w-0 rounded-lg border border-brand-gray bg-white p-4";

export default function StorageWarningReviewPage() {
  const [choice, setChoice] = useState(defaultStorageWarningChoice);
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const report = useRef<HTMLTextAreaElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const prompt = buildStorageWarningReviewPrompt(choice);
  const currentPrompt = useRef(prompt);
  currentPrompt.current = prompt;

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_WARNING_REVIEW_KEY);
      if (saved) setChoice(normalizeStorageWarningChoice(JSON.parse(saved)));
    } catch { setStatus("Не удалось прочитать выбор. Выберите заново."); }
    finally { setHydrated(true); }
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(STORAGE_WARNING_REVIEW_KEY, JSON.stringify(choice)); }
    catch { setStatus("Выбор не удалось сохранить. Он действует до закрытия страницы."); }
  }, [choice, hydrated]);
  useEffect(() => {
    if (dialogOpen && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!dialogOpen && dialog.current?.open) dialog.current.close();
  }, [dialogOpen]);

  function select(ref: React.RefObject<HTMLTextAreaElement | null>) {
    ref.current?.focus();
    ref.current?.setSelectionRange(0, ref.current.value.length);
  }
  async function copy(text: string, kind: "report" | "prompt") {
    const ref = kind === "report" ? report : promptRef;
    select(ref);
    try {
      await navigator.clipboard.writeText(text);
      select(ref);
      if (kind === "report") setCopyStatus("Сообщение скопировано и выделено целиком.");
      else setStatus(currentPrompt.current === text ? "Prompt скопирован и выделен целиком." : "Выбор изменился. Новый prompt выделен — скопируйте его заново.");
    } catch {
      select(ref);
      const message = "Текст выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать вручную.";
      if (kind === "report") setCopyStatus(message); else setStatus(message);
    }
  }

  return <main className="bb-design-scope min-h-screen bg-[#f5f6f8] p-4 text-black sm:p-6">
    <div className="mx-auto max-w-5xl space-y-5">
      <header>
        <p className="text-xs text-black/60">GanttBB · Согласование окна · 11.11.2026</p>
        <h1 className="mt-2 text-2xl font-semibold">Предупреждение о месте на сервере</h1>
        <p className="mt-2 text-sm leading-6">Сценарий и текст согласованы. Здесь проверяем окно перед реализацией: максимум два показа за 24 часа на аккаунт, с интервалом не менее 12 часов.</p>
      </header>

      <section className={card} aria-labelledby="storage-current-title">
        <h2 id="storage-current-title" className="text-lg font-semibold">Сейчас</h2>
        <p className="mt-2 text-sm leading-6">В приложении нет предупреждения о свободном месте. Серверная проверка пишет результат в журнал. Ниже — настоящий интерфейс этого task preview, без изменений проектов.</p>
        <iframe inert tabIndex={-1} title="Текущий интерфейс GanttBB" src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/`} className="pointer-events-none mt-3 h-64 w-full rounded border border-brand-gray" />
        <details className="mt-3 text-xs leading-5 text-black/60"><summary className={`cursor-pointer ${focus}`}>Источники сравнения</summary><p className="mt-2 break-words">AuthGate.tsx — текущий вход и общие уведомления; SavedStatesDialogController.tsx — существующие окна; ui/Dialog.tsx — общий Dialog. Основа: локальный e6e2e91. Новый глобальный Popup и API ещё не реализованы.</p></details>
      </section>

      <section className={card} aria-labelledby="storage-variant-title">
        <h2 id="storage-variant-title" className="text-lg font-semibold">Сейчас → закрываемое окно с сообщением</h2>
        <fieldset disabled={!hydrated} className="mt-3 space-y-3">
          <legend className="sr-only">Вариант оформления предупреждения</legend>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="radio" name="storage-warning-variant" checked readOnly className={`h-5 w-5 accent-black ${focus}`} />Окно с копированием · рекомендую</label>
          <p className="text-sm leading-6">Повторяет оформление существующих окон GanttBB. Видны риск, свободное место и конкретное сообщение разработчикам. После закрытия можно продолжить работу.</p>
          <p className="text-sm leading-6">Компромисс: окно требует внимания и временно перекрывает страницу. Поэтому оно не перекрывает другое окно и показывается редко.</p>
        </fieldset>
        <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm leading-6"><strong>Изолированный пример:</strong> свободно 8,75 ГБ. Это тестовые данные макета; рабочий диск не заполняется, реальным пользователям окно не показывается.</div>
        <button ref={launcher} type="button" onClick={() => { setCopyStatus(""); setDialogOpen(true); }} className={`${button} mt-3`}>Посмотреть окно</button>
        <p className="mt-3 text-xs leading-5 text-black/60">Где: после входа и во время работы, для всех ролей. Проверки места и частоты будут реализованы после выбора этого решения; макет их не имитирует как работающую серверную защиту.</p>
      </section>

      <section className={card} aria-labelledby="storage-choice-title">
        <h2 id="storage-choice-title" className="font-semibold">Решение владельца</h2>
        <label className="mt-3 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={choice.optedIn} disabled={!hydrated} onChange={e => setChoice(s => ({ ...s, optedIn: e.target.checked }))} className={`h-5 w-5 accent-black ${focus}`} />Взять в работу</label>
        <label htmlFor="storage-owner-comment" className="mt-3 block text-sm">Комментарий владельца</label>
        <textarea id="storage-owner-comment" value={choice.comment} disabled={!hydrated} onChange={e => setChoice(s => ({ ...s, comment: e.target.value }))} rows={3} className={`mt-2 block w-full min-w-0 rounded border border-brand-gray bg-white p-3 text-sm text-black ${focus}`} />
        <p className="mt-2 text-xs leading-5 text-black/60">Выбор и комментарий сохраняются только в этом браузере макета. Их можно изменить или очистить.</p>
      </section>

      <section className={card} aria-labelledby="storage-prompt-title">
        <h2 id="storage-prompt-title" className="font-semibold">Готовый prompt для нового чата</h2>
        <div className="my-3 flex flex-wrap gap-2">
          <button type="button" disabled={!hydrated} onClick={() => { setChoice(defaultStorageWarningChoice()); setStatus("Выбор и комментарий очищены."); }} className={button}>Очистить выбор и комментарий</button>
          <button type="button" disabled={!hydrated || !choice.optedIn} onClick={() => void copy(prompt, "prompt")} className={`${button} border-black font-semibold disabled:opacity-50`}>Скопировать prompt</button>
        </div>
        <label htmlFor="storage-implementation-prompt" className="block text-sm font-medium">Prompt для реализации</label>
        <textarea ref={promptRef} id="storage-implementation-prompt" readOnly value={prompt} rows={15} className={`mt-2 block w-full min-w-0 max-w-full resize-y rounded border border-brand-gray p-3 font-mono ${focus}`} style={{ color: "#000", backgroundColor: "#fff", fontSize: "14px", lineHeight: "24px" }} />
        <p role="status" data-testid="review-copy-status" className="mt-3 min-h-6 text-sm leading-6">{status || "Посмотрите окно, включите «Взять в работу» и скопируйте prompt. Отправка prompt в новом чате этого worktree согласует оформление и запускает реализацию."}</p>
      </section>
    </div>

    <Dialog ref={dialog} aria-labelledby="storage-warning-title" aria-describedby="storage-warning-description" className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain" onClose={() => { setDialogOpen(false); launcher.current?.focus(); }}>
      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-3"><AlertTriangle aria-hidden="true" className="mt-1 h-5 w-5 shrink-0 text-amber-700" /><h2 id="storage-warning-title" className="text-lg font-semibold leading-6">На сервере заканчивается место</h2></div>
        <p id="storage-warning-description" className="mt-3 text-sm leading-6">Свободно <strong>8,75 ГБ</strong>. Безопасный запас — не менее 10 ГБ. Если диск заполнится, изменения могут не сохраниться.</p>
        <label htmlFor="storage-developer-message" className="mt-3 block text-sm leading-6">Передайте разработчикам сообщение ниже. Здесь показан тестовый пример.</label>
        <textarea ref={report} id="storage-developer-message" readOnly value={STORAGE_WARNING_EXAMPLE_REPORT} rows={8} className={`mt-2 block w-full min-w-0 rounded border border-brand-gray p-3 ${focus}`} style={{ color: "#000", backgroundColor: "#fff", fontSize: "14px", lineHeight: "24px" }} />
        <p role="status" data-testid="report-copy-status" className="mt-2 min-h-6 text-xs leading-5">{copyStatus}</p>
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => dialog.current?.close()} className={button}>Закрыть</button>
          <button type="button" onClick={() => void copy(STORAGE_WARNING_EXAMPLE_REPORT, "report")} className={`${button} border-black bg-brand-black font-semibold text-white`}>Скопировать для разработчиков</button>
        </div>
      </div>
    </Dialog>
  </main>;
}
