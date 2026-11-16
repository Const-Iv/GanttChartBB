import trackerImportCore from "../../backend/src/timeTrackerImport";
import type { TimeTrackerSourceSlice as SourceSlice } from "@/lib/types";

export type TimeTrackerSourceSlice = SourceSlice;
export type TimeTrackerCatalog = {
  source: "time-tracker";
  company: { id: string; name: string; timezone: string };
  projects: Array<{ id: string; companyId: string; name: string; archived: boolean }>;
};
export type TimeTrackerRow = {
  projectId: string; projectName: string; memberId: string; memberName: string; memberEmail: string;
  taskId: string; taskName: string; date: string; seconds: number; sources: TimeTrackerSourceSlice[];
};
export type TimeTrackerReport = {
  source: "time-tracker"; companyId: string; companyTimezone: string; projectId: string; projectName: string;
  from: string; to: string; countedSeconds: number; complete: true; rows: TimeTrackerRow[];
};
export class TimeTrackerConnectionError extends Error {
  constructor(readonly code: string, message: string) { super(message); this.name = "TimeTrackerConnectionError"; }
}
const ERRORS: Record<string, string> = {
  invalid_companion_url: "Подключение Time Tracker должно использовать локальный адрес Mac.",
  companion_unavailable: "Локальный коннектор Time Tracker недоступен. Запустите его на Mac и разрешите браузеру доступ к локальной сети.",
  invalid_response: "Локальный коннектор вернул неполные или некорректные данные Time Tracker.",
  selector_mismatch: "Отчёт Time Tracker не совпадает с выбранными компанией, проектом, часовым поясом или периодом.",
  invalid_request: "Проверьте проект и даты периода Time Tracker.",
  request_timeout: "Время ожидания Time Tracker истекло. Проверьте состояние подключения перед повтором.",
  request_cancelled: "Запрос Time Tracker прерван. Если защищённое окно ещё открыто, закройте его отдельно.",
  response_too_large: "Отчёт Time Tracker слишком большой. Выберите более короткий период.",
  time_tracker_token_missing: "Ключ Time Tracker не найден или недоступен. Откройте защищённое окно подключения.",
  time_tracker_authorization_failed: "Time Tracker отклонил ключ. Сохраните действующий ключ через защищённое окно.",
  time_tracker_permission_denied: "Ключу Time Tracker нужны права company.read, projects.read, people.read, tasks.read, time.read.",
  origin_not_allowed: "Локальный коннектор не разрешает доступ с этой страницы. Проверьте список разрешённых адресов.",
  keychain_prompt_busy: "Защищённое окно Time Tracker уже открыто.",
  keychain_prompt_outcome_unknown: "Результат защищённого окна неизвестен. Проверьте подключение перед повторным сохранением.",
  keychain_helper_unavailable: "Не удалось открыть защищённое окно Time Tracker на Mac.",
  keychain_unavailable: "Защищённое подключение Time Tracker доступно только в macOS.",
  report_too_large: "Отчёт Time Tracker слишком большой. Выберите более короткий период.",
  range_too_large: "Выберите период не длиннее 93 календарных дней.",
  project_not_found: "Выбранный проект Time Tracker недоступен.",
  totals_mismatch: "Секунды Time Tracker не совпали с итогом. Загрузите полный отчёт заново.",
  upstream_changed: "Данные Time Tracker изменились во время загрузки. Загрузите отчёт заново.",
  upstream_rate_limited: "Time Tracker просит подождать. Повторите загрузку позже.",
  upstream_unavailable: "Time Tracker API временно недоступен.",
  time_tracker_request_failed: "Time Tracker не выполнил запрос. Повторите загрузку позже.",
};
const failure = (code: string) => new TimeTrackerConnectionError(code, ERRORS[code] || ERRORS.companion_unavailable);
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 4096 && value.trim() === value && !/[\p{Cc}\p{Cf}]/u.test(value);
const timezone = (value: unknown): value is string => {
  if (!text(value)) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0); return true; } catch { return false; }
};
export const resolveTimeTrackerCompanionUrl = (value?: string) => {
  try {
    const url = new URL(value || "http://127.0.0.1:47832");
    if (url.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw failure("invalid_companion_url");
    return url.origin;
  } catch { throw failure("invalid_companion_url"); }
};
export const TIME_TRACKER_COMPANION_URL = resolveTimeTrackerCompanionUrl(process.env.NEXT_PUBLIC_TIME_TRACKER_COMPANION_URL);

const readJson = async (response: Response): Promise<unknown> => {
  const max = 32 * 1024 * 1024;
  if (!response.body || Number(response.headers.get("content-length")) > max) throw failure("response_too_large");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) throw failure("response_too_large");
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => undefined); }
  try {
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch { throw failure("invalid_response"); }
};
const request = async (path: string, body: Record<string, string> | undefined, signal: AbortSignal | undefined, timeoutMs: number) => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  try {
    if (signal?.aborted) throw failure("request_cancelled");
    const deadline = new Promise<never>((_, reject) => {
      abort = () => { controller.abort(); reject(failure("request_cancelled")); };
      signal?.addEventListener("abort", abort, { once: true });
      timer = setTimeout(() => { controller.abort(); reject(failure("request_timeout")); }, timeoutMs);
    });
    const perform = async () => {
      const response = await fetch(`${TIME_TRACKER_COMPANION_URL}${path}`, { method: body ? "POST" : "GET", headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), credentials: "omit", redirect: "error", cache: "no-store", signal: controller.signal });
      const payload = await readJson(response);
      if (!response.ok) {
        const code = record(payload) && record(payload.error) && typeof payload.error.code === "string" && Object.hasOwn(ERRORS, payload.error.code) ? payload.error.code : "companion_unavailable";
        const error = failure(code);
        if (path === "/keychain/prompt" && ["time_tracker_authorization_failed", "time_tracker_permission_denied"].includes(code)) error.message = `Ключ сохранён, но доступ не подтверждён. ${error.message}`;
        throw error;
      }
      return payload;
    };
    return await Promise.race([perform(), deadline]);
  } catch (error) {
    if (error instanceof TimeTrackerConnectionError) throw error;
    throw failure(signal?.aborted ? "request_cancelled" : "companion_unavailable");
  } finally {
    clearTimeout(timer);
    if (abort) signal?.removeEventListener("abort", abort);
  }
};
const parseCatalog = (payload: unknown): TimeTrackerCatalog => {
  if (!record(payload) || payload.source !== "time-tracker" || !record(payload.company) || !text(payload.company.id) || !text(payload.company.name) || !timezone(payload.company.timezone) || !Array.isArray(payload.projects)) throw failure("invalid_response");
  const company = { id: payload.company.id, name: payload.company.name, timezone: payload.company.timezone };
  const seen = new Set<string>();
  const projects = payload.projects.map(item => {
    if (!record(item) || !text(item.id) || !text(item.name) || item.companyId !== company.id || typeof item.archived !== "boolean" || seen.has(item.id)) throw failure("invalid_response");
    seen.add(item.id);
    return { id: item.id, name: item.name, companyId: company.id, archived: item.archived };
  });
  return { source: "time-tracker", company, projects };
};
const validateReport = trackerImportCore.collectTimeTrackerGroups as unknown as (input: { report: TimeTrackerReport; assignments: []; administrativeWorkloadFacts: [] }) => unknown;
const parseReport = (payload: unknown): TimeTrackerReport => {
  if (!record(payload) || payload.source !== "time-tracker" || !timezone(payload.companyTimezone) || !Array.isArray(payload.rows)) throw failure("invalid_response");
  for (const item of payload.rows) if (!record(item) || !text(item.memberEmail) || !/^[^\s@]+@[^\s@]+$/.test(item.memberEmail) || item.projectName !== payload.projectName) throw failure("invalid_response");
  const result = payload as unknown as TimeTrackerReport;
  try { validateReport({ report: result, assignments: [], administrativeWorkloadFacts: [] }); } catch { throw failure("invalid_response"); }
  return { source: "time-tracker", companyId: result.companyId, companyTimezone: result.companyTimezone, projectId: result.projectId, projectName: result.projectName, from: result.from, to: result.to, countedSeconds: result.countedSeconds, complete: true, rows: result.rows.map(item => ({ projectId: item.projectId, projectName: item.projectName, memberId: item.memberId, memberName: item.memberName, memberEmail: item.memberEmail, taskId: item.taskId, taskName: item.taskName, date: item.date, seconds: item.seconds, sources: item.sources.map(slice => ({ id: slice.id, sourceId: slice.sourceId, startSec: slice.startSec, endSec: slice.endSec, originalStartSec: slice.originalStartSec, originalEndSec: slice.originalEndSec, seconds: slice.seconds, timeSource: slice.timeSource, platformOrigin: slice.platformOrigin, ...(slice.revision === undefined ? {} : { revision: slice.revision }) })) })) };
};
export const loadTimeTrackerCatalog = async (signal?: AbortSignal) => parseCatalog(await request("/catalog", undefined, signal, 330_000));
export const loadTimeTrackerReport = async (input: { projectId: string; from: string; to: string; expectedCompanyId: string; expectedTimezone: string }, signal?: AbortSignal) => {
  if (![input.projectId, input.expectedCompanyId].every(text) || !timezone(input.expectedTimezone) || !/^\d{4}-\d{2}-\d{2}$/.test(input.from) || !/^\d{4}-\d{2}-\d{2}$/.test(input.to)) throw failure("invalid_request");
  const validDate = (date: string) => Number.isFinite(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
  if (!validDate(input.from) || !validDate(input.to) || input.from > input.to) throw failure("invalid_request");
  let combined: TimeTrackerReport | null = null;
  let size = 0;
  for (let from = input.from; from <= input.to;) {
    const end = new Date(Date.parse(`${from}T00:00:00Z`) + 92 * 86400000).toISOString().slice(0, 10);
    const to = end < input.to ? end : input.to;
    const result = parseReport(await request("/report", { projectId: input.projectId, from, to }, signal, 330_000));
    if (result.companyId !== input.expectedCompanyId || result.companyTimezone !== input.expectedTimezone || result.projectId !== input.projectId || result.from !== from || result.to !== to || (combined && combined.projectName !== result.projectName)) throw failure("selector_mismatch");
    size += new TextEncoder().encode(JSON.stringify(result)).byteLength;
    if (size > 32 * 1024 * 1024) throw failure("response_too_large");
    if (!combined) combined = { ...result, to: input.to, rows: [...result.rows] };
    else { combined.rows.push(...result.rows); combined.countedSeconds += result.countedSeconds; }
    from = new Date(Date.parse(`${to}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  }
  if (!combined) throw failure("invalid_response");
  // Validate the complete range again: totals, stable row IDs and cross-part segment provenance.
  return parseReport(combined);
};
export const requestTimeTrackerKeyPrompt = async (signal?: AbortSignal): Promise<{ status: "saved" | "cancelled" }> => {
  const result = await request("/keychain/prompt", {}, signal, 500_000);
  if (!record(result) || Object.keys(result).length !== 1 || !["saved", "cancelled"].includes(String(result.status))) throw failure("invalid_response");
  return { status: result.status as "saved" | "cancelled" };
};
