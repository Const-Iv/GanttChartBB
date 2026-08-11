import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildSavedStateDownloadUrl,
  captureSavedState,
  loadSavedState,
  preflightSavedStateDownload,
} from "@/lib/api";

const jsonResponse = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("saved-state API client", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads the saved workspace and encodes its id", async () => {
    const workspace = { version: 3, state: { projectName: "Saved" } };
    fetchMock.mockResolvedValueOnce(jsonResponse(workspace));

    await expect(loadSavedState("save/id", "project-1")).resolves.toEqual(workspace);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/saves/save%2Fid/workspace?projectId=project-1",
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("builds a direct authenticated download URL without loading the workspace", () => {
    expect(buildSavedStateDownloadUrl("save/id", "project/1")).toBe(
      "/api/saves/save%2Fid/download?projectId=project%2F1",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preflights a direct download without reading the workspace body", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(preflightSavedStateDownload("save/id", "project/1")).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/saves/save%2Fid/download?projectId=project%2F1",
      expect.objectContaining({ method: "HEAD", credentials: "include" }),
    );
  });

  it("keeps an actionable download preflight error", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: "Сохранение не найдено.", code: "SAVED_STATE_NOT_FOUND" }, 404),
    );

    await expect(preflightSavedStateDownload("missing", "project-1")).rejects.toMatchObject({
      message: "Сохранение не найдено.",
      code: "SAVED_STATE_NOT_FOUND",
      status: 404,
    });
  });

  it("captures the current state and named snapshot in one write request", async () => {
    const responsePayload = {
      acknowledgment: {
        ok: true,
        changeId: "change-from-request",
        applied: true,
        projectRevision: 7,
        viewRevision: 3,
      },
      item: {
        id: "save-1",
        name: "Before release",
        createdAt: "2026-08-10T12:00:00.000Z",
        isPinned: false,
        pinnedAt: null,
      },
      replacedItem: null,
      policy: {
        status: "active",
        enabledAt: "2026-08-10T10:00:00.000Z",
        ordinaryLimit: 20,
        pinnedLimit: 10,
        ordinaryCount: 1,
        pinnedCount: 0,
        totalCount: 1,
      },
    };
    fetchMock.mockImplementationOnce(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { write?: { changeId?: string } };
      return jsonResponse({
        ...responsePayload,
        acknowledgment: { ...responsePayload.acknowledgment, changeId: body.write?.changeId },
      }, 201);
    });
    const snapshot = {
      projectName: "Capture",
      projectStartDate: new Date("2026-08-10T00:00:00.000Z"),
      groups: [],
      roles: [],
      tasksData: [],
      taskTypes: [],
      workNorms: [],
      resources: [],
      resourceRates: [],
      resourceLoads: [],
      resourcePayments: [],
      serviceExpenses: [],
      assignments: [],
      resourceCalendars: [],
      reportingPeriods: [],
      epicTemplates: [],
      weeklyProfile: null,
      weeklyReportHistory: [],
      weeklyReportLineConfig: [],
    } as Parameters<typeof captureSavedState>[1];

    const result = await captureSavedState(
      "Before release",
      snapshot,
      null,
      { baseProjectRevision: 6, baseViewRevision: 3 },
      "project-1",
    );

    expect(result).toMatchObject({
      item: { id: "save-1" },
      acknowledgment: { projectRevision: 7, viewRevision: 3 },
      policy: { totalCount: 1 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/saves/capture?projectId=project-1",
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
    const request = fetchMock.mock.calls[0]?.[1];
    const body = JSON.parse(String(request?.body)) as {
      name?: string;
      state?: { projectName?: string };
      write?: { changeId?: string; baseProjectRevision?: number; baseViewRevision?: number };
    };
    expect(body.name).toBe("Before release");
    expect(body.state?.projectName).toBe("Capture");
    expect(body.write?.changeId).toEqual(expect.any(String));
    expect(body.write?.baseProjectRevision).toBe(6);
    expect(body.write?.baseViewRevision).toBe(3);
    expect(result.acknowledgment.changeId).toBe(body.write?.changeId);
  });

  it("rejects an incomplete capture result after validating its acknowledgment", async () => {
    fetchMock.mockImplementationOnce(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { write?: { changeId?: string } };
      return jsonResponse({
        acknowledgment: {
          ok: true,
          changeId: body.write?.changeId,
          applied: true,
          projectRevision: 2,
          viewRevision: 1,
        },
      }, 201);
    });

    await expect(captureSavedState("Incomplete", {
      projectName: "Incomplete",
      projectStartDate: new Date("2026-08-10T00:00:00.000Z"),
      groups: [],
      roles: [],
      tasksData: [],
      taskTypes: [],
      workNorms: [],
      resources: [],
      resourceRates: [],
      resourceLoads: [],
      resourcePayments: [],
      serviceExpenses: [],
      assignments: [],
      resourceCalendars: [],
      reportingPeriods: [],
      epicTemplates: [],
      weeklyProfile: null,
      weeklyReportHistory: [],
      weeklyReportLineConfig: [],
    }, null, { baseProjectRevision: 1, baseViewRevision: 0 }, "project-1")).rejects.toMatchObject({
      code: "SAVED_STATE_INVALID_RESPONSE",
      status: 201,
    });
  });

  it("keeps an actionable backend error instead of returning null", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: "Сохранение повреждено.", code: "SAVED_STATE_PAYLOAD_INVALID" }, 500),
    );

    await expect(loadSavedState("save-1", "project-1")).rejects.toMatchObject({
      message: "Сохранение повреждено.",
      code: "SAVED_STATE_PAYLOAD_INVALID",
      status: 500,
    });
  });

  it("rejects an incomplete success response", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

    await expect(loadSavedState("save-1", "project-1")).rejects.toMatchObject({
      code: "SAVED_STATE_INVALID_RESPONSE",
    });
  });

  it("maps malformed raw JSON to a saved-state payload error", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("{broken", { status: 200, headers: { "Content-Type": "application/json" } }),
    );

    await expect(loadSavedState("save-1", "project-1")).rejects.toMatchObject({
      code: "SAVED_STATE_PAYLOAD_INVALID",
      status: 200,
    });
  });
});
