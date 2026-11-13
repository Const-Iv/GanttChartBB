import http from "node:http";
import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCompanionServer, DEFAULT_COMPANION_PORT, DEFAULT_ALLOWED_ORIGINS } from "./time-tracker-companion.mjs";
import { createKeychainAccess, ensureKeychainHelper, KEYCHAIN_SERVICE, KEYCHAIN_ACCOUNT } from "./time-tracker-keychain.mjs";

const ORIGIN = "https://vibe.bbooster.io";
const TOKEN = "fixture-secret-key";
const servers: ReturnType<typeof createCompanionServer>[] = [];
const page = (data: unknown[]) => ({ data, as_of: "2026-11-11T12:00:00Z", next_cursor: "", has_more: false });
const upstream = vi.fn<typeof fetch>(async input => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const resources: Record<string, unknown> = {
    "/api/v1/company": { id: "c", name: "Company", timezone: "UTC", revision: 1, report_week_start: 1 },
    "/api/v1/projects": page([{ id: "p", company_id: "c", name: "Project", archived: false, policy: {}, revision: 1, member_ids: ["m"] }]),
    "/api/v1/members": page([{ id: "m", email: "member@example.org", role: "employee", status: "active", revision: 1 }]),
    "/api/v1/tasks": page([{ id: "t", company_id: "c", project_id: "p", member_id: "m", title: "Task", completed: false, revision: 1 }]),
    "/api/v1/time/segments": page([{ id: "s", company_id: "c", member_id: "m", task_id: "t", source_id: "source", start_sec: Date.parse("2026-11-10T12:00:00Z") / 1000, end_sec: Date.parse("2026-11-10T12:01:00Z") / 1000, time_source: "tracked", platform_origin: "macos" }]),
    "/api/v1/time/totals": { counted_seconds: 60 },
  };
  return new Response(JSON.stringify(resources[url.pathname]));
});
const start = async (options: Parameters<typeof createCompanionServer>[0] = {}) => {
  const tokenReader = options?.tokenReader || vi.fn(async () => TOKEN);
  const keyPrompt = options?.keyPrompt || vi.fn(async () => ({ status: "cancelled" }));
  const fetchImpl = options?.fetchImpl || upstream;
  const server = createCompanionServer({ port: 0, tokenReader, keyPrompt, fetchImpl, ...options });
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("address missing");
  return { server, base: `http://127.0.0.1:${address.port}`, port: address.port, tokenReader, keyPrompt, fetchImpl };
};
const post = (base: string, route: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${route}`, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); })));
  vi.clearAllMocks();
});

describe("Time Tracker companion HTTP boundary", () => {
  it("keeps a distinct fixed port and exact production allowlist", () => {
    expect(DEFAULT_COMPANION_PORT).toBe(47832);
    expect(DEFAULT_ALLOWED_ORIGINS).toEqual([ORIGIN]);
    for (const origin of ["*", "http://localhost:*", `${ORIGIN}/`, "https://user:pass@example.org", "data:text/plain,hello"]) {
      expect(() => createCompanionServer({ allowedOrigins: [origin] })).toThrow();
    }
  });

  it("rejects wrong Host or Origin before any key read or native prompt", async () => {
    const app = await start();
    const wrongHost = await new Promise<number>(resolve => {
      const request = http.request({ hostname: "127.0.0.1", port: app.port, path: "/keychain/prompt", method: "POST", headers: { Host: "evil.example", Origin: ORIGIN, "Content-Type": "application/json" } }, response => { response.resume(); response.on("end", () => resolve(response.statusCode || 0)); });
      request.end("{}");
    });
    expect(wrongHost).toBe(403);
    for (const origin of ["https://evil.example", `${ORIGIN}.evil.example`, "null", "http://localhost:3000"]) {
      expect((await post(app.base, "/keychain/prompt", {}, { Origin: origin })).status).toBe(403);
    }
    expect((await fetch(`${app.base}/catalog`)).status).toBe(403);
    expect(app.tokenReader).not.toHaveBeenCalled();
    expect(app.keyPrompt).not.toHaveBeenCalled();
  });

  it("serves health with no key and preflight with exact CORS and no-store", async () => {
    const app = await start();
    const health = await fetch(`${app.base}/health`);
    expect(await health.json()).toEqual({ ok: true, source: "time-tracker" });
    expect(health.headers.get("cache-control")).toBe("no-store");
    const preflight = await fetch(`${app.base}/report`, { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "Content-Type" } });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(preflight.headers.get("access-control-allow-private-network")).toBe("true");
    expect((await fetch(`${app.base}/report`, { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Method": "DELETE" } })).status).toBe(400);
    expect((await fetch(`${app.base}/report`, { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "Authorization" } })).status).toBe(400);
    expect(app.tokenReader).not.toHaveBeenCalled();
    expect(app.keyPrompt).not.toHaveBeenCalled();
  });

  it("allows a task preview only through explicit exact origin configuration", async () => {
    const app = await start({ allowedOrigins: [ORIGIN, "http://127.0.0.1:3087"] });
    expect((await fetch(`${app.base}/catalog`, { headers: { Origin: "http://127.0.0.1:3087" } })).status).toBe(200);
    expect((await fetch(`${app.base}/catalog`, { headers: { Origin: "http://127.0.0.1:3088" } })).status).toBe(403);
  });

  it("rejects routes, wrong methods and selectors without touching Keychain", async () => {
    const app = await start();
    for (const path of ["/token", "/keychain", "/catalog?token=x", "/report?projectId=p"]) {
      expect((await fetch(`${app.base}${path}`, { headers: { Origin: ORIGIN } })).status).toBe(404);
    }
    expect((await post(app.base, "/catalog", {})).status).toBe(404);
    expect((await fetch(`${app.base}/keychain/prompt`, { headers: { Origin: ORIGIN } })).status).toBe(404);
    for (const input of [{ token: TOKEN }, { service: "Time Doctor" }, { preview: true }]) expect((await post(app.base, "/keychain/prompt", input)).status).toBe(400);
    for (const input of [{ companyId: "c", projectId: "p", from: "2026-11-10", to: "2026-11-10" }, { projectId: "p", from: "2026-11-10" }, { projectId: 1, from: "2026-11-10", to: "2026-11-10" }]) expect((await post(app.base, "/report", input)).status).toBe(400);
    expect(app.tokenReader).not.toHaveBeenCalled();
    expect(app.keyPrompt).not.toHaveBeenCalled();
  });

  it("rejects malformed, non-JSON and over-64KiB requests before Keychain", async () => {
    const app = await start();
    for (const input of ["not-json", "[]", "null", "", "{\"x\":\"" + "x".repeat(65536) + "\"}"]) {
      const result = await post(app.base, "/keychain/prompt", input);
      expect(result.status).toBe(input.length > 65536 ? 413 : 400);
    }
    expect((await post(app.base, "/keychain/prompt", {}, { "Content-Type": "text/plain" })).status).toBe(400);
    expect(app.tokenReader).not.toHaveBeenCalled();
    expect(app.keyPrompt).not.toHaveBeenCalled();
  });

  it("returns native catalog and exact report without exposing a key or logging it", async () => {
    const log = vi.spyOn(process.stdout, "write");
    const app = await start();
    const catalog = await fetch(`${app.base}/catalog`, { headers: { Origin: ORIGIN } });
    expect(catalog.status).toBe(200);
    const catalogText = await catalog.text();
    expect(catalogText).toContain('"company"');
    expect(catalogText).not.toContain(TOKEN);
    expect(JSON.parse(catalogText)).toEqual({ source: "time-tracker", company: { id: "c", name: "Company", timezone: "UTC" }, projects: [{ id: "p", companyId: "c", name: "Project", archived: false }] });
    expect(catalogText).not.toContain("member@example.org");
    expect(catalogText).not.toContain("policy");
    const result = await post(app.base, "/report", { projectId: "p", from: "2026-11-10", to: "2026-11-10" });
    expect(result.status).toBe(200);
    const data = await result.json();
    expect(data).toMatchObject({ source: "time-tracker", companyId: "c", countedSeconds: 60, complete: true, rows: [{ memberId: "m", taskId: "t", seconds: 60 }] });
    expect(JSON.stringify(data)).not.toContain(TOKEN);
    expect(log.mock.calls.flat().join("")).not.toContain(TOKEN);
    log.mockRestore();
  });

  it("does not read a key on cancellation and verifies a newly saved key", async () => {
    const cancelled = await start();
    const result = await post(cancelled.base, "/keychain/prompt", {});
    expect(await result.json()).toEqual({ status: "cancelled" });
    expect(cancelled.tokenReader).not.toHaveBeenCalled();
    const saved = await start({ keyPrompt: vi.fn(async () => ({ status: "saved" })) });
    expect(await (await post(saved.base, "/keychain/prompt", {})).json()).toEqual({ status: "saved" });
    expect(saved.tokenReader).toHaveBeenCalledTimes(1);
  });

  it("reports saved-but-invalid credentials honestly with sanitized errors", async () => {
    const app = await start({ keyPrompt: vi.fn(async () => ({ status: "saved" })), fetchImpl: vi.fn(async () => new Response(`${TOKEN} server details`, { status: 401 })) });
    const result = await post(app.base, "/keychain/prompt", {});
    expect(result.status).toBe(401);
    const data = await result.json();
    expect(data.error.code).toBe("time_tracker_authorization_failed");
    expect(data.error.message).toContain("Ключ сохранён");
    expect(JSON.stringify(data)).not.toContain(TOKEN);
    const broken = await start({ tokenReader: vi.fn(async () => { throw Object.assign(new Error(TOKEN), { code: "invalid_upstream_response", status: 200 }); }) });
    const failure = await fetch(`${broken.base}/catalog`, { headers: { Origin: ORIGIN } });
    expect(failure.status).toBe(502);
    expect(await failure.text()).not.toContain(TOKEN);
  });

  it("distinguishes insufficient scopes from a rejected key without exposing upstream errors", async () => {
    const app = await start({ fetchImpl: vi.fn(async () => new Response(TOKEN, { status: 403 })) });
    const result = await fetch(`${app.base}/catalog`, { headers: { Origin: ORIGIN } });
    expect(result.status).toBe(403);
    const value = await result.json();
    expect(value.error.code).toBe("time_tracker_permission_denied");
    expect(value.error.message).toContain("company.read, projects.read, people.read, tasks.read, time.read");
    expect(JSON.stringify(value)).not.toContain(TOKEN);
  });

  it("blocks simultaneous native prompts and never automatically retries unknown outcomes", async () => {
    let resolvePrompt: (value: { status: string }) => void = () => undefined;
    let signalStarted: () => void = () => undefined;
    const started = new Promise<void>(resolve => { signalStarted = resolve; });
    const keyPrompt = vi.fn(() => new Promise<{ status: string }>(resolve => { resolvePrompt = resolve; signalStarted(); }));
    const app = await start({ keyPrompt });
    const first = post(app.base, "/keychain/prompt", {});
    await started;
    expect((await post(app.base, "/keychain/prompt", {})).status).toBe(409);
    resolvePrompt({ status: "cancelled" });
    expect((await first).status).toBe(200);
    expect(keyPrompt).toHaveBeenCalledTimes(1);
    const unknownPrompt = vi.fn(async () => ({ status: "unexpected", token: TOKEN }));
    const unknown = await start({ keyPrompt: unknownPrompt });
    const failed = await post(unknown.base, "/keychain/prompt", {});
    expect(failed.status).toBe(503);
    expect((await failed.json()).error.code).toBe("keychain_prompt_outcome_unknown");
    expect(unknownPrompt).toHaveBeenCalledTimes(1);
    expect(unknown.tokenReader).not.toHaveBeenCalled();
    const thrownPrompt = vi.fn(async () => { throw new Error(TOKEN); });
    const thrown = await start({ keyPrompt: thrownPrompt });
    const thrownResponse = await post(thrown.base, "/keychain/prompt", {});
    expect(thrownResponse.status).toBe(503);
    expect((await thrownResponse.json()).error.code).toBe("keychain_prompt_outcome_unknown");
    expect(thrownPrompt).toHaveBeenCalledTimes(1);
  });
});

describe("Time Tracker native helper wrapper", () => {
  it("uses a separate service/account and fixed argv with private captured stdout", async () => {
    expect(KEYCHAIN_SERVICE).toBe("GanttBB Time Tracker");
    expect(KEYCHAIN_ACCOUNT).toBe("api-key");
    const execute = vi.fn(async (_file: string, args: string[]) => args[0] === "read" ? TOKEN : '{"status":"saved"}');
    const access = createKeychainAccess({ execFileImpl: execute, ensureHelper: vi.fn(async () => "/task/tmp/native-helper") });
    expect(await access.readToken()).toBe(TOKEN);
    expect(await access.openPrompt()).toEqual({ status: "saved" });
    expect(execute.mock.calls[0][1]).toEqual(["read"]);
    expect(execute.mock.calls[1][1]).toEqual(["prompt"]);
    expect(JSON.stringify(execute.mock.calls)).not.toContain(TOKEN);
    expect(execute).toHaveBeenCalledWith("/task/tmp/native-helper", ["prompt"], expect.objectContaining({ shell: false, timeout: 180000, maxBuffer: 4096 }));
  });

  it("uses preview without saving and rejects secret-bearing helper output", async () => {
    const execute = vi.fn(async () => '{"status":"cancelled"}');
    const access = createKeychainAccess({ execFileImpl: execute, ensureHelper: async () => "/task/tmp/helper" });
    expect(await access.openPrompt({ preview: true })).toEqual({ status: "cancelled" });
    expect(execute).toHaveBeenCalledWith("/task/tmp/helper", ["--preview"], expect.any(Object));
    const broken = createKeychainAccess({ execFileImpl: async () => JSON.stringify({ status: "saved", token: TOKEN }), ensureHelper: async () => "/task/tmp/helper" });
    await expect(broken.openPrompt()).rejects.toMatchObject({ code: "keychain_prompt_outcome_unknown" });
  });

  it("sanitizes missing tokens, launch failures and timeout outcomes without retry", async () => {
    const execute = vi.fn(async () => { throw new Error(TOKEN); });
    const access = createKeychainAccess({ execFileImpl: execute, ensureHelper: async () => "/task/tmp/helper" });
    const readError = await access.readToken().catch((value: Error) => value);
    expect(readError.code).toBe("time_tracker_token_missing");
    expect(readError.message + readError.stack).not.toContain(TOKEN);
    await expect(access.openPrompt()).rejects.toMatchObject({ code: "keychain_prompt_outcome_unknown" });
    expect(execute).toHaveBeenCalledTimes(2);
    for (const token of ["", "key\nheader", "a".repeat(4097), " key", "a\u0085b"]) {
      const invalid = createKeychainAccess({ execFileImpl: async () => token, ensureHelper: async () => "/task/tmp/helper" });
      await expect(invalid.readToken()).rejects.toMatchObject({ code: "time_tracker_token_missing" });
    }
  });

  it("guards native wrapper single-flight", async () => {
    let complete: (value: string) => void = () => undefined;
    const execute = vi.fn(() => new Promise<string>(resolve => { complete = resolve; }));
    const access = createKeychainAccess({ execFileImpl: execute, ensureHelper: async () => "/task/tmp/helper" });
    const first = access.openPrompt();
    await Promise.resolve();
    await expect(access.openPrompt()).rejects.toMatchObject({ code: "keychain_prompt_busy" });
    complete('{"status":"cancelled"}');
    expect(await first).toEqual({ status: "cancelled" });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("rejects unsupported platforms before launching and keeps native secrets out of argv/environment", async () => {
    const execute = vi.fn();
    await expect(ensureKeychainHelper({ platform: "linux", execFileImpl: execute })).rejects.toMatchObject({ code: "keychain_unavailable" });
    expect(execute).not.toHaveBeenCalled();
    const source = await readFile(new URL("./time-tracker-keychain-prompt.swift", import.meta.url), "utf8");
    expect(source).toContain("NSSecureTextField");
    expect(source).toContain("SecItemCopyMatching");
    expect(source).toContain("SecItemAdd");
    expect(source).toContain("SecItemUpdate");
    expect(source).toContain("Заменить ключ Time Tracker");
    expect(source).not.toContain("SecItemDelete");
    expect(source).not.toMatch(/getenv|ProcessInfo|CommandLine\.arguments\[[2-9]/);
  });
});
