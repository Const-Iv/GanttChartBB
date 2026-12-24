import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createClientDiagnostics, encodeDiagnosticBatch } from "./diagnostics";
import type { DiagnosticEvent } from "../../backend/src/diagnostics/schema";
import { ENTITY_KEYS, sanitizeEvent } from "../../backend/src/diagnostics/schema";

describe("bounded client diagnostics", () => {
  it("aggregates local draft saves without merging restore, error or another project", async () => {
    const events: DiagnosticEvent[] = [];
    const client = createClientDiagnostics({ uuid: randomUUID, send: async (_, batch) => { events.push(...batch); return 202; } });
    client.setIdentity("operator");
    const draft = { event: "client.action", action: "periodDraft", decision: "save", outcome: "success" };
    for (let i = 0; i < 4; i++) client.emit(draft, "project");
    client.emit({ ...draft, outcome: "error" }, "project");
    client.emit({ ...draft, phase: "restore", decision: undefined }, "project");
    client.emit(draft, "other");
    await client.flush();
    expect(events).toHaveLength(3);
    expect(events[0]).toMatchObject({ repeatCount: 4 });
    expect(events[1].outcome).toBe("error");
    expect(events[2].phase).toBe("restore");
    expect(client.status().queued).toBe(1);
  });

  it("sends common tab and release metadata once without changing the stored event", async () => {
    const batches: DiagnosticEvent[][] = [];
    const client = createClientDiagnostics({ uuid: randomUUID, release: "a".repeat(40), send: async (_project, events) => { batches.push(events); return 202; } });
    client.setIdentity("fixture");
    client.emit({ event: "workspace.edit" }, "project");
    client.emit({ event: "planning.started" }, "project");
    await client.flush();
    const envelope = encodeDiagnosticBatch("project", batches[0]);
    expect(envelope.events.every(event => event.sessionId === undefined && event.clientRelease === undefined)).toBe(true);
    expect(envelope.events.map(event => sanitizeEvent({ ...event, source: "client", sessionId: envelope.sessionId, clientRelease: envelope.clientRelease }))).toEqual(batches[0]);
    expect(Buffer.byteLength(JSON.stringify(envelope))).toBeLessThan(Buffer.byteLength(JSON.stringify({ projectId: "project", events: batches[0] })));
  });
  it("drains sustained edits under early timer ticks without losing events", async () => {
    let time = 0; let sent = 0; const deliveryTimes: number[] = [];
    const client = createClientDiagnostics({ uuid: randomUUID, now: () => time,
      send: async (_project, events) => { sent += events.length; deliveryTimes.push(time); return 202; } });
    client.setIdentity("fixture");
    for (let tick = 0; tick < 500; tick++) {
      time += 999;
      if (tick < 400 && tick % 4 === 0) for (let i = 0; i < 5; i++) client.emit({ event: "workspace.edit" }, "project");
      await client.flush();
    }
    expect(sent).toBe(500); expect(client.status().queued).toBe(0); expect(client.status().dropped).toBe(0);
    expect(Math.max(...deliveryTimes.slice(1).map((value, index) => value - deliveryTimes[index]))).toBeLessThan(17000);
  });
  it("keeps even maximal allowed metadata batches below the HTTP parser limit", async () => {
    const batches: DiagnosticEvent[][] = [];
    const client = createClientDiagnostics({ uuid: randomUUID, send: async (_project, events) => { batches.push(events); return 202; } });
    client.setIdentity("fixture");
    const uuid = randomUUID();
    const numbers = Object.fromEntries(["sequence", "status", "durationMs", "attempt", "baseProjectRevision", "baseViewRevision",
      "projectRevision", "viewRevision", "appliedCount", "skippedCount", "dropped", "queued", "repeatCount", "readCount"].map(key => [key, 1e12]));
    for (let i = 0; i < 24; i++) client.emit({ ...numbers, event: "client.error", requestId: uuid, operationId: uuid,
      projectKey: "a".repeat(64), changeKey: "b".repeat(64), actorKey: "c".repeat(64),
      serverRelease: "a".repeat(40), route: "/api/planning-optimization-runs/id/checkpoint", code: "SQLITE_CONSTRAINT_FOREIGNKEY",
      actionIds: Array(12).fill(uuid), positions: Array(6).fill("planningOptimizationRuns.js:123456:123456"),
      counts: Object.fromEntries(ENTITY_KEYS.map(key => [key, 10000000])),
    }, "qa-project");
    await client.flush();
    expect(batches[0].length).toBeLessThan(24);
    expect(Buffer.byteLength(JSON.stringify({ projectId: "qa-project", events: batches[0] }))).toBeLessThan(32768);
    expect(client.status().dropped).toBe(0);
  });
  it("preserves a committed import when readback fails and separates browser sessions", async () => {
    const events: DiagnosticEvent[] = [];
    const client = createClientDiagnostics({ uuid: randomUUID, send: async (_project, batch) => { events.push(...batch); return 202; } });
    const otherTab = createClientDiagnostics({ uuid: randomUUID, send: async () => 202 });
    client.setIdentity("same-user"); otherTab.setIdentity("same-user");
    expect(client.status().sessionId).not.toBe(otherTab.status().sessionId);
    const failure = new Error("PRIVATE readback failed");
    const operationId = client.action({ event: "import.started" }, "project");
    await expect(client.importReadback(async () => { throw failure; }, operationId, 7, "project")).rejects.toBe(failure);
    await client.flush();
    expect(events.find(event => event.event === "import.error")).toMatchObject({ outcome: "partial", phase: "readback", projectRevision: 7, operationId });
    expect(events.some(event => event.outcome === "success")).toBe(false);
    expect(JSON.stringify(events)).not.toContain("PRIVATE");
  });
  it("keeps import verification with the original write and reports a different observed revision", async () => {
    const events: DiagnosticEvent[] = [];
    const client = createClientDiagnostics({ uuid: randomUUID, send: async (_, batch) => { events.push(...batch); return 202; } });
    client.setIdentity("operator");
    const link = client.writeLink("project", "write");
    await client.importReadback(async () => ({ revision: { projectRevision: 9 } }), client.writeOperation("project", "write"), 7, "project");
    await client.flush();
    expect(events[0]).toMatchObject({ operationId: link.operationId, baseProjectRevision: 7, projectRevision: 9,
      code: "READBACK_REVISION_CHANGED", outcome: "partial" });
    expect(client.writeLink("project", "write").attempt).toBe(2);
  });
  it("links multiple actions to a stable write across retries, without carrying them to the next write", () => {
    const client = createClientDiagnostics({ uuid: randomUUID, send: async () => 202 });
    client.setIdentity("private-user");
    const first = client.action({ event: "history.finished", direction: "undo" }, "project");
    const second = client.action({ event: "workspace.edit" }, "project");
    const write = client.writeLink("project", "change");
    const retry = client.writeLink("project", "change");
    expect(write.actionIds).toEqual([first, second]);
    expect(retry.operationId).toBe(write.operationId);
    expect(retry.attempt).toBe(2);
    expect(client.writeLink("project", "next").actionIds).toEqual([]);
  });

  it("bounds offline history, reports gaps and clears all previous-account events", async () => {
    let online = false; let time = 0;
    const sent: DiagnosticEvent[][] = [];
    const client = createClientDiagnostics({ uuid: randomUUID, now: () => time, online: () => online,
      send: async (_project, events) => { sent.push(events); return 202; } });
    client.setIdentity("account-one");
    for (let i = 0; i < 120; i++) client.emit({ event: "workspace.edit" }, "project-one");
    await client.flush(); expect(sent).toHaveLength(0); expect(client.status().queued).toBe(100);
    online = true; await client.flush(); expect(sent[0].some(e => e.dropped === 20)).toBe(true);
    const session = client.status().sessionId;
    client.setIdentity("account-two"); expect(client.status().queued).toBe(0); expect(client.status().sessionId).not.toBe(session);
    time += 6000; await client.flush(); expect(sent).toHaveLength(1);
  });

  it("preserves a project mounted before auth, drains errors early, and isolates the next login", async () => {
    let time = 0;
    const projects: Array<string | null> = [];
    const client = createClientDiagnostics({ uuid: randomUUID, now: () => time, send: async project => {
      projects.push(project); return 202;
    } });
    client.setProject("first");
    client.setIdentity("account");
    client.emit({ event: "client.action", action: "fileSelected" });
    await client.flush();
    client.emit({ event: "autosave.error", level: "error" });
    time += 2000;
    await client.flush();
    client.setIdentity("second-account");
    client.emit({ event: "client.action", action: "sessionReady" });
    await client.flush();
    expect(projects).toEqual(["first", "first", null]);
  });

  it("never retries an ambiguously delivered batch and reports delivery uncertainty", async () => {
    let calls = 0; let time = 0;
    const events: DiagnosticEvent[][] = [];
    const client = createClientDiagnostics({ uuid: randomUUID, now: () => time, send: async (_project, batch) => {
      calls++; events.push(batch); if (calls === 1) throw new Error("SECRET"); return 202;
    } });
    client.setIdentity("private-user"); client.emit({ event: "autosave.finished", projectRevision: 7 }, "project");
    await client.flush(); await client.flush(); expect(calls).toBe(1);
    time += 30001; await client.flush(); expect(calls).toBe(2);
    expect(events[1].some(e => e.event === "autosave.finished")).toBe(false);
    expect(events[1].some(e => e.code === "DELIVERY_UNKNOWN")).toBe(true);
    expect(JSON.stringify(events)).not.toContain("SECRET");
    expect(JSON.stringify(events)).not.toContain("private-user");
  });

  it("stays within the average traffic target and bounded action links", async () => {
    let time = 0; const batches: DiagnosticEvent[][] = [];
    const client = createClientDiagnostics({ uuid: randomUUID, now: () => time, send: async (_project, events) => { batches.push(events); return 202; } });
    client.setIdentity("operator");
    for (let i = 0; i < 100; i++) {
      client.action({ event: "workspace.edit", counts: { tasks: 1 } }, "project");
      const link = client.writeLink("project", `change-${i}`);
      client.emit({ event: "autosave.started", ...link }, "project");
      client.emit({ event: "client.request", ...link, status: 200 }, "project");
      client.emit({ event: "autosave.finished", ...link, projectRevision: i }, "project");
      time += 5000; await client.flush();
    }
    expect(Buffer.byteLength(JSON.stringify(batches)) / 100).toBeLessThanOrEqual(2048);
    expect(client.status().dropped).toBe(0);
    for (let i = 0; i < 15; i++) client.action({ event: "workspace.edit" }, "project");
    expect(client.writeLink("project", "batch").actionIds).toHaveLength(12);
  });
});

