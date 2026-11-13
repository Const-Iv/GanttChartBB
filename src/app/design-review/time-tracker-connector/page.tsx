"use client";

import { useEffect, useRef, useState } from "react";
import { buildTimeTrackerReviewPrompt, defaultTimeTrackerSelection, normalizeTimeTrackerSelection, TIME_TRACKER_REVIEW_STORAGE } from "@/lib/design-review/timeTrackerConnectorReview";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const button = `min-h-10 rounded-md border border-gray-300 bg-white px-3 text-sm ${focus}`;

function Toolbar({ proposed = false }: { proposed?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState("");
  return <>
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-white p-3" aria-label={proposed ? "Предлагаемая панель бюджета" : "Текущая панель бюджета"}>
      {["Импорт выплат", "Load file TD", "Connect TD API"].map((label, index) => <button key={label} type="button" onClick={() => setNotice("Это фрагмент текущей панели. Действия TimeDoctor и данные проекта здесь не изменяются.")} className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-[10px] text-black ${index === 0 ? "border-gray-300" : index === 1 ? "border-[#ffd200]/60" : "border-[#ffd200] bg-[#ffd200]/20"} ${focus}`}>{label}</button>)}
      {proposed && <button ref={trigger} type="button" onClick={() => dialog.current?.showModal()} className={`inline-flex items-center gap-1.5 rounded-md border border-[#ffd200] bg-[#ffd200]/20 px-3 py-1.5 text-[10px] text-black hover:bg-[#ffd200]/35 ${focus}`}>Connect Time Tracker API</button>}
    </div>
    <p role="status" className="mt-2 min-h-5 text-xs leading-5 text-gray-600">{notice}</p>
    {proposed && <dialog ref={dialog} aria-labelledby="tracker-dialog-title" onClose={() => trigger.current?.focus()} onKeyDown={event => {
      if (event.key !== "Tab") return;
      const controls = event.currentTarget.querySelectorAll<HTMLButtonElement>("button");
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }} className="m-auto max-h-[85vh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-xl border border-gray-300 bg-white p-5 text-black backdrop:bg-black/30">
      <div className="flex items-start justify-between gap-3"><h3 id="tracker-dialog-title" className="text-lg font-semibold">Подключение Time Tracker</h3><button type="button" autoFocus onClick={() => dialog.current?.close()} className={button}>Закрыть</button></div>
      <p className="mt-3 text-xs leading-5 text-gray-600">Интерактивный пример первого запуска до добавления ключа. Проверка доступа и загрузка данных здесь не выполняются.</p>
      <p className="mt-4 rounded-md bg-[#fff7cc] p-3 text-sm leading-6">Добавьте API-ключ Time Tracker в отдельную запись связки ключей macOS. Существующий ключ TimeDoctor сохранится.</p>
      <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm leading-6"><li>В Time Tracker откройте настройки компании → API-ключи и создайте ключ чтения.</li><li>Сохраните ключ на своём Mac. Точные поля записи будут в инструкции подключения; секрет в эту страницу вводить не нужно.</li><li>После проверки доступа выберите проект и период, проверьте часы и подтвердите сохранение.</li></ol>
      <p className="mt-4 text-sm leading-6">Первый период: с 11.11.2026 по сегодняшний день. Даты можно будет изменить; время и границы дней — по часовому поясу компании.</p>
      <p className="mt-3 text-sm leading-6">Кнопка TimeDoctor остаётся рядом для прежних периодов. Пересечения источников потребуют проверки перед сохранением.</p>
      <form method="dialog" className="mt-5"><button className={button}>Понятно</button></form>
    </dialog>}
  </>;
}

export default function TimeTrackerConnectorReviewPage() {
  const [selection, setSelection] = useState(defaultTimeTrackerSelection);
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const prompt = buildTimeTrackerReviewPrompt(selection);
  const latestPrompt = useRef(prompt);
  latestPrompt.current = prompt;
  useEffect(() => {
    try { const raw = localStorage.getItem(TIME_TRACKER_REVIEW_STORAGE); if (raw) setSelection(normalizeTimeTrackerSelection(JSON.parse(raw))); }
    catch { setStatus("Не удалось прочитать выбор. Выберите вариант заново."); }
    finally { setHydrated(true); }
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(TIME_TRACKER_REVIEW_STORAGE, JSON.stringify(selection)); }
    catch { setStatus("Выбор не удалось сохранить. Скопируйте prompt до закрытия страницы."); }
  }, [hydrated, selection]);
  function selectPrompt() { promptRef.current?.focus(); promptRef.current?.setSelectionRange(0, promptRef.current.value.length); }
  async function copyPrompt() {
    const snapshot = prompt;
    selectPrompt();
    try {
      await navigator.clipboard.writeText(snapshot);
      selectPrompt();
      setStatus(latestPrompt.current === snapshot ? "Prompt скопирован и выделен целиком." : "Выбор изменился. Новый prompt выделен; скопируйте заново.");
    } catch { selectPrompt(); setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать вручную."); }
  }
  return <main className="bb-design-scope min-h-screen bg-[#f5f6f8] px-4 py-6 text-black sm:px-6">
    <div className="mx-auto max-w-5xl space-y-5">
      <header><a href="#product-plan" className={`text-sm underline ${focus}`}>Связь с charter: актуальный план-факт без потери истории</a><p className="mt-3 text-xs text-gray-600">GanttBB · План подключения · 11.11.2026</p><h1 className="mt-2 text-2xl font-semibold">Time Tracker рядом с TimeDoctor</h1><p className="mt-3 text-sm leading-6">Два независимых подключения. Новый ключ вы добавите позже в связку ключей Mac. Здесь согласуется будущий интерфейс; рабочий коннектор ещё не реализован.</p></header>
      <section aria-labelledby="current-title" className="rounded-lg border border-gray-300 bg-white p-4"><h2 id="current-title" className="font-semibold">Сейчас</h2><p className="my-3 text-sm leading-6">Фрагмент вкладки «Бюджет»: импорт выплат, CSV TimeDoctor и подключение TimeDoctor API.</p><Toolbar /><details className="text-xs leading-5 text-gray-600"><summary className={`cursor-pointer ${focus}`}>Источники сравнения</summary><p className="mt-2 break-words">Текущие подписи, порядок и стили: src/app/page.tsx, budget-toolbar-actions. Окно: TimeDoctorConnectDialog.tsx. Реальная панель проверена 11.11.2026 на http://127.0.0.1:62571/gant/p/project-1794401404079-ynel7/?tab=budget, база кода 47918751. Снимок: output/playwright/time-tracker-current-toolbar.png; временная QA-база очищена. Показан фрагмент реальной панели без вымышленных проектов, сотрудников и часов.</p></details></section>
      <section aria-labelledby="variant-title" className="rounded-lg border border-gray-300 bg-white p-4"><h2 id="variant-title" className="font-semibold">Сейчас → отдельная кнопка и независимое окно</h2><fieldset disabled={!hydrated} className="mt-4 min-w-0"><legend className="sr-only">Вариант подключения</legend><label className="flex items-center gap-2 text-sm font-semibold"><input type="radio" name="tracker-option" checked={selection.optionId === "separate-button"} onChange={() => setSelection(s => ({ ...s, optionId: "separate-button" }))} className={`h-5 w-5 accent-black ${focus}`} />Рядом с TimeDoctor · рекомендую</label></fieldset><div className="mt-4"><Toolbar proposed /></div><p className="text-sm leading-6">Нажмите новую кнопку: откроется пример подготовки доступа до добавления ключа. Обе старые кнопки TimeDoctor сохраняют подписи и место. На узком экране действия переносятся на следующую строку.</p><p className="mt-3 text-sm leading-6">Компромисс: в панели будет на одну кнопку больше; чтение ключа требует локального сервиса на вашем Mac. Подключение с другого устройства этим планом не покрывается.</p><p className="mt-3 text-xs leading-5 text-gray-600">Область изменения: вкладка «Бюджет», новое окно, предварительный просмотр и независимое происхождение фактических часов. Источник API: публичная документация Time Tracker, проверена 11.11.2026; реальный ключ ещё не проверен.</p></section>
      <section id="product-plan" aria-labelledby="plan-title" className="rounded-lg border border-gray-300 bg-white p-4"><h2 id="plan-title" className="font-semibold">План подключения</h2><p className="mt-3 text-sm leading-6">Связь с charter: руководитель продолжает сравнивать план и факт в том же проекте GanttBB без ручного сведения таблиц и потери данных. Полный продуктовый план: plans/2026-11-11-1845-time-tracker-connector.md.</p><ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6"><li>Подготовить независимое чтение ключа Time Tracker из macOS Keychain и понятную проверку доступа. Секрет остаётся на Mac.</li><li>Получить реальную компанию, её часовой пояс, проекты, сотрудников и задачи; загрузить учтённые интервалы выбранного периода со всех страниц. Сверить секунды с итогом API.</li><li>Показать сопоставление и разницу перед сохранением. Не прибавлять ожидающие правки, не удваивать повторный импорт, спорные пересечения с TimeDoctor/ручным фактом оставить на проверку.</li><li>Проверить отмену, ошибки, полночь и границы дней, сохранение и повторное открытие, работу обеих кнопок. Публикация и активация сервиса проходят отдельно.</li></ol><p className="mt-3 text-sm leading-6">Успех: разница с учтённым временем трекера — 0 секунд; повторная загрузка не увеличивает часы; TimeDoctor и история сохранены. Без ключа реальное чтение остаётся непроверенным.</p><a href="https://timetracker.bbooster.io/api-docs/quickstart" target="_blank" rel="noreferrer" className={`mt-3 inline-block text-sm underline ${focus}`}>Документация Time Tracker</a><label className="mt-5 flex items-center gap-2 font-semibold"><input type="checkbox" disabled={!hydrated} checked={selection.optedIn} onChange={e => setSelection(s => ({ ...s, optedIn: e.target.checked }))} className={`h-5 w-5 accent-black ${focus}`} />Взять в работу</label><label htmlFor="tracker-comment" className="mt-4 block text-sm font-medium">Комментарий владельца</label><textarea id="tracker-comment" disabled={!hydrated} rows={3} value={selection.comment} onChange={e => setSelection(s => ({ ...s, comment: e.target.value }))} className={`mt-2 w-full min-w-0 rounded border border-gray-300 bg-white p-3 text-base leading-6 text-black ${focus}`} /><button type="button" disabled={!hydrated} onClick={() => { setSelection(defaultTimeTrackerSelection()); setStatus("Выбор и комментарий очищены."); }} className={`mt-3 ${button}`}>Очистить выбор и комментарий</button><p className="mt-3 text-xs leading-5 text-gray-600">Выбор хранится только в этом браузере. Копирование фиксирует предпочтение. Чтобы согласовать план и начать реализацию, отправьте готовый prompt в новом чате этой же рабочей папки.</p></section>
      <section aria-labelledby="prompt-title" className="min-w-0 rounded-lg border border-gray-300 bg-white p-4"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 id="prompt-title" className="font-semibold">Готовый prompt для нового чата</h2><button type="button" disabled={!hydrated || !selection.optedIn} onClick={() => void copyPrompt()} className={`${button} disabled:opacity-50`}>Скопировать prompt</button></div><label htmlFor="tracker-prompt" className="block text-sm font-medium">Prompt для реализации</label><textarea ref={promptRef} id="tracker-prompt" readOnly value={prompt} rows={16} className={`mt-2 block w-full min-w-0 max-w-full resize-y rounded border border-gray-400 bg-white p-3 font-mono text-[14px] leading-6 text-black ${focus}`} style={{ color: "#000", backgroundColor: "#fff", fontSize: "14px", lineHeight: "24px" }} /><p role="status" className="mt-3 min-h-6 text-sm leading-6">{status || "Выберите вариант и включите «Взять в работу»."}</p></section>
    </div>
  </main>;
}
