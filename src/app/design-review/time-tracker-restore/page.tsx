"use client";

import { useEffect, useRef, useState } from "react";
import TimeDoctorConnectDialog from "@/app/_components/TimeDoctorConnectDialog";
import { buildTrackerRestorePrompt, defaultTrackerRestoreSelection, normalizeTrackerRestoreSelection, TRACKER_RESTORE_STORAGE } from "@/lib/design-review/timeTrackerRestoreReview";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const button = `min-h-10 rounded-md border border-brand-gray bg-white px-3 py-2 text-sm ${focus}`;
const observedNames = ["(Clone) 12б-1. ББ 6.0 Персональный бизнес-инженер", "MBA", "MBA Rus", "mini MBA Uzbekistan", "Куратор EMBA"];
const referenceProjects = observedNames.map((name, index) => ({ id: `review-project-${index}`, name, companyId: "review-company", archived: false }));

function CurrentConnectionFragment() {
  const [query, setQuery] = useState("MBA");
  const [selected, setSelected] = useState(observedNames[0]);
  const [notice, setNotice] = useState("");
  const options = observedNames.filter(name => name !== selected && name.toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru")));
  return <div className="min-w-0 rounded-lg border border-brand-gray bg-white text-sm">
    <div className="border-b border-brand-gray p-4"><h3 className="text-lg font-semibold">Подключить Time Tracker</h3><p className="mt-1 leading-6">Загрузите фактическое время, проверьте разницу и подтвердите сохранение.</p></div>
    <div className="space-y-4 p-4">
      <p>Time Tracker подключён. Выберите проект и период.</p>
      <section className="space-y-3 rounded bg-surface-muted p-3"><h4 className="font-semibold">Ключ хранится в связке ключей macOS</h4><p className="break-words leading-6">Создайте ключ в настройках Time Tracker с именем «GanttBB — импорт времени» и правами company.read, projects.read, people.read, tasks.read, time.read. В защищённое окно вставьте полный секрет ключа, а не его идентификатор.</p><div className="flex flex-wrap gap-2">{["Открыть защищённое окно", "Проверить подключение"].map(label => <button key={label} type="button" className={button} onClick={() => setNotice("Показано текущее действие. В сравнении нет доступа к ключам и рабочим данным.")}>{label}</button>)}</div></section>
      <h4 className="font-semibold">Business Booster · Europe/Moscow</h4>
      <label className="block">Найти проект<input type="search" value={query} onChange={event => setQuery(event.target.value)} className={`mt-1 block min-h-10 w-full rounded border border-brand-gray bg-white px-3 ${focus}`} /></label>
      <label className="block">Проект Time Tracker<select value={selected} onChange={event => setSelected(event.target.value)} className={`mt-1 block min-h-10 w-full min-w-0 rounded border border-brand-gray bg-white px-2 ${focus}`}><option value={selected}>{selected}</option>{options.map(name => <option key={name}>{name}</option>)}</select></label>
      <p className="text-xs leading-5 text-brand-black/70">Это текущее поведение: запрос меняет закрытый список, но выбранный проект остаётся прежним. Можно изменить запрос и раскрыть список.</p>
      <p role="status" className="text-xs leading-5">{notice}</p>
    </div>
  </div>;
}

export default function TimeTrackerRestoreReviewPage() {
  const [selection, setSelection] = useState(defaultTrackerRestoreSelection);
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState("");
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [from, setFrom] = useState("2026-11-11");
  const [to, setTo] = useState("2026-11-16");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const referenceTrigger = useRef<HTMLButtonElement>(null);
  const prompt = buildTrackerRestorePrompt(selection);
  const latestPrompt = useRef(prompt);
  latestPrompt.current = prompt;
  useEffect(() => {
    try { const raw = localStorage.getItem(TRACKER_RESTORE_STORAGE); if (raw) setSelection(normalizeTrackerRestoreSelection(JSON.parse(raw))); }
    catch { setStatus("Сохранённый выбор не прочитан. Выберите вариант заново."); }
    finally { setHydrated(true); }
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(TRACKER_RESTORE_STORAGE, JSON.stringify(selection)); }
    catch { setStatus("Выбор не сохранён браузером. Скопируйте prompt до закрытия страницы."); }
  }, [hydrated, selection]);
  function selectPrompt() { const textarea = promptRef.current; if (!textarea) return; textarea.focus(); textarea.select(); textarea.setSelectionRange(0, textarea.value.length); }
  async function copyPrompt() {
    if (!selection.optedIn) return;
    selectPrompt();
    const snapshot = prompt;
    try { await navigator.clipboard.writeText(snapshot); selectPrompt(); setStatus(latestPrompt.current === snapshot ? "Prompt скопирован и выделен целиком." : "Выбор изменился. Новый prompt выделен; скопируйте заново."); }
    catch { selectPrompt(); setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать вручную."); }
  }
  function closeReference() { setReferenceOpen(false); referenceTrigger.current?.focus(); }
  return <main className="bb-design-scope min-h-screen bg-[#f5f6f8] px-3 py-5 text-brand-black sm:px-6">
    <div className="mx-auto max-w-6xl space-y-5">
      <header><a href="#charter" className={`text-sm underline ${focus}`}>Связь с charter: проверять фактическую работу без потери истории</a><h1 className="mt-3 text-2xl font-semibold">Прежний импорт с Time Tracker</h1><p className="mt-3 text-sm leading-6">Один вариант: сохранить существующие экраны, оформление, действия и порядок проверки. Изменяется источник данных. Это отдельный просмотр; действия здесь не меняют проекты и подключение.</p></header>
      <article className="rounded-lg border border-brand-gray bg-white p-4 sm:p-5">
        <h2 className="text-lg font-semibold">Сейчас → прежний сценарий</h2>
        <div className="mt-4 grid min-w-0 gap-5 lg:grid-cols-2">
          <section className="min-w-0"><h3 className="mb-3 font-semibold">Сейчас</h3><CurrentConnectionFragment /><p className="mt-3 break-words text-xs leading-5 text-brand-black/70">Фрагмент воспроизведён по TimeTrackerConnectDialog.tsx и рабочему окну от 16.11.2026. Показаны наблюдавшиеся названия проектов; внутренние ID локальны только для этого примера.</p></section>
          <section className="min-w-0 space-y-4 rounded-lg border border-brand-gray p-4">
            <fieldset disabled={!hydrated}><legend className="sr-only">Вариант восстановления</legend><label className="flex items-start gap-3 font-semibold"><input type="radio" name="restore-option" value="reuse-existing-flow" checked={selection.optionId === "reuse-existing-flow"} onChange={() => setSelection(current => ({ ...current, optionId: "reuse-existing-flow" }))} className={`mt-0.5 h-5 w-5 shrink-0 accent-black ${focus}`} />Вернуть существующий сценарий Time Doctor</label></fieldset>
            <p className="text-sm leading-6">Рекомендую переиспользовать прежний интерфейс. При действующем ключе открывается компактный выбор проекта и периода без инструкции настройки.</p>
            <button ref={referenceTrigger} type="button" onClick={() => setReferenceOpen(true)} className={button}>Открыть прежнее окно и проверить поиск</button>
            <p className="text-xs leading-5 text-brand-black/70">Откроется непосредственно существующий TimeDoctorConnectDialog, без копии его кода. Введите MBA, выберите проект, проверьте даты и Escape. В эталоне сохранено имя Time Doctor; при реализации оно будет заменено на Time Tracker. Отчёты и ключи не отправляются.</p>
            <h4 className="font-semibold">Далее — прежние шаги</h4>
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-6"><li>Таблица проверки задач и выбора назначения.</li><li>Проверка новых сотрудников и ставок, когда она нужна.</li><li>Решения по завершённым задачам, когда они нужны.</li><li>Итог изменений часов и стоимости, подтверждение сохранения, история и откат.</li></ol>
            <p className="text-sm leading-6">Компромисс: сохраняются прежние ручные проверки. Защищённый ввод ключа остаётся только при первом подключении или явной замене.</p>
            <p className="text-sm leading-6">Область: весь импорт Time Tracker. Старый Time Doctor и файловый импорт сохраняются. Повторы, исправления и пересечения проверяются отдельно от внешнего вида.</p>
          </section>
        </div>
        <details className="mt-5 text-xs leading-6"><summary className={`cursor-pointer ${focus}`}>Источники и границы сравнения</summary><p className="mt-2 break-words">Источник рабочего окна: https://vibe.bbooster.io/gant/p/project-1786598620741-ib2dd/, проверено 16.11.2026. Поиск MBA вернул четыре совпадения при сохранённом постороннем выборе. Код: src/app/_components/TimeTrackerConnectDialog.tsx; TimeDoctorConnectDialog.tsx; TimeDoctorImportDecisionTable.tsx; TimeDoctorTargetCandidatePicker.tsx; TimeDoctorEffectSummaryPanel.tsx; TimeDoctorProgressForecastPanel.tsx; src/app/page.tsx. В старом рабочем подключении не загрузились компании, поэтому полный прежний процесс подтверждён по исходникам, а не выдан за сквозной рабочий импорт. В просмотре не показаны вымышленные часы или результаты импорта.</p></details>
      </article>
      <section id="charter" className="rounded-lg border border-brand-gray bg-white p-4 sm:p-5"><h2 className="font-semibold">Границы восстановления</h2><p className="mt-3 text-sm leading-6">Product Charter: руководитель проверяет фактическую работу и сохраняет проект без потери истории. План: plans/2026-11-16-1452-time-tracker-restore-import-flow.md. Для объяснимых пересечений возвращается явное решение с показом «было → станет»; одинаковые записи повторно не суммируются. Если конкретное прежнее действие невозможно без потери происхождения или отката, причина и варианты предъявляются отдельно до его реализации.</p><label className="mt-5 flex items-center gap-3 font-semibold"><input type="checkbox" checked={selection.optedIn} disabled={!hydrated} onChange={event => setSelection(current => ({ ...current, optedIn: event.target.checked }))} className={`h-5 w-5 shrink-0 accent-black ${focus}`} />Взять в работу</label><label htmlFor="restore-comment" className="mt-4 block text-sm font-medium">Комментарий владельца</label><textarea id="restore-comment" rows={3} disabled={!hydrated} value={selection.comment} onChange={event => setSelection(current => ({ ...current, comment: event.target.value }))} className={`mt-2 w-full min-w-0 rounded border border-brand-gray bg-white p-3 text-base leading-6 text-black ${focus}`} /><button type="button" disabled={!hydrated} onClick={() => { setSelection(defaultTrackerRestoreSelection()); setStatus("Выбор и комментарий очищены."); }} className={`mt-3 ${button}`}>Очистить выбор и комментарий</button><p className="mt-3 text-xs leading-5 text-brand-black/70">Выбор и комментарий хранятся только в этом браузере и доступны для изменения. Копирование фиксирует выбор; отправка prompt в новом чате этой же рабочей папки разрешает изменение интерфейса.</p></section>
      <section className="min-w-0 rounded-lg border border-brand-gray bg-white p-4 sm:p-5"><h2 className="font-semibold">Готовый prompt для нового чата</h2><label htmlFor="restore-prompt" className="mt-4 block text-sm font-medium">Prompt для реализации</label><textarea id="restore-prompt" ref={promptRef} readOnly value={prompt} rows={16} className={`mt-2 block w-full min-w-0 max-w-full resize-y rounded border border-brand-gray bg-white p-3 font-mono text-[14px] leading-6 text-black ${focus}`} style={{ color: "#000", backgroundColor: "#fff", fontSize: "14px", lineHeight: "24px" }} /><div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p role="status" aria-live="polite" className="min-w-0 text-sm leading-6">{status || (selection.optedIn ? "Prompt готов к копированию." : "Выбор ещё не взят в работу.")}</p><button type="button" disabled={!hydrated || !selection.optedIn} onClick={() => void copyPrompt()} className={`${button} disabled:opacity-50`}>Скопировать prompt</button></div></section>
    </div>
    {referenceOpen && <TimeDoctorConnectDialog connectionStatus={{ status: "connected", authType: "legacy_jwt", accountLabel: "Business Booster", lastVerifiedAt: "2026-11-16T11:42:00.000Z" }} companies={[{ id: "review-company", name: "Business Booster", timezone: "Europe/Moscow" }]} projects={referenceProjects} companyId="review-company" projectId={projectId} from={from} to={to} loadingConnection={false} loadingCatalog={false} loadingReport={false} mutatingConnection={false} error={null} onCompanyChange={() => setProjectId("")} onProjectChange={setProjectId} onFromChange={setFrom} onToChange={setTo} onConnect={async () => false} onDisconnect={() => { setStatus("Подключение не изменено: это изолированный просмотр."); closeReference(); return Promise.resolve(); }} onRetryCatalog={() => setStatus("В эталоне используются наблюдавшиеся названия; сетевой запрос не выполняется.")} onClose={closeReference} onSubmit={() => { closeReference(); setStatus("Выбор проекта и периода проверен. Загрузка отчёта в просмотре не выполняется."); }} />}
  </main>;
}
