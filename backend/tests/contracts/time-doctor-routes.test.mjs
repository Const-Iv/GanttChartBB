import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createApp } = require("../../src/index");

const calls = [];
const service = {
  getStatus: async (username) => ({ status: "connected", authType: "legacy_jwt", usernameSeen: username }),
  connect: async (username, input) => {
    calls.push({ method: "connect", username, input });
    return { status: "connected", authType: "legacy_jwt", lastVerifiedAt: "2026-07-29T12:00:00.000Z" };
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
  loadReport: async (username, input) => ({ usernameSeen: username, ...input, rows: [] }),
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

describe("personal Time Doctor routes", () => {
  let server;
  let baseUrl;

  before(() => {
    server = createApp({ authService, timeDoctorConnectionService: service, frontendOrigin: "*" }).listen(0);
    const address = server.address();
    assert(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(() => server?.close());

  it("keeps status and catalog parity while deriving the owner only from the session", async () => {
    for (const prefix of ["/api", "/gant/api"]) {
      const status = await requestJson(baseUrl, `${prefix}/time-doctor/connection`, {
        headers: { "x-test-user": "owner@example.com" },
      });
      assert.equal(status.response.status, 200);
      assert.deepEqual(status.body, {
        status: "connected",
        authType: "legacy_jwt",
        usernameSeen: "owner@example.com",
      });

      const catalog = await requestJson(baseUrl, `${prefix}/time-doctor/catalog`, {
        headers: { "x-test-user": "owner@example.com" },
      });
      assert.equal(catalog.response.status, 200);
      assert.equal(catalog.body.usernameSeen, "owner@example.com");
    }
  });

  it("connects, loads a report, and disconnects without returning the token", async () => {
    const token = "test-route-token-must-not-return";
    const connect = await requestJson(baseUrl, "/api/time-doctor/connection", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-test-user": "owner@example.com" },
      body: JSON.stringify({ token, accountLabel: "Work" }),
    });
    assert.equal(connect.response.status, 200);
    assert.equal(JSON.stringify(connect.body).includes(token), false);
    assert.deepEqual(calls.at(-1), {
      method: "connect",
      username: "owner@example.com",
      input: { token, accountLabel: "Work" },
    });

    const reportInput = { companyId: "company-1", projectId: "project-1", from: "2026-07-01", to: "2026-07-02" };
    const report = await requestJson(baseUrl, "/gant/api/time-doctor/report", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-test-user": "owner@example.com" },
      body: JSON.stringify(reportInput),
    });
    assert.equal(report.response.status, 200);
    assert.deepEqual(report.body, { usernameSeen: "owner@example.com", ...reportInput, rows: [] });

    const disconnected = await requestJson(baseUrl, "/api/time-doctor/connection", {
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
        error.name = "TimeDoctorApiError";
        error.code = "upstream_unavailable";
        error.status = 502;
        throw error;
      },
    };
    const failingServer = createApp({ authService, timeDoctorConnectionService: failingService, frontendOrigin: "*" }).listen(0);
    try {
      const address = failingServer.address();
      assert(address && typeof address === "object");
      const result = await requestJson(`http://127.0.0.1:${address.port}`, "/api/time-doctor/catalog", {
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
    const leakingServer = createApp({ authService, timeDoctorConnectionService: leakingService, frontendOrigin: "*" }).listen(0);
    try {
      const address = leakingServer.address();
      assert(address && typeof address === "object");
      const result = await requestJson(`http://127.0.0.1:${address.port}`, "/api/time-doctor/catalog", {
        headers: { "x-test-user": "owner@example.com" },
      });
      assert.equal(result.response.status, 500);
      assert.deepEqual(result.body, {
        error: {
          code: "time_doctor_internal_error",
          message: "Не удалось выполнить запрос Time Doctor.",
        },
      });
      assert.equal(JSON.stringify(result.body).includes("SQLITE"), false);
    } finally {
      leakingServer.close();
    }
  });
});

describe("Time Doctor auth-off boundary", () => {
  it("fails closed instead of creating a shared credential owner", async () => {
    const server = createApp({ timeDoctorConnectionService: service, frontendOrigin: "*" }).listen(0);
    try {
      const address = server.address();
      assert(address && typeof address === "object");
      const result = await requestJson(`http://127.0.0.1:${address.port}`, "/api/time-doctor/connection");
      assert.equal(result.response.status, 503);
      assert.deepEqual(result.body, {
        error: {
          code: "integration_requires_auth",
          message: "Персональное подключение Time Doctor доступно только при включённой авторизации.",
        },
      });
    } finally {
      server.close();
    }
  });
});
