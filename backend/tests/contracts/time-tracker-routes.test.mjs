import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createRequire } from "node:module";

process.env.DB_PATH = ":memory:";
const require = createRequire(import.meta.url);
const { createApp } = require("../../src/index");

const calls = [];
const service = {
  getStatus: async (username) => ({ status: "connected", authType: "api_key", usernameSeen: username }),
  connect: async (username, input) => {
    calls.push({ method: "connect", username, input });
    return { status: "connected", authType: "api_key", lastVerifiedAt: "2026-07-29T12:00:00.000Z" };
  },
  disconnect: async (username) => {
    calls.push({ method: "disconnect", username });
    return { status: "disconnected" };
  },
  loadCatalog: async (username) => ({
    usernameSeen: username,
    companies: [{ id: "company-1", name: "Company", timezone: "UTC" }],
    projects: [{ id: "project-1", name: "Project", companyId: "company-1", archived: false }],
  }),
  loadReport: async (username, input) => ({ usernameSeen: username, projectId: input.projectId, from: input.from, to: input.to, rows: [] }),
};

const authService = {
  enabled: true,
  requireSession: (req, res, next) => {
    const username = req.get("x-test-user");
    if (!username) return res.status(401).json({ error: "unauthorized" });
    req.auth = { username, access: { kind: "full" } };
    next();
  },
  login: (_req, res) => res.status(501).json({ error: "not_implemented" }),
  session: (_req, res) => res.status(501).json({ error: "not_implemented" }),
  logout: (_req, res) => res.status(501).json({ error: "not_implemented" }),
};

const requestJson = async (baseUrl, path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, options);
  return { response, body: await response.json() };
};

