"use client";

import Image from "next/image";
import { LockKeyhole } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import styles from "../project-access/page.module.css";
import { buildReaderReviewPrompt, defaultReaderSelection, normalizeReaderSelection, READER_REVIEW_OPTION, READER_REVIEW_SOURCE, READER_REVIEW_STORAGE_KEY } from "@/lib/design-review/projectReaderReview";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const button = `min-h-10 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm ${focus}`;
const tabs = ["Гант", "Таймлайн", "Каталог", "Бюджет", "Планирование", "Аналитика"];
const denied = "У вас доступ только для просмотра. Для внесения изменений обратитесь к администратору.";

function ReaderExample({ proposed }: { proposed: boolean }) {
  const [active, setActive] = useState("Гант");
  const [message, setMessage] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [filter, setFilter] = useState("");
  return <div className="min-w-0 space-y-3 rounded-md border border-slate-300 bg-white p-3" data-testid={proposed ? "proposed-reader" : "current-reader"}>
    <p className="text-sm font-semibold">{proposed ? "Разработка нового ББ Ст.2" : "Разработка нового ББ · локальная копия"}</p>
    <div className="flex min-w-0 gap-1 overflow-x-auto pb-1" aria-label={proposed ? "Разделы в варианте" : "Разделы сейчас"}>
      {tabs.map((tab, index) => {
        const locked = !proposed && index > 1;
        return <button key={tab} type="button" aria-pressed={!locked && active === tab} aria-disabled={locked || undefined}
          onFocus={() => { if (locked) setMessage("У вас нет доступа к этому разделу. Обратитесь к администратору."); }}
          onClick={() => { if (locked) { setMessage("У вас нет доступа к этому разделу. Обратитесь к администратору."); return; } setActive(tab); setMessage(`Открыт раздел «${tab}» для просмотра. В review рабочие данные не загружаются.`); }}
          className={`inline-flex min-h-10 shrink-0 items-center gap-1 rounded border px-2 text-xs ${focus} ${locked ? "border-slate-300 bg-slate-200 text-slate-600" : active === tab ? "border-[#ffd200] bg-[#ffd200] text-black" : "border-slate-200 bg-white text-black"}`}>
          {locked && <LockKeyhole className="h-3 w-3" aria-hidden="true" />}{tab}
        </button>;
      })}
    </div>
    <p className="inline-flex items-center gap-1 text-xs font-semibold"><LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />Только просмотр · {proposed ? "весь проект" : "2 раздела"}</p>
    <div className="flex flex-wrap gap-2" aria-label="Действия проекта">
      {["Сохранить", "Загрузить"].map(label => <button type="button" key={label} aria-label={`${label}: нет доступа`} onClick={() => setMessage(denied)} className={`${button} inline-flex items-center gap-1 text-slate-500`}><span>{label}</span><LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" /></button>)}
      <button type="button" className={button} aria-expanded={filterOpen} onClick={() => setFilterOpen(value => !value)}>Фильтр</button>
    </div>
    {filterOpen && <label className="block text-xs">Личный фильтр в примере<input value={filter} onChange={event => setFilter(event.target.value)} className={`mt-1 block min-h-10 w-full rounded border border-slate-400 p-2 text-sm ${focus}`} /><span className="mt-1 block">{filter ? `Личный фильтр: ${filter}` : "Задайте текст фильтра"}. Общий проект не меняется.</span></label>}
    <p role="status" className="min-h-14 text-xs leading-5 text-slate-700">{message || "Нажмите вкладку, замок или фильтр. Это изолированный пример навигации и ограничений, без запросов к данным проекта."}</p>
  </div>;
}

export default function ProjectReaderReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const [selection, setSelection] = useState(defaultReaderSelection);
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try { const raw = localStorage.getItem(READER_REVIEW_STORAGE_KEY); if (raw) setSelection(normalizeReaderSelection(JSON.parse(raw))); }
      catch { setStatus("Сохранённый выбор недоступен. Решение не взято в работу."); }
      setHydrated(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(READER_REVIEW_STORAGE_KEY, JSON.stringify(selection)); }
    catch { queueMicrotask(() => setStatus("Выбор не удалось сохранить; он действует до закрытия страницы.")); }
  }, [selection, hydrated]);
  const prompt = buildReaderReviewPrompt(selection);
  const selectPrompt = () => { const node = promptRef.current; if (node) { node.focus(); node.setSelectionRange(0, node.value.length); } };
  const copy = async () => {
    const snapshot = prompt;
    selectPrompt();
    try { await navigator.clipboard.writeText(snapshot); selectPrompt(); setStatus(promptRef.current?.value === snapshot ? "Prompt скопирован и выделен целиком." : "Выбор изменился. Обновлённый prompt выделен; скопируйте его заново."); }
    catch { selectPrompt(); setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную."); }
  };
  return <div className={`${styles.review} bb-design-scope min-h-screen min-w-0 overflow-x-hidden bg-slate-50 text-slate-950`}>
    <a href="#reader-review" className={`sr-only fixed left-3 top-3 z-50 rounded bg-black p-3 text-white focus:not-sr-only ${focus}`}>Перейти к содержанию</a>
    <main id="reader-review" className="mx-auto min-w-0 max-w-6xl space-y-5 px-4 py-6">
      <header className="space-y-3">
        <p className="text-xs font-semibold text-slate-600">GanttBB · review доступа · Наталья Расевич</p>
        <h1 className="text-2xl font-semibold">Один проект целиком, строго просмотр</h1>
        <p className="text-sm leading-6">Продуктовый план согласован 05.11.2026: n.rasevych.bba@bbooster.io читает все данные «Разработки нового ББ Ст.2», включая финансы, существующие сценарии и историю. Права Киры сохраняются. Здесь выбирается только состояние интерфейса; права и production не меняются.</p>
        <p className="rounded border border-slate-300 bg-white p-3 text-xs leading-5">{READER_REVIEW_SOURCE} Целевой production ID: project-1792577012499-64wt5. Аккаунт Натальи ещё не создан.</p>
        <a href={`${basePath}/p/project-1771832570089-doqac/`} className={`inline-block text-sm underline ${focus}`}>Открыть текущий изолированный экран</a>
        <figure className="overflow-hidden rounded border border-slate-300 bg-white"><Image src={`${basePath}/design-review/project-reader/current-header.png`} width={1440} height={125} alt="Реальный текущий экран ограниченного QA-аккаунта: два доступных раздела, остальные под замками, режим только просмотра" loading="eager" unoptimized className="h-auto w-full" /><figcaption className="p-3 text-xs text-slate-600">Снимок реального локального интерфейса. Примеры ниже повторяют его вкладки и общий способ объяснения запретов; содержимое разделов здесь не моделируется.</figcaption></figure>
      </header>
      <section className="min-w-0 space-y-4 rounded-lg border border-slate-300 bg-white p-4" aria-labelledby="decision-title">
        <h2 id="decision-title" className="text-lg font-semibold">Все разделы одного проекта при строгом просмотре</h2>
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-3"><h3 className="font-semibold">Сейчас</h3><p className="text-sm leading-6">Ограниченному аккаунту доступны два раздела; Каталог, Бюджет, Планирование и Аналитика закрыты. Это не обеспечивает запрос Натальи.</p><ReaderExample proposed={false} /></div>
          <div className="min-w-0 space-y-3"><h3 className="font-semibold">Вариант 1 · Все вкладки активны, запись под замками</h3><p className="text-sm leading-6">Все шесть разделов открываются для чтения. Режим помечен «Только просмотр · весь проект». Любые действия изменения закрыты замками; нажатие объясняет запрет и не открывает редактор или подтверждение записи.</p><ReaderExample proposed /></div>
        </div>
        <p className="text-xs leading-5"><strong>Рекомендация:</strong> сохранить знакомые вкладки и текущий способ блокировки. <strong>Компромисс:</strong> действия записи остаются видимыми, но недоступными. Личные фильтры, масштаб и раскрытие не меняют общий проект.</p>
        <p className="text-xs leading-5 text-slate-600"><strong>Область:</strong> состояния навигации и действий во всех существующих разделах назначенного проекта. Нового экрана прав и переключателя своих прав нет. <strong>Источник:</strong> {READER_REVIEW_SOURCE}</p>
        <fieldset disabled={!hydrated} className="min-w-0 space-y-3 rounded border border-slate-300 bg-slate-50 p-3">
          <legend className="px-1 text-sm font-semibold">Решение владельца</legend>
          <label className="flex min-h-10 items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={selection.enabled} onChange={event => setSelection(value => ({ ...value, enabled: event.target.checked }))} className={`h-4 w-4 ${focus}`} />Взять в работу: все разделы, только просмотр</label>
          <label className="flex min-h-10 items-center gap-2 text-sm"><input type="radio" name="reader-variant" checked={selection.option === READER_REVIEW_OPTION} onChange={() => setSelection(value => ({ ...value, option: READER_REVIEW_OPTION }))} className={`h-4 w-4 ${focus}`} />Активные вкладки и замки на действиях записи</label>
          <label className="block text-sm">Комментарий владельца<textarea rows={2} value={selection.comment} onChange={event => setSelection(value => ({ ...value, comment: event.target.value }))} className={`mt-1 block w-full min-w-0 rounded border border-slate-400 bg-white p-2 text-black ${focus}`} /></label>
        </fieldset>
      </section>
      <section className="min-w-0 space-y-3 rounded-lg border border-slate-300 bg-white p-4" aria-labelledby="prompt-title">
        <h2 id="prompt-title" className="text-lg font-semibold">Готовый prompt для нового чата</h2>
        <p className="text-sm leading-6">Выбор и комментарий сохраняются только в этом браузере. Для применения выбранного интерфейса скопируйте prompt и отправьте его как команду реализации в чате этой же рабочей папки.</p>
        <label htmlFor="implementation-prompt" className="block text-sm font-semibold">Prompt для реализации</label>
        <textarea id="implementation-prompt" ref={promptRef} value={prompt} readOnly spellCheck={false} rows={18} className={`block w-full min-w-0 max-w-full resize-y whitespace-pre-wrap break-words rounded border border-slate-400 bg-white p-3 text-black ${focus}`} style={{ color: "#000000", backgroundColor: "#ffffff", fontSize: "14px", lineHeight: "24px" }} />
        <div className="flex flex-wrap gap-3"><button type="button" className={`${button} disabled:opacity-50`} disabled={!selection.enabled} onClick={copy}>Скопировать prompt</button><button type="button" className={button} onClick={() => { setSelection(defaultReaderSelection()); setStatus("Выбор и комментарий очищены."); }}>Очистить выбор и комментарий</button></div>
        <p role="status" aria-live="polite" className="min-h-6 text-sm">{status}</p>
      </section>
    </main>
  </div>;
}
