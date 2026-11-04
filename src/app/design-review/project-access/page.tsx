"use client";

import Image from "next/image";
import { LockKeyhole } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import styles from "./page.module.css";
import {
  buildProjectAccessReviewPrompt,
  createDefaultProjectAccessReviewSelection,
  normalizeProjectAccessReviewSelection,
  projectAccessReviewItems,
  PROJECT_ACCESS_REVIEW_STORAGE_KEY,
  type ProjectAccessReviewSelection,
} from "@/lib/design-review/projectAccessReview";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const button = `min-h-10 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm ${focus}`;
const tabs = ["Гант", "Таймлайн", "Каталог", "Бюджет", "Планирование", "Аналитика"];

function NavigationExample({ restricted }: { restricted: boolean }) {
  const [active, setActive] = useState("Гант");
  const [message, setMessage] = useState("");
  return <div className="min-w-0 rounded-md border border-slate-300 bg-white p-3" data-testid={restricted ? "restricted-navigation" : "current-navigation"}>
    <div className="mb-3 text-sm font-semibold">{restricted ? "Разработка нового ББ Ст.2" : "Разработка нового ББ"}</div>
    <div className="flex flex-wrap gap-1" aria-label="Разделы проекта">
      {tabs.map((tab, index) => {
        const denied = restricted && index > 1;
        return <button key={tab} type="button" aria-pressed={!denied && active === tab} aria-disabled={denied || undefined}
          title={denied ? "Нет доступа к разделу" : undefined}
          onFocus={() => { if (denied) setMessage("У вас нет доступа к этому разделу. Обратитесь к администратору."); }}
          onClick={() => {
            if (denied) { setMessage("У вас нет доступа к этому разделу. Обратитесь к администратору."); return; }
            setActive(tab); setMessage(`Открыт раздел «${tab}» в локальной демонстрации навигации.`);
          }}
          className={`inline-flex min-h-10 items-center gap-1 rounded-md border px-2 text-xs ${focus} ${denied ? "border-slate-300 bg-slate-200 text-slate-600" : active === tab ? "border-[#ffd200] bg-[#ffd200] text-black" : "border-slate-200 bg-white text-slate-800"}`}>
          {denied && <LockKeyhole className="h-3 w-3" aria-hidden="true" />}{tab}
        </button>;
      })}
    </div>
    <p role="status" className="mt-3 min-h-12 text-xs leading-5 text-slate-700">{message || "Выберите раздел, чтобы проверить поведение навигации. Данные проекта здесь не загружаются."}</p>
  </div>;
}

function ModeExample({ current = false }: { current?: boolean }) {
  const [mode, setMode] = useState("view");
  const [scale, setScale] = useState("Дни");
  const [task, setTask] = useState("Новая задача 1");
  const [message, setMessage] = useState("");
  const editor = current || mode === "edit";
  return <div className="min-w-0 space-y-3 rounded-md border border-slate-300 bg-white p-3" data-testid={current ? "current-mode" : "proposed-mode"}>
    {!current && <label className="block text-xs font-medium">Демонстрация назначенного режима
      <select aria-label="Демонстрация назначенного режима" value={mode} onChange={e => setMode(e.target.value)} className={`mt-1 block min-h-10 w-full rounded border border-slate-400 bg-white p-2 text-sm ${focus}`}>
        <option value="view">Просмотр — начальный доступ Киры</option><option value="edit">Редактирование — пример другого назначения</option>
      </select>
      <span className="mt-1 block text-xs font-normal text-slate-600">Этот переключатель есть только в review. Реальные права назначает владелец через агента.</span>
    </label>}
    {!current && <p className="inline-flex rounded bg-slate-100 px-2 py-1 text-xs font-semibold">{editor ? "Редактирование · 2 раздела" : "Только просмотр · 2 раздела"}</p>}
    <div className="flex flex-wrap gap-2">
      {editor && ["Добавить группу", ...(current ? ["Сохранить", "Загрузить", "Сценарии"] : [])].map(text => <button key={text} type="button" className={button} onClick={() => setMessage(`Показано действие «${text}». В review оно не выполняется на данных проекта.`)}>{text}</button>)}
      <button type="button" className={button} onClick={() => setMessage("Фильтр доступен в обоих режимах. Review показывает состав действий; фильтрация рабочих данных здесь не выполняется.")}>Фильтр</button>
      <label className="text-xs">Масштаб
        <select aria-label="Масштаб" value={scale} onChange={e => setScale(e.target.value)} className={`ml-2 min-h-10 rounded border border-slate-300 bg-white p-2 text-sm ${focus}`}>
          {["Дни", "Недели", "Циклы", "Кварталы"].map(text => <option key={text}>{text}</option>)}
        </select>
      </label>
    </div>
    <label className="block text-xs font-semibold">Название задачи · строка из локального исходного экрана
      {editor ? <input aria-label="Название задачи в демонстрации" value={task} onChange={e => setTask(e.target.value)} className={`mt-1 block min-h-10 w-full rounded border border-slate-400 p-2 text-sm font-normal ${focus}`} /> : <span className="mt-1 block p-2 text-sm font-normal">Новая задача 1</span>}
    </label>
    <p role="status" className="text-xs leading-5 text-slate-700">{message}</p>
    <p className="text-xs leading-5 text-slate-600">Демонстрация меняет только локальный пример. Задачи, сроки, финансы и production не затрагиваются.</p>
  </div>;
}

