const TIME_TRACKER_API_BASE_URL = "https://timetracker.bbooster.io/api/v1";
const TIME_TRACKER_PLATFORM_ORIGINS = Object.freeze(["windows", "macos", "linux", "android", "ios", "web_manual", "timedoctor"]);
const MAX_REPORT_DAYS = 93;
const MAX_RESOURCE_ROWS = 10_000;
const MAX_REPORT_SLICES = 100_000;
const MAX_PAGES = 100;
const MAX_REQUESTS = 500;
const MAX_OPERATION_MS = 300_000;
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const MAX_RETRY_AFTER_MS = 120_000;
const PATHS = new Set(["/company", "/projects", "/members", "/tasks", "/time/segments", "/time/totals"]);

class TimeTrackerApiError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.name = "TimeTrackerApiError";
    this.code = code;
    this.status = status;
  }
}

const fail = () => { throw new TimeTrackerApiError("invalid_upstream_response", "Time Tracker вернул неполные или некорректные данные."); };
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const string = (value) => typeof value === "string" && value.length > 0 && value.length <= 4096 && value.trim() === value && !/[\x00-\x1f\x7f]/.test(value);
const integer = (value) => Number.isSafeInteger(value) && value >= 0;
const revision = (value) => { if (!integer(value)) fail(); return value; };
const requiredString = (value) => { if (!string(value)) fail(); return value; };
const boolean = (value) => { if (typeof value !== "boolean") fail(); return value; };
const oneOf = (value, values) => { if (!values.includes(value)) fail(); return value; };
const timestamp = (value) => string(value) && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
const snapshotIdentity = (value) => {
  // Cursor snapshots retain microseconds; Date.parse alone loses the last three digits.
  const fraction = value.match(/\.(\d+)/)?.[1] || "";
  return `${Date.parse(value)}:${fraction.padEnd(6, "0").slice(3, 6)}`;
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const limitError = () => new TimeTrackerApiError("report_too_large", "Отчёт Time Tracker слишком большой. Выберите более короткий период.", 413);
const temporaryNetworkError = (error) => ["AbortError", "TimeoutError"].includes(error?.name) || (["ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"].includes(error?.cause?.code || error?.code)) || (error instanceof TypeError && ["fetch failed", "terminated"].includes(error.message) && error.cause?.message !== "unexpected redirect");

const readJson = async (response) => {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null && Number(declaredLength) > MAX_RESPONSE_BYTES) throw limitError();
  if (!response.body) fail();
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) throw limitError();
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  try {
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!object(payload)) fail();
    return payload;
  } catch (error) {
    if (error instanceof TimeTrackerApiError) throw error;
    fail();
  }
};

