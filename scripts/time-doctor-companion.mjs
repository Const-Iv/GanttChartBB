#!/usr/bin/env node
import http from "node:http";
import { pathToFileURL } from "node:url";
import {
  CompanionError,
  createTimeDoctorApiClient,
  loadCatalog,
  loadReport,
  readTimeDoctorTokenFromKeychain,
} from "./time-doctor-companion-lib.mjs";

export const DEFAULT_COMPANION_PORT = 47831;
const DEFAULT_ALLOWED_ORIGINS = ["https://vibe.bbooster.io"];

const json = (response, status, payload, origin) => {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    Vary: "Origin",
    ...(origin
      ? {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Allow-Private-Network": "true",
        }
      : {}),
  });
  response.end(JSON.stringify(payload));
};

const readJsonBody = request =>
  new Promise((resolve, reject) => {
    let raw = "";
    let settled = false;
    request.setEncoding("utf8");
    request.on("data", chunk => {
      if (settled) return;
      raw += chunk;
      if (raw.length > 64 * 1024) {
        settled = true;
        raw = "";
        reject(new CompanionError("request_too_large", "Запрос слишком большой.", 413));
      }
    });
    request.on("end", () => {
      if (settled) return;
      settled = true;
      try {
        const parsed = JSON.parse(raw || "{}");
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
        resolve(parsed);
      } catch {
        reject(new CompanionError("invalid_request", "Некорректный JSON запроса.", 400));
      }
    });
    request.on("error", error => {
      if (!settled) reject(error);
    });
  });

export const createCompanionServer = ({
  port = DEFAULT_COMPANION_PORT,
  allowedOrigins = DEFAULT_ALLOWED_ORIGINS,
  allowAnyLoopbackPort = false,
  tokenReader = readTimeDoctorTokenFromKeychain,
  fetchImpl = fetch,
} = {}) => {
  const originSet = new Set(allowedOrigins);
  return http.createServer(async (request, response) => {
    const origin = request.headers.origin || "";
    const host = request.headers.host || "";
    const expectedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
    const loopbackHost = /^(127\.0\.0\.1|localhost):\d+$/.test(host);
    if (!(expectedHosts.has(host) || (allowAnyLoopbackPort && loopbackHost))) {
      return json(response, 403, { error: { code: "invalid_host", message: "Companion отклонил Host." } });
    }
    if (request.url === "/health" && request.method === "GET") {
      return json(response, 200, { ok: true });
    }
    if (!originSet.has(origin)) {
      return json(response, 403, { error: { code: "origin_not_allowed", message: "Источник страницы не разрешён companion." } });
    }
    if (request.method === "OPTIONS") return json(response, 204, {}, origin);
    const isCatalogRequest = request.url === "/catalog" && request.method === "GET";
    const isReportRequest = request.url === "/report" && request.method === "POST";
    if (!isCatalogRequest && !isReportRequest) {
      return json(response, 404, { error: { code: "not_found", message: "Маршрут companion не найден." } }, origin);
    }

    try {
      const token = await tokenReader();
      const api = createTimeDoctorApiClient({ token, fetchImpl });
      if (isCatalogRequest) {
        return json(response, 200, await loadCatalog({ api }), origin);
      }
      if (isReportRequest) {
        const input = await readJsonBody(request);
        const catalog = await loadCatalog({ api });
        return json(
          response,
          200,
          await loadReport({
            api,
            catalog,
            companyId: String(input.companyId || ""),
            projectId: String(input.projectId || ""),
            from: String(input.from || ""),
            to: String(input.to || ""),
          }),
          origin
        );
      }
      return undefined;
    } catch (error) {
      const safeError = error instanceof CompanionError ? error : new CompanionError("internal_error", "Companion не смог выполнить запрос.");
      return json(response, safeError.status, { error: { code: safeError.code, message: safeError.message } }, origin);
    }
  });
};

export const startCompanion = ({ port = Number(process.env.GANTTBB_TIME_DOCTOR_COMPANION_PORT) || DEFAULT_COMPANION_PORT } = {}) => {
  const allowedOrigins = (process.env.GANTTBB_TIME_DOCTOR_ALLOWED_ORIGINS || DEFAULT_ALLOWED_ORIGINS.join(","))
    .split(",")
    .map(value => value.trim())
    .filter(Boolean);
  const server = createCompanionServer({ port, allowedOrigins });
  server.listen(port, "127.0.0.1", () => {
    process.stdout.write(`Time Doctor companion: http://127.0.0.1:${port}\n`);
  });
  return server;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startCompanion();
}
