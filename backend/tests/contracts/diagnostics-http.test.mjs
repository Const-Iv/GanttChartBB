import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
const require = createRequire(import.meta.url);
const root = await fs.mkdtemp(path.join(os.tmpdir(), "gantt-diag-http-"));
process.env.DB_PATH = path.join(root, "fixture.sqlite");
const db = require("../../src/db"); db.initDb();
const { createApp } = require("../../src/index");
const { createDiagnosticStore, queryDiagnostics, hashId } = require("../../src/diagnostics/store");
const { createClientDiagnosticHandler, createDiagnosticMiddleware, captureError, markTransactionCommitted } = require("../../src/diagnostics/http");
const express = require("express");
after(async () => { await fs.rm(root, { recursive: true, force: true }); });

const withServer = async (app, body) => {
  const server = app.listen(0, "127.0.0.1"); await new Promise(resolve => server.once("listening", resolve));
  try { await body(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise(resolve => server.close(resolve)); }
};
const authService = {
  enabled: true, login: (_req, res) => res.sendStatus(401), logout: (_req, res) => res.sendStatus(204), session: (_req, res) => res.sendStatus(401),
  requireSession(req, res, next) {
    if (req.get("x-fixture-auth") !== "yes") return res.status(401).json({ error: "unauthorized" });
    req.auth = { username: "private-person@example.test", access: req.get("x-fixture-reader") ? { kind: "projects", projects: [{ projectId: "qa-own", mode: "view", sections: ["gantt"] }] } : { kind: "full" } };
    next();
  },
};

test("real routes preserve responses and connect failures, commits and retries on both aliases", async () => {
  const directory = path.join(root, "routes");
  const store = createDiagnosticStore({ directory, minFreeBytes: 0, release: "a".repeat(40) });
  const app = createApp({ authService, diagnosticStore: store });
  await withServer(app, async base => {
    for (const prefix of ["/api", "/gant/api"]) {
      const operationId = randomUUID();
      const headers = { "x-fixture-auth": "yes", "Content-Type": "application/json", "X-Diagnostic-Operation": operationId };
      const denied = await fetch(`${base}${prefix}/state`);
      assert.equal(denied.status, 401);
      assert.ok(denied.headers.get("X-Request-ID"));
      assert.match(denied.headers.get("Access-Control-Expose-Headers"), /X-Request-ID/);
      const malformed = await fetch(`${base}${prefix}/state`, { method: "PATCH", headers, body: "{SECRET" });
      assert.equal(malformed.status, 400);
      assert.equal(malformed.headers.get("X-Diagnostic-Code"), "INVALID_JSON");
      const missing = await fetch(`${base}${prefix}/projects/qa-missing`, { method: "DELETE", headers });
      assert.equal(missing.status, 400);
      assert.deepEqual(await missing.json(), { error: "Project not found." });
      const requestId = missing.headers.get("X-Request-ID");
      const id = `qa-diag-${prefix.replaceAll("/", "")} with space`;
      db.createProject(id, { name: "PRIVATE PROJECT NAME", startDate: "2026-11-18" });
      const read = await fetch(`${base}${prefix}/state?projectId=${encodeURIComponent(id)}`, { headers });
      assert.equal(read.status, 200);
      assert.equal(read.headers.get("X-Request-ID"), null);
      assert.equal(read.headers.get("Access-Control-Expose-Headers"), null);
      const payload = { write: { changeId: "diagnostic-write-1", baseProjectRevision: 0 }, project: { name: "PRIVATE PROJECT NAME", startDate: "2026-11-18" }, changes: {} };
      for (let attempt = 0; attempt < 2; attempt++) {
        const response = await fetch(`${base}${prefix}/state?projectId=${id}`, { method: "PATCH", headers, body: JSON.stringify(payload) });
        assert.equal(response.status, 200);
        if (attempt) assert.equal((await response.json()).replayed, true);
      }
      const conflict = await fetch(`${base}${prefix}/state?projectId=${id}`, { method: "PATCH", headers,
        body: JSON.stringify({ ...payload, write: { changeId: "conflicting-write", baseProjectRevision: 999, businessTouched: true } }) });
      assert.equal(conflict.status, 409);
      const deleted = await fetch(`${base}${prefix}/projects/${id}?_method=DELETE`, { method: "POST", headers });
      assert.equal(deleted.status, 200);
      await store.flush();
      const failure = await queryDiagnostics({ directory, request: requestId });
      assert.ok(failure.events.some(e => e.code === "PROJECT_NOT_FOUND" && e.event === "request.error"));
      assert.ok(failure.events.every(e => e.operationId === operationId));
      const projectEvents = (await queryDiagnostics({ directory, project: id })).events;
      assert.ok(projectEvents.some(e => e.outcome === "replayed"));
      assert.ok(projectEvents.some(e => e.method === "DELETE" && e.transportMethod === "POST" && e.outcome === "success" && e.confirmation === "transaction" && e.projectRevision === undefined));
      assert.ok(projectEvents.some(e => e.confirmation === "write_ack"));
      assert.ok(projectEvents.some(e => e.code === "PROJECT_REVISION_CONFLICT" && e.outcome === "rejected"));
      const invalid = await fetch(`${base}${prefix}/projects`, { method: "POST", headers, body: "{}" });
      assert.equal(invalid.headers.get("X-Diagnostic-Code"), "INVALID_INPUT");
      const forbidden = await fetch(`${base}${prefix}/projects/qa-own`, { method: "DELETE", headers: { ...headers, "x-fixture-reader": "yes" } });
      assert.equal(forbidden.status, 403);
      assert.equal(JSON.stringify(await queryDiagnostics({ directory, limit: 1000 })).includes("PRIVATE PROJECT NAME"), false);
      assert.equal(JSON.stringify(await queryDiagnostics({ directory, limit: 1000 })).includes("private-person"), false);
    }
  });
  await store.close();
});

test("lost response after a real commit remains unknown instead of claiming that the write did not happen", async () => {
  const directory = path.join(root, "lost-response"); const store = createDiagnosticStore({ directory, minFreeBytes: 0 });
  const app = express(); app.use(createDiagnosticMiddleware(store));
  app.post("/api/projects", (_req, res) => {
    db.createProject("qa-lost-ack", { name: "PRIVATE committed project", startDate: "2026-11-18" });
    markTransactionCommitted(); res.destroy();
  });
  await withServer(app, async base => assert.rejects(fetch(`${base}/api/projects`, { method: "POST" })));
  await store.close();
  assert.ok(db.listProjects().some(project => project.id === "qa-lost-ack"));
  const events = (await queryDiagnostics({ directory })).events;
  assert.ok(events.some(event => event.event === "request.aborted" && event.outcome === "unknown" && event.confirmation === "transaction"));
  assert.equal(events.some(event => event.event !== "runtime.stopped" && event.outcome === "success"), false);
  assert.equal(events.filter(event => event.event === "runtime.stopped").length, 1);
});

test("parser size and upstream failures retain safe stages without leaking errors", async () => {
  const directory = path.join(root, "boundary-errors"); const store = createDiagnosticStore({ directory, minFreeBytes: 0 });
  const app = express(); app.use(createDiagnosticMiddleware(store)); app.use(express.json({ limit: "1kb" }));
  app.post("/api/time-doctor", (_req, res) => {
    captureError(Object.assign(new Error("PRIVATE_UPSTREAM_BODY"), { name: "TimeDoctorApiError" }));
    res.status(502).json({ error: "upstream failed" });
  });
  app.use((error, _req, res, next) => { void next; captureError(error); res.status(error.status || 500).json({ code: "REQUEST_FAILED" }); });
  await withServer(app, async base => {
    assert.equal((await fetch(`${base}/api/time-doctor`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: "x".repeat(2048) }) })).status, 413);
    assert.equal((await fetch(`${base}/api/time-doctor`, { method: "POST" })).status, 502);
  });
  await store.close();
  const events = (await queryDiagnostics({ directory })).events;
  assert.ok(events.some(e => e.code === "REQUEST_TOO_LARGE" && e.phase === "parse"));
  assert.ok(events.some(e => e.code === "EXTERNAL_API_ERROR" && e.phase === "external"));
  assert.equal(JSON.stringify(events).includes("PRIVATE_UPSTREAM_BODY"), false);
});