describe("personal Time Tracker routes", () => {
  let server;
  let baseUrl;

  before(() => {
    server = createApp({ authService, timeTrackerConnectionService: service, frontendOrigin: "*" }).listen(0);
    const address = server.address();
    assert(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(() => server?.close());

  it("keeps status and catalog parity while deriving the owner only from the session", async () => {
    for (const prefix of ["/api", "/gant/api"]) {
      const status = await requestJson(baseUrl, `${prefix}/time-tracker/connection`, {
        headers: { "x-test-user": "owner@example.com" },
      });
      assert.equal(status.response.status, 200);
      assert.deepEqual(status.body, {
        status: "connected",
        authType: "api_key",
        usernameSeen: "owner@example.com",
      });

      const catalog = await requestJson(baseUrl, `${prefix}/time-tracker/catalog`, {
        headers: { "x-test-user": "owner@example.com" },
      });
      assert.equal(catalog.response.status, 200);
      assert.equal(catalog.body.usernameSeen, "owner@example.com");
    }
  });

  it("connects, loads a report, and disconnects without returning the token", async () => {
    const token = "test-route-token-must-not-return";
    const connect = await requestJson(baseUrl, "/api/time-tracker/connection", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-test-user": "owner@example.com" },
      body: JSON.stringify({ token, accountLabel: "Work", username: "attacker@example.com" }),
    });
    assert.equal(connect.response.status, 200);
    assert.equal(JSON.stringify(connect.body).includes(token), false);
    assert.deepEqual(calls.at(-1), {
      method: "connect",
      username: "owner@example.com",
      input: { token, accountLabel: "Work", username: "attacker@example.com" },
    });

    const reportInput = { companyId: "company-1", projectId: "project-1", from: "2026-07-01", to: "2026-07-02" };
    const report = await requestJson(baseUrl, "/gant/api/time-tracker/report", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-test-user": "owner@example.com" },
      body: JSON.stringify(reportInput),
    });
    assert.equal(report.response.status, 200);
    assert.deepEqual(report.body, { usernameSeen: "owner@example.com", projectId: reportInput.projectId, from: reportInput.from, to: reportInput.to, rows: [] });

    const disconnected = await requestJson(baseUrl, "/api/time-tracker/connection", {
      method: "DELETE",
      headers: { "x-test-user": "owner@example.com" },
    });
    assert.equal(disconnected.response.status, 200);
    assert.deepEqual(disconnected.body, { status: "disconnected" });
  });

  it("returns a stable redacted error shape", async () => {
    const failingService = {
      ...service,
      loadCatalog: async () => {
        const error = new Error("Safe public message");
        error.name = "TimeTrackerApiError";
        error.code = "upstream_unavailable";
        error.status = 502;
        throw error;
      },
    };
    const failingServer = createApp({ authService, timeTrackerConnectionService: failingService, frontendOrigin: "*" }).listen(0);
    try {
      const address = failingServer.address();
      assert(address && typeof address === "object");
      const result = await requestJson(`http://127.0.0.1:${address.port}`, "/api/time-tracker/catalog", {
        headers: { "x-test-user": "owner@example.com" },
      });
      assert.equal(result.response.status, 502);
      assert.deepEqual(result.body, { error: { code: "upstream_unavailable", message: "Safe public message" } });
    } finally {
      failingServer.close();
    }
  });

  it("redacts internal errors even when a runtime error carries a code", async () => {
    const leakingService = {
      ...service,
      loadCatalog: async () => {
        const error = new Error("SQLITE_ERROR: no such table with private path");
        error.code = "SQLITE_ERROR";
        throw error;
      },
    };
    const leakingServer = createApp({ authService, timeTrackerConnectionService: leakingService, frontendOrigin: "*" }).listen(0);
    try {
      const address = leakingServer.address();
      assert(address && typeof address === "object");
      const result = await requestJson(`http://127.0.0.1:${address.port}`, "/api/time-tracker/catalog", {
        headers: { "x-test-user": "owner@example.com" },
      });
      assert.equal(result.response.status, 500);
      assert.deepEqual(result.body, {
        error: {
          code: "time_tracker_internal_error",
          message: "Не удалось выполнить запрос Time Tracker.",
        },
      });
      assert.equal(JSON.stringify(result.body).includes("SQLITE"), false);
    } finally {
      leakingServer.close();
    }
  });
});

describe("Time Tracker auth-off boundary", () => {
  it("fails closed instead of creating a shared credential owner", async () => {
    const server = createApp({ timeTrackerConnectionService: service, frontendOrigin: "*" }).listen(0);
    try {
      const address = server.address();
      assert(address && typeof address === "object");
      const result = await requestJson(`http://127.0.0.1:${address.port}`, "/api/time-tracker/connection");
      assert.equal(result.response.status, 503);
      assert.deepEqual(result.body, {
        error: {
          code: "integration_requires_auth",
          message: "Персональное подключение Time Tracker доступно только при включённой авторизации.",
        },
      });
    } finally {
      server.close();
    }
  });
});

it("blocks every unauthenticated operation and untrusted writes on both mounts", async () => {
  const server = createApp({ authService, timeTrackerConnectionService: service, frontendOrigin: "https://trusted.example" }).listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const prefix of ["/api", "/gant/api"]) {
      for (const [method, path] of [["GET", "connection"], ["PUT", "connection"], ["DELETE", "connection"], ["GET", "catalog"], ["POST", "report"]]) {
        const result = await requestJson(base, `${prefix}/time-tracker/${path}`, { method });
        assert.equal(result.response.status, 401);
      }
      const beforeCalls = calls.length;
      const result = await requestJson(base, `${prefix}/time-tracker/connection`, {
        method: "PUT", headers: { "x-test-user": "owner", Origin: "https://attacker.example", "Content-Type": "application/json" },
        body: JSON.stringify({ token: "must-not-be-submitted" }),
      });
      assert.equal(result.response.status, 403);
      assert.equal(calls.length, beforeCalls);
      const trusted = await requestJson(base, `${prefix}/time-tracker/connection`, {
        method: "POST", headers: { "x-test-user": "owner", Origin: "https://trusted.example", "Content-Type": "application/json", "X-HTTP-Method-Override": "PUT" },
        body: JSON.stringify({ token: "fixture", username: "attacker" }),
      });
      assert.equal(trusted.response.status, 200);
      assert.equal(calls.at(-1).username, "owner");
    }
  } finally { server.close(); }
});

