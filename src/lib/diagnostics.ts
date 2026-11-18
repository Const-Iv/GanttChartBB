import { sanitizeEvent, safeUuid, decodeRouteId, safeRelease, safeRoute, safeCode, type DiagnosticEvent } from "../../backend/src/diagnostics/schema";

type Input = Partial<DiagnosticEvent> & { event: string };
type Queued = { projectId: string | null; event: DiagnosticEvent; bytes: number };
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
  send: (projectId: string | null, events: DiagnosticEvent[]) => Promise<number>;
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
  let currentProject: string | null = null;
  let generation = 0;
  let queuedBytes = 0;
  const emit = (input: Input, projectId: string | null = currentProject) => {
    if (!identity) return;
    const event = sanitizeEvent({ ...input, source: "client", time: new Date(now()).toISOString(),
      sequence: ++sequence, sessionId, clientRelease: safeRelease(release) });
    if (!event) return;
    const bytes = JSON.stringify(event).length;
    while (queue.length >= MAX_EVENTS || queuedBytes + bytes > MAX_BYTES) {
      queuedBytes -= queue.shift()!.bytes; dropped += 1;
    }
    queue.push({ projectId, event, bytes }); queuedBytes += bytes;
  };
  const flush = async () => {
    if (!identity || !online() || inFlight || now() < nextSendAt || !queue.length) return;
    const epoch = generation;
    const projectId = queue[0].projectId;
    const batch: Queued[] = [];
    let batchBytes = 0;
    for (const item of queue) {
      if (item.projectId !== projectId) continue;
      // Leave room below the server's 32 KiB limit for the envelope and a delivery-gap event.
      if (batch.length === MAX_BATCH || batchBytes + item.bytes > 28 * 1024) break;
      batch.push(item); batchBytes += item.bytes;
    }
    for (const item of batch) { queue.splice(queue.indexOf(item), 1); queuedBytes -= item.bytes; }
    const lost = dropped; dropped = 0;
    const gap = lost ? sanitizeEvent({ event: "client.gap", source: "client", level: "warn", outcome: "unknown",
      code: "BUFFER_OVERFLOW", dropped: lost, time: new Date(now()).toISOString(), sessionId, sequence: ++sequence }) : null;
    inFlight = true;
    nextSendAt = now() + SEND_INTERVAL_MS;
    try {
      const status = await send(projectId, [...batch.map(item => item.event), ...(gap ? [gap] : [])]);
      if (epoch !== generation) return;
      if (status !== 202) {
        dropped += batch.length + lost;
        nextSendAt = now() + 30000;
        // Never replay an ambiguous ingestion; later events carry the delivery gap.
        emit({ event: "client.gap", level: "warn", outcome: "unknown", code: "DELIVERY_UNKNOWN", dropped: batch.length }, projectId);
      }
    } catch {
      if (epoch === generation) {
        dropped += batch.length + lost;
        nextSendAt = now() + 30000;
        emit({ event: "client.gap", level: "warn", outcome: "unknown", code: "DELIVERY_UNKNOWN", dropped: batch.length }, projectId);
      }
    } finally { inFlight = false; }
  };
  return {
    emit, flush,
    async importReadback<T>(read: () => Promise<T>, operationId: string | undefined, projectRevision: number, projectId: string | null) {
      try {
        const result = await read();
        emit({ event: "import.finished", phase: "readback", operationId, projectRevision, outcome: "success" }, projectId);
        return result;
      } catch (error) {
        emit({ event: "import.error", phase: "readback", operationId, projectRevision, outcome: "partial", level: "error" }, projectId);
        throw error;
      }
    },
    setIdentity(value: string | null) {
      if (value === identity) return;
      identity = value; generation += 1; queue.length = 0; queuedBytes = 0; actions.clear(); writes.clear();
      sessionId = uuid(); sequence = 0; dropped = 0; currentProject = null; nextSendAt = 0;
    },
    setProject(projectId: string | null) { currentProject = projectId; },
    action(input: Input, projectId: string | null = currentProject) {
      const operationId = uuid();
      emit({ ...input, operationId }, projectId);
      if (identity && projectId) {
        if (!actions.has(projectId) && actions.size >= 16) actions.delete(actions.keys().next().value as string);
        const recent = actions.get(projectId) ?? [];
        if (recent.length >= 12) {
          recent.shift();
          emit({ event: "client.gap", level: "warn", code: "LINKS_TRUNCATED", dropped: 1 }, projectId);
        }
        actions.set(projectId, [...recent, operationId]);
      }
      return operationId;
    },
    writeLink(projectId: string | null, changeId: string) {
      const key = `${projectId}\0${changeId}`;
      let link = writes.get(key);
      if (!link) {
        link = { operationId: uuid(), actionIds: projectId ? actions.get(projectId) ?? [] : [], attempt: 0 };
        if (projectId) actions.delete(projectId);
        if (writes.size >= 128) writes.delete(writes.keys().next().value as string);
        writes.set(key, link);
      }
      link.attempt += 1;
      return { ...link };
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
    send: async (projectId, events) => {
      if (!endpoint || !navigator.onLine) throw new Error("Diagnostic transport unavailable");
      const response = await globalThis.fetch(endpoint, { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(encodeDiagnosticBatch(projectId, events)),
        signal: AbortSignal.timeout(5000) });
      return response.status;
    },
  });
  return runtime;
};