function DenialExample() {
  const [kind, setKind] = useState("project");
  const [returned, setReturned] = useState(false);
  const messages: Record<string, string> = {
    project: "У вас нет доступа к этому проекту. Обратитесь к администратору.",
    section: "У вас нет доступа к этому разделу. Обратитесь к администратору.",
    write: "У вас доступ только для просмотра. Для внесения изменений обратитесь к администратору.",
  };
  return <div className="min-w-0 rounded-md border border-slate-300 bg-white p-3" data-testid="denial-example">
    <label className="block text-xs font-semibold">Проверить причину отказа
      <select value={kind} onChange={e => { setKind(e.target.value); setReturned(false); }} className={`mt-1 min-h-10 w-full rounded border border-slate-400 bg-white p-2 text-sm ${focus}`}>
        <option value="project">Другой проект</option><option value="section">Другой раздел</option><option value="write">Попытка изменить данные</option>
      </select>
    </label>
    <div className="mt-3 rounded-md border border-slate-300 bg-slate-50 p-4">
      <div className="flex items-center gap-2 font-semibold"><LockKeyhole className="h-4 w-4" aria-hidden="true" />Доступ ограничен</div>
      <p role="status" className="my-3 text-sm leading-6">{returned ? "В демонстрации выбран возврат в «Гант» доступного проекта. Серверный переход здесь не выполняется." : messages[kind]}</p>
      <button type="button" className={button} onClick={() => setReturned(true)}>Вернуться в доступный проект</button>
    </div>
  </div>;
}