const createTimeTrackerApiClient = ({ token, fetchImpl = fetch, sleepImpl = sleep }) => {
  if (!string(token)) throw new TimeTrackerApiError("time_tracker_token_missing", "Ключ Time Tracker не задан или некорректен.", 503);
  const started = Date.now();
  let requests = 0;
  const request = async (path, query = {}) => {
    if (!PATHS.has(path) || !object(query)) throw new TimeTrackerApiError("invalid_request", "Недопустимый запрос Time Tracker.", 400);
    const url = new URL(`${TIME_TRACKER_API_BASE_URL}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (++requests > MAX_REQUESTS || Date.now() - started >= MAX_OPERATION_MS) throw limitError();
      const controller = new AbortController();
      let timer;
      let response;
      try {
        const timeout = new Promise((_, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new DOMException("timeout", "TimeoutError")); }, Math.min(REQUEST_TIMEOUT_MS, MAX_OPERATION_MS - (Date.now() - started)));
        });
        const fetchAndRead = async () => {
          response = await fetchImpl(url, { method: "GET", headers: { Accept: "application/json", Authorization: `Bearer ${token}` }, redirect: "error", cache: "no-store", signal: controller.signal });
          if (response.redirected) throw new TimeTrackerApiError("upstream_redirect", "Time Tracker вернул недопустимое перенаправление.");
          return response.ok ? readJson(response) : undefined;
        };
        const payload = await Promise.race([fetchAndRead(), timeout]);
        if (response.ok) return payload;
      } catch (error) {
        if (error instanceof TimeTrackerApiError) throw error;
        if (!temporaryNetworkError(error) || attempt === 2) throw new TimeTrackerApiError("upstream_unavailable", "Time Tracker API недоступен.");
        await sleepImpl(250 * 2 ** attempt);
        continue;
      } finally {
        clearTimeout(timer);
        controller.abort();
        if (response?.body && !response.body.locked) void response.body.cancel().catch(() => undefined);
      }
      if (response.status === 401) throw new TimeTrackerApiError("time_tracker_authorization_failed", "Time Tracker отклонил ключ. Переподключите аккаунт.", 401);
      if (response.status === 403) throw new TimeTrackerApiError("time_tracker_permission_denied", "Ключу Time Tracker нужны права company.read, projects.read, people.read, tasks.read, time.read.", 403);
      if (response.status === 413) throw limitError();
      if (response.status === 409) throw new TimeTrackerApiError("upstream_changed", "Данные Time Tracker изменились. Загрузите отчёт заново.", 409);
      if ((response.status === 429 || response.status >= 500) && attempt < 2) {
        let delay = 250 * 2 ** attempt;
        if (response.status === 429) {
          const header = response.headers.get("retry-after");
          if (header !== null) {
            delay = /^\d+(?:\.\d+)?$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
            if (!Number.isFinite(delay) || delay < 0) delay = 250 * 2 ** attempt;
          }
        }
        if (delay > MAX_RETRY_AFTER_MS || Date.now() - started + delay >= MAX_OPERATION_MS) throw new TimeTrackerApiError("upstream_rate_limited", "Time Tracker просит подождать. Повторите загрузку позже.", 429);
        await sleepImpl(delay);
        continue;
      }
      throw new TimeTrackerApiError("time_tracker_request_failed", "Time Tracker не выполнил запрос. Повторите загрузку позже.");
    }
    throw new TimeTrackerApiError("upstream_unavailable", "Time Tracker API недоступен.");
  };
  return { request };
};

const loadPages = async (api, path, query = {}) => {
  const rows = [];
  const ids = new Set();
  const cursors = new Set();
  const started = Date.now();
  let cursor;
  let asOf;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    if (Date.now() - started >= MAX_OPERATION_MS) throw limitError();
    const result = await api.request(path, { ...query, limit: 1000, ...(cursor === undefined ? {} : { cursor }) });
    if (!object(result) || !Array.isArray(result.data) || result.data.length > 1000 || !timestamp(result.as_of) || typeof result.next_cursor !== "string" || typeof result.has_more !== "boolean" || result.complete === false) fail();
    const pageAsOf = snapshotIdentity(result.as_of);
    if (asOf !== undefined && asOf !== pageAsOf) fail();
    asOf = pageAsOf;
    for (const item of result.data) {
      if (!object(item) || !string(item.id) || ids.has(item.id)) fail();
      ids.add(item.id);
      rows.push(item);
      if (rows.length > MAX_RESOURCE_ROWS) throw limitError();
    }
    if (!result.has_more) {
      if (result.next_cursor !== "") fail();
      return rows;
    }
    if (result.data.length === 0 || !string(result.next_cursor) || cursors.has(result.next_cursor)) fail();
    cursors.add(result.next_cursor);
    cursor = result.next_cursor;
  }
  throw limitError();
};

const createCalendar = (timezone) => {
  let formatter;
  try { formatter = new Intl.DateTimeFormat("en-CA", { timeZone: requiredString(timezone), calendar: "iso8601", numberingSystem: "latn", year: "numeric", month: "2-digit", day: "2-digit" }); } catch { fail(); }
  const dateAt = (seconds) => {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(seconds * 1000)).map(({ type, value }) => [type, value]));
    return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}`;
  };
  const cache = new Map();
  const boundary = (date, requireExisting = true) => {
    if (!cache.has(date)) {
      const epoch = Date.parse(`${date}T00:00:00Z`) / 1000;
      let low = epoch - 3 * 86400;
      let high = epoch + 3 * 86400;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (dateAt(mid) < date) low = mid + 1;
        else high = mid;
      }
      cache.set(date, low);
    }
    const seconds = cache.get(date);
    if (requireExisting && dateAt(seconds) !== date) throw new TimeTrackerApiError("invalid_request", "В часовом поясе компании нет выбранного календарного дня.", 400);
    return seconds;
  };
  return { boundary };
};

const assertIsoDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "0001-01-01" || value > "9998-12-31" || !Number.isFinite(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) throw new TimeTrackerApiError("invalid_request", "Ожидается корректная дата YYYY-MM-DD.", 400);
};
const addDay = (date) => new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
const companyDayBounds = ({ from, to, timezone }) => {
  assertIsoDate(from); assertIsoDate(to);
  if (from > to) throw new TimeTrackerApiError("invalid_request", "Начало периода позже конца.", 400);
  if ((Date.parse(to) - Date.parse(from)) / 86400000 + 1 > MAX_REPORT_DAYS) throw new TimeTrackerApiError("range_too_large", "Период не может превышать 93 календарных дня.", 400);
  const calendar = createCalendar(timezone);
  const days = [];
  for (let date = from; date <= to; date = addDay(date)) {
    const startSec = calendar.boundary(date);
    const endSec = calendar.boundary(addDay(date), false);
    if (endSec <= startSec) fail();
    days.push({ date, startSec, endSec });
  }
  return { startSec: days[0].startSec, endSec: days[days.length - 1].endSec, days };
};

const loadTimeTrackerCatalog = async ({ api }) => {
  const raw = await api.request("/company");
  if (!object(raw)) fail();
  const company = { id: requiredString(raw.id), name: requiredString(raw.name), timezone: requiredString(raw.timezone), revision: revision(raw.revision), reportWeekStart: raw.report_week_start };
  if (!Number.isInteger(company.reportWeekStart) || company.reportWeekStart < 1 || company.reportWeekStart > 7) fail();
  createCalendar(company.timezone);
  const projects = (await loadPages(api, "/projects")).map((item) => {
    if (!object(item.policy) || !Array.isArray(item.member_ids) || item.member_ids.some((id) => !string(id)) || new Set(item.member_ids).size !== item.member_ids.length) fail();
    for (const key of ["idle_enabled", "capture_enabled", "apps_enabled"]) { if (item.policy[key] !== undefined) boolean(item.policy[key]); }
    for (const key of ["idle_minutes", "capture_minutes"]) { if (item.policy[key] !== undefined && (!Number.isInteger(item.policy[key]) || item.policy[key] < 1 || item.policy[key] > 10080)) fail(); }
    return { id: item.id, companyId: requiredString(item.company_id), name: requiredString(item.name), archived: boolean(item.archived), policy: item.policy, revision: revision(item.revision), memberIds: item.member_ids };
  });
  const members = (await loadPages(api, "/members")).map((item) => {
    const email = requiredString(item.email);
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) fail();
    for (const key of ["first_name", "last_name"]) { if (item[key] !== undefined && (typeof item[key] !== "string" || item[key].length > 80 || /[\x00-\x1f\x7f]/.test(item[key]))) fail(); }
    const firstName = item.first_name || "";
    const lastName = item.last_name || "";
    return { id: item.id, email, role: oneOf(item.role, ["employee", "admin", "finance"]), status: oneOf(item.status, ["active", "invited", "blocked"]), revision: revision(item.revision), firstName, lastName, name: [firstName, lastName].filter(Boolean).join(" ").trim() || email };
  });
  const tasks = (await loadPages(api, "/tasks")).map((item) => ({ id: item.id, companyId: requiredString(item.company_id), projectId: requiredString(item.project_id), memberId: requiredString(item.member_id), title: requiredString(item.title), completed: boolean(item.completed), revision: revision(item.revision) }));
  const projectById = new Map(projects.map((item) => [item.id, item]));
  const memberById = new Map(members.map((item) => [item.id, item]));
  if (projects.some((item) => item.companyId !== company.id || item.memberIds.some((id) => !memberById.has(id))) || tasks.some((item) => item.companyId !== company.id || !projectById.has(item.projectId) || !memberById.has(item.memberId))) fail();
  return { company, projects, members, tasks };
};