describe("production action history", () => {
  it("links the actual batch across retries without taking a different pending edit or preview", async () => {
    const events: DiagnosticEvent[] = [];
    const client = createClientDiagnostics({ uuid: randomUUID, send: async (_, batch) => { events.push(...batch); return 202; } });
    client.setIdentity("operator");
    client.action({ event: "planning.started" }, "p");
    client.action({ event: "import.started", phase: "preflight" }, "p");
    const edit = client.action({ event: "workspace.edit", action: "rename" }, "p", ["PRIVATE-1"], "batch-A");
    const other = client.action({ event: "workspace.edit", action: "status" }, "p", ["PRIVATE-2"], "batch-B");
    expect(client.writeLink("p", "batch-B").actionIds).toEqual([other]);
    expect(client.writeLink("p", "batch-A").actionIds).toEqual([edit]);
    expect(client.writeLink("p", "batch-B").actionIds).toEqual([other]);
    expect(client.takeEdits()).toEqual([edit, other]);
    await client.flush();
    expect(events.find(e => e.action === "rename")?.objects?.[0]).toMatch(/^[a-f0-9]{32}$/);
    expect(JSON.stringify(events)).not.toContain("PRIVATE");
  });

  it("does not deliver keys across an identity change while hashing a batch", async () => {
    const events: DiagnosticEvent[] = [];
    const client = createClientDiagnostics({ uuid: randomUUID, send: async (_, batch) => { events.push(...batch); return 202; } });
    client.setIdentity("before");
    client.action({ event: "workspace.edit" }, "p", ["PRIVATE"], "batch");
    const pending = client.flush();
    client.setIdentity("after");
    await pending;
    expect(events).toHaveLength(0);
    expect(client.takeEdits()).toEqual([]);
  });
});

