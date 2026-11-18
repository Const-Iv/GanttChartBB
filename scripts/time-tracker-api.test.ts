import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { TimeTrackerApiError, createTimeTrackerApiClient, loadTimeTrackerCatalog, loadTimeTrackerReport, companyDayBounds } = require("../backend/src/timeTrackerApi.js");

const AS_OF = "2026-11-11T10:00:00Z";
const page = (data: unknown[], next_cursor = "", as_of = AS_OF) => ({ data, next_cursor, has_more: next_cursor !== "", as_of });
const company = { id: "c1", name: "Company", timezone: "UTC", revision: 1, report_week_start: 1 };
const project = { id: "p1", company_id: "c1", name: "Project", archived: false, policy: {}, revision: 2, member_ids: ["member-1"] };
const member = { id: "member-1", email: "member@example.org", first_name: "Иван", last_name: "Иванов", role: "employee", status: "active", revision: 3 };
const task = { id: "task-1", company_id: "c1", project_id: "p1", member_id: "member-1", title: "Task", completed: false, revision: 4 };
const sec = (value: string) => Date.parse(value) / 1000;
const segment = { id: "segment-1", company_id: "c1", member_id: "member-1", task_id: "task-1", source_id: "source-1", start_sec: sec("2026-11-10T10:00:00Z"), end_sec: sec("2026-11-10T10:01:00Z"), time_source: "tracked", platform_origin: "macos" };
type MockState = { company?: unknown; projects?: unknown; members?: unknown; tasks?: unknown; segments?: unknown; totals?: unknown };
const mockApi = (overrides: MockState = {}) => ({
  request: vi.fn(async (path: string, query?: Record<string, unknown>) => {
    void query;
    const resources: Record<string, unknown> = {
      "/company": company, "/projects": page([project]), "/members": page([member]), "/tasks": page([task]),
      "/time/segments": page([segment]), "/time/totals": { counted_seconds: 60, pending_delta_seconds: 999, manual_seconds: 100, mobile_seconds: 100, pending_changes: [{}] },
    };
    const key = path === "/time/segments" ? "segments" : path === "/time/totals" ? "totals" : path.slice(1);
    return Object.hasOwn(overrides, key) ? overrides[key as keyof MockState] : resources[path];
  }),
});
const report = async (api = mockApi(), from = "2026-11-10", to = from) => loadTimeTrackerReport({ api, catalog: await loadTimeTrackerCatalog({ api }), projectId: "p1", from, to });
const response = (value: unknown = {}) => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });

afterEach(() => vi.useRealTimers());

describe("Time Tracker response disposal", () => {
  it.each([401, 403, 409, 413, 429, 503])("cancels unread error bodies for status %s before retry or rejection", async status => {
    const cancel = vi.fn();
    const body = new ReadableStream({ cancel });
    const fetchImpl = vi.fn().mockResolvedValueOnce(new Response(body, { status })).mockResolvedValue(response({}));
    const api = createTimeTrackerApiClient({ token: "fixture-token", fetchImpl, sleepImpl: async () => undefined });
    await api.request("/company").catch(() => undefined);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][1].signal.aborted).toBe(true);
  });
});

