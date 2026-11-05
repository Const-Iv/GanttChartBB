import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const previousDbPath = process.env.DB_PATH;
const dbPath = path.resolve(process.cwd(), "tmp", `qa-auth-contract-${Date.now()}-${process.pid}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;

const { createAuthService, hashPassword, verifyPassword } = require("../../src/auth");
const { initDb } = require("../../src/db");
const { createApp } = require("../../src/index");

const SESSION_SECRET = "test-only-session-secret-that-is-long-enough";

const createEnabledAuth = async (options = {}) => {
  const passwordHash = await hashPassword("correct horse battery staple", Buffer.alloc(16, 7));
  return createAuthService({
    env: {
      NODE_ENV: "test",
      AUTH_ENABLED: "1",
      AUTH_SESSION_SECRET: SESSION_SECRET,
      AUTH_USERS_JSON: JSON.stringify([
        { username: "owner", passwordHash, access: { kind: "full" } },
        ...(options.extraUsers || []),
      ]),
    },
    rateLimitAttempts: options.rateLimitAttempts,
    rateLimitWindowMs: options.rateLimitWindowMs,
    now: options.now,
  });
};

const requestJson = async (baseUrl, path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, options);
  const body = await response.json();
  return { response, body };
};

const removeFixture = (filePath) => {
  fs.rmSync(filePath, { force: true });
};

before(() => {
  initDb();
});

after(() => {
  try {
    removeFixture(dbPath);
    removeFixture(`${dbPath}-wal`);
    removeFixture(`${dbPath}-shm`);
  } finally {
    if (previousDbPath === undefined) {
      delete process.env.DB_PATH;
    } else {
      process.env.DB_PATH = previousDbPath;
    }
  }
});

describe("password authentication", () => {
  let server;
  let baseUrl;

  before(async () => {
    const authService = await createEnabledAuth({ rateLimitAttempts: 3 });
    server = createApp({ authService }).listen(0);
    const address = server.address();
    assert(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(() => {
    server?.close();
  });

  it("uses a versioned scrypt hash without storing the password", async () => {
    const encoded = await hashPassword("safe password", Buffer.alloc(16, 3));
    assert.match(encoded, /^scrypt:16384:8:1:32:/);
    assert.equal(encoded.includes("safe password"), false);
    assert.equal(await verifyPassword("safe password", encoded), true);
    assert.equal(await verifyPassword("wrong password", encoded), false);
  });

  it("fails closed for missing, weak or duplicate production configuration", async () => {
    assert.throws(
      () => createAuthService({ env: { NODE_ENV: "production" } }),
      /AUTH_USERS_JSON/,
    );

    const passwordHash = await hashPassword("safe password", Buffer.alloc(16, 4));
    assert.throws(
      () => createAuthService({
        env: {
          NODE_ENV: "production",
          AUTH_USERS_JSON: JSON.stringify([{ username: "owner", passwordHash }]),
          AUTH_SESSION_SECRET: "short",
        },
      }),
      /AUTH_SESSION_SECRET/,
    );
    assert.throws(
      () => createAuthService({
        env: {
          NODE_ENV: "production",
          AUTH_USERS_JSON: JSON.stringify([
            { username: "Owner", passwordHash },
            { username: "owner", passwordHash },
          ]),
          AUTH_SESSION_SECRET: SESSION_SECRET,
        },
      }),
      /duplicate usernames/,
    );
    assert.throws(
      () => createAuthService({ env: { NODE_ENV: "production", AUTH_ENABLED: "0" } }),
      /cannot be disabled/,
    );
  });

  it("keeps health public and rejects data on both API mounts", async () => {
    for (const prefix of ["/api", "/gant/api"]) {
      const health = await requestJson(baseUrl, `${prefix}/health`);
      assert.equal(health.response.status, 200);
      assert.deepEqual(health.body, { ok: true });

      const projects = await requestJson(baseUrl, `${prefix}/projects`);
      assert.equal(projects.response.status, 401);
      assert.deepEqual(projects.body, { error: "unauthorized" });
      assert.match(projects.response.headers.get("set-cookie") || "", /Max-Age=0/);

      const workspaceImport = await requestJson(baseUrl, `${prefix}/workspace-import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(workspaceImport.response.status, 401);
      assert.deepEqual(workspaceImport.body, { error: "unauthorized" });
    }
  });

  it("supports login, session parity, guarded data and idempotent logout", async () => {
    const invalid = await requestJson(baseUrl, "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "owner", password: "wrong" }),
    });
    assert.equal(invalid.response.status, 401);
    assert.deepEqual(invalid.body, { error: "invalid_credentials" });

    const login = await requestJson(baseUrl, "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "OWNER", password: "correct horse battery staple" }),
    });
    assert.equal(login.response.status, 200);
    assert.deepEqual(login.body, { authenticated: true, authEnabled: true, username: "owner", access: { kind: "full" } });
    const cookie = (login.response.headers.get("set-cookie") || "").split(";")[0];
    assert.match(cookie, /^gantt_session=/);
    assert.equal(cookie.includes("correct horse battery staple"), false);

    for (const prefix of ["/api", "/gant/api"]) {
      const active = await requestJson(baseUrl, `${prefix}/auth/session`, {
        headers: { Cookie: cookie },
      });
      assert.equal(active.response.status, 200);
      assert.deepEqual(active.body, { authenticated: true, authEnabled: true, username: "owner", access: { kind: "full" } });
    }

    const guarded = await requestJson(baseUrl, "/gant/api/projects", {
      headers: { Cookie: cookie },
    });
    assert.equal(guarded.response.status, 200);
    assert.deepEqual(guarded.body, { items: [] });

    for (const prefix of ["/api", "/gant/api"]) {
      const logout = await requestJson(baseUrl, `${prefix}/auth/logout`, {
        method: "POST",
        headers: { Cookie: cookie },
      });
      assert.equal(logout.response.status, 200);
      assert.deepEqual(logout.body, { authenticated: false, authEnabled: true });
      assert.match(logout.response.headers.get("set-cookie") || "", /Max-Age=0/);
    }
  });

  it("rejects tampered sessions without exposing account details", async () => {
    const session = await requestJson(baseUrl, "/api/auth/session", {
      headers: { Cookie: "gantt_session=not-a-valid-token" },
    });
    assert.equal(session.response.status, 401);
    assert.deepEqual(session.body, { error: "unauthorized" });
    assert.equal(JSON.stringify(session.body).includes("owner"), false);
  });

  it("checks auth before parsing malformed data bodies on both mounts", async () => {
    for (const prefix of ["/api", "/gant/api"]) {
      const result = await requestJson(baseUrl, `${prefix}/state`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{",
      });
      assert.equal(result.response.status, 401);
      assert.deepEqual(result.body, { error: "unauthorized" });
    }
  });

  it("rejects credentialed browser requests when no trusted origin is configured", async () => {
    const result = await requestJson(baseUrl, "/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://attacker.example",
      },
      body: JSON.stringify({ username: "owner", password: "correct horse battery staple" }),
    });
    assert.equal(result.response.status, 403);
    assert.deepEqual(result.body, { error: "origin_not_allowed" });
    assert.equal(result.response.headers.get("access-control-allow-origin"), null);
  });

  it("rejects malformed and oversized login bodies before password work", async () => {
    const malformed = await requestJson(baseUrl, "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{",
    });
    assert.equal(malformed.response.status, 400);
    assert.deepEqual(malformed.body, { error: "invalid_json" });

    const oversized = await requestJson(baseUrl, "/gant/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "owner", password: "x".repeat(9_000) }),
    });
    assert.equal(oversized.response.status, 413);
    assert.deepEqual(oversized.body, { error: "request_too_large" });
  });
});

