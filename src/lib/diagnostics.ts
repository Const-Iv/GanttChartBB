import { sanitizeEvent, safeUuid, decodeRouteId, safeRelease, safeRoute, safeCode, type DiagnosticEvent } from "../../backend/src/diagnostics/schema";

import { objectKeys } from "./diagnosticChanges";

type Input = Partial<DiagnosticEvent> & { event: string };
type Queued = { projectId: string | null; event: DiagnosticEvent; bytes: number; keys?: Promise<string[]> };
const MAX_EVENTS = 100;
const MAX_BYTES = 256 * 1024;
const MAX_BATCH = 24;
const SEND_INTERVAL_MS = 15000;

export const encodeDiagnosticBatch = (projectId: string | null, events: DiagnosticEvent[]) => ({
  projectId,
  sessionId: events[0]?.sessionId,
  clientRelease: events[0]?.clientRelease,
  events: events.map(event => {
    const compact: Partial<DiagnosticEvent> = { ...event };
    delete compact.sessionId; delete compact.clientRelease;
    delete compact.schema; delete compact.source;
    if (compact.level === "info") delete compact.level;
    if (compact.outcome === "unknown") delete compact.outcome;
    return compact;
  }),
});

export const createClientDiagnostics = ({ send, uuid, now = Date.now, release = "unknown", online = () => true }: {
  send: (projectId: string | null, events: DiagnosticEvent[], keepalive?: boolean) => Promise<number>;
  uuid: () => string; now?: () => number; release?: string; online?: () => boolean;
}) => {
  const queue: Queued[] = [];
  const actions = new Map<string, string[]>();
  const writes = new Map<string, { operationId: string; actionIds: string[]; attempt: number }>();
  let identity: string | null = null;
  let sessionId = uuid();
  let sequence = 0;
  let dropped = 0;
  let inFlight = false;
  let nextSendAt = 0;
  let burstAllowedAt = 0;
  let currentProject: string | null = null;
  let generation = 0;
  let queuedBytes = 0;
  const edits: string[] = [];
  const emit = (input: Input, projectId: string | null = currentProject, ids?: string[]) => {
    if (!identity) return;
    const operationId = (input.event === "client.error" || input.event === "planning.error") && !input.operationId ? uuid() : input.operationId;
    const event = sanitizeEvent({ ...input, operationId, source: "client", time: new Date(now()).toISOString(),
      sequence: ++sequence, sessionId, clientRelease: safeRelease(release) });
    if (!event) return;
    // Preserve both times and the original metadata for completed unsent pairs. Never merge errors or retries.
    const opening = event.event === "autosave.finished" ? "autosave.started"
      : event.event === "planning.finished" ? "planning.started"
      : event.event === "client.action" ? "client.action" : undefined;
    if (opening && event.operationId && (event.outcome === "success" || event.outcome === "cancelled")) {
      const index = queue.findIndex(item => item.projectId === projectId && item.event.event === opening
        && item.event.outcome === "started" && (!event.action || event.action === item.event.action)
        && item.event.operationId === event.operationId && item.event.attempt === event.attempt);
      if (index >= 0) {
        const [start] = queue.splice(index, 1);
        queuedBytes -= start.bytes;
        Object.assign(event, { ...start.event, ...event, startedAt: start.event.time });
      }
    }
    const background = event.event === "planning.finished" && event.action === "background";
    const localDraft = event.event === "client.action" && event.action === "periodDraft" && event.decision === "save";
    if ((background || localDraft) && event.outcome === "success") {
      const previous = queue.find(item => item.projectId === projectId && item.event.action === event.action
        && item.event.decision === event.decision && item.event.event === event.event && item.event.outcome === "success");
      if (previous) {
        previous.event.repeatCount = (previous.event.repeatCount ?? 1) + 1;
        previous.event.lastTime = event.time;
        return;
      }
    }
    const keys = ids?.length ? objectKeys(ids).catch(() => []) : undefined;
    const bytes = JSON.stringify(event).length + (keys ? 232 : 0);
    while (queue.length >= MAX_EVENTS || queuedBytes + bytes > MAX_BYTES) {
      queuedBytes -= queue.shift()!.bytes; dropped += 1;
    }
    queue.push({ projectId, event, bytes, keys }); queuedBytes += bytes;
  };
  const flush = async (leaving = false) => {
    if (!identity || !online() || inFlight || !queue.length) return;
    if (!leaving && now() < nextSendAt && (now() < burstAllowedAt ||
      queue.length < MAX_BATCH && !queue.some(item => item.event.level === "error"))) return;
    const epoch = generation;
    const projectId = queue[leaving ? queue.length - 1 : 0].projectId;
    const batch: Queued[] = [];
    let batchBytes = 0;
    for (const item of leaving ? [...queue].reverse() : queue) {
      if (item.projectId !== projectId) continue;
      // Leave room below the server's 32 KiB limit for the envelope and a delivery-gap event.
      if (batch.length === MAX_BATCH || batchBytes + item.bytes > 28 * 1024) break;
      batch.push(item); batchBytes += item.bytes;
    }
    if (leaving) batch.reverse();
    for (const item of batch) { queue.splice(queue.indexOf(item), 1); queuedBytes -= item.bytes; }
    const lost = dropped; dropped = 0;
    const gap = lost ? sanitizeEvent({ event: "client.gap", source: "client", level: "warn", outcome: "unknown",
      code: "BUFFER_OVERFLOW", dropped: lost, time: new Date(now()).toISOString(), sessionId, sequence: ++sequence }) : null;
    inFlight = true;
    nextSendAt = now() + SEND_INTERVAL_MS;
    burstAllowedAt = now() + 2000;
    try {
      if (leaving) {
        // An unloading document may not complete WebCrypto. Keep the facts and mark missing identities.
        for (const item of batch) if (item.keys) item.event.omitted = item.event.counts?.[item.event.entity ?? ""] ?? 1;
      } else if (batch.some(item => item.keys)) {
        await Promise.all(batch.map(async item => {
          if (!item.keys) return;
          const objects = await item.keys;
          if (objects.length) item.event.objects = objects;
          else item.event.omitted = item.event.counts?.[item.event.entity ?? ""] ?? 1;
        }));
        if (epoch !== generation) return;
      }
      const status = await send(projectId, [...batch.map(item => item.event), ...(gap ? [gap] : [])], leaving);
      if (epoch !== generation) return;
      if (status !== 202) {
        dropped += lost;
        burstAllowedAt = nextSendAt = now() + 30000;
        // Never replay an ambiguous ingestion; later events carry the delivery gap.
        emit({ event: "client.gap", level: "warn", outcome: "unknown", code: "DELIVERY_UNKNOWN", dropped: batch.length }, projectId);
      }
    } catch {
      if (epoch === generation) {
        dropped += lost;
        burstAllowedAt = nextSendAt = now() + 30000;
        emit({ event: "client.gap", level: "warn", outcome: "unknown", code: "DELIVERY_UNKNOWN", dropped: batch.length }, projectId);
      }
    } finally { inFlight = false; }
  };
  return {
    emit, flush,
    async importReadback<T>(read: () => Promise<T>, operationId: string | undefined, projectRevision: number, projectId: string | null) {
      try {
        const result = await read();
        const observed = (result as { revision?: { projectRevision?: number } } | null)?.revision?.projectRevision;
        const changed = observed !== undefined && observed !== projectRevision;
        emit({ event: "import.finished", phase: "readback", operationId, projectRevision: observed ?? projectRevision,
          baseProjectRevision: projectRevision, outcome: changed ? "partial" : "success",
          code: changed ? "READBACK_REVISION_CHANGED" : undefined }, projectId);
        return result;
      } catch (error) {
        emit({ event: "import.error", phase: "readback", operationId, projectRevision, outcome: "partial", level: "error" }, projectId);
        throw error;
      }
    },
    setIdentity(value: string | null) {
      if (value === identity) return;
      // React mounts the project before the enclosing auth effect. Preserve that first selection only.
      if (identity !== null || !value) currentProject = null;
      edits.length = 0;
      identity = value; generation += 1; queue.length = 0; queuedBytes = 0; actions.clear(); writes.clear();
      sessionId = uuid(); sequence = 0; dropped = 0; nextSendAt = 0; burstAllowedAt = 0;
    },
    setProject(projectId: string | null) { edits.length = 0; currentProject = projectId; },
    takeEdits() { return edits.splice(0); },
    action(input: Input, projectId: string | null = currentProject, ids?: string[], changeId?: string) {
      const operationId = uuid();
      emit({ ...input, operationId }, projectId, ids);
      if (identity && input.event === "workspace.edit" && input.action !== "view") {
        if (edits.length === 12) edits.shift();
        edits.push(operationId);
      }
      if (identity && projectId && input.event !== "planning.started" && input.phase !== "preflight" && input.action !== "fileApply" && input.outcome !== "skipped") {
        const bucket = changeId ? projectId + "\0" + changeId : projectId;
        if (!actions.has(bucket) && actions.size >= 16) actions.delete(actions.keys().next().value as string);
        const recent = actions.get(bucket) ?? [];
        if (recent.length >= 12) {
          recent.shift();
          emit({ event: "client.gap", level: "warn", code: "LINKS_TRUNCATED", dropped: 1 }, projectId);
        }
        actions.set(bucket, [...recent, operationId]);
      }
      return operationId;
    },
    writeLink(projectId: string | null, changeId: string) {
      const key = `${projectId}\0${changeId}`;
      let link = writes.get(key);
      if (!link) {
        const linked = [...(projectId ? actions.get(projectId) ?? [] : []), ...(actions.get(key) ?? [])];
        if (linked.length > 12) emit({ event: "client.gap", level: "warn", code: "LINKS_TRUNCATED", dropped: linked.length - 12 }, projectId);
        link = { operationId: uuid(), actionIds: linked.slice(-12), attempt: 0 };
        if (projectId) actions.delete(projectId);
        actions.delete(key);
        if (writes.size >= 128) writes.delete(writes.keys().next().value as string);
        writes.set(key, link);
      }
      link.attempt += 1;
      return { ...link };
    },
    writeOperation(projectId: string | null, changeId: string) {
      return writes.get(projectId + "\0" + changeId)?.operationId;
    },
    isWriteOperation(operationId: string | undefined) {
      for (const link of writes.values()) if (link.operationId === operationId) return true;
      return false;
    },
    headers(existing?: HeadersInit) {
      const headers = new Headers(existing);
      if (identity) {
        headers.set("X-Diagnostic-Session", sessionId);
        headers.set("X-Client-Release", safeRelease(release));
        if (!safeUuid(headers.get("X-Diagnostic-Operation"))) headers.set("X-Diagnostic-Operation", uuid());
      }
      return headers;
    },
    status: () => ({ queued: queue.length, dropped, enabled: Boolean(identity), sessionId }),
  };
};

