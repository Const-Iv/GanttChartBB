import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  applyPeriodReplan,
  getPeriodReplanRollbackAvailability,
  hoursDraftRequest,
  previewHoursImport,
  rollbackPeriodReplan,
  createScenario,
  createScenarioAtProjectRevision,
  createProject,
  deleteProject,
  applyPreflightedProjectWorkspaceText,
  listScenarios,
  preflightProjectWorkspaceText,
  restoreProjectWorkspace,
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
    vi.unstubAllEnvs();
  });

  it("compresses a large personal draft and both reviewed writes without changing the payload", async () => {
    const decisions = "Решение по задаче и сотруднику ".repeat(31000);
    const draft = { report: { decisions }, pending: { signature: "review-1" } };
    const changes: ProjectChangesInput = {
      project: { name: "Review", startDate: null }, changes: {},
      write: { changeId: "review-1", baseProjectRevision: 7 },
      importOperation: { type: "apply", kind: "time-tracker", entry: {
        id: "review-1", kind: "time-tracker", importedAt: new Date("2026-12-24T12:00:00Z"),
        sourceHash: null, sourceFileName: decisions, previewHours: 1, actualHours: 1,
        previewAccruedAmount: 15, actualAccruedAmount: 15, previewPaidAmount: null, actualPaidAmount: null,
        appliedRevision: null, rollbackAvailable: false,
      } },
    };
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))
      .mockResolvedValueOnce(jsonResponse({ error: "Rejected preview" }, 409))
      .mockResolvedValueOnce(jsonResponse({ ok: true, changeId: "review-1", applied: true, projectRevision: 8, viewRevision: 2 }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    await hoursDraftRequest("project", "PUT", "draft", draft);
    await expect(previewHoursImport(changes, "project")).rejects.toThrow("Rejected preview");
    await saveProjectChanges(changes, "project", { transportFallback: false });
    await hoursDraftRequest("project", "DELETE", "draft");
    const bodies = [];
    for (const [, request] of fetchMock.mock.calls.slice(0, 3)) {
      expect(new Headers(request?.headers).get("content-encoding")).toBe("gzip");
      const compressed = request?.body as ArrayBuffer;
      expect(compressed.byteLength).toBeLessThan(1024 * 1024);
      bodies.push(JSON.parse(await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"))).text()));
    }
    expect(bodies[0]).toEqual(draft);
    expect(bodies[1].importOperation.entry.sourceFileName).toEqual(decisions);
    expect(bodies[2]).toEqual(bodies[1]);
    expect(fetchMock.mock.calls[3][1]?.body).toBeUndefined();
  });

  it("does not repeat an uncertain incremental save when transport fallback is disabled", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(saveProjectChanges({ write: { changeId: "time-tracker-once", baseProjectRevision: 7 }, project: { name: "Demo", startDate: null }, changes: {} }, "project-1", { transportFallback: false })).rejects.toThrow("fetch failed");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("PATCH");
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
    fetchMock
      .mockResolvedValueOnce(emptyResponse(405))
      .mockImplementationOnce(async (_url, init) => {
        const requestBody = JSON.parse(String(init?.body));
        return jsonResponse({
          ok: true,
          changeId: requestBody.write.changeId,
          applied: true,
          projectRevision: 4,
          viewRevision: 2,
        });
      });
    const payload: ProjectChangesInput = {
      write: {
        changeId: "business-intent-fallback",
        baseProjectRevision: 3,
        baseViewRevision: 1,
        businessTouched: true,
      },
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
    expect(requestBody.write.changeId).toBe("business-intent-fallback");
    expect(requestBody.write.businessTouched).toBe(true);
  });

  it("serializes import transaction metadata through the same PATCH fallback", async () => {
    fetchMock
      .mockResolvedValueOnce(emptyResponse(405))
      .mockImplementationOnce(async (_url, init) => {
        const requestBody = JSON.parse(String(init?.body));
        return jsonResponse({
          ok: true,
          changeId: requestBody.write.changeId,
          applied: true,
          projectRevision: 8,
          viewRevision: 2,
        });
      });
    const importedAt = new Date("2026-07-31T08:00:00.000Z");
    await saveProjectChanges({
      write: { changeId: "apply-import", baseProjectRevision: 7 },
      project: { name: "Import", startDate: new Date("2026-07-01") },
      changes: { resourcePayments: { delete: ["old-payment"] } },
      importOperation: {
        type: "apply",
        kind: "payment-csv",
        entry: {
          id: "import-1",
          kind: "payment-csv",
          importedAt,
          sourceHash: null,
          sourceFileName: "payments.csv",
          previewHours: null,
          actualHours: null,
          previewAccruedAmount: null,
          actualAccruedAmount: null,
          previewPaidAmount: 10,
          actualPaidAmount: 10,
          appliedRevision: null,
          rollbackAvailable: false,
        },
      },
    }, "project-import");

    const requestBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(requestBody.importOperation).toMatchObject({
      type: "apply",
      kind: "payment-csv",
      entry: { id: "import-1", importedAt: importedAt.toISOString() },
    });
    expect(requestBody.write.baseProjectRevision).toBe(7);
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/state?projectId=project-import&_method=PATCH");
  });

  it("serializes project WIP policy through incremental autosave", async () => {
    fetchMock.mockImplementationOnce(async (_url, init) => {
      const requestBody = JSON.parse(String(init?.body));
      return jsonResponse({
        ok: true,
        changeId: requestBody.write.changeId,
        applied: true,
        projectRevision: 9,
        viewRevision: 2,
      });
    });

    await saveProjectChanges({
      project: {
        name: "WIP policy",
        startDate: new Date("2026-08-11T00:00:00.000Z"),
        planningPolicy: {
          activeBlockLimitPerResource: 6,
          source: "period_replan",
          sourceScenarioId: null,
        },
      },
      changes: {},
    } as ProjectChangesInput, "project-wip-policy");

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody.project.planningPolicy).toEqual({
      activeBlockLimitPerResource: 6,
      source: "period_replan",
      sourceScenarioId: null,
      deadlineBufferMode: "none",
      deadlineBufferValue: 0,
    });
  });

  it("preserves the structured period-replan error code for UI recovery", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({
      error: "Reversible import history cannot be changed by a full project save.",
      code: "IMPORT_HISTORY_PROTECTED",
    }, 409));
    const snapshot = createInitialSnapshot();

    await expect(applyPeriodReplan({
      periodKind: "custom",
      rangeId: "current-week",
      periodLabel: "Current week",
      startDate: "2026-05-18",
      endDate: "2026-05-24",
      freezeMode: "boundary",
      freezeBoundary: "2026-05-18",
      budgetTotal: 0,
      oldDeadline: null,
      newDeadline: null,
      previewHash: "preview-hash",
      warnings: [],
      summary: {},
      beforeSnapshot: snapshot,
      afterProjectState: snapshot,
    }, "project-period-error")).rejects.toMatchObject({
      name: "PeriodReplanClientError",
      status: 409,
      code: "IMPORT_HISTORY_PROTECTED",
      message: "Reversible import history cannot be changed by a full project save.",
    });
  });

  it("explains a stale rollback in Russian both before and after confirmation", async () => {
    const code = "PERIOD_REPLAN_ROLLBACK_STALE";
    fetchMock.mockResolvedValueOnce(jsonResponse({ item: { canRollback: false, reasonCode: code, reason: "Project changed after period replan." } }));
    expect((await getPeriodReplanRollbackAvailability("op", "p")).reason).toBe("После применения проект изменился. Новые данные сохранены; отмена недоступна.");
    fetchMock.mockResolvedValueOnce(jsonResponse({ code, error: "Project changed after period replan. Reload before rollback." }, 409));
    await expect(rollbackPeriodReplan("op", "p", { idempotencyKey: "same", expectedProjectRevision: 2, beforeSnapshotHash: "hash" }))
      .rejects.toMatchObject({ status: 409, code, message: "После применения проект изменился. Новые данные сохранены; отмена недоступна." });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sends full state save with persisted viewState payload", async () => {
    fetchMock.mockImplementationOnce(async (_url, init) => {
      const requestBody = JSON.parse(String(init?.body));
      return jsonResponse({
        ok: true,
        changeId: requestBody.write.changeId,
        applied: true,
        projectRevision: 5,
        viewRevision: 3,
      });
    });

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
    expect(requestBody.state.reportingTimezone).toBe("Indian/Antananarivo");
    expect(requestBody.write.changeId).toEqual(expect.any(String));
  });

  it("rejects an unversioned success response instead of hiding a failed contract", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

    await expect(
      saveProjectChanges(
        {
          project: { name: "Ack guard", startDate: new Date("2026-03-02T00:00:00.000Z") },
          changes: {},
        },
        "project-ack-guard"
      )
    ).rejects.toMatchObject({ code: "INVALID_WRITE_ACK" });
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

  it("returns backend restore error details instead of silent false", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "Invalid workspace payload." }, 400));

    const result = await restoreProjectWorkspace({ broken: true }, "project-6");

    expect(result).toEqual({
      ok: false,
      error: "Invalid workspace payload.",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/state/restore-workspace?projectId=project-6");
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("POST");
  });

  it("returns success result for workspace restore", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

    const operationId = "11111111-1111-4111-8111-111111111111";
    const result = await restoreProjectWorkspace({ version: 2, state: {} }, "project-7", operationId);
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("x-diagnostic-operation")).toBe(operationId);

    expect(result).toEqual({ ok: true, rateNormalizations: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns a fallback message when workspace restore request throws", async () => {
    fetchMock.mockRejectedValueOnce(new Error("connect ECONNREFUSED"));

    const result = await restoreProjectWorkspace({ version: 2, state: {} }, "project-8");

    expect(result).toEqual({
      ok: false,
      error: "Не удалось восстановить workspace проекта. Проверьте доступность backend и повторите попытку.",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("marks a development-only local scenario fallback as an unsaved browser draft", async () => {
    const localItems = new Map<string, string>();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => localItems.get(key) ?? null,
        setItem: (key: string, value: string) => localItems.set(key, value),
      },
    });
    fetchMock.mockRejectedValue(new Error("backend unavailable"));

    const created = await createScenario("Offline plan", [], null, null, "project-local-draft");
    const listed = await listScenarios("project-local-draft");

    expect(created?.id).toMatch(/^local-scenario-/);
    expect(created?.name).toBe("Черновик · только этот браузер · Offline plan");
    expect(listed).toHaveLength(1);
    expect(listed[0].name).toBe("Черновик · только этот браузер · Offline plan");
  });

  it("does not create a local draft when atomic scenario creation reports a stale project", async () => {
    const localItems = new Map<string, string>();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => localItems.get(key) ?? null,
        setItem: (key: string, value: string) => localItems.set(key, value),
      },
    });
    fetchMock.mockResolvedValueOnce(jsonResponse({
      error: "Project changed after optimization.",
      code: "PROJECT_REVISION_CONFLICT",
    }, 409));

    await expect(createScenarioAtProjectRevision(
      "Stale optimized plan",
      [],
      null,
      null,
      "project-stale",
      null,
      null,
      7,
    )).rejects.toMatchObject({
      name: "ProjectWriteError",
      status: 409,
      code: "PROJECT_REVISION_CONFLICT",
    });
    expect(localItems.size).toBe(0);
    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody.expectedProjectRevision).toBe(7);
  });

  it("rejects invalid atomic revision numbers before sending a scenario request", async () => {
    for (const expectedProjectRevision of [Number.NaN, Number.POSITIVE_INFINITY, -1, 1.5]) {
      await expect(createScenarioAtProjectRevision(
        "Invalid revision",
        [],
        null,
        null,
        "project-invalid-revision",
        null,
        null,
        expectedProjectRevision,
      )).rejects.toMatchObject({
        status: 400,
        code: "INVALID_PROJECT_REVISION",
      });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preflights and applies the exact raw workspace text with one source hash", async () => {
    const rawText = '{"version":2,"state":{"projectName":"Import"}}';
    const manifest = {
      version: 2,
      projectName: "Import",
      taskCount: 0,
      groupCount: 0,
      resourceCount: 0,
      assignmentCount: 0,
      scenarioCount: 0,
      planBaselineCount: 0,
      periodPlanVersionCount: 0,
    };
    fetchMock
      .mockResolvedValueOnce(jsonResponse({
        ok: true,
        sourceHash: "a".repeat(64),
        sizeBytes: rawText.length,
        manifest,
      }))
      .mockResolvedValueOnce(jsonResponse({
        ok: true,
        sourceHash: "a".repeat(64),
        sizeBytes: rawText.length,
        manifest,
      }));

    const preflight = await preflightProjectWorkspaceText(rawText, "project-import");
    expect(preflight.ok).toBe(true);
    const operationId = "22222222-2222-4222-8222-222222222222";
    const applied = await applyPreflightedProjectWorkspaceText(rawText, "a".repeat(64), "project-import", operationId);
    expect(applied.ok).toBe(true);

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/workspace-import?projectId=project-import");
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(rawText);
    expect(fetchMock.mock.calls[0]?.[1]?.credentials).toBe("include");
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("x-workspace-import-mode")).toBe("preflight");
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("content-encoding")).toBeNull();
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(rawText);
    expect(fetchMock.mock.calls[1]?.[1]?.credentials).toBe("include");
    const applyHeaders = new Headers(fetchMock.mock.calls[1]?.[1]?.headers);
    expect(applyHeaders.get("x-diagnostic-operation")).toBe(operationId);
    expect(applyHeaders.get("x-workspace-import-mode")).toBe("apply");
    expect(applyHeaders.get("x-workspace-source-sha256")).toBe("a".repeat(64));
    expect(applyHeaders.get("content-encoding")).toBeNull();
  });

  it("compresses large workspace requests with browser-native gzip", async () => {
    const rawText = JSON.stringify({
      version: 2,
      state: {
        projectName: "Large import",
        oversizedFixture: "x".repeat(600 * 1024),
      },
    });
    const manifest = {
      version: 2,
      projectName: "Large import",
      taskCount: 0,
      groupCount: 0,
      resourceCount: 0,
      assignmentCount: 0,
      scenarioCount: 0,
      planBaselineCount: 0,
      periodPlanVersionCount: 0,
    };
    fetchMock
      .mockResolvedValueOnce(jsonResponse({
        ok: true,
        sourceHash: "b".repeat(64),
        sizeBytes: rawText.length,
        manifest,
      }))
      .mockResolvedValueOnce(jsonResponse({
        ok: true,
        sourceHash: "b".repeat(64),
        sizeBytes: rawText.length,
        manifest,
      }));

    const result = await preflightProjectWorkspaceText(rawText, "project-large-import");
    const applied = await applyPreflightedProjectWorkspaceText(
      rawText,
      "b".repeat(64),
      "project-large-import",
    );

    expect(result.ok).toBe(true);
    expect(applied.ok).toBe(true);
    for (const [index, expectedMode] of ["preflight", "apply"].entries()) {
      const request = fetchMock.mock.calls[index]?.[1];
      const headers = new Headers(request?.headers);
      expect(headers.get("x-workspace-import-mode")).toBe(expectedMode);
      expect(headers.get("content-encoding")).toBe("gzip");
      expect(request?.body).toBeInstanceOf(ArrayBuffer);
      const compressedBody = request?.body as ArrayBuffer;
      expect(compressedBody.byteLength).toBeLessThan(new TextEncoder().encode(rawText).byteLength);
      const decompressedText = await new Response(
        new Blob([compressedBody]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).text();
      expect(decompressedText).toBe(rawText);
    }
    expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get("x-workspace-source-sha256"))
      .toBe("b".repeat(64));
  });

  it("keeps the raw workspace contract when CompressionStream is unavailable", async () => {
    const rawText = JSON.stringify({
      version: 2,
      state: {
        projectName: "Raw fallback",
        oversizedFixture: "x".repeat(600 * 1024),
      },
    });
    vi.stubGlobal("CompressionStream", undefined);
    fetchMock.mockResolvedValueOnce(jsonResponse({
      ok: true,
      sourceHash: "c".repeat(64),
      sizeBytes: rawText.length,
      manifest: {
        version: 2,
        projectName: "Raw fallback",
        taskCount: 0,
        groupCount: 0,
        resourceCount: 0,
        assignmentCount: 0,
        scenarioCount: 0,
        planBaselineCount: 0,
        periodPlanVersionCount: 0,
      },
    }));

    const result = await preflightProjectWorkspaceText(rawText, "project-raw-fallback");

    expect(result.ok).toBe(true);
    const request = fetchMock.mock.calls[0]?.[1];
    expect(request?.body).toBe(rawText);
    expect(new Headers(request?.headers).get("content-encoding")).toBeNull();
  });

  it("keeps the raw workspace contract when gzip is not smaller", async () => {
    const rawText = JSON.stringify({
      version: 2,
      state: {
        projectName: "Expanded gzip fallback",
        oversizedFixture: "x".repeat(600 * 1024),
      },
    });
    class ExpandingCompressionStream {
      readable: ReadableStream<Uint8Array>;
      writable: WritableStream<Uint8Array>;

      constructor() {
        const transform = new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            controller.enqueue(chunk);
            controller.enqueue(chunk);
          },
        });
        this.readable = transform.readable;
        this.writable = transform.writable;
      }
    }
    vi.stubGlobal("CompressionStream", ExpandingCompressionStream);
    fetchMock.mockResolvedValueOnce(jsonResponse({
      ok: true,
      sourceHash: "d".repeat(64),
      sizeBytes: rawText.length,
      manifest: {
        version: 2,
        projectName: "Expanded gzip fallback",
        taskCount: 0,
        groupCount: 0,
        resourceCount: 0,
        assignmentCount: 0,
        scenarioCount: 0,
        planBaselineCount: 0,
        periodPlanVersionCount: 0,
      },
    }));

    const result = await preflightProjectWorkspaceText(rawText, "project-expanded-gzip-fallback");

    expect(result.ok).toBe(true);
    const request = fetchMock.mock.calls[0]?.[1];
    expect(request?.body).toBe(rawText);
    expect(new Headers(request?.headers).get("content-encoding")).toBeNull();
  });

  it("keeps the raw workspace contract when gzip preparation throws", async () => {
    const rawText = JSON.stringify({
      version: 2,
      state: {
        projectName: "Failed gzip fallback",
        oversizedFixture: "x".repeat(600 * 1024),
      },
    });
    vi.stubGlobal("CompressionStream", function FailingCompressionStream() {
      throw new Error("compression unavailable");
    });
    fetchMock.mockResolvedValueOnce(jsonResponse({
      ok: true,
      sourceHash: "e".repeat(64),
      sizeBytes: rawText.length,
      manifest: {
        version: 2,
        projectName: "Failed gzip fallback",
        taskCount: 0,
        groupCount: 0,
        resourceCount: 0,
        assignmentCount: 0,
        scenarioCount: 0,
        planBaselineCount: 0,
        periodPlanVersionCount: 0,
      },
    }));

    const result = await preflightProjectWorkspaceText(rawText, "project-failed-gzip-fallback");

    expect(result.ok).toBe(true);
    const request = fetchMock.mock.calls[0]?.[1];
    expect(request?.body).toBe(rawText);
    expect(new Headers(request?.headers).get("content-encoding")).toBeNull();
  });
});