it("drains 100 rapid edits with confirmations inside the existing per-minute ingest budget", async () => {
  let time = 0;
  const sent: DiagnosticEvent[] = [];
  const client = createClientDiagnostics({ uuid: randomUUID, now: () => time,
    send: async (_project, events) => { sent.push(...events); return 202; } });
  client.setIdentity("operator");
  client.setProject("p");
  for (let i = 0; i < 100; i++) {
    client.action({ event: "workspace.edit", action: "rename" }, "p", undefined, String(i));
    const link = client.writeLink("p", String(i));
    client.emit({ event: "autosave.started", ...link, baseProjectRevision: i, outcome: "started" });
    client.emit({ event: "planning.finished", action: "background", outcome: "success" });
    time += 400;
    client.emit({ event: "autosave.finished", operationId: link.operationId, attempt: 1, projectRevision: i + 1, outcome: "success" });
    if (i % 3 === 0) await client.flush();
  }
  time += 16000;
  await client.flush();
  expect(sent.length).toBeLessThanOrEqual(240);
  expect(sent.filter(e => e.event === "workspace.edit")).toHaveLength(100);
  const saves = sent.filter(e => e.event === "autosave.finished");
  expect(saves).toHaveLength(100);
  expect(saves.every(e => e.startedAt && e.actionIds?.length === 1 && e.baseProjectRevision === e.projectRevision! - 1)).toBe(true);
  expect(sent.some(e => e.event === "client.gap")).toBe(false);
  expect(sent.filter(e => e.event === "planning.finished").reduce((sum, e) => sum + (e.repeatCount ?? 1), 0)).toBe(100);
});