let endpoint = "";
let runtime: ReturnType<typeof createClientDiagnostics> | null = null;
const getRuntime = () => {
  if (typeof window === "undefined" || !globalThis.crypto?.randomUUID) return null;
  if (!runtime) runtime = createClientDiagnostics({
    uuid: () => crypto.randomUUID(), release: process.env.NEXT_PUBLIC_RELEASE_SHA, online: () => navigator.onLine,
    send: async (projectId, events, keepalive) => {
      if (!endpoint || !navigator.onLine) throw new Error("Diagnostic transport unavailable");
      const response = await globalThis.fetch(endpoint, { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(encodeDiagnosticBatch(projectId, events)),
        keepalive, signal: AbortSignal.timeout(5000) });
      return response.status;
    },
  });
  return runtime;
};

export const configureDiagnostics = (url: string) => { endpoint = `${url}/api/diagnostics/events`; };
export const setDiagnosticIdentity = (identity: string | null) => {
  const client = getRuntime();
  if (!client) return;
  const before = client.status();
  client.setIdentity(identity);
  if (identity && client.status().sessionId !== before.sessionId) {
    recordCommand(before.enabled ? "accountChanged" : "sessionReady", "success");
  }
};
export const setDiagnosticProject = (projectId: string | null) => getRuntime()?.setProject(projectId);
export const recordDiagnostic = (event: Input, projectId?: string | null) => getRuntime()?.emit(event, projectId);
export const recordDiagnosticAction = (event: Input, projectId?: string | null, ids?: string[], changeId?: string) =>
  getRuntime()?.action(event, projectId, ids, changeId);