test("client ingestion cannot claim another project, principal or server authority and has no history read route", async () => {
  const directory = path.join(root, "ingestion"); const store = createDiagnosticStore({ directory, minFreeBytes: 0 });
  await withServer(createApp({ authService, diagnosticStore: store }), async base => {
    const headers = { "x-fixture-auth": "yes", "x-fixture-reader": "yes", "Content-Type": "application/json" };
    const event = { event: "client.error", source: "server", level: "error", code: "CLIENT_ERROR", actorKey: "a".repeat(64), projectKey: "b".repeat(64), serverRelease: "c".repeat(40), confirmation: "transaction", message: "SECRET" };
    const sessionId = randomUUID();
    const send = (projectId, events = [event]) => fetch(`${base}/api/diagnostics/events`, { method: "POST", headers, body: JSON.stringify({ projectId, sessionId, clientRelease: "d".repeat(40), events }) });
    assert.equal((await send("qa-foreign")).status, 403);
    assert.equal((await send("qa-own", Array(33).fill(event))).status, 400);
    assert.equal((await send("qa-own")).status, 202);
    assert.equal((await fetch(`${base}/api/diagnostics/events`, { headers })).status, 403);
    for (let i = 0; i < 7; i++) assert.equal((await send("qa-own", Array(32).fill(event))).status, 202);
    assert.equal((await send("qa-own", Array(32).fill(event))).status, 429);
    const otherMount = await fetch(base + "/gant/api/diagnostics/events", {
      method: "POST", headers, body: JSON.stringify({ projectId: "qa-own", events: Array(32).fill(event) }),
    });
    assert.equal(otherMount.status, 429);
    await store.flush();
    const entries = (await queryDiagnostics({ directory, project: "qa-own" })).events;
    assert.ok(entries.length > 0);
    assert.ok(entries.every(e => e.sessionId === sessionId && e.clientRelease === "d".repeat(40)));
    assert.ok(entries.every(e => e.source === "client" && e.projectKey === hashId("project", "qa-own") && e.actorKey !== event.actorKey && e.confirmation === undefined));
    assert.equal(JSON.stringify(entries).includes("SECRET"), false);
    assert.equal((await queryDiagnostics({ directory, project: "qa-foreign" })).events.length, 0);
  });
  await store.close();
});

