import { afterEach, describe, expect, it, vi } from "vitest";
import http from "node:http";
import {
  CompanionError,
  createTimeDoctorApiClient,
  extractApiItems,
  flattenWorklog,
  loadCatalog,
  loadReport,
  splitDateRange,
  splitRecordByLocalDate,
} from "./time-doctor-companion-lib.mjs";
import { createCompanionServer } from "./time-doctor-companion.mjs";

const servers: Array<ReturnType<typeof createCompanionServer>> = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve()))));
});

describe("Time Doctor companion core", () => {
  it("loads companies from the same authorization seam as Agent_Const", async () => {
    const api = {
      request: vi.fn(async (path: string) => {
        if (path === "/authorization") {
          return { data: { companies: [{ id: "c1", name: "Company", companyTimezone: "Asia/Qatar" }] } };
        }
        if (path === "/projects") {
          return { data: [
            { id: "p1", name: "Active", deleted: false },
            { id: "p2", name: "Deleted", deleted: true },
          ] };
        }
        throw new Error(`unexpected path: ${path}`);
      }),
    };

    await expect(loadCatalog({ api })).resolves.toEqual({
      companies: [{ id: "c1", name: "Company", timezone: "Asia/Qatar" }],
      projects: [{ id: "p1", name: "Active", companyId: "c1", archived: false }],
    });
    expect(api.request).toHaveBeenNthCalledWith(1, "/authorization", {
      "task-project-names": true,
      "has-managed-screencasts": true,
    });
    expect(api.request).not.toHaveBeenCalledWith("/companies");
  });

  it("falls back to companies when authorization returns no visible companies", async () => {
    const api = {
      request: vi.fn(async (path: string) => {
        if (path === "/authorization") return { data: { companies: [] } };
        if (path === "/companies") return { data: [{ id: "c1", name: "Company", timezone: "UTC" }] };
        if (path === "/projects") return { data: [] };
        throw new Error(`unexpected path: ${path}`);
      }),
    };

    await expect(loadCatalog({ api })).resolves.toEqual({
      companies: [{ id: "c1", name: "Company", timezone: "UTC" }],
      projects: [],
    });
    expect(api.request).toHaveBeenCalledWith("/companies");
  });

  it("rejects a malformed authorization catalog without partial fallback", async () => {
    const api = { request: vi.fn(async () => ({ data: { companies: {} } })) };

    await expect(loadCatalog({ api })).rejects.toMatchObject({
      code: "invalid_upstream_response",
    });
    expect(api.request).toHaveBeenCalledTimes(1);
  });

  it("rejects an invalid company timezone before returning the catalog", async () => {
    const api = {
      request: vi.fn(async (path: string) => {
        if (path === "/authorization") {
          return { data: { companies: [{ id: "c1", name: "Company", timezone: "Not/A_Timezone" }] } };
        }
        throw new Error(`unexpected path: ${path}`);
      }),
    };

    await expect(loadCatalog({ api })).rejects.toMatchObject({
      code: "invalid_upstream_response",
    });
    expect(api.request).toHaveBeenCalledTimes(1);
  });

  it("accepts both flat and nested worklog payloads", () => {
    expect(flattenWorklog({ data: [{ id: "a" }] })).toEqual([{ id: "a" }]);
    expect(flattenWorklog({ data: [[{ id: "a" }], [{ id: "b" }]] })).toEqual([{ id: "a" }, { id: "b" }]);
    expect(() => flattenWorklog({ data: [[{ id: "a" }], { id: "b" }] })).toThrow(CompanionError);
  });

  it("rejects unknown non-empty list envelopes", () => {
    expect(() => extractApiItems({ result: [{ id: "a" }] })).toThrow("неизвестный формат списка");
  });

  it("chunks inclusive ranges into no more than seven days", () => {
    expect(splitDateRange("2026-07-01", "2026-07-15")).toEqual([
      { from: "2026-07-01", to: "2026-07-07" },
      { from: "2026-07-08", to: "2026-07-14" },
      { from: "2026-07-15", to: "2026-07-15" },
    ]);
  });

  it("splits a worklog interval at company-local midnight", () => {
    expect(
      splitRecordByLocalDate({ start: "2026-07-22T20:59:30.000Z", seconds: 90, timeZone: "Asia/Qatar" })
    ).toEqual([
      { date: "2026-07-22", seconds: 30 },
      { date: "2026-07-23", seconds: 60 },
    ]);
    expect(
      splitRecordByLocalDate({ start: "2026-07-22T20:59:59.500Z", seconds: 1, timeZone: "Asia/Qatar" })
        .reduce((sum, item) => sum + item.seconds, 0)
    ).toBe(1);
  });

  it("filters exact projectId and aggregates equal task/user/date rows", async () => {
    const api = {
      request: vi.fn(async (path: string) => {
        if (path === "/users") return { data: [{ id: "u1", name: "Иван" }] };
        return {
          data: [[
            { projectId: "p1", projectName: "Старое имя", userId: "u1", taskId: "t1", taskName: "Задача", start: "2026-07-22T08:00:00.000Z", time: 120 },
            { projectId: "p1", projectName: "Старое имя", userId: "u1", taskId: "t1", taskName: "Задача", start: "2026-07-22T09:00:00.000Z", time: 60 },
            { projectId: "p2", projectName: "Другой", userId: "u1", taskId: "t2", taskName: "Чужая", start: "2026-07-22T10:00:00.000Z", time: 999 },
          ]],
        };
      }),
    };
    const result = await loadReport({
      api,
      catalog: {
        companies: [{ id: "c1", name: "Company", timezone: "Asia/Qatar" }],
        projects: [
          { id: "p1", name: "Проект", companyId: "c1", archived: false },
          { id: "p2", name: "Другой", companyId: "c1", archived: false },
        ],
      },
      companyId: "c1",
      projectId: "p1",
      from: "2026-07-22",
      to: "2026-07-22",
    });
    expect(result.rows).toEqual([
      expect.objectContaining({ projectId: "p1", projectName: "Проект", taskId: "t1", timeSeconds: 180 }),
    ]);
  });

  it("fails atomically when one selected-project record is malformed", async () => {
    const api = {
      request: vi.fn(async (path: string) => {
        if (path === "/users") return { data: [{ id: "u1", name: "Иван" }] };
        return { data: [[
          { projectId: "p1", userId: "u1", taskName: "Valid", start: "2026-07-22T08:00:00.000Z", time: 60 },
          { projectId: "p1", userId: "u1", taskName: "Broken", start: "bad-date", time: 60 },
        ]] };
      }),
    };
    await expect(loadReport({
      api,
      catalog: {
        companies: [{ id: "c1", name: "Company", timezone: "Asia/Qatar" }],
        projects: [{ id: "p1", name: "Проект", companyId: "c1", archived: false }],
      },
      companyId: "c1",
      projectId: "p1",
      from: "2026-07-22",
      to: "2026-07-22",
    })).rejects.toMatchObject({ code: "invalid_upstream_response" });
  });

  it("rejects oversized ranges before loading users or worklogs", async () => {
    const api = { request: vi.fn() };
    await expect(loadReport({
      api,
      catalog: {
        companies: [{ id: "c1", name: "Company", timezone: "Asia/Qatar" }],
        projects: [{ id: "p1", name: "Проект", companyId: "c1", archived: false }],
      },
      companyId: "c1",
      projectId: "p1",
      from: "2026-01-01",
      to: "2026-07-22",
    })).rejects.toMatchObject({ code: "range_too_large" });
    expect(api.request).not.toHaveBeenCalled();
  });

  it("retries 429 without exposing the token", async () => {
    const sleepImpl = vi.fn();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 429 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }));
    const api = createTimeDoctorApiClient({ token: "JWT secret-token", fetchImpl, sleepImpl });
    await expect(api.request("/companies")).resolves.toEqual({ data: [] });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][1]?.headers.Authorization).toBe("JWT secret-token");
    expect(sleepImpl).toHaveBeenCalledWith(250);
  });
});