export const takeDiagnosticEdits = () => getRuntime()?.takeEdits() ?? [];
export const recordCommand = (action: string, outcome = "started", details?: Partial<DiagnosticEvent>, projectId?: string | null) => {
  const client = getRuntime();
  if (!client?.status().enabled) return;
  const operationId = details?.operationId ?? crypto.randomUUID();
  client.emit({ ...details, action, event: "client.action", outcome, operationId,
    level: outcome === "error" ? "error" : outcome === "rejected" ? "warn" : "info" }, projectId);
  return operationId;
};
export const diagnosticHeaders = (headers?: HeadersInit): HeadersInit | undefined => getRuntime()?.headers(headers) ?? headers;
export const diagnosticWriteOperation = (projectId: string | null, changeId: string) => getRuntime()?.writeOperation(projectId, changeId);
export const diagnosticWriteLink = (projectId: string | null, changeId: string) => getRuntime()?.writeLink(projectId, changeId);
export const diagnosticImportReadback = <T>(read: () => Promise<T>, operationId: string | undefined, projectRevision: number, projectId: string | null): Promise<T> =>
  getRuntime()?.importReadback(read, operationId, projectRevision, projectId) ?? read();

export const startDiagnosticListeners = () => {
  const client = getRuntime();
  if (!client) return () => {};
  const failure = (event: Event) => {
    const url = new URL(window.location.href);
    const projectId = url.searchParams.get("projectId") ?? decodeRouteId(/\/p\/([^/]+)/.exec(url.pathname)?.[1]) ?? null;
    const rejection = event.type === "unhandledrejection";
    const resource = event.target !== window;
    client.emit({ event: "client.error", level: "error", outcome: "error", operationId: crypto.randomUUID(),
      action: resource ? "resourceError" : rejection ? "rejection" : "crash",
      code: resource ? "CLIENT_RESOURCE_ERROR" : rejection ? "CLIENT_REJECTION" : "CLIENT_ERROR" }, projectId);
  };
  const flush = () => { void client.flush(); };
  const online = () => { recordCommand("online", "success"); flush(); };
  const offline = () => { recordCommand("offline", "unknown", { code: "NETWORK_OFFLINE" }); };
  // Give the project's own teardown/save handlers priority over the final diagnostics batch.
  const pageHide = () => queueMicrotask(() => { void client.flush(true); });
  window.addEventListener("pagehide", pageHide);
  window.addEventListener("offline", offline);
  window.addEventListener("error", failure, true);
  window.addEventListener("unhandledrejection", failure);
  window.addEventListener("online", online);
  // A short polling tick avoids doubling the delivery interval when a timer fires slightly early.
  const timer = window.setInterval(flush, 1000);
  return () => {
    window.removeEventListener("pagehide", pageHide);
    window.clearInterval(timer); window.removeEventListener("error", failure, true);
    window.removeEventListener("offline", offline);
    window.removeEventListener("unhandledrejection", failure); window.removeEventListener("online", online);
  };
};

