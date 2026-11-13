#!/usr/bin/env node
import http from "node:http";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { readToken, openPrompt } from "./time-tracker-keychain.mjs";

const require = createRequire(import.meta.url);
const { createTimeTrackerApiClient, loadTimeTrackerCatalog, loadTimeTrackerReport, companyDayBounds } = require("../backend/src/timeTrackerApi.js");
export const DEFAULT_COMPANION_PORT = 47832;
export const DEFAULT_ALLOWED_ORIGINS = ["https://vibe.bbooster.io"];
const BODY_LIMIT = 64 * 1024;
const ROUTES = { "/health": "GET", "/catalog": "GET", "/report": "POST", "/keychain/prompt": "POST" };
const ERRORS = {
  invalid_host: [403, "Локальный коннектор отклонил Host."],
  origin_not_allowed: [403, "Источник страницы не разрешён локальным коннектором."],
  not_found: [404, "Маршрут локального коннектора не найден."],
  invalid_request: [400, "Некорректный запрос Time Tracker."],
  request_too_large: [413, "Запрос слишком большой."],
  time_tracker_token_missing: [503, "Ключ Time Tracker не найден или недоступен. Откройте защищённое окно подключения."],
  keychain_prompt_busy: [409, "Окно Time Tracker уже открыто."],
  keychain_prompt_outcome_unknown: [503, "Не удалось подтвердить результат окна Time Tracker. Проверьте подключение перед повторным сохранением."],
  keychain_helper_unavailable: [503, "Не удалось подготовить защищённое окно Time Tracker."],
  keychain_unavailable: [503, "Связка ключей Time Tracker доступна только в macOS."],
  time_tracker_authorization_failed: [401, "Time Tracker отклонил ключ. Переподключите аккаунт."],
  time_tracker_permission_denied: [403, "Ключу Time Tracker нужны права company.read, projects.read, people.read, tasks.read, time.read."],
  invalid_upstream_response: [502, "Time Tracker вернул неполные или некорректные данные."],
  upstream_unavailable: [502, "Time Tracker API недоступен."],
  upstream_redirect: [502, "Time Tracker вернул недопустимое перенаправление."],
  upstream_changed: [409, "Данные Time Tracker изменились. Загрузите отчёт заново."],
  upstream_rate_limited: [429, "Time Tracker просит подождать. Повторите загрузку позже."],
  time_tracker_request_failed: [502, "Time Tracker не выполнил запрос. Повторите загрузку позже."],
  report_too_large: [413, "Отчёт Time Tracker слишком большой. Выберите более короткий период."],
  range_too_large: [400, "Период не может превышать 93 календарных дня."],
  project_not_found: [404, "Проект Time Tracker недоступен."],
  totals_mismatch: [409, "Секунды отчёта Time Tracker не совпали с итогом. Загрузите отчёт заново."],
  internal_error: [500, "Локальный коннектор не смог выполнить запрос."],
};
const error = code => Object.assign(new Error(code), { code });
const json = (response, status, payload, origin) => {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", Vary: "Origin", ...(origin ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Private-Network": "true" } : {}) });
  response.end(status === 204 ? undefined : JSON.stringify(payload));
};
const sendError = (response, code, origin, saved = false) => {
  const safeCode = Object.hasOwn(ERRORS, code) ? code : "internal_error";
  const [status, message] = ERRORS[safeCode];
  return json(response, status, { error: { code: safeCode, message: saved ? `Ключ сохранён, но проверка подключения не завершилась. ${message}` : message } }, origin);
};
const readBody = request => new Promise((resolve, reject) => {
  const chunks = [];
  let size = 0;
  let settled = false;
  request.on("data", chunk => {
    if (settled) return;
    size += chunk.length;
    if (size > BODY_LIMIT) { settled = true; reject(error("request_too_large")); return; }
    chunks.push(chunk);
  });
  request.on("end", () => {
    if (settled) return;
    settled = true;
    try {
      const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
      if (!value || typeof value !== "object" || Array.isArray(value)) throw error("invalid_request");
      resolve(value);
    } catch { reject(error("invalid_request")); }
  });
  request.on("error", () => { if (!settled) { settled = true; reject(error("invalid_request")); } });
  request.on("aborted", () => { if (!settled) { settled = true; reject(error("invalid_request")); } });
});

