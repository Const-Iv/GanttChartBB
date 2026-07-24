import { afterEach, describe, expect, it, vi } from "vitest";
import {
  loadTimeDoctorCompanionCatalog,
  loadTimeDoctorCompanionReport,
  resolveTimeDoctorCompanionUrl,
  TimeDoctorCompanionError,
} from "./timeDoctorCompanion";

afterEach(() => vi.unstubAllGlobals());

describe("timeDoctorCompanion browser client", () => {
  it("accepts only HTTP loopback companion URLs", () => {
    expect(resolveTimeDoctorCompanionUrl("http://localhost:47831")).toBe("http://localhost:47831");
    expect(resolveTimeDoctorCompanionUrl("http://127.0.0.1:47831")).toBe("http://127.0.0.1:47831");
    expect(() => resolveTimeDoctorCompanionUrl("https://example.com")).toThrow(
      expect.objectContaining({ code: "invalid_companion_url" })
    );
    expect(() => resolveTimeDoctorCompanionUrl("https://localhost:47831")).toThrow(
      expect.objectContaining({ code: "invalid_companion_url" })
    );
  });

  it("loads the project catalog without credentials in the request", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          companies: [{ id: "c1", name: "Company", timezone: "Asia/Qatar" }],
          projects: [{ id: "p1", name: "Project", companyId: "c1", archived: false }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(loadTimeDoctorCompanionCatalog()).resolves.toMatchObject({
      projects: [{ id: "p1" }],
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:47831/catalog",
      expect.objectContaining({ cache: "no-store" })
    );
    const requestInit = fetchMock.mock.calls[0][1] as RequestInit;
    expect(requestInit.headers).not.toHaveProperty("Authorization");
  });

  it("sends only report selectors to the loopback companion", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          companyId: "c1",
          companyTimezone: "Asia/Qatar",
          projectId: "p1",
          projectName: "Project",
          from: "2026-07-22",
          to: "2026-07-22",
          rows: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    await loadTimeDoctorCompanionReport({
      companyId: "c1",
      projectId: "p1",
      from: "2026-07-22",
      to: "2026-07-22",
    });

    expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))).toEqual({
      companyId: "c1",
      projectId: "p1",
      from: "2026-07-22",
      to: "2026-07-22",
    });
  });

  it("explains an authenticated account with no API-visible companies", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ companies: [], projects: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    await expect(loadTimeDoctorCompanionCatalog()).rejects.toMatchObject({
      code: "no_accessible_companies",
      message: expect.stringContaining("Premium/Open API"),
    });
  });

  it("rejects an invalid company timezone before the dialog can use it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            companies: [{ id: "c1", name: "Company", timezone: "Not/A_Timezone" }],
            projects: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    await expect(loadTimeDoctorCompanionCatalog()).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("rejects a report for different selectors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            companyId: "c1",
            companyTimezone: "Asia/Qatar",
            projectId: "p1",
            projectName: "Project",
            from: "2026-07-21",
            to: "2026-07-22",
            rows: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );
    await expect(
      loadTimeDoctorCompanionReport({
        companyId: "c1",
        projectId: "p1",
        from: "2026-07-22",
        to: "2026-07-22",
      })
    ).rejects.toMatchObject({ code: "selector_mismatch" });
  });

  it("rejects malformed report rows at the browser boundary", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            companyId: "c1",
            companyTimezone: "Asia/Qatar",
            projectId: "p1",
            projectName: "Project",
            from: "2026-07-22",
            to: "2026-07-22",
            rows: [{ projectId: "p1", timeSeconds: 60 }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );
    await expect(
      loadTimeDoctorCompanionReport({
        companyId: "c1",
        projectId: "p1",
        from: "2026-07-22",
        to: "2026-07-22",
      })
    ).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("returns a safe actionable error when loopback is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(loadTimeDoctorCompanionCatalog()).rejects.toMatchObject({
      code: "companion_unavailable",
    } satisfies Partial<TimeDoctorCompanionError>);
  });
});