describe("login throttling", () => {
  it("blocks repeated failures and exposes only a retry interval", async () => {
    let currentTime = 1_000_000;
    const authService = await createEnabledAuth({
      rateLimitAttempts: 2,
      rateLimitWindowMs: 60_000,
      now: () => currentTime,
    });
    const server = createApp({ authService }).listen(0);
    const address = server.address();
    assert(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      const attempt = () => requestJson(baseUrl, "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "owner", password: "wrong" }),
      });
      assert.equal((await attempt()).response.status, 401);
      const blocked = await attempt();
      assert.equal(blocked.response.status, 429);
      assert.equal(blocked.response.headers.get("retry-after"), "60");
      assert.deepEqual(blocked.body, { error: "too_many_attempts" });

      currentTime += 60_001;
      assert.equal((await attempt()).response.status, 401);
    } finally {
      server.close();
    }
  });

  it("counts rotated usernames against one IP before running more password work", async () => {
    const authService = await createEnabledAuth({ rateLimitAttempts: 2 });
    const server = createApp({ authService }).listen(0);
    const address = server.address();
    assert(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      const attempt = (username) => requestJson(baseUrl, "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password: "wrong" }),
      });
      assert.equal((await attempt("unknown-one")).response.status, 401);
      assert.equal((await attempt("unknown-two")).response.status, 429);
    } finally {
      server.close();
    }
  });

  it("counts one principal across rotated client IPs", async () => {
    const authService = await createEnabledAuth({ rateLimitAttempts: 2 });
    const server = createApp({ authService }).listen(0);
    const address = server.address();
    assert(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      const attempt = (forwardedFor) => requestJson(baseUrl, "/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": forwardedFor,
        },
        body: JSON.stringify({ username: "owner", password: "wrong" }),
      });
      assert.equal((await attempt("198.51.100.10")).response.status, 401);
      assert.equal((await attempt("198.51.100.11")).response.status, 429);
    } finally {
      server.close();
    }
  });

  it("reserves parallel attempts before awaiting scrypt", async () => {
    const authService = await createEnabledAuth({ rateLimitAttempts: 3 });
    const server = createApp({ authService }).listen(0);
    const address = server.address();
    assert(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      const statuses = await Promise.all(
        Array.from({ length: 8 }, async () => {
          const result = await requestJson(baseUrl, "/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: "owner", password: "wrong" }),
          });
          return result.response.status;
        }),
      );
      assert.equal(statuses.filter((status) => status === 401).length, 2);
      assert.equal(statuses.filter((status) => status === 429).length, 6);
    } finally {
      server.close();
    }
  });
});