const loadTimeTrackerReport = async ({ api, catalog, projectId, from, to }) => {
  const company = catalog?.company;
  if (!company || !Array.isArray(catalog.projects) || !Array.isArray(catalog.members) || !Array.isArray(catalog.tasks)) fail();
  const project = catalog.projects.find((item) => item.id === projectId && item.companyId === company.id);
  if (!project) throw new TimeTrackerApiError("project_not_found", "Проект Time Tracker недоступен.", 404);
  const bounds = companyDayBounds({ from, to, timezone: company.timezone });
  const query = { from: new Date(bounds.startSec * 1000).toISOString(), to: new Date(bounds.endSec * 1000).toISOString(), timezone: company.timezone, project_id: projectId };
  const totals = async () => {
    const value = await api.request("/time/totals", query);
    if (!object(value) || !integer(value.counted_seconds) || value.complete === false || (value.from != null && (!timestamp(value.from) || Date.parse(value.from) !== bounds.startSec * 1000)) || (value.to != null && (!timestamp(value.to) || Date.parse(value.to) !== bounds.endSec * 1000)) || (value.as_of != null && !timestamp(value.as_of))) fail();
    return value.counted_seconds;
  };
  const before = await totals();
  const segments = await loadPages(api, "/time/segments", query);
  const taskById = new Map(catalog.tasks.map((item) => [item.id, item]));
  const memberById = new Map(catalog.members.map((item) => [item.id, item]));
  const rows = new Map();
  let countedSeconds = 0;
  let sliceCount = 0;
  for (const segment of segments) {
    const task = taskById.get(segment.task_id);
    const member = memberById.get(segment.member_id);
    if (segment.company_id !== company.id || !task || task.companyId !== company.id || task.projectId !== projectId || !member || task.memberId !== member.id || (segment.project_id !== undefined && segment.project_id !== projectId) || !string(segment.source_id) || !Number.isSafeInteger(segment.start_sec) || !Number.isSafeInteger(segment.end_sec) || segment.start_sec >= segment.end_sec || segment.start_sec < -62135596800 || segment.end_sec > 253402300799) fail();
    if (segment.title !== undefined) requiredString(segment.title);
    oneOf(segment.time_source, ["tracked", "manual", "restored"]);
    oneOf(segment.platform_origin, TIME_TRACKER_PLATFORM_ORIGINS);
    if (segment.revision !== undefined) revision(segment.revision);
    for (const day of bounds.days) {
      const startSec = Math.max(segment.start_sec, day.startSec);
      const endSec = Math.min(segment.end_sec, day.endSec);
      if (startSec >= endSec) continue;
      const seconds = endSec - startSec;
      if (++sliceCount > MAX_REPORT_SLICES) throw limitError();
      const key = JSON.stringify([member.id, task.id, day.date]);
      const row = rows.get(key) || { projectId, projectName: project.name, memberId: member.id, memberName: member.name, memberEmail: member.email, taskId: task.id, taskName: task.title, date: day.date, seconds: 0, sources: [] };
      row.seconds += seconds;
      countedSeconds += seconds;
      if (!Number.isSafeInteger(countedSeconds)) fail();
      row.sources.push({ id: segment.id, sourceId: segment.source_id, startSec, endSec, originalStartSec: segment.start_sec, originalEndSec: segment.end_sec, seconds, timeSource: segment.time_source, platformOrigin: segment.platform_origin, ...(segment.revision === undefined ? {} : { revision: segment.revision }) });
      rows.set(key, row);
      if (rows.size > MAX_RESOURCE_ROWS * MAX_REPORT_DAYS) throw limitError();
    }
  }
  const after = await totals();
  if (before !== after || after !== countedSeconds) throw new TimeTrackerApiError("totals_mismatch", "Секунды отчёта Time Tracker не совпали с итогом. Загрузите отчёт заново.", 409);
  const sorted = Array.from(rows.values()).sort((a, b) => a.date.localeCompare(b.date) || a.memberId.localeCompare(b.memberId) || a.taskId.localeCompare(b.taskId));
  for (const row of sorted) row.sources.sort((a, b) => a.id.localeCompare(b.id));
  return { source: "time-tracker", companyId: company.id, companyTimezone: company.timezone, projectId, projectName: project.name, from, to, countedSeconds, complete: true, rows: sorted };
};

module.exports = { TIME_TRACKER_API_BASE_URL, TIME_TRACKER_PLATFORM_ORIGINS, MAX_REPORT_DAYS, MAX_RESOURCE_ROWS, TimeTrackerApiError, createTimeTrackerApiClient, loadTimeTrackerCatalog, loadTimeTrackerReport, companyDayBounds };
