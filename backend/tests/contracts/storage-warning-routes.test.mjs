import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const require = createRequire(import.meta.url);
fs.mkdirSync(path.resolve("tmp"), { recursive: true });
const fixtureDir = fs.mkdtempSync(path.resolve("tmp", "qa-storage-warning-routes-"));
process.env.DB_PATH = path.join(fixtureDir, "fixture.sqlite");
const db = require("../../src/db");
const { createApp } = require("../../src/index");
const { createAuthService, hashPassword } = require("../../src/auth");
const { createStorageWarningService } = require("../../src/storageWarningService");
let server, base, cookie, broken = false, releaseFails = false, nowMs = Date.parse("2026-11-11T00:00:00Z");
const call = async (route, { method = "GET", body, authenticated = true, headers = {} } = {}) => {
  const response = await fetch(base + route, { method,
    headers: { "Content-Type": "application/json", ...(authenticated ? { Cookie: cookie } : {}), ...headers },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json(), headers: response.headers };
};
before(async () => {
  db.initDb();
  db.createProject("fixture", { name: "Untouched project", startDate: "2026-11-11" });
  const authService = createAuthService({ env: { NODE_ENV: "test", AUTH_ENABLED: "1",
    AUTH_SESSION_SECRET: "test-only-storage-warning-session-secret-long-enough",
    AUTH_USERS_JSON: JSON.stringify([{ username: "Viewer", passwordHash: await hashPassword("fixture-password"),
      access: { kind: "projects", projects: [{ projectId: "fixture", mode: "view", sections: ["gantt", "timeline"] }] } }]),
  } });
  server = createApp({ authService, frontendOrigin: "http://trusted.example", storageWarningService: createStorageWarningService({
    now: () => nowMs,
    statfs: () => { if (broken) throw new Error("private filesystem location"); return { bavail: 1, bsize: 1 }; },
    release: (principal, token) => {
      if (releaseFails) throw new Error("private store detail");
      return db.releaseStorageWarning(principal, token);
    },
    logger: { warn: () => {} },
  }) }).listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  const login = await call("/api/auth/login", { method: "POST", authenticated: false, body: { username: "viewer", password: "fixture-password" } });
  assert.equal(login.status, 200);
  cookie = login.headers.get("set-cookie").split(";")[0];
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  fs.rmSync(fixtureDir, { recursive: true, force: true });
});

describe("storage warning API access on both mounts", () => {
  for (const prefix of ["/api", "/gant/api"]) {
    it(`${prefix}: permits viewer service claims while keeping project data and write restrictions`, async () => {
      nowMs += db.STORAGE_WARNING_INTERVAL_MS + db.STORAGE_WARNING_DISPLAY_GRACE_MS;
      const route = prefix + "/system/storage-warning";
      const before = db.exportProjectWorkspace("fixture");
      const metadata = db.getProjectStateMetadata("fixture", "Viewer");
      const status = await call(route);
      assert.equal(status.status, 200);
      assert.equal(status.body.principal, "viewer");
      assert.equal(status.body.low, true);
      assert.equal(status.body.eligible, true);
      assert.equal(status.headers.get("cache-control"), "no-store");
      const claim = await call(route + "/claim", { method: "POST", body: { principal: " VIEWER " } });
      assert.equal(claim.status, 200);
      assert.equal(claim.body.show, true);
      assert.equal(claim.body.code, "SERVER_DISK_LOW");
      assert.equal(claim.body.freeBytes, 1);
      assert.equal(db.isStorageWarningClaimToken(claim.body.claimToken), true);
      assert.equal(claim.body.validForMs, 30_000);
      assert.equal((await call(route)).body.eligible, false);
      assert.deepEqual((await call(route + "/claim", { method: "POST", body: { principal: "viewer" } })).body, { show: false });
      const otherMount = prefix === "/api" ? "/gant/api" : "/api";
      assert.equal((await call(otherMount + "/system/storage-warning")).body.eligible, false);
      assert.equal((await call(prefix + "/state?projectId=fixture", { method: "PATCH", body: {} })).status, 403);
      assert.deepEqual(db.exportProjectWorkspace("fixture"), before);
      assert.deepEqual(db.getProjectStateMetadata("fixture", "Viewer"), metadata);
    });

    it(`${prefix}: rejects anonymous, forged principals, malformed JSON and untrusted origins before quota writes`, async () => {
      const route = prefix + "/system/storage-warning";
      assert.equal((await call(route, { authenticated: false })).status, 401);
      assert.equal((await call(route + "/claim", { method: "POST", authenticated: false, body: { principal: "viewer" } })).status, 401);
      nowMs += db.STORAGE_WARNING_INTERVAL_MS + db.STORAGE_WARNING_DISPLAY_GRACE_MS;
      for (const principal of ["another-user", undefined, 42]) {
        assert.equal((await call(route + "/claim", { method: "POST", body: { principal } })).status, 409);
      }
      assert.equal((await call(route + "/claim", { method: "POST", body: { principal: "viewer" }, headers: { Origin: "http://evil.example" } })).status, 403);
      assert.equal((await call(route + "/claim", { method: "POST", body: "{" })).status, 400);
      assert.equal((await call(route + "/claim", { method: "POST", body: { principal: "viewer", extra: "x".repeat(9_000) } })).status, 413);
      assert.equal((await call(route)).body.eligible, true);
    });

    it(`${prefix}: permits viewer release once, isolates accounts and rejects invalid/foreign requests`, async () => {
      const route = prefix + "/system/storage-warning";
      const before = db.exportProjectWorkspace("fixture");
      const claim = (await call(route + "/claim", { method: "POST", body: { principal: "viewer" } })).body;
      assert.equal(claim.show, true);
      const body = { principal: "viewer", claimToken: claim.claimToken };
      assert.equal((await call(route + "/release", { method: "POST", body, authenticated: false })).status, 401);
      assert.equal((await call(route + "/release", { method: "POST", body, headers: { Origin: "http://evil.example" } })).status, 403);
      assert.equal((await call(route + "/release", { method: "POST", body: { ...body, principal: "another-account" } })).status, 409);
      for (const claimToken of [undefined, null, 42, "invalid", "x".repeat(200)]) {
        assert.equal((await call(route + "/release", { method: "POST", body: { ...body, claimToken } })).status, 400);
      }
      assert.equal((await call(route + "/release", { method: "POST", body: "{" })).status, 400);
      assert.equal((await call(route + "/release", { method: "POST", body: { ...body, extra: "x".repeat(9_000) } })).status, 413);
      assert.deepEqual((await call(route + "/release", { method: "POST", body: { ...body, claimToken: randomUUID() } })).body, { released: false });
      const otherPrincipal = "other-account-" + prefix;
      const otherToken = db.claimStorageWarning(otherPrincipal, nowMs);
      assert.deepEqual((await call(route + "/release", { method: "POST", body: { ...body, claimToken: otherToken } })).body, { released: false });
      assert.equal(db.isStorageWarningEligible(otherPrincipal, nowMs), false);
      assert.equal((await call(route)).body.eligible, false);
      assert.deepEqual((await call(route + "/release", { method: "POST", body: { ...body, principal: " VIEWER " } })).body, { released: true });
      assert.equal((await call(route)).body.eligible, true);
      assert.deepEqual((await call(route + "/release", { method: "POST", body })).body, { released: false });
      const next = (await call(route + "/claim", { method: "POST", body: { principal: "viewer" } })).body;
      assert.equal(next.show, true);
      assert.notEqual(next.claimToken, claim.claimToken);
      assert.deepEqual((await call(route + "/release", { method: "POST", body })).body, { released: false });
      assert.equal((await call(route)).body.eligible, false);
      releaseFails = true;
      try {
        const failed = await call(route + "/release", { method: "POST", body: { ...body, claimToken: next.claimToken } });
        assert.equal(failed.status, 503);
        assert.deepEqual(failed.body, { released: false, code: "STORAGE_WARNING_UNAVAILABLE" });
      } finally { releaseFails = false; }
      assert.equal((await call(route)).body.eligible, false);
      assert.deepEqual(db.exportProjectWorkspace("fixture"), before);
    });

    it(`${prefix}: returns safe 503 responses for unavailable measurements`, async () => {
      broken = true;
      try {
        const check = await call(prefix + "/system/storage-warning");
        assert.equal(check.status, 503);
        assert.deepEqual(check.body, { available: false, code: "STORAGE_WARNING_UNAVAILABLE" });
        const claim = await call(prefix + "/system/storage-warning/claim", { method: "POST", body: { principal: "viewer" } });
        assert.equal(claim.status, 503);
        assert.deepEqual(claim.body, { show: false, code: "STORAGE_WARNING_UNAVAILABLE" });
      } finally { broken = false; }
    });
  }
});
