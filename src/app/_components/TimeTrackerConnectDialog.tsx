"use client";

import { useEffect, useRef, useState } from "react";
import TimeImportConnectDialog from "./TimeImportConnectDialog";
import { loadTimeTrackerCatalog, loadTimeTrackerReport, requestTimeTrackerKeyPrompt, TimeTrackerConnectionError, type TimeTrackerCatalog, type TimeTrackerReport } from "@/lib/timeTrackerConnection";
import { buildTimeTrackerSourceHash, type TimeTrackerSnapshot } from "@/lib/import/timeTrackerImport";
import type { Task } from "@/lib/types";

export type TimeTrackerConnectDialogProps = {
  onCaptureSnapshot: () => Promise<TimeTrackerSnapshot>;
  onReportLoaded: (input: { report: TimeTrackerReport; snapshot: TimeTrackerSnapshot; sourceHash: string }) => void;
  onClose: () => void;
};
type Busy = "catalog" | "native" | "report" | "capture" | null;
let nativePromptNeedsCheck = false;
const codeOf = (error: unknown) => error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : "";
const connectionMessage = (error: unknown) => error instanceof TimeTrackerConnectionError ? error.message : "Не удалось проверить Time Tracker. Повторите проверку подключения.";
const knownKeyFailure = (error: unknown) => ["time_tracker_token_missing", "time_tracker_authorization_failed", "time_tracker_permission_denied", "keychain_helper_unavailable", "keychain_unavailable"].includes(codeOf(error));
const today = (timezone: string, now: Date) => {
  const values = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map(item => [item.type, item.value]));
  return `${values.year}-${values.month}-${values.day}`;
};
export const getTimeTrackerInitialPeriod = (timezone: string, now = new Date()) => {
  const to = today(timezone, now);
  return { from: to < "2026-11-11" ? to : "2026-11-11", to };
};
export const filterTimeTrackerTaskOptions = (tasks: readonly Task[], query: string, selectedId: string) => {
  const normalized = query.trim().toLocaleLowerCase("ru");
  const selected = tasks.find(task => task.id === selectedId && !task.isParent);
  const matches = tasks.filter(task => !task.isParent && task.id !== selectedId && task.name.toLocaleLowerCase("ru").includes(normalized)).slice(0, 40);
  return selected ? [selected, ...matches] : matches;
};