it("keeps personal credentials behind the existing full-access policy", async () => {
  const restrictedAuth = { ...authService, requireSession: (req, _res, next) => {
    req.auth = { username: "restricted", access: { kind: "projects", projects: [] } }; next();
  } };
  const server = createApp({ authService: restrictedAuth, timeTrackerConnectionService: service, frontendOrigin: "*" }).listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const beforeCalls = calls.length;
    for (const prefix of ["/api", "/gant/api"]) {
      for (const [method, path] of [["GET", "connection"], ["PUT", "connection"], ["DELETE", "connection"], ["GET", "catalog"], ["POST", "report"]]) {
        const result = await requestJson(base, `${prefix}/time-tracker/${path}`, { method });
        assert.equal(result.response.status, 403);
      }
    }
    assert.equal(calls.length, beforeCalls);
  } finally { server.close(); }
});

it("exercises the real encrypted service and native report loader through HTTP", async () => {
  const { initDb, getTimeTrackerConnection } = require("../../src/db");
  const { createTimeTrackerConnectionService } = require("../../src/timeTrackerConnectionService");
  const { createTimeTrackerCredentialCrypto } = require("../../src/timeTrackerCredentialCrypto");
  const { TimeTrackerApiError } = require("../../src/timeTrackerApi");
  initDb();
  const observedTokens = [];
  let revokedStatus = null;
  const page = data => ({ data, as_of: "2026-11-18T00:00:00Z", next_cursor: "", has_more: false });
  const payloads = {
    "/company": { id: "native-company", name: "Company", timezone: "UTC", revision: 1, report_week_start: 1 },
    "/projects": page([{ id: "native-project", company_id: "native-company", name: "Project", archived: false, revision: 1, member_ids: ["member"], policy: { capture_enabled: true } }]),
    "/members": page([{ id: "member", email: "private@example.com", role: "employee", status: "active", revision: 1 }]),
    "/tasks": page([{ id: "task", company_id: "native-company", project_id: "native-project", member_id: "member", title: "Task", completed: false, revision: 1 }]),
    "/time/totals": { counted_seconds: 1 },
    "/time/segments": page([{ id: "segment", source_id: "source", company_id: "native-company", project_id: "native-project", member_id: "member", task_id: "task", start_sec: 1794960000, end_sec: 1794960001, time_source: "tracked", platform_origin: "macos" }]),
  };
  const realService = createTimeTrackerConnectionService({
    createCredentialCrypto: () => createTimeTrackerCredentialCrypto({ encodedKey: Buffer.alloc(32, 17).toString("base64") }),
    createApiClient: ({ token }) => ({ request: async path => {
      observedTokens.push(token);
      if (token === "rejected-fixture" || revokedStatus) throw new TimeTrackerApiError(
        revokedStatus === 403 ? "time_tracker_permission_denied" : "time_tracker_authorization_failed",
        "Time Tracker отклонил ключ. Переподключите аккаунт.", revokedStatus || 401,
      );
      return structuredClone(payloads[path]);
    } }),
  });
  const server = createApp({ authService, timeTrackerConnectionService: realService, frontendOrigin: "*" }).listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const headers = { "x-test-user": "native-owner", "Content-Type": "application/json" };
    for (const prefix of ["/api", "/gant/api"]) {
      const connected = await requestJson(base, `${prefix}/time-tracker/connection`, { method: "PUT", headers, body: JSON.stringify({ token: "synthetic-private-fixture", username: "other-owner" }) });
      assert.equal(connected.response.status, 200);
      assert.equal(JSON.stringify(connected.body).includes("synthetic-private-fixture"), false);
      assert.equal(getTimeTrackerConnection("other-owner"), null);
      assert.equal(JSON.stringify(getTimeTrackerConnection("native-owner")).includes("synthetic-private-fixture"), false);
      const before = getTimeTrackerConnection("native-owner");
      const rejected = await requestJson(base, `${prefix}/time-tracker/connection`, { method: "PUT", headers, body: JSON.stringify({ token: "rejected-fixture" }) });
      assert.equal(rejected.response.status, 409);
      assert.equal(rejected.body.error.code, "time_tracker_authorization_failed");
      assert.equal(JSON.stringify(rejected.body).includes("rejected-fixture"), false);
      assert.deepEqual(getTimeTrackerConnection("native-owner"), before);
      const catalog = await requestJson(base, `${prefix}/time-tracker/catalog`, { headers });
      assert.equal(catalog.response.status, 200);
      assert.equal(catalog.body.source, "time-tracker");
      assert.deepEqual(Object.keys(catalog.body).sort(), ["company", "projects", "source"]);
      assert.equal(JSON.stringify(catalog.body).includes("private@example.com"), false);
      assert.equal(JSON.stringify(catalog.body).includes("capture_enabled"), false);
      const report = await requestJson(base, `${prefix}/time-tracker/report`, { method: "POST", headers, body: JSON.stringify({ projectId: "native-project", from: "2026-11-18", to: "2026-11-18", api: { token: "override" }, catalog: {} }) });
      assert.equal(report.response.status, 200);
      assert.equal(report.body.source, "time-tracker");
      assert.equal(report.body.countedSeconds, 1);
      assert.equal(report.body.rows[0].seconds, 1);
      assert.equal(report.body.rows[0].sources[0].sourceId, "source");
      assert.equal(observedTokens.includes("override"), false);
      for (const status of [401, 403]) {
        revokedStatus = status;
        const revoked = await requestJson(base, `${prefix}/time-tracker/catalog`, { headers });
        assert.equal(revoked.response.status, 409);
        assert.equal(revoked.body.error.code, status === 403 ? "time_tracker_permission_denied" : "time_tracker_authorization_failed");
        assert.equal(JSON.stringify(revoked.body).includes("synthetic-private-fixture"), false);
        const state = await requestJson(base, `${prefix}/time-tracker/connection`, { headers });
        assert.equal(state.response.status, 200);
        assert.equal(state.body.status, "reconnect_required");
        revokedStatus = null;
        const reconnected = await requestJson(base, `${prefix}/time-tracker/connection`, { method: "PUT", headers, body: JSON.stringify({ token: "synthetic-private-fixture" }) });
        assert.equal(reconnected.response.status, 200);
      }
      const other = await requestJson(base, `${prefix}/time-tracker/connection`, { headers: { "x-test-user": "other-owner" } });
      assert.deepEqual(other.body, { status: "disconnected" });
      await requestJson(base, `${prefix}/time-tracker/connection`, { method: "DELETE", headers });
    }
  } finally { server.close(); }
});

