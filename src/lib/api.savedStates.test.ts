import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadSavedState } from "@/lib/api";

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
    const workspace = { version: 2, state: { projectName: "Saved" } };
    fetchMock.mockResolvedValueOnce(jsonResponse({ payload: workspace }));

    await expect(loadSavedState("save/id", "project-1")).resolves.toEqual(workspace);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/saves/save%2Fid?projectId=project-1",
      expect.objectContaining({ credentials: "include" }),
    );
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
});