export default function ProjectAccessReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const [selection, setSelection] = useState(createDefaultProjectAccessReviewSelection);
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const raw = localStorage.getItem(PROJECT_ACCESS_REVIEW_STORAGE_KEY);
        if (raw) setSelection(normalizeProjectAccessReviewSelection(JSON.parse(raw)));
      } catch { setStatus("Сохранённый выбор недоступен. Решения не взяты в работу."); }
      setHydrated(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(PROJECT_ACCESS_REVIEW_STORAGE_KEY, JSON.stringify(selection)); }
    catch { queueMicrotask(() => setStatus("Выбор не удалось сохранить в браузере. Он действует до закрытия страницы.")); }
  }, [selection, hydrated]);
  const prompt = useMemo(() => buildProjectAccessReviewPrompt(selection), [selection]);
  const selectPrompt = () => {
    const textarea = promptRef.current;
    if (!textarea) return;
    textarea.focus();
    textarea.setSelectionRange(0, textarea.value.length);
  };
  const copyPrompt = async () => {
    const snapshot = prompt;
    selectPrompt();
    try {
      await navigator.clipboard.writeText(snapshot);
      selectPrompt();
      setStatus(promptRef.current?.value === snapshot ? "Prompt скопирован и выделен целиком." : "Выбор изменился. Обновлённый prompt выделен; скопируйте его заново.");
    } catch {
      selectPrompt();
      setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную.");
    }
  };
  const update = (change: Partial<ProjectAccessReviewSelection>) => setSelection(old => ({ ...old, ...change }));
  return <div className={`${styles.review} bb-design-scope min-h-screen overflow-x-hidden bg-slate-50 text-slate-950`}>
    <a href="#access-review" className={`sr-only fixed left-3 top-3 z-50 rounded bg-black p-3 text-white focus:not-sr-only ${focus}`}>Перейти к содержанию</a>
    <main id="access-review" className="mx-auto min-w-0 max-w-6xl space-y-6 px-4 py-6">
      <header className="space-y-3">
        <p className="text-xs font-semibold text-slate-600">GanttBB · проверка решений · доступ к проекту</p>
        <h1 className="text-2xl font-semibold">Кира: один проект, два раздела, только просмотр</h1>
        <p className="max-w-4xl text-sm leading-6">Согласованный план: «Разработка нового ББ Ст.2», Гант и Таймлайн, включая финансы. Владелец назначает просмотр или редактирование через агента. Здесь проверяются только интерфейсные решения; аккаунт Киры пока не создан.</p>
        <p className="rounded-md border border-slate-300 bg-white p-3 text-xs leading-5">Источник текущего экрана: реальный локальный preview на отдельной копии SQLite, проект «Разработка нового ББ», 04.11.2026. Это не production Ст.2. В production отдельно подтверждён ID целевого проекта: project-1792577012499-64wt5. Скриншот и примеры ниже показывают навигацию и действия, а не данные Ст.2.</p>
        <a href={`${basePath}/p/project-1771832570089-doqac/`} className={`inline-block text-sm underline ${focus}`}>Открыть исходный локальный экран</a>
        <figure className="overflow-hidden rounded-md border border-slate-300 bg-white">
          <Image src={`${basePath}/design-review/project-access/current-header.png`} width={1280} height={103} alt="Текущий интерфейс: все шесть вкладок и действия Сохранить, Загрузить, Сценарии доступны после входа" className="h-auto w-full" loading="eager" unoptimized />
          <figcaption className="p-3 text-xs text-slate-600">Реальный текущий экран. Ниже — интерактивные варианты, изолированные от рабочих данных.</figcaption>
        </figure>
      </header>

      {projectAccessReviewItems.map(item => <section key={item.id} aria-labelledby={`${item.id}-title`} className="min-w-0 space-y-4 rounded-lg border border-slate-300 bg-white p-4 sm:p-5">
        <h2 id={`${item.id}-title`} className="text-lg font-semibold">{item.title}</h2>
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-3"><h3 className="text-sm font-semibold">Сейчас</h3><p className="text-sm leading-6">{item.current}</p>
            {item.id === "navigation" ? <NavigationExample restricted={false} /> : item.id === "mode" ? <ModeExample current /> : <div className="rounded border border-slate-300 p-3 text-sm leading-6">Ограничений по проектам и разделам нет. В текущем runtime активны все вкладки и доступен общий список проектов. Отдельного экрана отказа по этим правам нет.</div>}
          </div>
          <div className="min-w-0 space-y-3"><h3 className="text-sm font-semibold">Вариант 1 · {item.optionTitle}</h3><p className="text-sm leading-6">{item.summary}</p>
            {item.id === "navigation" ? <NavigationExample restricted /> : item.id === "mode" ? <ModeExample /> : <DenialExample />}
          </div>
        </div>
        <p className="text-xs leading-5"><strong>Рекомендация:</strong> этот вариант выполняет согласованные ограничения. <strong>Компромисс:</strong> {item.tradeoff}</p>
        <p className="text-xs leading-5 text-slate-600"><strong>Область:</strong> {item.scope}<br /><strong>Evidence:</strong> {item.source}</p>
        <fieldset disabled={!hydrated} className="min-w-0 space-y-3 rounded-md border border-slate-300 bg-slate-50 p-3">
          <legend className="px-1 text-sm font-semibold">Решение владельца</legend>
          <label className="flex min-h-10 items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={selection.enabledItemIds.includes(item.id)} onChange={e => update({ enabledItemIds: e.target.checked ? [...selection.enabledItemIds.filter(id => id !== item.id), item.id] : selection.enabledItemIds.filter(id => id !== item.id) })} className={`h-4 w-4 ${focus}`} />Взять в работу: {item.title}</label>
          <label className="flex min-h-10 items-center gap-2 text-sm"><input type="radio" name={`${item.id}-variant`} value={item.optionId} checked={selection.optionByItemId[item.id] === item.optionId} onChange={() => update({ optionByItemId: { ...selection.optionByItemId, [item.id]: item.optionId } })} className={`h-4 w-4 ${focus}`} />{item.optionTitle}</label>
          <label className="block text-sm">Комментарий владельца: {item.title}<textarea rows={2} value={selection.commentByItemId[item.id] ?? ""} onChange={e => update({ commentByItemId: { ...selection.commentByItemId, [item.id]: e.target.value } })} className={`mt-1 block w-full min-w-0 max-w-full rounded-md border border-slate-400 bg-white p-2 text-sm text-black ${focus}`} /></label>
        </fieldset>
      </section>)}

      <section className="min-w-0 space-y-3 rounded-lg border border-slate-300 bg-white p-4 sm:p-5" aria-labelledby="prompt-title">
        <h2 id="prompt-title" className="text-lg font-semibold">Готовый prompt для нового чата</h2>
        <p className="text-sm leading-6">Выбор и комментарии сохраняются только в этом браузере. Копирование фиксирует предпочтения; для реализации отправьте полученный prompt в новый чат этой же рабочей папки.</p>
        <label className="block text-sm font-semibold" htmlFor="implementation-prompt">Prompt для реализации</label>
        <textarea id="implementation-prompt" ref={promptRef} value={prompt} readOnly rows={18} spellCheck={false} className={`block w-full min-w-0 max-w-full resize-y whitespace-pre-wrap break-words rounded-md border border-slate-400 bg-white p-3 text-[14px] leading-6 text-black ${focus}`} style={{ color: "#000000", backgroundColor: "#ffffff", fontSize: "14px", lineHeight: "24px" }} />
        <div className="flex flex-wrap gap-3"><button type="button" disabled={!selection.enabledItemIds.length} onClick={copyPrompt} className={`${button} disabled:opacity-50`}>Скопировать prompt</button><button type="button" onClick={() => { setSelection(createDefaultProjectAccessReviewSelection()); setStatus("Выбор и комментарии очищены."); }} className={button}>Очистить выбор и комментарии</button></div>
        <p role="status" aria-live="polite" className="min-h-6 text-sm">{status}</p>
      </section>
    </main>
  </div>;
}