describe("Time Tracker catalog and exact report", () => {
  it("accepts the finance member role returned by the live company catalog", async () => {
    const catalog = await loadTimeTrackerCatalog({ api: mockApi({ members: page([{ ...member, role: "finance" }]) }) });
    expect(catalog.members[0].role).toBe("finance");
    const result = await loadTimeTrackerReport({ api: mockApi(), catalog, projectId: "p1", from: "2026-11-10", to: "2026-11-10" });
    expect(result.countedSeconds).toBe(60);
  });

  it("preserves native IDs and optional segment fields via the task/member catalog", async () => {
    const api = mockApi();
    const result = await report(api);
    expect(result).toMatchObject({ source: "time-tracker", companyId: "c1", companyTimezone: "UTC", projectId: "p1", from: "2026-11-10", to: "2026-11-10", countedSeconds: 60, complete: true });
    expect(result.rows).toEqual([{ projectId: "p1", projectName: "Project", memberId: "member-1", memberName: "Иван Иванов", memberEmail: "member@example.org", taskId: "task-1", taskName: "Task", date: "2026-11-10", seconds: 60, sources: [{ id: "segment-1", sourceId: "source-1", startSec: segment.start_sec, endSec: segment.end_sec, originalStartSec: segment.start_sec, originalEndSec: segment.end_sec, seconds: 60, timeSource: "tracked", platformOrigin: "macos" }] }]);
    const totalsCalls = api.request.mock.calls.filter(([path]) => path === "/time/totals");
    expect(totalsCalls).toHaveLength(2);
    expect(totalsCalls[0]).toEqual(totalsCalls[1]);
    expect(totalsCalls[0][1]).toEqual({ from: "2026-11-10T00:00:00.000Z", to: "2026-11-11T00:00:00.000Z", timezone: "UTC", project_id: "p1" });
  });

  it("preserves the documented timedoctor segment origin and exact report seconds", async () => {
    const result = await report(mockApi({ segments: page([{ ...segment, platform_origin: "timedoctor" }]) }));
    expect(result).toMatchObject({ source: "time-tracker", countedSeconds: 60 });
    expect(result.rows[0]).toMatchObject({ seconds: 60, sources: [{ platformOrigin: "timedoctor", seconds: 60 }] });
  });

  it("loads every opaque cursor page, allows independent resource snapshots, and aggregates slices", async () => {
    const api = mockApi();
    const base = api.request.getMockImplementation()!;
    api.request.mockImplementation(async (path: string, query?: { cursor?: string }) => {
      if (path === "/tasks") return query?.cursor ? page([{ ...task, id: "task-2" }]) : page([task], "opaque/+==");
      if (path === "/members") return page([member], "", "2026-11-11T10:01:00Z");
      if (path === "/time/segments") return query?.cursor ? page([{ ...segment, id: "segment-2", revision: 8, user_id: "wrong-ignore" }]) : page([segment], "next");
      if (path === "/time/totals") return { counted_seconds: 120 };
      return base(path);
    });
    const result = await report(api);
    expect(api.request).toHaveBeenCalledWith("/tasks", { limit: 1000, cursor: "opaque/+==" });
    expect(result.rows[0].seconds).toBe(120);
    expect(result.rows[0].sources).toHaveLength(2);
    expect(result.rows[0].sources[1].revision).toBe(8);
  });

  it("loads a catalog beyond 1000 tasks when cursor snapshots lose nanosecond precision", async () => {
    const api = mockApi();
    const base = api.request.getMockImplementation()!;
    api.request.mockImplementation(async (path: string, query?: { cursor?: string }) => {
      if (path !== "/tasks") return base(path);
      return query?.cursor
        ? page([{ ...task, id: "task-1000" }], "", "2026-11-18T08:42:34.505062Z")
        : page(Array.from({ length: 1000 }, (_, i) => ({ ...task, id: `task-${i}` })), "next", "2026-11-18T08:42:34.505062159Z");
    });
    const catalog = await loadTimeTrackerCatalog({ api });
    expect(catalog.tasks).toHaveLength(1001);
    expect(catalog.tasks[1000].id).toBe("task-1000");
  });

  describe.each(["/tasks", "/time/segments"])("snapshot identity for %s", (resourcePath) => {
    it.each([
      ["2026-11-18T08:42:34.505062159Z", "2026-11-18T08:42:34.505062Z", true],
      ["2026-11-18T08:42:34.505062Z", "2026-11-18T08:42:34.505062000Z", true],
      ["2026-11-18T08:42:34Z", "2026-11-18T08:42:34.000000Z", true],
      ["2026-11-18T08:42:34.5Z", "2026-11-18T08:42:34.500000Z", true],
      ["2026-11-18T08:42:34.505062159Z", "2026-11-18T11:42:34.505062+03:00", true],
      ["2026-11-18T08:42:34.505062Z", "2026-11-18T03:12:34.505062-05:30", true],
      ["2026-11-18T08:42:34.505062159Z", "2026-11-18T08:42:34.505063Z", false],
      ["2026-11-18T08:42:34.505062Z", "2026-11-18T08:42:34.505061999Z", false],
    ])("compares %s with %s at microsecond precision (same: %s)", async (firstAsOf, secondAsOf, sameSnapshot) => {
      const api = mockApi();
      const base = api.request.getMockImplementation()!;
      const item = resourcePath === "/tasks" ? task : segment;
      api.request.mockImplementation(async (path: string, query?: { cursor?: string }) => {
        if (path === resourcePath) return query?.cursor ? page([{ ...item, id: "second" }], "", secondAsOf) : page([item], "next", firstAsOf);
        if (path === "/time/totals") return { counted_seconds: 120 };
        return base(path);
      });
      const result = resourcePath === "/tasks" ? loadTimeTrackerCatalog({ api }) : report(api);
      if (!sameSnapshot) {
        await expect(result).rejects.toMatchObject({ code: "invalid_upstream_response" });
      } else if (resourcePath === "/tasks") {
        expect((await result).tasks).toHaveLength(2);
      } else {
        expect((await result).countedSeconds).toBe(120);
        expect((await result).rows[0].sources).toHaveLength(2);
      }
    });
  });

  it("clips at the selected period and splits at midnight without losing a second", async () => {
    const start = sec("2026-11-09T23:59:59Z");
    const end = sec("2026-11-12T00:00:01Z");
    const result = await report(mockApi({ segments: page([{ ...segment, start_sec: start, end_sec: end }]), totals: { counted_seconds: 172800 } }), "2026-11-10", "2026-11-11");
    expect(result.rows.map((row: { seconds: number }) => row.seconds)).toEqual([86400, 86400]);
    expect(result.rows[0].sources[0]).toMatchObject({ originalStartSec: start, originalEndSec: end, startSec: sec("2026-11-10T00:00:00Z"), endSec: sec("2026-11-11T00:00:00Z") });
  });

  it.each([["2026-03-08", 23], ["2026-11-01", 25]])("counts the New York DST day %s exactly", async (date, hours) => {
    const bounds = companyDayBounds({ from: date, to: date, timezone: "America/New_York" });
    expect(bounds.endSec - bounds.startSec).toBe(hours * 3600);
    const result = await report(mockApi({ company: { ...company, timezone: "America/New_York" }, segments: page([{ ...segment, start_sec: bounds.startSec - 1, end_sec: bounds.endSec + 1 }]), totals: { counted_seconds: hours * 3600 } }), date);
    expect(result.rows[0].seconds).toBe(hours * 3600);
  });

  it("rejects a skipped local day and invalid or oversized periods before querying reports", async () => {
    expect(() => companyDayBounds({ from: "2011-12-30", to: "2011-12-30", timezone: "Pacific/Apia" })).toThrow(TimeTrackerApiError);
    expect(() => companyDayBounds({ from: "2026-02-30", to: "2026-02-30", timezone: "UTC" })).toThrow(TimeTrackerApiError);
    const api = mockApi();
    await expect(report(api, "2026-01-01", "2026-04-04")).rejects.toMatchObject({ code: "range_too_large" });
    expect(api.request.mock.calls.some(([path]) => path.startsWith("/time/"))).toBe(false);
  });

  it.each([
    { projects: page([{ ...project, company_id: "foreign" }]) },
    { projects: page([{ ...project, member_ids: ["missing"] }]) },
    { projects: page([{ ...project, archived: "false" }]) },
    { tasks: page([{ ...task, member_id: "missing" }]) },
    { members: page([{ ...member, status: "unknown" }]) },
    { members: page([{ ...member, role: "unknown" }]) },
    { company: { ...company, timezone: "Bad/Timezone" } },
    { company: { ...company, revision: 0.5 } },
    { projects: { data: [project] } },
    { projects: page([project, project]) },
    { tasks: { ...page([task]), complete: false } },
  ])("rejects malformed/foreign catalog data atomically: %j", async (state) => {
    await expect(loadTimeTrackerCatalog({ api: mockApi(state) })).rejects.toMatchObject({ code: "invalid_upstream_response" });
  });

  it.each(["loop", "drift", "duplicate", "empty", "terminal-cursor"])("fails on broken pagination: %s", async (kind) => {
    const api = mockApi();
    const base = api.request.getMockImplementation()!;
    let count = 0;
    api.request.mockImplementation(async (path: string) => {
      if (path !== "/projects") return base(path);
      count++;
      if (kind === "empty") return page([], "next");
      if (kind === "terminal-cursor") return { ...page([project], "next"), has_more: false };
      if (count === 1) return page([project], "next");
      if (kind === "loop") return page([{ ...project, id: `p${count}` }], "next");
      return page([kind === "duplicate" ? project : { ...project, id: "p2" }], "", kind === "drift" ? "2026-11-11T11:00:00Z" : AS_OF);
    });
    await expect(loadTimeTrackerCatalog({ api })).rejects.toMatchObject({ code: "invalid_upstream_response" });
  });

  it.each([
    { company_id: "foreign" }, { member_id: "missing", user_id: "member-1" }, { project_id: "foreign" }, { task_id: "missing" }, { start_sec: 1.5 }, { end_sec: segment.start_sec }, { time_source: "pending" }, { platform_origin: "unknown" }, { revision: -1 }, { source_id: "" },
  ])("rejects a malformed or foreign source: %j", async (patch) => {
    await expect(report(mockApi({ segments: page([{ ...segment, ...patch }]) }))).rejects.toMatchObject({ code: "invalid_upstream_response" });
  });

  it("requires exact totals parity and rejects changed totals without partial output", async () => {
    await expect(report(mockApi({ totals: { counted_seconds: 61 } }))).rejects.toMatchObject({ code: "totals_mismatch" });
    const api = mockApi();
    const base = api.request.getMockImplementation()!;
    let count = 0;
    api.request.mockImplementation(async (path: string) => path === "/time/totals" ? { counted_seconds: ++count === 1 ? 60 : 59 } : base(path));
    await expect(report(api)).rejects.toMatchObject({ code: "totals_mismatch" });
    await expect(report(mockApi({ totals: { counted_seconds: 60, from: "2026-11-09T00:00:00Z" } }))).rejects.toMatchObject({ code: "invalid_upstream_response" });
  });

  it("bounds resource rows and page size", async () => {
    await expect(loadTimeTrackerCatalog({ api: mockApi({ projects: page(Array.from({ length: 1001 }, (_, i) => ({ ...project, id: `p${i}` }))) }) })).rejects.toMatchObject({ code: "invalid_upstream_response" });
    const api = mockApi();
    const base = api.request.getMockImplementation()!;
    let pageNumber = 0;
    api.request.mockImplementation(async (path: string) => {
      if (path !== "/projects") return base(path);
      pageNumber++;
      return page(Array.from({ length: 1000 }, (_, i) => ({ ...project, id: `p${pageNumber}-${i}` })), `cursor${pageNumber}`);
    });
    await expect(loadTimeTrackerCatalog({ api })).rejects.toMatchObject({ code: "report_too_large" });
    expect(pageNumber).toBe(11);
  });
});