export default function TimeTrackerConnectDialog({ onCaptureSnapshot, onReportLoaded, onClose }: TimeTrackerConnectDialogProps) {
  const controllerRef = useRef<AbortController | null>(null);
  const busyRef = useRef<Busy>("catalog");
  const [catalog, setCatalog] = useState<TimeTrackerCatalog | null>(null);
  const [projectId, setProjectId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState<Busy>("catalog");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [nativeUnknown, setNativeUnknown] = useState(nativePromptNeedsCheck);

  const setOperation = (value: Busy) => { busyRef.current = value; setBusy(value); };
  const isActive = (controller: AbortController) => controllerRef.current === controller && !controller.signal.aborted;
  const acceptCatalog = (next: TimeTrackerCatalog) => {
    setCatalog(next);
    setProjectId("");
    const period = getTimeTrackerInitialPeriod(next.company.timezone);
    setFrom(previous => previous || period.from);
    setTo(previous => previous || period.to);
    nativePromptNeedsCheck = false;
    setNativeUnknown(false);
  };
  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    loadTimeTrackerCatalog(controller.signal).then(next => {
      if (isActive(controller)) acceptCatalog(next);
    }).catch(caught => {
      if (!isActive(controller)) return;
      setError(connectionMessage(caught));
      if (knownKeyFailure(caught)) { nativePromptNeedsCheck = false; setNativeUnknown(false); }
    }).finally(() => { if (isActive(controller)) setOperation(null); });
    return () => { controllerRef.current?.abort(); };
  }, []);

  const close = () => {
    if (busyRef.current === "native") { nativePromptNeedsCheck = true; setNativeUnknown(true); }
    controllerRef.current?.abort();
    onClose();
  };
  const refreshCatalog = async () => {
    if (busyRef.current) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setOperation("catalog"); setError(null);
    try {
      const next = await loadTimeTrackerCatalog(controller.signal);
      if (isActive(controller)) { acceptCatalog(next); setStatus("Подключение проверено."); }
    } catch (caught) {
      if (!isActive(controller)) return;
      setCatalog(null); setError(connectionMessage(caught));
      if (knownKeyFailure(caught)) { nativePromptNeedsCheck = false; setNativeUnknown(false); }
    } finally { if (isActive(controller)) setOperation(null); }
  };
  const requestNativePrompt = async () => {
    if (busyRef.current || nativePromptNeedsCheck) return false;
    const controller = new AbortController();
    controllerRef.current = controller;
    setOperation("native"); setError(null); setStatus("Введите полный ключ в защищённом окне Mac.");
    nativePromptNeedsCheck = true;
    try {
      const result = await requestTimeTrackerKeyPrompt(controller.signal);
      if (!isActive(controller)) return false;
      nativePromptNeedsCheck = false; setNativeUnknown(false);
      if (result.status === "cancelled") { setStatus("Ввод ключа отменён. Сохранённый ключ не изменён."); return false; }
      const next = await loadTimeTrackerCatalog(controller.signal);
      if (!isActive(controller)) return false;
      acceptCatalog(next); setStatus(null);
      return true;
    } catch (caught) {
      if (!isActive(controller)) return false;
      nativePromptNeedsCheck = !knownKeyFailure(caught); setNativeUnknown(nativePromptNeedsCheck);
      setStatus(nativePromptNeedsCheck ? "Результат окна неизвестен. Проверьте подключение перед повторным вводом ключа." : null);
      setCatalog(null); setError(connectionMessage(caught));
      return false;
    } finally { if (isActive(controller)) setOperation(null); }
  };
  const loadReport = async () => {
    if (busyRef.current || !catalog || !catalog.projects.some(project => project.id === projectId) || !from || !to || from > to) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setOperation("report"); setError(null);
    try {
      const report = await loadTimeTrackerReport({ projectId, from, to, expectedCompanyId: catalog.company.id, expectedTimezone: catalog.company.timezone }, controller.signal);
      const sourceHash = await buildTimeTrackerSourceHash(report);
      if (!isActive(controller)) return;
      setOperation("capture");
      const snapshot = await onCaptureSnapshot();
      if (!isActive(controller)) return;
      onReportLoaded({ report, snapshot, sourceHash });
    } catch (caught) {
      if (isActive(controller)) setError(caught instanceof TimeTrackerConnectionError ? caught.message : "Не удалось подготовить полный отчёт. Проект не изменён; загрузите данные заново.");
    } finally { if (isActive(controller)) setOperation(null); }
  };

  return <TimeImportConnectDialog
    source="time-tracker"
    nativeConnection={{ onConnect: requestNativePrompt, onCheck: () => void refreshCatalog(), blocked: nativeUnknown, message: nativeUnknown ? "Результат окна неизвестен. Проверьте подключение перед повторным вводом ключа." : status }}
    connectionStatus={catalog ? { status: "connected", accountLabel: catalog.company.name } : { status: "disconnected" }}
    companies={catalog ? [catalog.company] : []}
    projects={catalog?.projects || []}
    companyId={catalog?.company.id || ""}
    projectId={projectId}
    from={from}
    to={to}
    loadingConnection={busy === "catalog" && !catalog}
    loadingCatalog={busy === "catalog"}
    loadingReport={busy === "report" || busy === "capture"}
    mutatingConnection={busy === "native"}
    error={error}
    onCompanyChange={() => setProjectId("")}
    onProjectChange={setProjectId}
    onFromChange={setFrom}
    onToChange={setTo}
    onConnect={requestNativePrompt}
    onRetryCatalog={() => void refreshCatalog()}
    onClose={close}
    onSubmit={() => void loadReport()}
  />;
}
