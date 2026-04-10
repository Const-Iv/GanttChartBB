import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadPastPeriodDataset } from "@/lib/api";

const jsonResponse = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("loadPastPeriodDataset", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("возвращает мягкую ошибку с деталями, если dataset-файлы отсутствуют", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: "Dataset file not found: analysis.md" }, 404))
      .mockResolvedValueOnce(jsonResponse({ error: "Dataset file not found: tech.csv" }, 404));

    const result = await loadPastPeriodDataset();

    expect(result.dataset).toBeNull();
    expect(result.errorSummary).toBe("Dataset прошлых циклов не подключен. Сверка с анализом недоступна.");
    expect(result.errorDetails).toEqual([
      "Backend /api/past-period: Dataset file not found: analysis.md",
      "Next API /api/past-period: Dataset file not found: tech.csv",
    ]);
  });

  it("использует fallback route, если backend route недоступен", async () => {
    fetchMock
      .mockRejectedValueOnce(new Error("connect ECONNREFUSED"))
      .mockResolvedValueOnce(
        jsonResponse({
          analysisMarkdown: "# Analysis",
          techWorksCsv: "group,task",
          meta: { source: "next-api" },
        })
      );

    const result = await loadPastPeriodDataset();

    expect(result.errorSummary).toBeNull();
    expect(result.errorDetails).toEqual([]);
    expect(result.dataset).toEqual({
      analysisMarkdown: "# Analysis",
      techWorksCsv: "group,task",
      meta: { source: "next-api" },
    });
  });
});
