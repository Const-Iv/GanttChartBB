"use strict";

const fs = require("node:fs/promises");
const constants = require("node:fs").constants;
const path = require("node:path");
const crypto = require("node:crypto");
const readline = require("node:readline");
const { background } = require("./actions");
const { createReport } = require("./report");
const { sanitizeEvent, safeRelease } = require("./schema");

const DAY = 86400000;
const FILE_PATTERN = /^(events|errors)-\d{13}-[a-f0-9-]{36}\.ndjson$/;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_EVENT_BYTES = 4096;
const MAX_QUEUE = 512;
const HEADER = "ganttbb-diagnostics-file/v1";
const STATUS_SCHEMA = "ganttbb-diagnostics-status/v1";
const hashId = (kind, value) => typeof value === "string" && value.length > 0 && value.length <= 200
  ? crypto.createHash("sha256").update(`${kind}\0${value}`).digest("hex") : undefined;

const privateDirectory = async (directory, create = false) => {
  if (create) await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const stat = await fs.lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0) throw new Error("Unsafe diagnostic directory");
};

const openOwnedFile = async (file) => {
  const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1 || (stat.mode & 0o077) !== 0 || stat.size > MAX_FILE_BYTES + MAX_EVENT_BYTES) throw new Error("Unsafe diagnostic file");
    const buffer = Buffer.alloc(128);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const header = JSON.parse(buffer.subarray(0, bytesRead).toString().split("\n")[0]);
    if (header.schema !== HEADER) throw new Error("Unknown diagnostic file");
    return { handle, stat };
  } catch (error) { await handle.close(); throw error; }
};

const inventory = async (directory) => {
  await privateDirectory(directory);
  const entries = await fs.readdir(directory);
  if (entries.length > 4096) throw new Error("Diagnostic inventory limit exceeded");
  const result = [];
  for (const name of entries.filter(name => FILE_PATTERN.test(name))) {
    const { handle, stat } = await openOwnedFile(path.join(directory, name));
    await handle.close();
    result.push({ name, size: stat.size, channel: name.startsWith("errors-") ? "errors" : "events", timestamp: Number(name.split("-")[1]), ino: stat.ino });
  }
  return result.sort((a, b) => a.timestamp - b.timestamp || a.name.localeCompare(b.name));
};

