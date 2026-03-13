import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createProject,
  deleteProject,
  saveProjectChanges,
  saveProjectState,
  setProjectArchived,
  type ProjectChangesInput,
} from "@/lib/api";
import { createInitialSnapshot } from "@/lib/initialState";
import { createDefaultPersistedProjectViewState } from "@/lib/projectViewState";

const jsonResponse = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const emptyResponse = (status: number) => new Response(null, { status });

describe("api method fallback", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("retries archive toggle via POST method override when PATCH is blocked", async () => {
    fetchMock
      .mockResolvedValueOnce(emptyResponse(405))
      .mockResolvedValueOnce(
        jsonResponse({
          item: {
            id: "project-1",
            name: "Demo",
            startDate: "2026-03-02T00:00:00.000Z",
            archivedAt: "2026-03-02T10:00:00.000Z",
            updatedAt: "2026-03-02T10:00:00.000Z",
          },
        })
      );

    const result = await setProjectArchived("project-1", true);

    expect(result?.id).toBe("project-1");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/projects/project-1");
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("PATCH");
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/projects/project-1?_method=PATCH");
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("POST");
    const headers = new Headers(fetchMock.mock.calls[1]?.[1]?.headers);
    expect(headers.get("x-http-method-override")).toBe("PATCH");
  });

  it("retries project deletion via POST method override when DELETE is blocked", async () => {
    fetchMock.mockResolvedValueOnce(emptyResponse(405)).mockResolvedValueOnce(jsonResponse({ success: true }));

    const ok = await deleteProject("project-2");

    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/projects/project-2");
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("DELETE");
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/projects/project-2?_method=DELETE");
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("POST");
    const headers = new Headers(fetchMock.mock.calls[1]?.[1]?.headers);
    expect(headers.get("x-http-method-override")).toBe("DELETE");
  });

  it("retries incremental save via POST method override when PATCH is blocked", async () => {
    fetchMock.mockResolvedValueOnce(emptyResponse(405)).mockResolvedValueOnce(jsonResponse({ ok: true }));
    const payload: ProjectChangesInput = {
      project: {
        name: "Fallback test",
        startDate: new Date("2026-03-02T00:00:00.000Z"),
        viewState: {
          ...createDefaultPersistedProjectViewState(new Date("2026-03-02T00:00:00.000Z")),
          showCriticalPathVisuals: false,
        },
      },
      changes: {},
    };

    await saveProjectChanges(payload, "project-3");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/state?projectId=project-3");
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("PATCH");
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/state?projectId=project-3&_method=PATCH");
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("POST");
    const headers = new Headers(fetchMock.mock.calls[1]?.[1]?.headers);
    expect(headers.get("x-http-method-override")).toBe("PATCH");
    const requestBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(requestBody.project.viewState.showCriticalPathVisuals).toBe(false);
  });

  it("sends full state save with persisted viewState payload", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

    const snapshot = createInitialSnapshot();
    const viewState = {
      ...createDefaultPersistedProjectViewState(snapshot.projectStartDate),
      activeTab: "analytics" as const,
      showCriticalPathVisuals: false,
    };

    await saveProjectState(snapshot, viewState, "project-5");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/state?projectId=project-5");
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("PUT");
    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody.viewState.activeTab).toBe("analytics");
    expect(requestBody.viewState.showCriticalPathVisuals).toBe(false);
  });

  it("creates project placeholder via POST before opening workspace", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        item: {
          id: "project-4",
          name: "Created",
          startDate: "2026-03-02T00:00:00.000Z",
          archivedAt: null,
          updatedAt: "2026-03-02T10:00:00.000Z",
        },
      }, 201)
    );

    const result = await createProject({
      id: "project-4",
      name: "Created",
      startDate: new Date("2026-03-02T00:00:00.000Z"),
    });

    expect(result?.id).toBe("project-4");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/projects");
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("POST");
    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody.id).toBe("project-4");
    expect(requestBody.name).toBe("Created");
  });
});