describe("Time Tracker transport security and limits", () => {
  it("uses only the fixed origin, Bearer, no redirects and no browser caching", async () => {
    const fetchImpl = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>(async () => response({ ok: true }));
    const api = createTimeTrackerApiClient({ token: "test-key", fetchImpl });
    await expect(api.request("/projects", { cursor: "opaque/+==" })).resolves.toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe("https://timetracker.bbooster.io/api/v1/projects?cursor=opaque%2F%2B%3D%3D");
    expect(init).toMatchObject({ method: "GET", redirect: "error", cache: "no-store", headers: { Accept: "application/json", Authorization: "Bearer test-key" } });
    await expect(api.request("https://evil.example")).rejects.toMatchObject({ code: "invalid_request" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it.each(["", "key\nheader", "key\rheader", "key\u007f", " key"])("rejects invalid keys without a request", (token) => {
    const fetchImpl = vi.fn();
    expect(() => createTimeTrackerApiClient({ token, fetchImpl })).toThrow(TimeTrackerApiError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("honors a 60-second Retry-After and temporary network retries", async () => {
    const sleepImpl = vi.fn();
    const fetchImpl = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(new Response("secret upstream", { status: 429, headers: { "Retry-After": "60" } })).mockResolvedValueOnce(response({ data: [] }));
    await expect(createTimeTrackerApiClient({ token: "test-key", fetchImpl, sleepImpl }).request("/members")).resolves.toEqual({ data: [] });
    expect(sleepImpl.mock.calls).toEqual([[250], [60000]]);
  });

  it("honors HTTP-date Retry-After and fails closed for excessive waiting", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(AS_OF));
    const sleepImpl = vi.fn();
    const fetchImpl = vi.fn().mockResolvedValueOnce(new Response("", { status: 429, headers: { "retry-after": new Date(Date.now() + 60000).toUTCString() } })).mockResolvedValueOnce(response({}));
    await createTimeTrackerApiClient({ token: "test-key", fetchImpl, sleepImpl }).request("/company");
    expect(sleepImpl).toHaveBeenCalledWith(60000);
    const waitTooLong = vi.fn(async () => new Response("", { status: 429, headers: { "retry-after": "121" } }));
    await expect(createTimeTrackerApiClient({ token: "test-key", fetchImpl: waitTooLong, sleepImpl }).request("/company")).rejects.toMatchObject({ code: "upstream_rate_limited" });
    expect(waitTooLong).toHaveBeenCalledTimes(1);
  });

  it.each([400, 401, 403, 409, 413, 302])("never retries a permanent HTTP %s or exposes its raw body", async (status) => {
    const fetchImpl = vi.fn(async () => new Response("secret-key and upstream internals", { status }));
    const api = createTimeTrackerApiClient({ token: "secret-key", fetchImpl, sleepImpl: vi.fn() });
    const error = await api.request("/company").catch((value: Error) => value);
    expect(error).toBeInstanceOf(TimeTrackerApiError);
    expect(JSON.stringify(error) + error.message + error.stack).not.toContain("secret-key");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("does not retry redirect failures, malformed JSON or unknown thrown errors", async () => {
    for (const value of [new TypeError("fetch failed", { cause: new Error("unexpected redirect") }), new Error("secret-key")]) {
      const fetchImpl = vi.fn().mockRejectedValue(value);
      await expect(createTimeTrackerApiClient({ token: "secret-key", fetchImpl }).request("/company")).rejects.toMatchObject({ code: "upstream_unavailable" });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
    const fetchImpl = vi.fn(async () => new Response("secret-key invalid json"));
    await expect(createTimeTrackerApiClient({ token: "secret-key", fetchImpl }).request("/company")).rejects.toMatchObject({ code: "invalid_upstream_response" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("retries 5xx three times at most", async () => {
    const fetchImpl = vi.fn(async () => new Response("", { status: 503 }));
    const sleepImpl = vi.fn();
    await expect(createTimeTrackerApiClient({ token: "test-key", fetchImpl, sleepImpl }).request("/company")).rejects.toMatchObject({ code: "time_tracker_request_failed" });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleepImpl.mock.calls).toEqual([[250], [500]]);
  });

  it.each([[401, "time_tracker_authorization_failed"], [403, "time_tracker_permission_denied"]])("distinguishes invalid key and scope denial: %s", async (status, code) => {
    const api = createTimeTrackerApiClient({ token: "test-key", fetchImpl: vi.fn(async () => new Response("private upstream detail", { status: Number(status) })) });
    await expect(api.request("/company")).rejects.toMatchObject({ code, status });
  });

  it("bounds request duration, operation time, request count and body size", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(() => new Promise<Response>(() => undefined));
    const pending = expect(createTimeTrackerApiClient({ token: "test-key", fetchImpl, sleepImpl: vi.fn() }).request("/company")).rejects.toMatchObject({ code: "upstream_unavailable" });
    await vi.advanceTimersByTimeAsync(90000);
    await pending;
    const api = createTimeTrackerApiClient({ token: "test-key", fetchImpl: vi.fn(async () => response({})) });
    await vi.advanceTimersByTimeAsync(300000);
    await expect(api.request("/company")).rejects.toMatchObject({ code: "report_too_large" });
    const countApi = createTimeTrackerApiClient({ token: "test-key", fetchImpl: vi.fn(async () => response({})) });
    for (let i = 0; i < 500; i++) await countApi.request("/company");
    await expect(countApi.request("/company")).rejects.toMatchObject({ code: "report_too_large" });
    await expect(createTimeTrackerApiClient({ token: "test-key", fetchImpl: vi.fn(async () => new Response("{}", { headers: { "content-length": String(9 * 1024 * 1024) } })) }).request("/company")).rejects.toMatchObject({ code: "report_too_large" });
  });

  it("keeps the backend runtime independent from repository root src", () => {
    const source = readFileSync(new URL("../backend/src/timeTrackerApi.js", import.meta.url), "utf8");
    expect(source).not.toMatch(/(?:require\(|from\s+)["'][^"']*\.\.\/\.\.\/src\//);
  });
});