describe("session revocation", () => {
  it("invalidates an issued session when the account password hash changes", async () => {
    const originalHash = await hashPassword("original safe password", Buffer.alloc(16, 8));
    const replacementHash = await hashPassword("replacement safe password", Buffer.alloc(16, 9));
    const createService = (passwordHash) => createAuthService({
      env: {
        NODE_ENV: "test",
        AUTH_ENABLED: "1",
        AUTH_SESSION_SECRET: SESSION_SECRET,
        AUTH_USERS_JSON: JSON.stringify([{ username: "owner", passwordHash }]),
      },
    });
    const originalServer = createApp({ authService: createService(originalHash) }).listen(0);
    const originalAddress = originalServer.address();
    assert(originalAddress && typeof originalAddress === "object");
    const originalBaseUrl = `http://127.0.0.1:${originalAddress.port}`;

    try {
      const login = await requestJson(originalBaseUrl, "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "owner", password: "original safe password" }),
      });
      assert.equal(login.response.status, 200);
      const cookie = (login.response.headers.get("set-cookie") || "").split(";")[0];

      const replacementServer = createApp({ authService: createService(replacementHash) }).listen(0);
      const replacementAddress = replacementServer.address();
      assert(replacementAddress && typeof replacementAddress === "object");
      const replacementBaseUrl = `http://127.0.0.1:${replacementAddress.port}`;
      try {
        const session = await requestJson(replacementBaseUrl, "/api/auth/session", {
          headers: { Cookie: cookie },
        });
        assert.equal(session.response.status, 401);
        assert.deepEqual(session.body, { error: "unauthorized" });
      } finally {
        replacementServer.close();
      }
    } finally {
      originalServer.close();
    }
  });
});

describe("auth-off compatibility", () => {
  it("supports the credentialed frontend client across local origins", async () => {
    const authService = createAuthService({
      env: { NODE_ENV: "test", AUTH_ENABLED: "0" },
    });
    const server = createApp({ authService }).listen(0);
    const address = server.address();
    assert(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      const response = await fetch(`${baseUrl}/api/auth/session`, {
        headers: { Origin: "http://127.0.0.1:3000" },
        credentials: "include",
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("access-control-allow-origin"), "http://127.0.0.1:3000");
      assert.equal(response.headers.get("access-control-allow-credentials"), "true");
    } finally {
      server.close();
    }
  });
});
