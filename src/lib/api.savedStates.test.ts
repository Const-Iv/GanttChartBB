import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  buildSavedStateDownloadUrl,
  createSavedStateCaptureId,
  createCurrentSavedState,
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
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("creates a valid v4 UUID even when randomUUID is unavailable", () => {
    vi.stubGlobal("crypto", undefined);
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    expect(createSavedStateCaptureId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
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

  it("creates a server-current snapshot with one compact intent", async () => {
    const responsePayload = {
      capture: {
        id: "00000000-0000-4000-8000-000000000070",
        projectRevision: 7,
        viewRevision: 3,
        capturedAt: "2026-08-10T12:00:00.000Z",
        replayed: false,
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
    fetchMock.mockResolvedValueOnce(jsonResponse(responsePayload, 201));

    const result = await createCurrentSavedState({
      name: "Before release",
      captureId: "00000000-0000-4000-8000-000000000070",
      expectedProjectRevision: 7,
      projectId: "project-1",
    });

    expect(result).toMatchObject({
      item: { id: "save-1" },
      capture: { projectRevision: 7, viewRevision: 3, replayed: false },
      policy: { totalCount: 1 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/saves?projectId=project-1",
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
    const request = fetchMock.mock.calls[0]?.[1];
    const body = JSON.parse(String(request?.body)) as {
      name?: string;
      captureId?: string;
      expectedProjectRevision?: number;
      state?: unknown;
      viewState?: unknown;
      write?: unknown;
    };
    expect(body.name).toBe("Before release");
    expect(body.captureId).toBe("00000000-0000-4000-8000-000000000070");
    expect(body.expectedProjectRevision).toBe(7);
    expect(body).not.toHaveProperty("state");
    expect(body).not.toHaveProperty("viewState");
    expect(body).not.toHaveProperty("write");
    expect(String(request?.body).length).toBeLessThan(8 * 1024);
  });

  it("rejects an incomplete or mismatched capture result", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({
      item: {
        id: "save-1",
        name: "Incomplete",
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
      capture: {
        id: "different-capture-id",
        projectRevision: 2,
        viewRevision: 1,
        capturedAt: "2026-08-10T12:00:00.000Z",
        replayed: false,
      },
    }, 201));

    await expect(createCurrentSavedState({
      name: "Incomplete",
      captureId: "00000000-0000-4000-8000-000000000080",
      expectedProjectRevision: 2,
      projectId: "project-1",
    })).rejects.toMatchObject({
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