test("captured SQLite reason retains only allowed code and positions; sink failures cannot break success", async () => {
  const directory = path.join(root, "exceptions"); const store = createDiagnosticStore({ directory, minFreeBytes: 0 });
  const app = express(); app.use(createDiagnosticMiddleware(store));
  app.post("/api/state", (_req, res) => {
    const error = Object.assign(new Error("SECRET SQL parameter"), { code: "SQLITE_CONSTRAINT_FOREIGNKEY" });
    error.stack = "Error: SECRET\n    at write (/app/src/db.js:123:4)";
    captureError(error); res.status(500).json({ error: "unchanged" });
  });
  await withServer(app, async base => { assert.equal((await fetch(`${base}/api/state`, { method: "POST" })).status, 500); });
  await store.close(); const events = (await queryDiagnostics({ directory })).events;
  assert.ok(events.some(e => e.code === "SQLITE_CONSTRAINT_FOREIGNKEY" && e.positions?.[0] === "db.js:123:4"));
  assert.ok(events.some(e => e.outcome === "unknown"));
  assert.equal(JSON.stringify(events).includes("SECRET"), false);
  const failing = express(); failing.use(createDiagnosticMiddleware({ ...store, write() { throw new Error("private sink failure"); } }));
  failing.post("/api/projects", (_req, res) => res.json({ ok: true }));
  await withServer(failing, async base => assert.equal((await fetch(`${base}/api/projects`, { method: "POST" })).status, 200));
});

test("each normalized method produces one terminal observation or one counter on both API mounts", async () => {
  const { routes, background } = require("../../src/diagnostics/actions");
  const recorded = [];
  const app = express();
  app.use(createDiagnosticMiddleware({
    write: event => recorded.push(event),
    count: (action, failed) => recorded.push({ action, failed, event: "count" }),
    status: () => ({ state: "ready" }),
  }));
  // Isolate HTTP observation from business handlers. No real project is touched.
  app.use((_req, res) => res.json({ ok: true }));
  await withServer(app, async base => {
    for (const prefix of ["/api", "/gant/api"]) {
      for (const [signature, action] of Object.entries(routes)) {
        const [method, template] = signature.split(" ");
        recorded.length = 0;
        const response = await fetch(base + prefix + template.replace(":id", "PRIVATE_OBJECT"), { method });
        assert.equal(response.status, 200);
        await response.text();
        const terminal = recorded.filter(event => event.event !== "request.started");
        assert.equal(terminal.length, 1, signature);
        assert.equal(terminal[0].action, action, signature);
        assert.equal(terminal[0].event, background.has(action) ? "count" : "request.finished");
        assert.doesNotMatch(JSON.stringify(recorded), /PRIVATE_OBJECT/);
      }
    }
  });
});