const createDiagnosticStore = ({ directory, release = "unknown", now = Date.now,
  minFreeBytes = 10_000_000_000, statfs = fs.statfs, maxAgeMs = 30 * DAY,
  eventQuota = 192 * 1024 * 1024, errorQuota = 64 * 1024 * 1024, fileBytes = MAX_FILE_BYTES } = {}) => {
  const queue = [];
  const active = {};
  const bootId = crypto.randomUUID();
  const actorSalt = crypto.randomBytes(32);
  let running = null;
  let closed = false;
  let closing = false;
  let initialized = false;
  let lastMaintenance = 0;
  let lastStatus = 0;
  let sequence = 0;
  const counters = new Map();
  let lastCount = now();
  const count = (action, failed) => {
    if (!directory || closed || !background.has(action)) return;
    const key = failed ? "failed:" + action : action;
    counters.set(key, (counters.get(key) ?? 0) + 1);
  };
  let reportedDrops = 0;
  let reportedRetention = 0;
  let recoveryPending = false;
  const health = { state: directory ? "starting" : "disabled", dropped: 0, written: 0, lastFailure: null,
    lastSuccessAt: null, retentionRemoved: 0, retentionThrough: null, bootId, serverRelease: safeRelease(release) };
  const status = () => ({ ...health, queued: queue.length });
  const drop = (code, count = 1) => { recoveryPending = true; health.dropped += count; health.state = "degraded"; health.lastFailure = code; };

  const maintain = async () => {
    const files = await inventory(directory);
    for (const channel of ["events", "errors"]) {
      const selected = files.filter(file => file.channel === channel);
      let total = selected.reduce((sum, file) => sum + file.size, 0);
      const quota = channel === "events" ? eventQuota : errorQuota;
      // Reserve one segment before appending so the total never exceeds its budget.
      for (const file of selected) {
        if (file.timestamp >= now() - maxAgeMs && total <= quota - fileBytes - MAX_EVENT_BYTES) continue;
        if (active[channel]?.name === file.name) active[channel] = null;
        const target = path.join(directory, file.name);
        const current = await fs.lstat(target);
        if (current.ino !== file.ino || current.isSymbolicLink() || current.nlink !== 1) throw new Error("Diagnostic file changed during retention");
        await fs.unlink(target);
        total -= file.size;
        health.retentionRemoved += 1;
        health.retentionThrough = new Date(file.timestamp).toISOString();
      }
    }
    lastMaintenance = now();
  };

  const saveStatus = async () => {
    const target = path.join(directory, "status.json");
    // One bounded private status file, including across restarts.
    let handle; let created = false;
    try {
      handle = await fs.open(target, constants.O_RDWR | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      created = true;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      handle = await fs.open(target, constants.O_RDWR | constants.O_NOFOLLOW);
    }
    try {
      const stat = await handle.stat();
      if (stat.nlink !== 1 || !stat.isFile() || (stat.mode & 0o077) !== 0 || stat.size > 4096) throw new Error("Unsafe status file");
      if (!created && JSON.parse(await handle.readFile("utf8")).schema !== STATUS_SCHEMA) throw new Error("Unknown status file");
      const content = Buffer.from(JSON.stringify({ schema: STATUS_SCHEMA, ...status(), observedAt: new Date(now()).toISOString() }) + "\n");
      await handle.truncate(0);
      await handle.write(content, 0, content.length, 0);
    } finally { await handle.close(); }
    lastStatus = now();
  };

  const pump = async () => {
    if (!directory || closed) return;
    try {
      if (!initialized) { await privateDirectory(directory, true); initialized = true; }
      if (now() - lastMaintenance >= 60000 || lastMaintenance === 0) await maintain();
      const disk = await statfs(directory);
      if (Number(disk.bavail) * Number(disk.bsize) < minFreeBytes) {
        drop("LOW_DISK", queue.length); queue.length = 0; await saveStatus(); return;
      }
      // A bounded batch lets API work continue while fs operations await completion.
      if (now() - lastCount >= 60000 || closing) {
        for (const [key, readCount] of counters) {
          const failed = key.startsWith("failed:");
          write({ event: "diagnostics.count", action: key.split(":").at(-1), readCount,
            level: failed ? "warn" : "info", outcome: failed ? "rejected" : "success" });
        }
        lastCount = now();
        counters.clear();
      }
      const batch = queue.splice(0, MAX_QUEUE);
      if (health.dropped !== reportedDrops || health.retentionRemoved !== reportedRetention || health.state === "degraded") {
        batch.unshift(sanitizeEvent({ event: "diagnostics.status", level: "warn", outcome: "unknown",
          code: health.state === "degraded" || health.dropped !== reportedDrops ? health.lastFailure ?? "BUFFER_OVERFLOW" : "RETENTION", dropped: health.dropped,
          time: new Date(now()).toISOString(), receivedAt: new Date(now()).toISOString(),
          serverRelease: safeRelease(release), operationId: crypto.randomUUID(), sequence: ++sequence }));
        reportedDrops = health.dropped; reportedRetention = health.retentionRemoved;
      }
      // Order recovery after the fault even when the clock advances between the two observations.
      if (recoveryPending && batch.length < MAX_QUEUE) {
        recoveryPending = false;
        const time = new Date(now()).toISOString();
        batch.push(sanitizeEvent({ event: "diagnostics.status", level: "warn", code: "SINK_RECOVERED",
          outcome: "success", time, receivedAt: time, serverRelease: safeRelease(release),
          operationId: crypto.randomUUID(), sequence: ++sequence }));
      }
      for (let index = 0; index < batch.length; index += 1) {
        const entry = batch[index];
        const channel = entry.level === "info" ? "events" : "errors";
        const line = JSON.stringify(entry) + "\n";
        try {
          if (!active[channel] || active[channel].size + Buffer.byteLength(line) > fileBytes) {
            await maintain();
            const name = `${channel}-${String(now()).padStart(13, "0")}-${crypto.randomUUID()}.ndjson`;
            const header = JSON.stringify({ schema: HEADER }) + "\n";
            await fs.writeFile(path.join(directory, name), header, { flag: "wx", mode: 0o600 });
            active[channel] = { name, size: Buffer.byteLength(header) };
          }
          const handle = await fs.open(path.join(directory, active[channel].name), constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW);
          try {
            const stat = await handle.stat();
            if (stat.nlink !== 1 || !stat.isFile()) throw new Error("Unsafe diagnostic append");
            await handle.writeFile(line);
          } finally { await handle.close(); }
          active[channel].size += Buffer.byteLength(line);
          health.written += 1;
          health.lastSuccessAt = new Date(now()).toISOString();
          health.state = "ready";
        } catch (error) {
          drop("SINK_UNAVAILABLE", batch.length - index);
          throw error;
        }
      }
      if (now() - lastStatus >= 5000 || batch.length) await saveStatus();
    } catch {
      drop("SINK_UNAVAILABLE", queue.length); queue.length = 0;
      // No recursive logger, raw exception, synchronous retry or business-operation failure.
    }
  };
  const flush = () => {
    if (!running) running = pump().finally(() => { running = null; });
    return running;
  };
  const timer = directory ? setInterval(() => { void flush(); }, 1000) : null;
  timer?.unref();
  const write = (input) => {
    if (!directory || closed) return;
    try {
      const entry = sanitizeEvent({ ...input, time: input.time ?? new Date(now()).toISOString(), receivedAt: new Date(now()).toISOString(),
        sequence: input.source === "client" ? input.sequence : ++sequence, serverRelease: safeRelease(release) });
      if (!entry || Buffer.byteLength(JSON.stringify(entry)) > MAX_EVENT_BYTES) { drop("BUFFER_OVERFLOW"); return; }
      if (entry.event === "client.error") {
        const duplicate = queue.find(item => item.event === entry.event && item.sessionId === entry.sessionId
          && item.operationId === entry.operationId && item.actorKey === entry.actorKey && item.projectKey === entry.projectKey && item.code === entry.code
          && now() - Date.parse(item.receivedAt) < 5000);
        if (duplicate) { duplicate.repeatCount = (duplicate.repeatCount ?? 1) + 1; duplicate.lastTime = entry.time; return; }
      }
      if (queue.length >= MAX_QUEUE) {
        const info = entry.level !== "info" ? queue.findIndex(item => item.level === "info") : -1;
        if (info < 0) { drop("QUEUE_FULL"); return; }
        queue.splice(info, 1); drop("QUEUE_FULL");
      }
      queue.push(entry);
    } catch { drop("SINK_UNAVAILABLE"); }
  };
  write({ event: "runtime.started", outcome: "started", operationId: bootId });
  return { write, flush, status, hashId, count,
    actorKey: value => typeof value === "string" ? crypto.createHmac("sha256", actorSalt).update(value).digest("hex") : undefined,
    async close() {
      if (closing || closed) return;
      closing = true;
      if (timer) clearInterval(timer);
      await flush();
      write({ event: "runtime.stopped", outcome: "success", operationId: bootId });
      await flush();
      closed = true;
    },
  };
};

async function* scan(directory, files, onInvalid) {
  for (const file of files) {
    const { handle } = await openOwnedFile(path.join(directory, file.name));
    try {
      const lines = readline.createInterface({ input: handle.createReadStream({ start: 0, autoClose: false }), crlfDelay: Infinity });
      for await (const line of lines) {
        if (line.length > MAX_EVENT_BYTES) { onInvalid(); continue; }
        let raw;
        try { raw = JSON.parse(line); } catch { onInvalid(); continue; }
        if (raw.schema === HEADER) continue;
        const entry = sanitizeEvent(raw);
        if (!entry?.receivedAt) { onInvalid(); continue; }
        yield { entry, channel: file.channel };
      }
    } finally { await handle.close(); }
  }
}

// Read-only: never opens the business DB, writes a receipt, rotates or initializes storage.
const queryDiagnostics = async ({ directory, from, to, project, request, operation, change, code, actor, session, action, release, object, summary = false, limit = 200 } = {}) => {
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error("Limit must be between 1 and 1000");
  for (const value of [project, change]) if (value !== undefined && !hashId("filter", value)) throw new Error("Invalid identity filter");
  for (const value of [from, to]) if (value !== undefined && !Number.isFinite(Date.parse(value))) throw new Error("Invalid time filter");
  const files = await inventory(directory);
  if (files.reduce((sum, file) => sum + file.size, 0) > 256 * 1024 * 1024) throw new Error("Diagnostic scan budget exceeded");
  const projectKey = hashId("project", project);
  const changeKey = hashId("change", change);
  const objectKey = object && (/^[a-f0-9]{32}$/.test(object) ? object : hashId("object", object)?.slice(0, 32));
  if (object !== undefined && !objectKey) throw new Error("Invalid object filter");
  const report = summary ? createReport() : null;
  const windows = { events: { earliest: null, latest: null }, errors: { earliest: null, latest: null } };
  const result = [];
  let earliest = null; let latest = null; let invalidLines = 0; let matched = 0;
  // Writes may precede the browser batch in the journal. Resolve direct links in both directions first.
  const related = new Set([operation]);
  let linksLimited = false;
  if (operation) {
    for await (const { entry } of scan(directory, files, () => {})) {
      if (project && entry.projectKey !== projectKey || !entry.actionIds?.length) continue;
      if (related.size >= 512) { linksLimited = true; break; }
      if (entry.operationId === operation) for (const id of entry.actionIds) related.add(id);
      if (entry.operationId && entry.actionIds.includes(operation)) related.add(entry.operationId);
    }
  }
  for await (const { entry, channel } of scan(directory, files, () => { invalidLines++; })) {
    earliest = earliest === null || entry.receivedAt < earliest ? entry.receivedAt : earliest;
    latest = latest === null || entry.receivedAt > latest ? entry.receivedAt : latest;
    const window = windows[channel];
    if (!window.earliest || entry.receivedAt < window.earliest) window.earliest = entry.receivedAt;
    if (!window.latest || entry.receivedAt > window.latest) window.latest = entry.receivedAt;
    if (from && Date.parse(entry.receivedAt) < Date.parse(from) || to && Date.parse(entry.receivedAt) > Date.parse(to)
      || project && entry.projectKey !== projectKey || change && entry.changeKey !== changeKey
      || actor && entry.actorKey !== actor || session && entry.sessionId !== session
      || action && entry.action !== action || object && !entry.objects?.includes(objectKey)
      || release && entry.serverRelease !== release && entry.clientRelease !== release
      || request && entry.requestId !== request || code && entry.code !== code
      || operation && !related.has(entry.operationId) && !entry.actionIds?.includes(operation)) continue;
    report?.observe(entry);
    matched += 1;
    if (result.length < limit) result.push(entry);
  }
  let sink = { state: "unavailable" };
  try {
    const handle = await fs.open(path.join(directory, "status.json"), constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const stat = await handle.stat();
      if (stat.isFile() && stat.nlink === 1 && stat.size <= 4096 && (stat.mode & 0o077) === 0) {
        const raw = JSON.parse(await handle.readFile("utf8"));
        if (raw.schema !== STATUS_SCHEMA) throw new Error("Unknown status file");
        sink = { state: ["ready", "starting", "degraded", "disabled"].includes(raw.state) ? raw.state : "unavailable" };
        for (const field of ["dropped", "queued", "written", "retentionRemoved"]) if (Number.isSafeInteger(raw[field]) && raw[field] >= 0) sink[field] = raw[field];
        const sanitized = sanitizeEvent({ event: "diagnostics.status", time: raw.observedAt, code: raw.lastFailure });
        sink.observedAt = sanitized.time; sink.lastFailure = raw.lastFailure ? sanitized.code : null;
        sink.stale = !sanitized.time || Date.now() - Date.parse(sanitized.time) > 15000;
      }
    } finally { await handle.close(); }
  } catch { /* A partial/stale status file must not turn history absence into a healthy claim. */ }
  return { events: result.sort((a, b) => a.receivedAt.localeCompare(b.receivedAt) || (a.sequence ?? 0) - (b.sequence ?? 0)), sink,
    window: { earliest, latest }, windows, summary: report?.finish(sink, invalidLines), matched, truncated: matched > limit || linksLimited, invalidLines,
    completeness: "bounded_history_not_proof_of_absence", clientEvents: "untrusted_observations",
    files: files.length, bytes: files.reduce((sum, file) => sum + file.size, 0) };
};

module.exports = { createDiagnosticStore, queryDiagnostics, hashId, inventory };
