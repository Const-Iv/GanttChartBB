import { afterEach, describe, expect, it, vi } from "vitest";
import {
  connectTimeDoctor,
  disconnectTimeDoctor,
  getTimeDoctorConnectionStatus,
  loadTimeDoctorCatalog,
  loadTimeDoctorReport,
  TimeDoctorConnectionClientError,
} from "./timeDoctorConnection";

afterEach(() => vi.unstubAllGlobals());

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json" },
});

describe("personal Time Doctor server client", () => {
  it("uses the authenticated API for status, connect, catalog, report, and disconnect", async () => {
    const token = "test-browser-token-must-not-persist";
    const reportInput = {
      companyId: "company-1",
      projectId: "project-1",
      from: "2026-07-01",
      to: "2026-07-02",
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ status: "disconnected" }))
      .mockResolvedValueOnce(jsonResponse({
        status: "connected",
        authType: "legacy_jwt",
        accountLabel: "Work",
        lastVerifiedAt: "2026-07-29T12:00:00.000Z",
      }))
      .mockResolvedValueOnce(jsonResponse({
        companies: [{ id: "company-1", name: "Company", timezone: "UTC" }],
        projects: [{ id: "project-1", name: "Project", companyId: "company-1", archived: false }],
      }))
      .mockResolvedValueOnce(jsonResponse({
        ...reportInput,
        companyTimezone: "UTC",
        projectName: "Project",
        rows: [],
      }))
      .mockResolvedValueOnce(jsonResponse({ status: "disconnected" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getTimeDoctorConnectionStatus()).resolves.toEqual({ status: "disconnected" });
    await expect(connectTimeDoctor({ token, accountLabel: "Work" })).resolves.toMatchObject({ status: "connected" });
    await expect(loadTimeDoctorCatalog()).resolves.toMatchObject({ projects: [{ id: "project-1" }] });
    await expect(loadTimeDoctorReport(reportInput)).resolves.toMatchObject({ projectId: "project-1", rows: [] });
    await expect(disconnectTimeDoctor()).resolves.toEqual({ status: "disconnected" });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/time-doctor/connection",
      "/api/time-doctor/connection",
      "/api/time-doctor/catalog",
      "/api/time-doctor/report",
      "/api/time-doctor/connection",
    ]);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init).toEqual(expect.objectContaining({ credentials: "include" }));
    }
    expect(fetchMock.mock.calls[1][1]).toEqual(expect.objectContaining({
      method: "PUT",
      body: JSON.stringify({ token, accountLabel: "Work" }),
    }));
    expect(fetchMock.mock.calls[3][1]).toEqual(expect.objectContaining({
      method: "POST",
      body: JSON.stringify(reportInput),
    }));
    expect(fetchMock.mock.calls[4][1]).toEqual(expect.objectContaining({ method: "DELETE" }));
    expect(JSON.stringify(fetchMock.mock.calls.filter((_, index) => index !== 1))).not.toContain(token);
  });

  it("maps only the structured public API error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({
      error: { code: "reconnect_required", message: "Подключите токен заново." },
      ignored: "internal detail",
    }, 409)));

    await expect(loadTimeDoctorCatalog()).rejects.toEqual(expect.objectContaining({
      name: "TimeDoctorConnectionClientError",
      code: "reconnect_required",
      status: 409,
      message: "Подключите токен заново.",
    } satisfies Partial<TimeDoctorConnectionClientError>));
  });

  it("rejects malformed status and selector-mismatched report payloads", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(jsonResponse({ status: "unknown" }))
      .mockResolvedValueOnce(jsonResponse({
        companyId: "company-1",
        companyTimezone: "UTC",
        projectId: "project-1",
        projectName: "Project",
        from: "2026-06-30",
        to: "2026-07-02",
        rows: [],
      })));

    await expect(getTimeDoctorConnectionStatus()).rejects.toMatchObject({ code: "invalid_response" });
    await expect(loadTimeDoctorReport({
      companyId: "company-1",
      projectId: "project-1",
      from: "2026-07-01",
      to: "2026-07-02",
    })).rejects.toMatchObject({ code: "selector_mismatch" });
  });
});