describe("Time Doctor companion HTTP boundary", () => {
  it("rejects invalid Origin and Host before reading Keychain", async () => {
    const tokenReader = vi.fn(async () => "secret");
    const server = createCompanionServer({
      port: 0,
      allowedOrigins: ["https://vibe.bbooster.io"],
      allowAnyLoopbackPort: true,
      tokenReader,
    });
    servers.push(server);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("missing address");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const originResponse = await fetch(`${baseUrl}/catalog`, { headers: { Origin: "https://evil.example" } });
    expect(originResponse.status).toBe(403);
    expect(tokenReader).not.toHaveBeenCalled();

    const hostStatus = await new Promise<number>((resolve, reject) => {
      const request = http.request(
        {
          host: "127.0.0.1",
          port: address.port,
          path: "/catalog",
          headers: { Origin: "https://vibe.bbooster.io", Host: "evil.example" },
        },
        response => {
          response.resume();
          response.on("end", () => resolve(response.statusCode || 0));
        }
      );
      request.on("error", reject);
      request.end();
    });
    expect(hostStatus).toBe(403);
    expect(tokenReader).not.toHaveBeenCalled();

    const unknownResponse = await fetch(`${baseUrl}/unknown`, {
      headers: { Origin: "https://vibe.bbooster.io" },
    });
    expect(unknownResponse.status).toBe(404);
    expect(tokenReader).not.toHaveBeenCalled();

    const wrongMethodResponse = await fetch(`${baseUrl}/catalog`, {
      method: "POST",
      headers: { Origin: "https://vibe.bbooster.io" },
    });
    expect(wrongMethodResponse.status).toBe(404);
    expect(tokenReader).not.toHaveBeenCalled();

    const invalidBodyResponse = await fetch(`${baseUrl}/report`, {
      method: "POST",
      headers: { Origin: "https://vibe.bbooster.io", "Content-Type": "application/json" },
      body: "not-json",
    });
    expect(invalidBodyResponse.status).toBe(400);
    expect(tokenReader).toHaveBeenCalledTimes(1);
  });
});
