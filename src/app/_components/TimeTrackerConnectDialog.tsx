"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import TimeImportConnectDialog from "./TimeImportConnectDialog";
import { getTimeTrackerConnectionStatus, connectTimeTracker, disconnectTimeTracker, loadTimeTrackerCatalog, loadTimeTrackerReport, TimeTrackerConnectionError, type TimeTrackerCatalog, type TimeTrackerReport, type TimeTrackerConnectionStatus } from "@/lib/timeTrackerConnection";
import { buildTimeTrackerSourceHash, type TimeTrackerSnapshot } from "@/lib/import/timeTrackerImport";
import type { Task } from "@/lib/types";

export type TimeTrackerConnectDialogProps = {
  onCaptureSnapshot: () => Promise<TimeTrackerSnapshot>;
  onReportLoaded: (input: { report: TimeTrackerReport; snapshot: TimeTrackerSnapshot; sourceHash: string }) => void;
  onClose: () => void;
};
type Busy = "catalog" | "connection" | "report" | "capture" | null;
const codeOf = (error: unknown) => error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : "";
const connectionMessage = (error: unknown) => error instanceof TimeTrackerConnectionError ? error.message : "Не удалось проверить Time Tracker. Повторите проверку подключения.";
const knownKeyFailure = (error: unknown) => ["time_tracker_token_missing", "time_tracker_authorization_failed", "time_tracker_permission_denied", "not_connected", "reconnect_required", "credential_unavailable"].includes(codeOf(error));
export const isTimeTrackerMutationOutcomeUnknown = (error: unknown) => !(error instanceof TimeTrackerConnectionError) || ["server_unavailable", "request_timeout", "request_cancelled", "invalid_response", "response_too_large", "time_tracker_request_failed"].includes(error.code);
const today = (timezone: string, now: Date) => {
  const values = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map(item => [item.type, item.value]));
  return `${values.year}-${values.month}-${values.day}`;
};
export const getTimeTrackerInitialPeriod = (timezone: string, now = new Date()) => {
  const date = new Date(`${today(timezone, now)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  const yesterday = date.toISOString().slice(0, 10);
  return { from: yesterday, to: yesterday };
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
  const connectionUnknownRef = useRef(false);
  const [connectionUnknown, setConnectionUnknown] = useState(false);
  const [catalog, setCatalog] = useState<TimeTrackerCatalog | null>(null);
  const [projectId, setProjectId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState<Busy>("catalog");
  const [error, setError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<TimeTrackerConnectionStatus>({ status: "disconnected" });

  const setOperation = (value: Busy) => { busyRef.current = value; setBusy(value); };
  const isActive = (controller: AbortController) => controllerRef.current === controller && !controller.signal.aborted;
  const acceptCatalog = useCallback((next: TimeTrackerCatalog) => {
    setCatalog(next);
    setProjectId("");
    const period = getTimeTrackerInitialPeriod(next.company.timezone);
    setFrom(previous => previous || period.from);
    setTo(previous => previous || period.to);
  }, []);
  const acceptConnectionError = (caught: unknown) => {
    setError(connectionMessage(caught));
    if (knownKeyFailure(caught)) {
      setCatalog(null);
      setProjectId("");
      setConnectionStatus(previous => previous.status === "disconnected" ? previous : { ...previous, status: "reconnect_required" });
    }
  };
  const checkConnection = useCallback(async (controller: AbortController) => {
    const nextStatus = await getTimeTrackerConnectionStatus(controller.signal);
    if (!isActive(controller)) return;
    setConnectionStatus(nextStatus);
    if (nextStatus.status !== "connected") { setCatalog(null); setProjectId(""); return; }
    const next = await loadTimeTrackerCatalog(controller.signal);
    if (isActive(controller)) acceptCatalog(next);
  }, [acceptCatalog]);
  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    checkConnection(controller).catch(caught => {
      if (isActive(controller)) acceptConnectionError(caught);
    }).finally(() => { if (isActive(controller)) setOperation(null); });
    return () => { controllerRef.current?.abort(); };
  }, [checkConnection]);

  const reconcileConnection = async (controller: AbortController) => {
    if (!isActive(controller)) return;
    connectionUnknownRef.current = true;
    setConnectionUnknown(true);
    setCatalog(null); setProjectId(""); setFrom(""); setTo("");
    setError("Ответ на изменение подключения потерян. Проверяю фактическое состояние Time Tracker.");
    try {
      // Read back once; never repeat a mutation whose outcome is unknown.
      await checkConnection(controller);
      if (!isActive(controller)) return;
      connectionUnknownRef.current = false;
      setConnectionUnknown(false);
      setError(null);
    } catch {
      if (isActive(controller)) setError("Результат изменения подключения Time Tracker не подтверждён. Закройте и снова откройте окно, чтобы проверить подключение перед дальнейшими действиями.");
    }
  };
  const close = () => {
    if (["connection", "report", "capture"].includes(busyRef.current || "")) return;
    controllerRef.current?.abort();
    onClose();
  };
  const refreshCatalog = async () => {
    if (busyRef.current || connectionUnknownRef.current) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setOperation("catalog"); setError(null);
    try { await checkConnection(controller); }
    catch (caught) { if (isActive(controller)) acceptConnectionError(caught); }
    finally { if (isActive(controller)) setOperation(null); }
  };
  const connect = async (token: string) => {
    if (busyRef.current || connectionUnknownRef.current) return false;
    const controller = new AbortController();
    controllerRef.current = controller;
    setOperation("connection"); setError(null);
    let saved = false;
    try {
      const nextStatus = await connectTimeTracker({ token }, controller.signal);
      if (!isActive(controller)) return false;
      saved = true;
      setConnectionStatus(nextStatus);
      setCatalog(null); setProjectId(""); setFrom(""); setTo("");
      if (nextStatus.status === "connected") {
        const next = await loadTimeTrackerCatalog(controller.signal);
        if (!isActive(controller)) return false;
        acceptCatalog(next);
      }
      return true;
    } catch (caught) {
      if (!isActive(controller)) return false;
      // A rejected replacement must preserve the existing verified connection.
      if (saved) acceptConnectionError(caught);
      else if (isTimeTrackerMutationOutcomeUnknown(caught)) {
        await reconcileConnection(controller);
        // This boolean only clears the entered key; visible status comes exclusively from GET.
        return isActive(controller);
      } else setError(connectionMessage(caught));
      return saved;
    } finally { if (isActive(controller)) setOperation(null); }
  };
  const disconnect = async () => {
    if (busyRef.current || connectionUnknownRef.current) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setOperation("connection"); setError(null);
    try {
      const nextStatus = await disconnectTimeTracker(controller.signal);
      if (!isActive(controller)) return;
      setConnectionStatus(nextStatus);
      setCatalog(null); setProjectId(""); setFrom(""); setTo("");
    } catch (caught) {
      if (!isActive(controller)) return;
      if (isTimeTrackerMutationOutcomeUnknown(caught)) await reconcileConnection(controller);
      else setError(connectionMessage(caught));
    }
    finally { if (isActive(controller)) setOperation(null); }
  };
  const loadReport = async () => {
    if (busyRef.current || connectionUnknownRef.current || connectionStatus.status !== "connected" || !catalog || !catalog.projects.some(project => project.id === projectId && !project.archived) || !from || !to || from > to) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setOperation("report"); setError(null);
    try {
      const report = await loadTimeTrackerReport({ projectId, from, to, expectedCompanyId: catalog.company.id, expectedTimezone: catalog.company.timezone }, controller.signal);
      if (!isActive(controller)) return;
      const sourceHash = await buildTimeTrackerSourceHash(report);
      if (!isActive(controller)) return;
      setOperation("capture");
      const snapshot = await onCaptureSnapshot();
      if (!isActive(controller)) return;
      onReportLoaded({ report, snapshot, sourceHash });
    } catch (caught) {
      if (isActive(controller)) {
        if (caught instanceof TimeTrackerConnectionError) acceptConnectionError(caught);
        else setError("Не удалось подготовить полный отчёт. Проект не изменён; загрузите данные заново.");
      }
    } finally { if (isActive(controller)) setOperation(null); }
  };

  return <TimeImportConnectDialog
    source="time-tracker"
    connectionStatus={connectionStatus.status === "disconnected" ? connectionStatus : { ...connectionStatus, accountLabel: connectionStatus.accountLabel || catalog?.company.name || null }}
    companies={catalog ? [catalog.company] : []}
    projects={catalog?.projects || []}
    companyId={catalog?.company.id || ""}
    projectId={projectId}
    from={from}
    to={to}
    loadingConnection={connectionUnknown || (busy === "catalog" && !catalog)}
    loadingCatalog={connectionUnknown || busy === "catalog"}
    loadingReport={busy === "report" || busy === "capture"}
    mutatingConnection={busy === "connection"}
    error={error}
    onCompanyChange={() => setProjectId("")}
    onProjectChange={setProjectId}
    onFromChange={setFrom}
    onToChange={setTo}
    onConnect={connect}
    onDisconnect={disconnect}
    onRetryCatalog={() => void refreshCatalog()}
    onClose={close}
    onSubmit={() => void loadReport()}
  />;
}