it("prioritizes the final page exit without replaying earlier batches or waiting for hashes", async () => {
  const sent: DiagnosticEvent[][] = [];
  const client = createClientDiagnostics({ uuid: randomUUID, send: async (_, events, keepalive) => {
    expect(Boolean(keepalive)).toBe(sent.length === 1);
    sent.push(events);
    return 202;
  } });
  client.setIdentity("account");
  client.emit({ event: "workspace.edit" }, "a");
  await client.flush();
  client.emit({ event: "workspace.edit", entity: "tasks", counts: { tasks: 1 } }, "b", ["PRIVATE"]);
  client.emit({ event: "client.action", action: "pageExit" }, "b");
  await client.flush(true);
  expect(sent[1].map(event => event.action)).toEqual([undefined, "pageExit"]);
  expect(sent[1][0].omitted).toBe(1);
  expect(JSON.stringify(sent)).not.toContain("PRIVATE");
  expect(client.status().queued).toBe(0);
});

it("keeps the start and end of a local command together while leaving failures independent", async () => {
  const sent: DiagnosticEvent[] = [];
  const client = createClientDiagnostics({ uuid: randomUUID, send: async (_, events) => { sent.push(...events); return 202; } });
  client.setIdentity("account");
  for (const outcome of ["success", "error"]) {
    const operationId = randomUUID();
    client.emit({ event: "client.action", action: "moveReview", outcome: "started", operationId });
    client.emit({ event: "client.action", action: "moveReview", outcome, operationId });
  }
  await client.flush();
  expect(sent.map(e => e.outcome)).toEqual(["success", "started", "error"]);
  expect(sent[0].startedAt).toBeTruthy();
});
