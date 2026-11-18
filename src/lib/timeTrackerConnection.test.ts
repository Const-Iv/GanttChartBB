import { afterEach, describe, expect, it, vi } from "vitest";
import { loadTimeTrackerCatalog, loadTimeTrackerReport, requestTimeTrackerKeyPrompt, resolveTimeTrackerCompanionUrl, TimeTrackerConnectionError } from "./timeTrackerConnection";
const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const catalog = { source: "time-tracker", company: { id: "c", name: "Company", timezone: "UTC" }, projects: [{ id: "p", companyId: "c", name: "Project", archived: false }] };
const input = { projectId: "p", from: "2026-11-10", to: "2026-11-10", expectedCompanyId: "c", expectedTimezone: "UTC" };
const report = { source: "time-tracker", companyId: "c", companyTimezone: "UTC", projectId: "p", projectName: "Project", from: input.from, to: input.to, countedSeconds: 0, complete: true, rows: [] };
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("local Time Tracker client", () => {
  it("uses only the fixed local companion and sends selectors, never a key", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response(catalog)).mockResolvedValueOnce(response(report)).mockResolvedValueOnce(response({ status: "saved" })).mockResolvedValueOnce(response({ status: "cancelled" }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await loadTimeTrackerCatalog()).toEqual(catalog);
    expect(await loadTimeTrackerReport(input)).toEqual(report);
    expect(await requestTimeTrackerKeyPrompt()).toEqual({ status: "saved" });
    expect(await requestTimeTrackerKeyPrompt()).toEqual({ status: "cancelled" });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["http://127.0.0.1:47832/catalog", "http://127.0.0.1:47832/report", "http://127.0.0.1:47832/keychain/prompt", "http://127.0.0.1:47832/keychain/prompt"]);
    expect(fetchMock.mock.calls[1][1].body).toBe(JSON.stringify({ projectId: "p", from: input.from, to: input.to }));
    expect(fetchMock.mock.calls[2][1].body).toBe("{}");
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ credentials: "omit", cache: "no-store", redirect: "error" });
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain("expectedCompanyId");
  });

  it.each(["timedoctor", "unknown"])("validates report origin %s while preserving exact seconds and provider", async platformOrigin => {
    const startSec = Date.parse(`${input.from}T12:00:00Z`) / 1000;
    const slice = { id: "segment", sourceId: "source", startSec, endSec: startSec + 61, originalStartSec: startSec, originalEndSec: startSec + 61, seconds: 61, timeSource: "tracked", platformOrigin };
    const payload = { ...report, countedSeconds: 61, rows: [{ projectId: "p", projectName: "Project", memberId: "member", memberName: "Иван", memberEmail: "ivan@example.org", taskId: "task", taskName: "Task", date: input.from, seconds: 61, sources: [slice] }] };
    vi.stubGlobal("fetch", vi.fn(async () => response(payload)));
    if (platformOrigin === "unknown") {
      await expect(loadTimeTrackerReport(input)).rejects.toMatchObject({ code: "invalid_response" });
    } else {
      expect(await loadTimeTrackerReport(input)).toEqual(payload);
    }
  });

  it.each(["https://127.0.0.1:47832", "http://evil.example", "http://127.0.0.1:47832/path", "http://user:pass@localhost:47832", "http://localhost:47832?token=x", "http://localhost:47832#x"])("rejects unsafe companion URL: %s", url => {
    expect(() => resolveTimeTrackerCompanionUrl(url)).toThrow(TimeTrackerConnectionError);
  });

  it.each([
    { ...catalog, source: "time-doctor" }, { ...catalog, company: { ...catalog.company, timezone: "Bad/Zone" } },
    { ...catalog, projects: [{ ...catalog.projects[0], companyId: "foreign" }] },
    { ...catalog, projects: [catalog.projects[0], catalog.projects[0]] },
    { ...catalog, projects: [{ ...catalog.projects[0], archived: "false" }] },
  ])("rejects malformed catalog: %j", async value => {
    vi.stubGlobal("fetch", vi.fn(async () => response(value)));
    await expect(loadTimeTrackerCatalog()).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("strips unneeded private fields from the catalog", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ ...catalog, members: ["private"], tasks: ["private"], company: { ...catalog.company, revision: 1 }, projects: [{ ...catalog.projects[0], policy: { private: true } }] })));
    expect(await loadTimeTrackerCatalog()).toEqual(catalog);
  });

  it.each(["companyId", "companyTimezone", "projectId", "from", "to"])("rejects selector mismatch: %s", async name => {
    const patch: Record<string, string> = { companyId: "other", companyTimezone: "Etc/UTC", projectId: "other", from: "2026-11-09", to: "2026-11-11" };
    vi.stubGlobal("fetch", vi.fn(async () => response({ ...report, [name]: patch[name] })));
    await expect(loadTimeTrackerReport(input)).rejects.toMatchObject({ code: "selector_mismatch" });
  });

  it.each([{ ...report, complete: false }, { ...report, countedSeconds: 1 }, { ...report, source: "time-doctor" }, { ...report, rows: [{ bad: true }] }])("rejects incomplete or malformed reports", async value => {
    vi.stubGlobal("fetch", vi.fn(async () => response(value)));
    await expect(loadTimeTrackerReport(input)).rejects.toMatchObject({ code: "invalid_response" });
  });

  it.each(["time_tracker_token_missing", "time_tracker_permission_denied", "time_tracker_authorization_failed", "keychain_prompt_outcome_unknown"])("uses static safe error wording for %s", async code => {
    const fetchMock = vi.fn(async () => response({ error: { code, message: "secret-key and raw upstream body" } }, 403));
    vi.stubGlobal("fetch", fetchMock);
    const error = await requestTimeTrackerKeyPrompt().catch((value: Error) => value);
    expect(error).toBeInstanceOf(TimeTrackerConnectionError);
    if (!(error instanceof Error)) throw new Error("expected connection error");
    expect(error.message + error.stack).not.toContain("secret-key");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects unknown native outcomes and never automatically retries POST", async () => {
    const fetchMock = vi.fn(async () => response({ status: "saved", token: "unexpected" }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(requestTimeTrackerKeyPrompt()).rejects.toMatchObject({ code: "invalid_response" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("handles aborts and bounded timeouts without raw errors", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(() => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    const abort = expect(loadTimeTrackerReport(input, controller.signal)).rejects.toMatchObject({ code: "request_cancelled" });
    controller.abort();
    await abort;
    const timeout = expect(loadTimeTrackerReport(input)).rejects.toMatchObject({ code: "request_timeout" });
    await vi.advanceTimersByTimeAsync(330000);
    await timeout;
    const promptTimeout = expect(requestTimeTrackerKeyPrompt()).rejects.toMatchObject({ code: "request_timeout" });
    await vi.advanceTimersByTimeAsync(500000);
    await promptTimeout;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("bounds response sizes and sanitizes network or malformed JSON failures", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { headers: { "Content-Length": String(33 * 1024 * 1024) } })));
    await expect(loadTimeTrackerCatalog()).rejects.toMatchObject({ code: "response_too_large" });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("secret-key"); }));
    await expect(loadTimeTrackerCatalog()).rejects.toMatchObject({ code: "companion_unavailable" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("secret-key invalid JSON")));
    await expect(loadTimeTrackerCatalog()).rejects.toMatchObject({ code: "invalid_response" });
  });
});


describe("Time Tracker complete long periods", () => {
  it("loads consecutive 93-day parts and validates the assembled period", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const part = JSON.parse(init.body as string);
      return response({ ...report, from: part.from, to: part.to });
    });
    vi.stubGlobal("fetch", fetchMock);
    const whole = await loadTimeTrackerReport({ ...input, from: "2026-01-01", to: "2026-07-31" });
    expect(whole).toMatchObject({ from: "2026-01-01", to: "2026-07-31", countedSeconds: 0, complete: true });
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body as string))).toEqual([
      { projectId: "p", from: "2026-01-01", to: "2026-04-03" },
      { projectId: "p", from: "2026-04-04", to: "2026-07-05" },
      { projectId: "p", from: "2026-07-06", to: "2026-07-31" },
    ]);
  });
  it("fails the whole period when a later part fails, without returning partial rows", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ ...report, from: "2026-01-01", to: "2026-04-03" })).mockResolvedValueOnce(response({ error: { code: "upstream_changed" } }, 409));
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadTimeTrackerReport({ ...input, from: "2026-01-01", to: "2026-07-31" })).rejects.toMatchObject({ code: "upstream_changed" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
