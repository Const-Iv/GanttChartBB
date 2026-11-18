import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
const require = createRequire(import.meta.url);
const { createDiagnosticStore, queryDiagnostics, hashId } = require("../../src/diagnostics/store");
const { sanitizeEvent, summarizeChanges, decodeRouteId } = require("../../src/diagnostics/schema");

test("flushed events survive abrupt process exit and can be found by the read-only operator CLI", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "gantt-diagnostics-process-"));
  try {
    const child = spawnSync(process.execPath, ["-e", `
      const { createDiagnosticStore } = require(${JSON.stringify(require.resolve("../../src/diagnostics/store"))});
      const store = createDiagnosticStore({directory: process.argv[1], minFreeBytes: 0});
      store.write({event: 'request.started', outcome: 'started', operationId: '00000000-0000-4000-8000-000000000001'});
      store.write({event: 'request.error', code: 'SQLITE_FULL', level: 'error'});
      store.flush().then(() => process.exit(0));
    `, directory], { encoding: "utf8", timeout: 5000 });
    assert.equal(child.status, 0, child.stderr);
    const started = performance.now();
    const cli = spawnSync(process.execPath, [require.resolve("../../src/diagnostics/cli"), "--dir", directory, "--code", "SQLITE_FULL"], { encoding: "utf8", timeout: 5000 });
    assert.equal(cli.status, 0, cli.stderr);
    assert.equal(JSON.parse(cli.stdout).events.length, 1);
    assert.ok(performance.now() - started < 300000);
    const unfinished = await queryDiagnostics({ directory, operation: "00000000-0000-4000-8000-000000000001" });
    assert.deepEqual(unfinished.events.map(e => e.outcome), ["started"]);
    assert.equal(unfinished.completeness, "bounded_history_not_proof_of_absence");
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test("allowlist drops secret payloads, raw URLs, codes, paths and dynamic categories", () => {
  assert.equal(decodeRouteId("qa%20project%25"), "qa project%");
  assert.equal(decodeRouteId("%invalid"), undefined);
  const secret = "private-value-token-123";
  const event = sanitizeEvent({ event: "request.error", error: secret, message: secret, body: { secret },
    route: `/api/projects/${secret}?token=${secret}`, code: secret, positions: [`/Users/${secret}/db.js:1:2`, "db.js:10:2"],
    projectKey: secret, actorKey: secret, counts: { [secret]: 5, tasks: 3 }, clientRelease: secret });
  assert.equal(JSON.stringify(event).includes(secret), false);
  assert.deepEqual(event.positions, ["db.js:10:2"]);
  assert.equal(event.route, "api/projects/:id");
  assert.equal(event.code, "UNKNOWN_ERROR");
  assert.deepEqual(summarizeChanges({ tasks: { upsert: [{ name: secret }], delete: [secret] }, [secret]: [1] }), { tasks: 2 });
});

test("private bounded history survives store restart, supports filters and never stores business text", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "gantt-diagnostics-"));
  try {
    const store = createDiagnosticStore({ directory, minFreeBytes: 0 });
    store.write({ event: "request.finished", outcome: "success", projectKey: hashId("project", "qa-project"),
      changeKey: hashId("change", "change-1"), projectRevision: 3, error: "SECRET", body: "SECRET" });
    await store.close();
    const second = createDiagnosticStore({ directory, minFreeBytes: 0 });
    second.write({ event: "request.error", level: "error", code: "SQLITE_BUSY" });
    await second.close();
    const result = await queryDiagnostics({ directory, project: "qa-project", change: "change-1" });
    assert.equal(result.events.length, 1);
    assert.equal(result.events[0].projectRevision, 3);
    for (const invalid of ["", "x".repeat(201), 42]) {
      await assert.rejects(queryDiagnostics({ directory, project: invalid }), /Invalid identity filter/);
      await assert.rejects(queryDiagnostics({ directory, change: invalid }), /Invalid identity filter/);
    }
    assert.equal(JSON.stringify(await queryDiagnostics({ directory })).includes("SECRET"), false);
    assert.equal((await fs.stat(directory)).mode & 0o077, 0);
    for (const file of await fs.readdir(directory)) assert.equal((await fs.stat(path.join(directory, file))).mode & 0o077, 0);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test("retention respects independent error reserve, age and unrelated files", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "gantt-diagnostics-"));
  let timestamp = Date.now();
  try {
    const store = createDiagnosticStore({ directory, minFreeBytes: 0, now: () => timestamp,
      eventQuota: 20000, errorQuota: 12000, fileBytes: 1024, maxAgeMs: 100000 });
    await fs.writeFile(path.join(directory, "unrelated.txt"), "keep");
    store.write({ event: "request.error", level: "error", code: "SQLITE_FULL" });
    await store.flush();
    for (let i = 0; i < 200; i++) { timestamp += 1; store.write({ event: "request.finished", outcome: "success" }); }
    await store.flush();
    let result = await queryDiagnostics({ directory, limit: 1000 });
    assert.ok(result.bytes <= 32000);
    assert.ok(result.events.some(e => e.code === "SQLITE_FULL"));
    timestamp += 120000;
    await store.flush();
    result = await queryDiagnostics({ directory });
    assert.equal(result.events.filter(event => event.event !== "diagnostics.status").length, 0);
    assert.ok(result.events.every(event => Date.parse(event.time) >= timestamp - 100000));
    assert.ok(result.sink.retentionRemoved > 0);
    assert.equal(await fs.readFile(path.join(directory, "unrelated.txt"), "utf8"), "keep");
    assert.ok(store.status().retentionRemoved > 0);
    await store.close();
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test("sink failure, low disk, duplicate storm and queue overflow stay bounded and do not throw", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "gantt-diagnostics-"));
  try {
    const store = createDiagnosticStore({ directory, statfs: async () => ({ bavail: 0, bsize: 4096 }) });
    for (let i = 0; i < 1000; i++) store.write({ event: "request.finished" });
    assert.equal(store.status().queued, 512);
    assert.ok(store.status().dropped > 0);
    await store.flush();
    assert.equal(store.status().lastFailure, "LOW_DISK");
    await store.close();
    const unavailable = createDiagnosticStore({ directory: path.join(directory, "status.json") });
    await unavailable.flush();
    assert.equal(unavailable.status().state, "degraded");
    await unavailable.close();
    const dedup = createDiagnosticStore({ directory, minFreeBytes: 0 });
    for (let i = 0; i < 100; i++) dedup.write({ event: "client.error", source: "client", code: "CLIENT_ERROR" });
    assert.equal(dedup.status().queued, 2);
    await dedup.close();
    assert.ok((await queryDiagnostics({ directory })).events.some(e => e.repeatCount === 100));
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test("symlinks and non-owned files cannot be followed by query or retention", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "gantt-diagnostics-"));
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), "gantt-outside-"));
  try {
    const target = path.join(outside, "private.txt"); await fs.writeFile(target, "secret");
    const name = `events-${Date.now()}-00000000-0000-4000-8000-000000000000.ndjson`;
    await fs.symlink(target, path.join(directory, name));
    await assert.rejects(queryDiagnostics({ directory }));
    const store = createDiagnosticStore({ directory, minFreeBytes: 0 }); await store.close();
    assert.equal(store.status().state, "degraded");
    assert.equal(await fs.readFile(target, "utf8"), "secret");
  } finally { await fs.rm(directory, { recursive: true, force: true }); await fs.rm(outside, { recursive: true, force: true }); }
});

test("an existing unrelated status file is never truncated or claimed as diagnostic health", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "gantt-diagnostics-foreign-status-"));
  try {
    const file = path.join(directory, "status.json");
    const original = JSON.stringify({ state: "ready", private: "FOREIGN_PRIVATE_CONTENT" });
    await fs.writeFile(file, original, { mode: 0o600 });
    const store = createDiagnosticStore({ directory, minFreeBytes: 0 });
    await store.close();
    assert.equal(await fs.readFile(file, "utf8"), original);
    assert.equal(store.status().state, "degraded");
    const result = await queryDiagnostics({ directory });
    assert.equal(result.sink.state, "unavailable");
    assert.equal(JSON.stringify(result).includes("FOREIGN_PRIVATE_CONTENT"), false);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});