export const diagnosticFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const client = getRuntime();
  if (!client?.status().enabled) return globalThis.fetch(input, init);
  const epoch = client.status().sessionId;
  const url = new URL(typeof input === "string" ? input : input instanceof Request ? input.url : input.toString(), window.location.href);
  const projectId = url.searchParams.get("projectId") ?? decodeRouteId(/\/projects\/([^/]+)\/?$/.exec(url.pathname)?.[1]) ?? null;
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  const isRead = method === "GET" || method === "HEAD";
  const originalHeaders = init?.headers ?? (input instanceof Request ? input.headers : undefined);
  const headers = isRead ? new Headers(originalHeaders) : client.headers(originalHeaders);
  const operationId = headers.get("X-Diagnostic-Operation") ?? undefined;
  const started = performance.now();
  try {
    const response = await globalThis.fetch(input, { ...init, headers });
    if (client.status().sessionId !== epoch) return response;
    if (!response.ok || !isRead && !client.isWriteOperation(operationId)) client.emit({ event: "client.request",
      operationId: operationId ?? response.headers.get("X-Diagnostic-Operation") ?? undefined,
      requestId: response.headers.get("X-Request-ID") ?? undefined, route: safeRoute(url.pathname), method,
      status: response.status, durationMs: performance.now() - started,
      code: response.ok ? undefined : safeCode(response.headers.get("X-Diagnostic-Code")),
      outcome: response.ok ? "success" : response.status >= 500 ? "unknown" : "rejected", level: response.ok ? "info" : "warn" }, projectId);
    return response;
  } catch (error) {
    if (client.status().sessionId !== epoch) throw error;
    const reason = error instanceof Error ? error.name : "";
    client.emit({ event: "client.request", operationId: operationId ?? crypto.randomUUID(), route: safeRoute(url.pathname), method, durationMs: performance.now() - started,
      outcome: reason === "AbortError" ? "cancelled" : "unknown", code: reason === "AbortError" ? "REQUEST_ABORTED" : reason === "TimeoutError" ? "REQUEST_TIMEOUT" : "NETWORK_ERROR", level: "error" }, projectId);
    throw error;
  }
};