it("isolates real login cookies and retains encrypted connections after fresh login", async () => {
  const { createAuthService, hashPassword } = require("../../src/auth");
  const { createTimeTrackerConnectionService } = require("../../src/timeTrackerConnectionService");
  const { createTimeTrackerCredentialCrypto } = require("../../src/timeTrackerCredentialCrypto");
  const { initDb, getTimeTrackerConnection } = require("../../src/db");
  initDb();
  const password = "public-qa-password-fixture";
  const passwordHash = await hashPassword(password, Buffer.alloc(16, 23));
  const actualAuth = createAuthService({ env: {
    NODE_ENV: "test", AUTH_ENABLED: "1", AUTH_SESSION_SECRET: "public-qa-session-secret-with-enough-length",
    AUTH_USERS_JSON: JSON.stringify(["qa-cookie-first", "qa-cookie-second"].map(username => ({ username, passwordHash, access: { kind: "full" } }))),
  } });
  const actualService = createTimeTrackerConnectionService({
    createCredentialCrypto: () => createTimeTrackerCredentialCrypto({ encodedKey: Buffer.alloc(32, 24).toString("base64") }),
    createApiClient: ({ token }) => ({ token }),
    loadCatalog: async () => ({ company: { id: "qa-company", name: "QA", timezone: "UTC" }, projects: [] }),
  });
  const server = createApp({ authService: actualAuth, timeTrackerConnectionService: actualService, frontendOrigin: "*" }).listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = async username => {
      const result = await requestJson(base, "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
      assert.equal(result.response.status, 200);
      const cookie = result.response.headers.get("set-cookie").split(";")[0];
      assert.match(cookie, /^gantt_session=/);
      return cookie;
    };
    const firstCookie = await login("qa-cookie-first");
    const secondCookie = await login("qa-cookie-second");
    for (const [cookie, label] of [[firstCookie, "First connection"], [secondCookie, "Second connection"]]) {
      const result = await requestJson(base, "/api/time-tracker/connection", { method: "PUT", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({ token: `fixture-${label}`, accountLabel: label, username: "spoofed-owner" }) });
      assert.equal(result.response.status, 200);
      assert.equal(result.body.accountLabel, label);
    }
    assert.equal(getTimeTrackerConnection("spoofed-owner"), null);
    const firstStored = getTimeTrackerConnection("qa-cookie-first");
    assert.equal(JSON.stringify(firstStored).includes("fixture-First connection"), false);
    for (const prefix of ["/api", "/gant/api"]) {
      const first = await requestJson(base, `${prefix}/time-tracker/connection`, { headers: { Cookie: firstCookie } });
      const second = await requestJson(base, `${prefix}/time-tracker/connection`, { headers: { Cookie: secondCookie } });
      assert.equal(first.body.accountLabel, "First connection");
      assert.equal(second.body.accountLabel, "Second connection");
    }
    const logout = await requestJson(base, "/api/auth/logout", { method: "POST", headers: { Cookie: firstCookie } });
    assert.equal(logout.response.status, 200);
    assert.match(logout.response.headers.get("set-cookie"), /Max-Age=0/);
    const noSession = await requestJson(base, "/api/time-tracker/connection");
    assert.equal(noSession.response.status, 401);
    const freshCookie = await login("qa-cookie-first");
    const fresh = await requestJson(base, "/gant/api/time-tracker/connection", { headers: { Cookie: freshCookie } });
    assert.equal(fresh.body.accountLabel, "First connection");
    assert.deepEqual(getTimeTrackerConnection("qa-cookie-first"), firstStored);
    const disconnected = await requestJson(base, "/api/time-tracker/connection", { method: "DELETE", headers: { Cookie: freshCookie } });
    assert.equal(disconnected.response.status, 200);
    const secondStillConnected = await requestJson(base, "/api/time-tracker/connection", { headers: { Cookie: secondCookie } });
    assert.equal(secondStillConnected.body.status, "connected");
    await requestJson(base, "/api/time-tracker/connection", { method: "DELETE", headers: { Cookie: secondCookie } });
  } finally { server.close(); }
});

it("keeps provider 401/403 separate from GanttBB session and project authorization", () => {
  const { normalizeError } = require("../../src/routes/timeTracker");
  for (const name of ["TimeTrackerApiError", "TimeTrackerConnectionError", "TimeTrackerCredentialError"]) {
    for (const status of [401, 403]) {
      const error = Object.assign(new Error("Safe provider message"), { name, status, code: "safe_provider_failure" });
      assert.deepEqual(normalizeError(error), {
        status: 409, body: { error: { code: "safe_provider_failure", message: "Safe provider message" } },
      });
    }
  }
});
