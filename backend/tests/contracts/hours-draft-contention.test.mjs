import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const require = createRequire(import.meta.url);
const root = await mkdtemp(path.join(tmpdir(), "qa-hours-draft-"));
process.env.DB_PATH = path.join(root, "state.sqlite");
const Database = require("better-sqlite3");
const db = require("../../src/db");
const { createApp } = require("../../src/index");
db.initDb();
const project = "qa-draft";
db.createProject(project, { name: project, startDate: "2026-12-20" });
const server = createApp().listen(0, "127.0.0.1");
await once(server, "listening");
const base = `http://127.0.0.1:${server.address().port}`;
after(async () => {
  await new Promise(resolve => server.close(resolve));
  await rm(root, { recursive: true, force: true });
});

const sourceHash = "a".repeat(64);
const draft = { id: "time-tracker-" + sourceHash, fileName: "repeat.csv", sourceHash, version: 1, report: {}, decisions: [] };
const url = (item = draft, prefix = "/api") => `${base}${prefix}/state/hours-drafts/${item.id}?projectId=${project}`;
const put = (item, prefix) => fetch(url(item, prefix), {
  method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(item),
});

test("a concurrent SQLite reader delays draft saves without blocking the API or losing the latest edit", async () => {
  const revision = db.getProjectStateMetadata(project);
  const reader = new Database(process.env.DB_PATH, { readonly: true });
  reader.exec("BEGIN");
  reader.prepare("SELECT id FROM projects WHERE id=?").get(project);
  const received = once(server, "request");
  const first = put(draft);
  const edited = { ...draft, decisions: [{ include: true }] };
  let second;
  try {
    await received;
    await delay(150);
    const next = once(server, "request");
    second = put(edited, "/gant/api");
    await next;
    const health = await fetch(base + "/api/health");
    assert.equal(health.status, 200);
    // Hold the reader beyond the normal SQLite busy timeout.
    assert.equal(await Promise.race([first.then(r => r.status), delay(5100, "pending")]), "pending");
  } finally {
    reader.close();
  }
  assert.equal((await first).status, 200);
  assert.equal((await second).status, 200);
  assert.deepEqual(await (await fetch(url())).json(), edited);
  assert.deepEqual(db.getProjectStateMetadata(project), revision);
});

test("a queued clear cannot be overtaken by a delayed Time Doctor save", async () => {
  const doctor = { ...draft, report: undefined, id: "time-doctor-" + sourceHash };
  const writer = new Database(process.env.DB_PATH);
  writer.exec("BEGIN IMMEDIATE");
  const saving = put(doctor);
  let clearing;
  try {
    await once(server, "request");
    await delay(100);
    clearing = fetch(url(doctor, "/gant/api"), { method: "DELETE" });
    await once(server, "request");
    await delay(50);
  } finally {
    writer.close();
  }
  assert.equal((await saving).status, 200);
  assert.equal((await clearing).status, 200);
  assert.equal((await fetch(url(doctor))).status, 404);
});

test("exhausted contention is reported as SQLITE_BUSY and never commits after failure", async t => {
  assert.equal((await put(draft)).status, 200);
  const clock = performance.now.bind(performance);
  let elapsed = 0;
  t.mock.method(performance, "now", () => clock() + elapsed);
  const reader = new Database(process.env.DB_PATH, { readonly: true });
  reader.exec("BEGIN");
  reader.prepare("SELECT id FROM projects WHERE id=?").get(project);
  const old = await (await fetch(url())).json();
  try {
    const saving = put({ ...draft, fileName: "expired.csv" });
    await once(server, "request");
    await delay(100);
    elapsed = 60_000;
    const response = await saving;
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("X-Diagnostic-Code"), "SQLITE_BUSY");
    assert.equal((await response.json()).code, "SQLITE_BUSY");
  } finally {
    reader.close();
  }
  assert.deepEqual(await (await fetch(url())).json(), old);
  assert.equal((await put(draft)).status, 200);
});

test("a disconnected request does not save a stale draft once the lock clears", async () => {
  assert.equal((await put(draft)).status, 200);
  const reader = new Database(process.env.DB_PATH, { readonly: true });
  reader.exec("BEGIN");
  reader.prepare("SELECT id FROM projects WHERE id=?").get(project);
  try {
    const controller = new AbortController();
    const saving = fetch(url(), {
      method: "PUT", signal: controller.signal, headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...draft, fileName: "cancelled.csv" }),
    });
    const [req] = await once(server, "request");
    const closed = once(req.socket, "close");
    await delay(100);
    controller.abort();
    await assert.rejects(saving, { name: "AbortError" });
    await closed;
  } finally {
    reader.close();
  }
  await delay(300);
  assert.deepEqual(await (await fetch(url())).json(), draft);
});

test("invalid payloads and imports awaiting confirmation are not retried or overwritten", async () => {
  const pending = { ...draft, pending: { entryId: "pending", revision: 2, signature: "b".repeat(64) } };
  assert.equal((await put({ ...draft, decisions: null })).status, 400);
  assert.equal((await put(pending)).status, 200);
  assert.equal((await put(draft)).status, 400);
  assert.deepEqual(await (await fetch(url())).json(), pending);
});
