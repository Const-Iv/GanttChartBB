"use client";

import Image from "next/image";
import { LockKeyhole } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/app/_components/ui/Dialog";
import styles from "../project-access/page.module.css";
import { buildRecordsReviewPrompt, defaultRecordsSelection, normalizeRecordsSelection, RECORDS_REVIEW_OPTION, RECORDS_REVIEW_SOURCE, RECORDS_REVIEW_STORAGE } from "@/lib/design-review/projectReaderRecordsReview";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const button = `min-h-10 rounded border border-slate-300 bg-white px-3 py-2 text-sm ${focus}`;
const readOnlyMessage = "У вас доступ только для просмотра. Для внесения изменений обратитесь к администратору.";

function ReadRecordsExample() {
  const [record, setRecord] = useState<"scenario" | "saves">("scenario");
  const [message, setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const open = (kind: "scenario" | "saves") => { setRecord(kind); setMessage(""); dialog.current?.showModal(); };
  const locked = (label: string) => <button key={label} type="button" aria-label={`${label}: нет доступа`} onClick={() => setMessage(readOnlyMessage)} className={`${button} inline-flex items-center gap-1 text-slate-500`}>{label}<LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" /></button>;
  return <div className="min-w-0 space-y-3 rounded border border-slate-300 bg-white p-3" data-testid="record-read-example">
    <p className="text-sm font-semibold">Сценарии оценки · полный просмотр проекта</p>
    <button type="button" className={button} onClick={() => open("saves")}>Сохранения</button>
    <div className="space-y-2 rounded border border-slate-200 p-3">
      <p className="text-sm">QA · Проверка сценария</p>
      <div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={() => open("scenario")}>Просмотр</button>{locked("Редактировать")}{locked("Удалить")}</div>
    </div>
    <p role="status" className="min-h-12 text-xs leading-5">{message || "Нажмите «Просмотр» или «Сохранения». Пример использует имена реальных временных QA-записей; запросов к проектам не отправляет."}</p>
    <Dialog ref={dialog} aria-labelledby="record-dialog-title" className="w-[calc(100%_-_2rem)] max-w-lg max-h-[80vh] overflow-y-auto rounded-md p-4" onClick={event => {
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.target === event.currentTarget && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) event.currentTarget.close();
    }}>
      <div className="mb-3 flex items-center justify-between gap-3"><h4 id="record-dialog-title" className="font-semibold">{record === "scenario" ? "Просмотр сценария" : "Сохранения проекта · только просмотр"}</h4><button type="button" className={button} onClick={() => dialog.current?.close()}>Закрыть</button></div>
      {record === "scenario" ? <dl className="space-y-3 text-sm"><div><dt className="text-xs text-slate-600">Название</dt><dd>QA · Проверка сценария</dd></div><div><dt className="text-xs text-slate-600">Существующая строка сценария</dt><dd>Проверить доступ к данным</dd></div><div><dt className="text-xs text-slate-600">Режим</dt><dd>Только чтение. Редактируемых полей и действий сохранения нет.</dd></div></dl> : <div className="space-y-3 text-sm"><p>QA · Сохранённая версия</p><div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={() => setMessage("В review скачивание не запускается. Рабочее действие использует существующее скачивание только сохранения назначенного проекта.")}>Скачать</button>{locked("Восстановить")}{locked("Закрепить")}{locked("Удалить сохранение")}</div></div>}
      <p className="mt-3 text-xs leading-5 text-slate-600">Это пример нового состояния просмотра. Данные записи не подменяют текущий план; редактирование, импорт, расчёт и запись проекта не запускаются.</p>
      <p role="status" className="mt-3 text-xs leading-5">{message}</p>
    </Dialog>
  </div>;
}

export default function ProjectReaderRecordsReviewPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const [selection, setSelection] = useState(defaultRecordsSelection);
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try { const saved = localStorage.getItem(RECORDS_REVIEW_STORAGE); if (saved) setSelection(normalizeRecordsSelection(JSON.parse(saved))); }
      catch { setStatus("Сохранённый выбор недоступен. Новое решение не принято."); }
      setHydrated(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(RECORDS_REVIEW_STORAGE, JSON.stringify(selection)); }
    catch { queueMicrotask(() => setStatus("Выбор действует до закрытия страницы: сохранить его в браузере не удалось.")); }
  }, [hydrated, selection]);
  const prompt = buildRecordsReviewPrompt(selection);
  const select = () => { const node = promptRef.current; if (node) { node.focus(); node.setSelectionRange(0, node.value.length); } };
  const copy = async () => {
    const snapshot = prompt; select();
    try { await navigator.clipboard.writeText(snapshot); select(); setStatus(promptRef.current?.value === snapshot ? "Prompt скопирован и выделен целиком." : "Выбор изменился. Обновлённый prompt выделен; скопируйте его заново."); }
    catch { select(); setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать его вручную."); }
  };
  const assets = [{ file: "current-scenarios.png", width: 1392, height: 90, alt: "Реальный список QA-сценариев: есть Редактировать и действия применения, отдельного просмотра нет" }, { file: "current-editor.png", width: 1440, height: 1000, alt: "Реальные детали QA-сценария открыты в редакторе с полями и действием Сохранить" }, { file: "current-saves.png", width: 512, height: 210, alt: "Реальное окно Загрузить состояние с сохранённой QA-версией и действиями восстановления, закрепления, удаления" }];
  return <div className={`${styles.review} bb-design-scope min-h-screen min-w-0 overflow-x-hidden bg-slate-50 text-slate-950`}>
    <a href="#records-review" className={`sr-only fixed left-3 top-3 z-50 rounded bg-black p-3 text-white focus:not-sr-only ${focus}`}>Перейти к содержанию</a>
    <main id="records-review" className="mx-auto min-w-0 max-w-6xl space-y-5 px-4 py-6">
      <header className="space-y-3"><p className="text-xs font-semibold text-slate-600">GanttBB · уточнение интерфейса просмотра</p><h1 className="text-2xl font-semibold">Прочитать сохранённые данные, не открывая редактор</h1><p className="text-sm leading-6">Шесть разделов, строгий просмотр и сохранение прав Киры уже согласованы. Новое решение касается двух входов к существующим записям: исходные «Редактировать» и «Загрузить» нельзя разблокировать для наблюдателя.</p><p className="rounded border border-slate-300 bg-white p-3 text-xs leading-5">{RECORDS_REVIEW_SOURCE} Наталья не создана; production и действующие права не меняются. Снимки содержат только временные синтетические QA-записи.</p><a href={`${basePath}/design-review/project-reader/`} className={`inline-block text-sm underline ${focus}`}>Ранее согласованное решение о шести разделах</a></header>
      <section className="min-w-0 space-y-4 rounded-lg border border-slate-300 bg-white p-4" aria-labelledby="records-decision-title">
        <h2 id="records-decision-title" className="text-lg font-semibold">Чтение сохранённых сценариев и версий без редактора и восстановления</h2>
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-3"><h3 className="font-semibold">Сейчас</h3><p className="text-sm leading-6">Для деталей сценария используется «Редактировать». Сохранения открываются через окно восстановления. Если эти действия закрыть, обычного пути чтения деталей не останется.</p>{assets.map((asset, index) => <figure key={asset.file} className="overflow-hidden rounded border border-slate-300 bg-white"><Image src={`${basePath}/design-review/project-reader-records/${asset.file}`} width={asset.width} height={asset.height} alt={asset.alt} unoptimized loading={index === 0 ? "eager" : "lazy"} className="h-auto w-full" /><figcaption className="p-2 text-xs leading-5 text-slate-600">{asset.alt}</figcaption></figure>)}</div>
          <div className="min-w-0 space-y-3"><h3 className="font-semibold">Вариант 1 · Отдельные действия просмотра</h3><p className="text-sm leading-6">В строке сценария появляется «Просмотр» без редактируемых полей. В разделе «Сценарии» вход «Сохранения» открывает существующие версии и их скачивание; восстановление и изменение закрыты замками. Шапка проекта и прежний смысл её кнопок сохраняются.</p><ReadRecordsExample /><p className="text-xs leading-5"><strong>Рекомендация:</strong> этот вариант даёт доступ к данным без разблокировки действий записи. <strong>Компромисс:</strong> в разделе «Сценарии» добавляются два явных входа чтения; новых административных экранов и операций экспорта нет.</p></div>
        </div>
        <p className="text-xs leading-5 text-slate-600"><strong>Область:</strong> чтение записей только назначенного проекта. Кире новые входы недоступны. <strong>Источник:</strong> {RECORDS_REVIEW_SOURCE}</p>
        <fieldset disabled={!hydrated} className="min-w-0 space-y-3 rounded border border-slate-300 bg-slate-50 p-3"><legend className="px-1 text-sm font-semibold">Решение владельца · только новый путь чтения</legend><label className="flex min-h-10 items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={selection.enabled} onChange={event => setSelection(value => ({ ...value, enabled: event.target.checked }))} className={`h-4 w-4 ${focus}`} />Взять в работу: просмотр записей без изменений</label><label className="flex min-h-10 items-center gap-2 text-sm"><input type="radio" name="records-variant" checked={selection.option === RECORDS_REVIEW_OPTION} onChange={() => setSelection(value => ({ ...value, option: RECORDS_REVIEW_OPTION }))} className={`h-4 w-4 ${focus}`} />Отдельные действия просмотра</label><label className="block text-sm">Комментарий владельца<textarea rows={2} value={selection.comment} onChange={event => setSelection(value => ({ ...value, comment: event.target.value }))} className={`mt-1 block w-full min-w-0 rounded border border-slate-400 bg-white p-2 text-black ${focus}`} /></label></fieldset>
      </section>
      <section className="min-w-0 space-y-3 rounded-lg border border-slate-300 bg-white p-4" aria-labelledby="prompt-title"><h2 id="prompt-title" className="text-lg font-semibold">Готовый prompt для нового чата</h2><p className="text-sm leading-6">Prompt сохраняет ранее согласованное решение о шести разделах и добавляет выбранный путь чтения записей. Копирование сохраняет предпочтения; для реализации отправьте prompt в чате этой же рабочей папки.</p><label htmlFor="implementation-prompt" className="block text-sm font-semibold">Prompt для реализации</label><textarea id="implementation-prompt" ref={promptRef} value={prompt} readOnly rows={18} spellCheck={false} className={`block w-full min-w-0 max-w-full resize-y whitespace-pre-wrap break-words rounded border border-slate-400 bg-white p-3 text-black ${focus}`} style={{ color: "#000000", backgroundColor: "#ffffff", fontSize: "14px", lineHeight: "24px" }} /><div className="flex flex-wrap gap-3"><button type="button" disabled={!selection.enabled} onClick={copy} className={`${button} disabled:opacity-50`}>Скопировать prompt</button><button type="button" onClick={() => { setSelection(defaultRecordsSelection()); setStatus("Выбор и комментарий очищены."); }} className={button}>Очистить выбор и комментарий</button></div><p role="status" aria-live="polite" className="min-h-6 text-sm">{status}</p></section>
    </main>
  </div>;
}