test("ingestion absorbs busy periods but restores only four events per second, with no burst after idle", () => {
  let time = 0;
  const ingest = createClientDiagnosticHandler({ actorKey: () => "account", write() {} }, { now: () => time });
  const attempt = count => {
    const res = { status(code) { this.code = code; return this; }, json() {}, end() {}, send() {} };
    ingest({ auth: { username: "fixture", access: { kind: "full" } },
      body: { projectId: null, events: Array(count).fill({ event: "client.action" }) } }, res);
    return res.code;
  };
  for (let index = 0; index < 8; index++) assert.equal(attempt(30), 202);
  assert.equal(attempt(1), 429);
  time = 249;
  assert.equal(attempt(1), 429);
  time = 250;
  assert.equal(attempt(1), 202);
  for (let t = 1; t <= 120; t++) {
    time += 1000;
    assert.equal(attempt(4), 202);
    assert.equal(attempt(1), 429);
  }
  time += 600000;
  for (let index = 0; index < 8; index++) assert.equal(attempt(30), 202);
  assert.equal(attempt(1), 429);
});

test("a blocked availability check and stale rollback retain the same safe reason without creating an outage", async () => {
  const directory = path.join(root, "rollback-refusal");
  const store = createDiagnosticStore({ directory, minFreeBytes: 0 });
  const app = express();
  app.use(createDiagnosticMiddleware(store));
  const code = "PERIOD_REPLAN_ROLLBACK_STALE";
  app.get("/api/period-replans/:id/rollback-availability", (_req, res) => res.json({
    item: { canRollback: false, reasonCode: code, reason: "PRIVATE_STATE" },
  }));
  app.post("/api/period-replans/:id/rollback", (_req, res) => {
    captureError(Object.assign(new Error("PRIVATE_STATE"), { code }));
    res.status(409).json({ error: "PRIVATE_STATE", code });
  });
  await withServer(app, async base => {
    const url = base + "/api/period-replans/PRIVATE_ID/rollback";
    assert.equal((await fetch(url + "-availability")).status, 200);
    assert.equal((await fetch(url, { method: "POST" })).status, 409);
  });
  await store.close();
  const result = await queryDiagnostics({ directory, code, summary: true });
  const completed = result.events.filter(item => item.event === "request.finished");
  assert.deepEqual(completed.map(e => e.action).sort(), ["replanRollback", "rollbackCheck"]);
  assert.ok(completed.every(e => e.outcome === "rejected"));
  assert.equal(result.summary.evidence.length, 2);
  assert.ok(result.summary.evidence.every(e => e.reason.includes("Откат заблокирован")));
  assert.equal(result.summary.signals.length, 0);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_/);
});

test("scenario transfers confirm only the nested project acknowledgment, never a preview", async () => {
  const directory = path.join(root, "scenario-receipt");
  const store = createDiagnosticStore({ directory, minFreeBytes: 0 });
  const app = express();
  app.use(createDiagnosticMiddleware(store));
  app.use((_req, res) => res.status(201).json({ acknowledgment: { applied: true, projectRevision: 7, viewRevision: 2 } }));
  await withServer(app, async base => {
    for (const route of ["period-plans/scenario-transfer", "period-replans/preview-comparison"]) {
      const response = await fetch(base + "/gant/api/" + route, { method: "POST" });
      assert.equal(response.status, 201);
    }
  });
  await store.close();
  const { events } = await queryDiagnostics({ directory });
  const finished = events.filter(event => event.event === "request.finished");
  assert.equal(finished.find(e => e.action === "replanCompare").confirmation, "http_response");
  assert.ok(finished.some(e => e.action === "scenarioTransfer" && e.confirmation === "write_ack" && e.projectRevision === 7 && e.viewRevision === 2));
});
