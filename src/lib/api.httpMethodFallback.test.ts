import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deleteProject, saveProjectChanges, setProjectArchived, type ProjectChangesInput } from "@/lib/api";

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
  });
});