export const createCompanionServer = ({ port = DEFAULT_COMPANION_PORT, allowedOrigins = DEFAULT_ALLOWED_ORIGINS, tokenReader = readToken, keyPrompt = openPrompt, fetchImpl = fetch } = {}) => {
  if (!Number.isInteger(port) || port < 0 || port > 65535 || !Array.isArray(allowedOrigins) || allowedOrigins.length === 0 || allowedOrigins.some(origin => {
    try { const url = new URL(origin); return !["http:", "https:"].includes(url.protocol) || url.origin !== origin || url.username || url.password; } catch { return true; }
  })) throw error("invalid_request");
  const originSet = new Set(allowedOrigins);
  let promptInFlight = false;
  const server = http.createServer(async (request, response) => {
    const origin = request.headers.origin;
    const address = server.address();
    const actualPort = address && typeof address !== "string" ? address.port : port;
    const hosts = [`127.0.0.1:${actualPort}`, `localhost:${actualPort}`];
    if (!hosts.includes(request.headers.host) || request.rawHeaders.filter((_, index) => index % 2 === 0 && request.rawHeaders[index].toLowerCase() === "host").length !== 1) return sendError(response, "invalid_host");
    const path = request.url;
    if (origin !== undefined && !originSet.has(origin)) return sendError(response, "origin_not_allowed");
    if (path === "/health" && request.method === "GET") return json(response, 200, { ok: true, source: "time-tracker" }, origin);
    if (!originSet.has(origin)) return sendError(response, "origin_not_allowed");
    if (!Object.hasOwn(ROUTES, path)) return sendError(response, "not_found", origin);
    if (request.method === "OPTIONS") {
      const requestedHeaders = (request.headers["access-control-request-headers"] || "").split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
      if (request.headers["access-control-request-method"] !== ROUTES[path] || requestedHeaders.some(value => value !== "content-type")) return sendError(response, "invalid_request", origin);
      return json(response, 204, null, origin);
    }
    if (request.method !== ROUTES[path]) return sendError(response, "not_found", origin);
    let saved = false;
    try {
      let input;
      if (request.method === "POST") {
        if ((request.headers["content-type"] || "").split(";")[0].trim().toLowerCase() !== "application/json") throw error("invalid_request");
        if (Number(request.headers["content-length"]) > BODY_LIMIT) throw error("request_too_large");
        input = await readBody(request);
        const keys = Object.keys(input);
        if (path === "/report") {
          if (keys.length !== 3 || keys.some(key => !["projectId", "from", "to"].includes(key)) || !keys.every(key => typeof input[key] === "string" && input[key].length > 0 && input[key].length <= 4096) || !/^\d{4}-\d{2}-\d{2}$/.test(input.from) || !/^\d{4}-\d{2}-\d{2}$/.test(input.to)) throw error("invalid_request");
          if (input.projectId.trim() !== input.projectId || /[\p{Cc}\p{Cf}]/u.test(input.projectId)) throw error("invalid_request");
          companyDayBounds({ from: input.from, to: input.to, timezone: "UTC" });
        } else if (keys.length !== 0) throw error("invalid_request");
      } else if (request.headers["transfer-encoding"] || Number(request.headers["content-length"]) > 0) throw error("invalid_request");
      if (path === "/keychain/prompt") {
        if (promptInFlight) throw error("keychain_prompt_busy");
        promptInFlight = true;
        try {
          let result;
          try { result = await keyPrompt(); } catch (caught) {
            throw error(["keychain_helper_unavailable", "keychain_unavailable", "keychain_prompt_busy", "keychain_prompt_outcome_unknown"].includes(caught?.code) ? caught.code : "keychain_prompt_outcome_unknown");
          }
          if (!result || Object.keys(result).length !== 1 || !["saved", "cancelled"].includes(result.status)) throw error("keychain_prompt_outcome_unknown");
          if (result.status === "cancelled") return json(response, 200, { status: "cancelled" }, origin);
          saved = true;
          const api = createTimeTrackerApiClient({ token: await tokenReader(), fetchImpl });
          await loadTimeTrackerCatalog({ api });
          return json(response, 200, { status: "saved" }, origin);
        } finally { promptInFlight = false; }
      }
      const api = createTimeTrackerApiClient({ token: await tokenReader(), fetchImpl });
      const catalog = await loadTimeTrackerCatalog({ api });
      if (path === "/catalog") return json(response, 200, { source: "time-tracker", company: { id: catalog.company.id, name: catalog.company.name, timezone: catalog.company.timezone }, projects: catalog.projects.map(({ id, companyId, name, archived }) => ({ id, companyId, name, archived })) }, origin);
      return json(response, 200, await loadTimeTrackerReport({ api, catalog, ...input }), origin);
    } catch (caught) { return sendError(response, caught?.code, origin, saved); }
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 15_000;
  return server;
};

export const startCompanion = ({ port = Number(process.env.GANTTBB_TIME_TRACKER_COMPANION_PORT || DEFAULT_COMPANION_PORT), allowedOrigins = (process.env.GANTTBB_TIME_TRACKER_ALLOWED_ORIGINS || DEFAULT_ALLOWED_ORIGINS.join(",")).split(",").map(value => value.trim()).filter(Boolean) } = {}) => {
  if (port === 0) throw error("invalid_request");
  const server = createCompanionServer({ port, allowedOrigins });
  server.listen(port, "127.0.0.1", () => process.stdout.write(`Time Tracker companion: http://127.0.0.1:${port}\n`));
  return server;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) startCompanion();
