"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import InlineDatePicker from "@/app/_components/InlineDatePicker";
import { formatProjectDateKey, parseProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { loadTimeTrackerCatalog, loadTimeTrackerReport, requestTimeTrackerKeyPrompt, TimeTrackerConnectionError, type TimeTrackerCatalog, type TimeTrackerReport } from "@/lib/timeTrackerConnection";
import { buildTimeTrackerPreview, buildTimeTrackerSourceHash, createTimeTrackerDraft, type TimeTrackerDraft, type TimeTrackerSnapshot } from "@/lib/import/timeTrackerImport";
import type { ProjectChangesInput } from "@/lib/api";
import type { AdministrativeWorkloadCategory, ProjectImportHistoryEntry, Task } from "@/lib/types";

export type TimeTrackerConnectDialogProps = {
  onCaptureSnapshot: () => Promise<TimeTrackerSnapshot>;
  onApply: (input: { changes: ProjectChangesInput["changes"]; entry: ProjectImportHistoryEntry; expectedRevision: number; changeId: string }) => Promise<void>;
  onClose: () => void;
};
type Loaded = { report: TimeTrackerReport; snapshot: TimeTrackerSnapshot; sourceHash: string; draft: TimeTrackerDraft };
type Busy = "catalog" | "native" | "report" | "capture" | "apply" | null;
const PAGE_SIZE = 8;
let nativePromptNeedsCheck = false;
const fieldClass = "mt-1 min-h-10 w-full min-w-0 rounded border border-brand-gray bg-white px-3 py-2 text-base text-brand-black focus-visible:outline-offset-2 sm:text-sm";
const buttonClass = "min-h-10 rounded border border-brand-gray bg-white px-3 py-2 text-sm text-brand-black hover:bg-surface-muted focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50";
const primaryClass = `${buttonClass} border-brand-yellow bg-brand-yellow font-medium hover:brightness-95`;
const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 4 });
const signed = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 4, signDisplay: "always" });
const money = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "USD", signDisplay: "always", maximumFractionDigits: 2 });
const codeOf = (error: unknown) => error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : "";
const connectionMessage = (error: unknown) => error instanceof TimeTrackerConnectionError ? error.message : "Не удалось проверить Time Tracker. Повторите проверку подключения.";
const today = (timezone: string, now: Date) => {
  const values = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map(item => [item.type, item.value]));
  return `${values.year}-${values.month}-${values.day}`;
};
export const getTimeTrackerInitialPeriod = (timezone: string, now = new Date()) => {
  const to = today(timezone, now);
  const earliest = new Date(Date.parse(`${to}T00:00:00Z`) - 92 * 86400000).toISOString().slice(0, 10);
  return { from: to < "2026-11-11" ? to : earliest > "2026-11-11" ? earliest : "2026-11-11", to };
};
const validPeriod = (from: string, to: string) => {
  for (const date of [from, to]) if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return false;
  return from <= to && (Date.parse(to) - Date.parse(from)) / 86400000 + 1 <= 93;
};
const pickerDate = (value: string) => {
  if (!value) return null;
  const date = parseProjectDateKey(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
export const filterTimeTrackerTaskOptions = (tasks: readonly Task[], query: string, selectedId: string) => {
  const normalized = query.trim().toLocaleLowerCase("ru");
  const selected = tasks.find(task => task.id === selectedId && !task.isParent);
  const matches = tasks.filter(task => !task.isParent && task.id !== selectedId && task.name.toLocaleLowerCase("ru").includes(normalized)).slice(0, 40);
  return selected ? [selected, ...matches] : matches;
};

function Pagination({ page, count, onChange, label }: { page: number; count: number; onChange: (page: number) => void; label: string }) {
  const total = Math.max(1, Math.ceil(count / PAGE_SIZE));
  if (total === 1) return null;
  return <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-2 pt-3 text-sm">
    <button type="button" className={buttonClass} disabled={page <= 0} onClick={() => onChange(page - 1)}>Назад</button>
    <span>{`Страница ${page + 1} из ${total}`}</span>
    <button type="button" className={buttonClass} disabled={page + 1 >= total} onClick={() => onChange(page + 1)}>Дальше</button>
  </nav>;
}

export default function TimeTrackerConnectDialog({ onCaptureSnapshot, onApply, onClose }: TimeTrackerConnectDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const confirmCancelRef = useRef<HTMLButtonElement>(null);
  const reviewApplyRef = useRef<HTMLButtonElement>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const criticalOperationRef = useRef(false);
  const [catalog, setCatalog] = useState<TimeTrackerCatalog | null>(null);
  const [projectId, setProjectId] = useState("");
  const [projectSearch, setProjectSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState<Busy>("catalog");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("Проверяю подключение Time Tracker…");
  const [nativeUnknown, setNativeUnknown] = useState(nativePromptNeedsCheck);
  const [writeUnknown, setWriteUnknown] = useState(false);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [memberPage, setMemberPage] = useState(0);
  const [groupPage, setGroupPage] = useState(0);
  const [resourceQueries, setResourceQueries] = useState<Record<string, string>>({});
  const [taskQueries, setTaskQueries] = useState<Record<string, string>>({});

  const acceptCatalog = (next: TimeTrackerCatalog) => {
    setCatalog(next);
    setProjectId(previous => next.projects.some(item => item.id === previous) ? previous : (next.projects.find(item => !item.archived)?.id || next.projects[0]?.id || ""));
    const period = getTimeTrackerInitialPeriod(next.company.timezone);
    setFrom(previous => previous || period.from);
    setTo(previous => previous || period.to);
    nativePromptNeedsCheck = false; setNativeUnknown(false);
  };
  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dialog && !dialog.open) dialog.showModal();
    closeRef.current?.focus();
    let active = true;
    const controller = new AbortController();
    controllerRef.current = controller;
    loadTimeTrackerCatalog(controller.signal).then(next => {
      if (!active) return;
      acceptCatalog(next); setStatus("Time Tracker подключён. Выберите проект и период.");
    }).catch(caught => { if (active && !controller.signal.aborted) setError(connectionMessage(caught)); }).finally(() => { if (active) setBusy(null); });
    return () => { active = false; controllerRef.current?.abort(); if (dialog?.open) dialog.close(); previousFocus?.focus(); };
  }, []);
  useEffect(() => { if (confirming) confirmCancelRef.current?.focus(); else reviewApplyRef.current?.focus(); }, [confirming]);

  const calculated = useMemo(() => {
    if (!loaded) return { preview: null, error: null };
    try { return { preview: buildTimeTrackerPreview({ report: loaded.report, domain: loaded.snapshot.domain, attempt: loaded.snapshot.attempt, draft: loaded.draft, sourceHash: loaded.sourceHash }), error: null }; }
    catch { return { preview: null, error: "Происхождение фактов повреждено или отчёт неполон. Загрузите данные заново; текущий проект не изменён." }; }
  }, [loaded]);
  const preview = calculated.preview;
  const members = loaded ? Object.entries(loaded.draft.members) : [];
  const availableProjects = useMemo(() => {
    if (!catalog) return [];
    const selected = catalog.projects.find(item => item.id === projectId);
    const filtered = catalog.projects.filter(item => item.id !== projectId && item.name.toLocaleLowerCase("ru").includes(projectSearch.trim().toLocaleLowerCase("ru"))).slice(0, 50);
    return selected ? [selected, ...filtered] : filtered;
  }, [catalog, projectId, projectSearch]);
  const hasConflicts = Boolean(preview?.groups.some(group => group.included && group.conflicts.length));
  const canApply = Boolean(preview?.changed && preview.entry && !hasConflicts && !busy && !writeUnknown && !calculated.error);
  const closeBlocked = busy === "apply" || busy === "capture";
  const clearLoaded = () => { setLoaded(null); setConfirming(false); setError(null); };
  const close = () => {
    if (criticalOperationRef.current) return;
    if (busy === "native") { nativePromptNeedsCheck = true; setNativeUnknown(true); }
    controllerRef.current?.abort();
    dialogRef.current?.close();
    onClose();
  };
  const refreshCatalog = async () => {
    if (busy || writeUnknown) return;
    const controller = new AbortController(); controllerRef.current = controller;
    setBusy("catalog"); setError(null); clearLoaded();
    try { const next = await loadTimeTrackerCatalog(controller.signal); if (controller.signal.aborted) return; acceptCatalog(next); setStatus("Подключение проверено. Выберите проект и период."); }
    catch (caught) {
      if (controller.signal.aborted) return;
      setCatalog(null); setError(connectionMessage(caught));
      if (["time_tracker_token_missing", "time_tracker_authorization_failed", "time_tracker_permission_denied"].includes(codeOf(caught))) { nativePromptNeedsCheck = false; setNativeUnknown(false); }
    } finally { if (!controller.signal.aborted) setBusy(null); }
  };
  const requestNativePrompt = async () => {
    if (busy || nativeUnknown || writeUnknown) return;
    const controller = new AbortController(); controllerRef.current = controller;
    setBusy("native"); clearLoaded(); setError(null); setStatus("Защищённое окно открывается на Mac. Введите ключ в нём.");
    nativePromptNeedsCheck = true;
    try {
      const result = await requestTimeTrackerKeyPrompt(controller.signal);
      if (controller.signal.aborted) return;
      nativePromptNeedsCheck = false; setNativeUnknown(false);
      if (result.status === "cancelled") { setStatus("Ввод ключа отменён. Сохранённый ключ не изменён."); return; }
      const next = await loadTimeTrackerCatalog(controller.signal);
      if (controller.signal.aborted) return;
      acceptCatalog(next); setStatus("Ключ сохранён, подключение проверено.");
    } catch (caught) {
      if (controller.signal.aborted) return;
      const known = ["time_tracker_authorization_failed", "time_tracker_permission_denied", "time_tracker_token_missing", "keychain_helper_unavailable", "keychain_unavailable"].includes(codeOf(caught));
      nativePromptNeedsCheck = !known; setNativeUnknown(!known); setError(connectionMessage(caught));
    } finally { if (!controller.signal.aborted) setBusy(null); }
  };
  const loadReport = async () => {
    if (busy || !catalog || writeUnknown) return;
    if (!projectId || !validPeriod(from, to)) { setError("Выберите проект и корректный период не длиннее 93 дней. Обе даты входят в период."); dialogRef.current?.querySelector<HTMLButtonElement>("[data-testid='time-tracker-date-from']")?.focus(); return; }
    const controller = new AbortController(); controllerRef.current = controller;
    setBusy("report"); clearLoaded(); setError(null); setStatus("Загружаю полный отчёт и проверяю секунды…");
    try {
      const report = await loadTimeTrackerReport({ projectId, from, to, expectedCompanyId: catalog.company.id, expectedTimezone: catalog.company.timezone }, controller.signal);
      const sourceHash = await buildTimeTrackerSourceHash(report);
      if (controller.signal.aborted) return;
      criticalOperationRef.current = true;
      setBusy("capture"); setStatus("Обновляю проект перед предпросмотром…");
      const snapshot = await onCaptureSnapshot();
      if (controller.signal.aborted) return;
      const { draft } = createTimeTrackerDraft({ report, domain: snapshot.domain, attempt: snapshot.attempt });
      setLoaded({ report, snapshot, sourceHash, draft }); setMemberPage(0); setGroupPage(0); setResourceQueries({}); setTaskQueries({});
      setStatus("Отчёт проверен. Проверьте сотрудников, назначения и разницу перед сохранением.");
    } catch (caught) { if (!controller.signal.aborted) setError(caught instanceof TimeTrackerConnectionError ? caught.message : "Не удалось подготовить полный отчёт. Проект не изменён; обновите данные и повторите загрузку."); }
    finally { criticalOperationRef.current = false; if (!controller.signal.aborted) setBusy(null); }
  };
  const updateMember = (id: string, patch: Partial<TimeTrackerDraft["members"][string]>) => {
    setConfirming(false); setLoaded(current => current ? { ...current, draft: { ...current.draft, members: { ...current.draft.members, [id]: { ...current.draft.members[id], ...patch } } } } : current);
  };
  const updateGroup = (id: string, patch: Partial<TimeTrackerDraft["groups"][string]>) => {
    setConfirming(false); setLoaded(current => current ? { ...current, draft: { ...current.draft, groups: { ...current.draft.groups, [id]: { ...current.draft.groups[id], ...patch } } } } : current);
  };
  const apply = async () => {
    if (!canApply || !loaded || !preview?.entry || !confirming) return;
    criticalOperationRef.current = true;
    setBusy("apply"); setError(null); setStatus("Сохраняю проверенную разницу. Дождитесь результата.");
    try { await onApply({ changes: preview.changes, entry: preview.entry, expectedRevision: loaded.snapshot.projectRevision, changeId: loaded.snapshot.attempt.changeId }); onClose(); }
    catch (caught) {
      if (codeOf(caught) === "time_tracker_write_unknown") { setWriteUnknown(true); setError("Результат сохранения неизвестен. Не повторяйте импорт. Обновите проект и проверьте историю импорта."); }
      else if (codeOf(caught) === "PROJECT_REVISION_CONFLICT") { clearLoaded(); setError("Проект изменился после предпросмотра. Загрузите отчёт заново и проверьте новую разницу."); }
      else { setConfirming(false); setError("Сохранение не подтверждено. Проверьте состояние проекта и загрузите отчёт заново."); }
    } finally { criticalOperationRef.current = false; setBusy(null); }
  };

  return <dialog ref={dialogRef} aria-labelledby="time-tracker-title" aria-describedby="time-tracker-description" aria-modal="true" data-testid="time-tracker-connect-dialog" onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => {
    if (event.key !== "Tab") return;
    const elements = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href], [tabindex='0']"))
      .filter(element => !element.matches(":disabled") && element.tabIndex >= 0 && element.getClientRects().length > 0);
    const first = elements[0];
    const last = elements[elements.length - 1];
    if (!first || !last) { event.preventDefault(); return; }
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }} className="m-auto max-h-[calc(100dvh-32px)] w-[min(960px,calc(100vw-32px))] max-w-none overflow-hidden rounded-lg border border-brand-gray bg-white p-0 text-sm text-brand-black shadow-xl backdrop:bg-black/40">
    <div className="flex max-h-[calc(100dvh-34px)] min-w-0 flex-col">
      <header className="flex items-start justify-between gap-4 border-b border-brand-gray p-4 sm:p-5">
        <div className="min-w-0"><h2 id="time-tracker-title" className="text-lg font-semibold">Подключить Time Tracker</h2><p id="time-tracker-description" className="mt-1 text-sm leading-6">Загрузите фактическое время, проверьте разницу и подтвердите сохранение.</p></div>
        <button ref={closeRef} type="button" className={buttonClass} disabled={closeBlocked} onClick={close}>Закрыть</button>
      </header>
      <div className="min-h-0 min-w-0 space-y-6 overflow-y-auto overscroll-contain p-4 sm:p-5">
        <p role="status" aria-live="polite" className="break-words text-sm leading-6">{status}</p>
        {(error || calculated.error) && <p role="alert" className="break-words rounded border border-red-300 bg-red-50 p-3 text-red-900">{error || calculated.error}</p>}
        {writeUnknown && <p className="rounded bg-amber-50 p-3 text-amber-900">Повторное сохранение отключено. Сначала проверьте факты и историю проекта.</p>}
        {!confirming ? <>
          <section aria-labelledby="time-tracker-key-title" className="space-y-3 rounded bg-surface-muted p-3 sm:p-4">
            <h3 id="time-tracker-key-title" className="font-semibold">Ключ хранится в связке ключей macOS</h3>
            <p className="break-words leading-6"><a href="https://timetracker.bbooster.io/settings/api-keys" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Создайте ключ в настройках Time Tracker</a> с именем «GanttBB — импорт времени» и правами company.read, projects.read, people.read, tasks.read, time.read. В защищённое окно вставьте полный секрет ключа, а не его идентификатор.</p>
            <div className="flex flex-wrap gap-3"><button type="button" className={buttonClass} onClick={() => void requestNativePrompt()} disabled={Boolean(busy) || nativeUnknown || writeUnknown}>Открыть защищённое окно</button><button type="button" className={buttonClass} onClick={() => void refreshCatalog()} disabled={Boolean(busy) || writeUnknown}>Проверить подключение</button></div>
            {nativeUnknown && <p className="text-amber-900">Результат окна неизвестен. Проверьте подключение перед повторным вводом ключа.</p>}
          </section>
          {catalog && <form onSubmit={event => { event.preventDefault(); void loadReport(); }} className="space-y-3">
            <h3 className="font-semibold">{`${catalog.company.name} · ${catalog.company.timezone}`}</h3>
            <fieldset disabled={Boolean(busy) || writeUnknown} className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="min-w-0">Найти проект<input type="search" value={projectSearch} onChange={event => setProjectSearch(event.target.value)} className={fieldClass} /></label>
              <label className="min-w-0">Проект Time Tracker<select value={projectId} onChange={event => { setProjectId(event.target.value); clearLoaded(); }} className={fieldClass} data-testid="time-tracker-project"><option value="">Выберите проект</option>{availableProjects.map(project => <option key={project.id} value={project.id}>{`${project.name}${project.archived ? " (архив)" : ""}`}</option>)}</select></label>
              <label className="min-w-0">Начало периода<InlineDatePicker value={pickerDate(from)} onChange={date => { setFrom(date ? formatProjectDateKey(date) : ""); clearLoaded(); }} ariaLabel="Начало периода" format="long" showIcon disabled={Boolean(busy) || writeUnknown} className="mt-1 min-w-0" triggerClassName="min-h-10 w-full min-w-0 rounded border border-brand-gray bg-white px-3 py-2 text-sm" dayKeyPrefix="time-tracker-from" triggerProps={{ "data-testid": "time-tracker-date-from", "aria-describedby": "time-tracker-dates-hint" }} /></label>
              <label className="min-w-0">Конец периода<InlineDatePicker value={pickerDate(to)} onChange={date => { setTo(date ? formatProjectDateKey(date) : ""); clearLoaded(); }} ariaLabel="Конец периода" format="long" showIcon disabled={Boolean(busy) || writeUnknown} className="mt-1 min-w-0" triggerClassName="min-h-10 w-full min-w-0 rounded border border-brand-gray bg-white px-3 py-2 text-sm" dayKeyPrefix="time-tracker-to" triggerProps={{ "data-testid": "time-tracker-date-to", "aria-describedby": "time-tracker-dates-hint" }} /></label>
            </fieldset>
            <p id="time-tracker-dates-hint" className="text-sm leading-6">Обе даты входят в период. Дни определяются часовым поясом компании. Максимум — 93 дня.</p>
            <button type="submit" className={buttonClass} disabled={Boolean(busy) || writeUnknown}>Загрузить и проверить отчёт</button>
          </form>}
          {loaded && preview && <>
            <section aria-labelledby="time-tracker-members-title" className="space-y-3">
              <h3 id="time-tracker-members-title" className="font-semibold">Сопоставить сотрудников</h3>
              <p>Каждый сотрудник настраивается один раз для всех его задач.</p>
              {members.slice(memberPage * PAGE_SIZE, (memberPage + 1) * PAGE_SIZE).map(([memberId, member]) => {
                const group = preview.groups.find(item => item.memberId === memberId)!;
                const resourceQuery = (resourceQueries[memberId] || "").toLocaleLowerCase("ru").trim();
                const selected = loaded.snapshot.domain.resources.find(resource => resource.id === member.resourceId);
                const options = loaded.snapshot.domain.resources.filter(resource => resource.id !== member.resourceId && `${resource.firstName} ${resource.lastName} ${resource.nickname || ""} ${(resource.aliases || []).join(" ")}`.toLocaleLowerCase("ru").includes(resourceQuery)).slice(0, 40);
                if (selected) options.unshift(selected);
                return <fieldset key={memberId} disabled={Boolean(busy) || writeUnknown} className="min-w-0 space-y-3 rounded border border-brand-gray p-3">
                  <legend className="max-w-full break-words px-1 font-medium">{group.memberName}</legend>
                  {group.memberEmail && <p className="break-all">{group.memberEmail}</p>}
                  <div className="grid min-w-0 gap-3 sm:grid-cols-2"><label className="min-w-0">Найти сотрудника<input type="search" value={resourceQueries[memberId] || ""} onChange={event => setResourceQueries(current => ({ ...current, [memberId]: event.target.value }))} className={fieldClass} /></label><label className="min-w-0">Сотрудник GanttBB<select value={member.resourceId} onChange={event => updateMember(memberId, { resourceId: event.target.value })} className={fieldClass}><option value="">Выберите сотрудника</option><option value="new">Создать сотрудника</option>{options.map(resource => <option key={resource.id} value={resource.id}>{`${resource.firstName} ${resource.lastName}`.trim() || resource.nickname || resource.id}</option>)}</select></label></div>
                  {member.resourceId === "new" && <div className="grid min-w-0 gap-3 sm:grid-cols-3"><label className="min-w-0">Имя<input value={member.firstName} onChange={event => updateMember(memberId, { firstName: event.target.value })} className={fieldClass} /></label><label className="min-w-0">Фамилия<input value={member.lastName} onChange={event => updateMember(memberId, { lastName: event.target.value })} className={fieldClass} /></label><label className="min-w-0">Ставка, $/ч<input type="number" min="0" step="0.01" value={Number.isFinite(member.hourlyRate) ? member.hourlyRate : ""} onChange={event => updateMember(memberId, { hourlyRate: event.target.value === "" ? Number.NaN : Number(event.target.value) })} className={fieldClass} /></label></div>}
                </fieldset>;
              })}
              <Pagination page={memberPage} count={members.length} label="Страницы сотрудников" onChange={setMemberPage} />
            </section>
            <section aria-labelledby="time-tracker-groups-title" className="space-y-3">
              <h3 id="time-tracker-groups-title" className="font-semibold">Проверить назначения</h3>
              {preview.groups.length === 0 && <p>В выбранном периоде нет времени и прежних записей Time Tracker для удаления.</p>}
              {preview.groups.slice(groupPage * PAGE_SIZE, (groupPage + 1) * PAGE_SIZE).map(group => {
                const choice = loaded.draft.groups[group.id];
                const value = choice.administrativeCategory ? `admin:${choice.administrativeCategory}` : choice.targetTaskId === "new" ? "new" : choice.targetTaskId ? `task:${choice.targetTaskId}` : "";
                const taskOptions = filterTimeTrackerTaskOptions(loaded.snapshot.domain.tasks, taskQueries[group.id] || "", choice.targetTaskId);
                const issueId = `tt-issue-${encodeURIComponent(group.id)}`;
                return <div key={group.id} className="min-w-0 space-y-3 rounded border border-brand-gray p-3">
                  <label className="flex min-h-10 items-start gap-3 font-medium"><input type="checkbox" checked={choice.include} disabled={Boolean(busy) || writeUnknown} onChange={event => updateGroup(group.id, { include: event.target.checked })} className="mt-1 h-5 w-5 shrink-0" /><span className="min-w-0 break-words">{`${group.taskName} · ${group.memberName}`}</span></label>
                  <p>{`Было ${number.format(group.previousSeconds)} с; в отчёте ${number.format(group.currentSeconds)} с.`}</p>
                  {group.currentSeconds === 0 && <p className="text-amber-900">Запись исчезла из полного отчёта. Будет удалён только её прежний вклад Time Tracker.</p>}
                  <fieldset disabled={!choice.include || Boolean(busy) || writeUnknown} className="grid min-w-0 gap-3 sm:grid-cols-2">
                    <label className="min-w-0">Найти задачу<input type="search" value={taskQueries[group.id] || ""} onChange={event => setTaskQueries(current => ({ ...current, [group.id]: event.target.value }))} className={fieldClass} /></label>
                    <label className="min-w-0">Назначение<select value={value} onChange={event => { const next = event.target.value; updateGroup(group.id, next.startsWith("admin:") ? { targetTaskId: "", administrativeCategory: next.slice(6) as AdministrativeWorkloadCategory } : { targetTaskId: next.startsWith("task:") ? next.slice(5) : next, administrativeCategory: undefined }); }} className={fieldClass} aria-invalid={group.included && group.conflicts.length ? true : undefined} aria-describedby={group.conflicts.length ? issueId : undefined}><option value="">Выберите назначение</option>{group.currentSeconds > 0 && <option value="new">Создать задачу</option>}<option value="admin:daily">Административная работа: Daily</option><option value="admin:weekly">Административная работа: Weekly</option><option value="admin:other">Прочая административная работа</option>{taskOptions.map(task => <option key={task.id} value={`task:${task.id}`}>{task.name}</option>)}</select></label>
                    {choice.targetTaskId === "new" && <label className="min-w-0 sm:col-span-2">Название новой задачи<input value={choice.newTaskName} onChange={event => updateGroup(group.id, { newTaskName: event.target.value })} className={fieldClass} /></label>}
                  </fieldset>
                  {group.included && group.conflicts.length > 0 && <ul id={issueId} className="list-disc space-y-1 ps-5 text-red-900">{group.conflicts.map((message, index) => <li key={index} className="break-words">{message}</li>)}</ul>}
                </div>;
              })}
              <Pagination page={groupPage} count={preview.groups.length} label="Страницы назначений" onChange={setGroupPage} />
            </section>
          </>}
        </> : <section aria-labelledby="time-tracker-confirm-title" className="space-y-3"><h3 id="time-tracker-confirm-title" className="text-base font-semibold">Подтвердить изменение фактов</h3><p>Будет сохранена только проверенная разница Time Tracker. Исправленные и исчезнувшие записи изменят его прежний вклад. Чужие факты останутся без изменений.</p><p>После сохранения результат появится в истории импорта. Последний импорт можно отменить через историю.</p></section>}
        {preview && <section aria-label="Итог импорта Time Tracker" className="space-y-2 rounded bg-surface-muted p-3 sm:p-4" data-testid="time-tracker-summary"><p className="font-semibold">{`Разница: ${signed.format(preview.deltaSeconds)} с (${signed.format(preview.deltaSeconds / 3600)} ч)`}</p><p>{`Стоимость: ${money.format(preview.deltaAmount)}`}</p><p>{`Удалений: ${preview.receiptSummary.removedRowCount}. Новых сотрудников: ${preview.newResourceCount}. Новых задач: ${preview.newTaskCount}.`}</p>{hasConflicts ? <p className="text-red-900">Есть конфликтующие группы. Исправьте сопоставление или снимите их выбор. До этого проект не изменится.</p> : !preview.changed ? <p>Изменений для сохранения нет. Совпавшие записи повторно не добавляются.</p> : null}</section>}
      </div>
      <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-brand-gray bg-white p-4 sm:p-5">
        {confirming ? <><button ref={confirmCancelRef} type="button" className={buttonClass} disabled={Boolean(busy)} onClick={() => setConfirming(false)}>Вернуться к сопоставлению</button><button type="button" className={primaryClass} disabled={!canApply} onClick={() => void apply()}>{busy === "apply" ? "Сохраняю…" : "Подтвердить и сохранить"}</button></> : <><button type="button" className={buttonClass} disabled={closeBlocked} onClick={close}>Отменить импорт</button><button ref={reviewApplyRef} type="button" className={primaryClass} disabled={!canApply} onClick={() => setConfirming(true)}>Проверить и применить</button></>}
      </footer>
    </div>
  </dialog>;
}