export const configureDiagnostics = (url: string) => { endpoint = `${url}/api/diagnostics/events`; };
export const setDiagnosticIdentity = (identity: string | null) => getRuntime()?.setIdentity(identity);
export const setDiagnosticProject = (projectId: string | null) => getRuntime()?.setProject(projectId);
export const recordDiagnostic = (event: Input, projectId?: string | null) => getRuntime()?.emit(event, projectId);
export const recordDiagnosticAction = (event: Input, projectId?: string | null) => getRuntime()?.action(event, projectId);
export const diagnosticHeaders = (headers?: HeadersInit): HeadersInit | undefined => getRuntime()?.headers(headers) ?? headers;
export const diagnosticWriteLink = (projectId: string | null, changeId: string) => getRuntime()?.writeLink(projectId, changeId);
export const diagnosticImportReadback = <T>(read: () => Promise<T>, operationId: string | undefined, projectRevision: number, projectId: string | null): Promise<T> =>
  getRuntime()?.importReadback(read, operationId, projectRevision, projectId) ?? read();

export const startDiagnosticListeners = () => {
  const client = getRuntime();
  if (!client) return () => {};
  const failure = () => {
    const url = new URL(window.location.href);
    const projectId = url.searchParams.get("projectId") ?? decodeRouteId(/\/p\/([^/]+)/.exec(url.pathname)?.[1]) ?? null;
    client.emit({ event: "client.error", level: "error", outcome: "error", code: "CLIENT_ERROR" }, projectId);
  };
  const flush = () => { void client.flush(); };
  window.addEventListener("error", failure);
  window.addEventListener("unhandledrejection", failure);
  window.addEventListener("online", flush);
  // A short polling tick avoids doubling the delivery interval when a timer fires slightly early.
  const timer = window.setInterval(flush, 1000);
  return () => {
    window.clearInterval(timer); window.removeEventListener("error", failure);
    window.removeEventListener("unhandledrejection", failure); window.removeEventListener("online", flush);
  };
};

export const diagnosticFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const client = getRuntime();
  if (!client?.status().enabled) return globalThis.fetch(input, init);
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
    if (!response.ok || !isRead && !client.isWriteOperation(operationId)) client.emit({ event: "client.request",
      operationId: operationId ?? response.headers.get("X-Diagnostic-Operation") ?? undefined,
      requestId: response.headers.get("X-Request-ID") ?? undefined, route: safeRoute(url.pathname), method,
      status: response.status, durationMs: performance.now() - started,
      code: response.ok ? undefined : safeCode(response.headers.get("X-Diagnostic-Code")),
      outcome: response.ok ? "success" : response.status >= 500 ? "unknown" : "rejected", level: response.ok ? "info" : "warn" }, projectId);
    return response;
  } catch (error) {
    client.emit({ event: "client.request", operationId: operationId ?? crypto.randomUUID(), route: safeRoute(url.pathname), method, durationMs: performance.now() - started,
      outcome: "unknown", code: "NETWORK_ERROR", level: "error" }, projectId);
    throw error;
  }
};
