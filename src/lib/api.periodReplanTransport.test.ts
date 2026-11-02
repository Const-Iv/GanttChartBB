import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyPeriodReplan, serializeSnapshot, type ApplyPeriodReplanInput } from "@/lib/api";
import { createInitialSnapshot } from "@/lib/initialState";
import { runPlanningOptimization } from "@/lib/planning-optimization/protocol";
import { compactPlanningReceipt } from "@/lib/planning-optimization/receiptTransport";
import type { PlanningCandidateEvaluation } from "@/lib/planning-optimization/types";
import { PERIOD_EXPLANATION_VERSION } from "@/lib/period-planning/candidateExplanations";
import proofTransport from "../../backend/src/lib/planningProofTransport";

const buildInput = (large = false): ApplyPeriodReplanInput => {
  const snapshot = createInitialSnapshot();
  snapshot.projectName = large ? "Полный снимок ".repeat(30_000) : "Transport test";
  const baseline: PlanningCandidateEvaluation = {
    candidateId: "baseline", semanticStateHash: "baseline-state",
    metrics: { durationDays: 10, totalBudget: 1000, finishDate: "2026-11-10", balanceScore: 2 },
    valid: true, result: { preserved: "baseline-result" }, continuation: null,
    needsContinuation: false, stopCode: null,
    counters: { repairAttemptsUsed: 0, repairAttemptsLimit: 50, compactionPassesUsed: 0, compactionPassesLimit: 8 },
    progress: { version: 1, errorsBefore: 0, errorsAfter: 0, movedSlots: 0, finishDeltaDays: 0, costDelta: 0, frontierDelta: 0 },
    risk: [], contribution: [], diagnostics: [],
  };
  const receipt = runPlanningOptimization({
    problem: { kind: "period", projectId: "transport-test", projectRevision: 7, input: {}, scopeFingerprint: "scope", allowedLeverCodes: ["wip"] },
    baseline,
    candidates: [{ id: "candidate", label: "Candidate", layer: 0, leverCodes: ["wip"], scopeFingerprint: "scope", payload: null }],
    evaluate: ({ candidate }) => ({ ...baseline, candidateId: candidate.id, semanticStateHash: "candidate-state", result: { preserved: "candidate-result" } }),
    policy: { candidateBlocksPerRun: 1 }, generatedAt: "2026-11-02T00:00:00.000Z",
  }).receipt;
  const patch = { taskId: "task-1", values: { startDate: "2026-11-03", name: "Полная задача" }, unset: ["actualFinish"] };
  receipt.periodExplanations = {
    version: PERIOD_EXPLANATION_VERSION, inputFingerprint: receipt.inputFingerprint,
    candidates: { baseline: "baseline-proof", candidate: "candidate-proof" }, explanations: {}, states: {},
    taskPatchSets: { baseline: [patch], candidate: [patch, { ...patch, taskId: "task-2" }] },
    taskChangeSets: {}, profileSets: { baseline: { "task-1": { "2026-11-03": 8 } }, candidate: { "task-1": { "2026-11-04": 8 } } },
    solverCalls: 2,
  };
  receipt.checkpoint.periodExplanations = receipt.periodExplanations;
  return {
    periodKind: "custom", rangeId: "current-week", periodLabel: "Current week",
    startDate: "2026-11-02", endDate: "2026-11-08", freezeMode: "boundary", freezeBoundary: "2026-11-02",
    budgetTotal: 1000, oldDeadline: null, newDeadline: null, previewHash: "preview-hash",
    warnings: [], summary: {}, manifest: { preserved: true }, expectedProjectRevision: 7,
    approval: { name: "Approved plan", reason: "Transport test", idempotencyKey: "transport-apply", comparisonHash: "comparison" },
    beforeSnapshot: snapshot, afterProjectState: { ...snapshot, projectName: `${snapshot.projectName} after` },
    optimizationReceipt: receipt,
  };
};

// The pre-compression API contract must remain byte-for-byte unchanged.
const oldRequestText = (input: ApplyPeriodReplanInput): string => JSON.stringify(proofTransport.encodePlanningPayload({
  ...input,
  optimizationReceipt: input.optimizationReceipt ? compactPlanningReceipt(input.optimizationReceipt) : input.optimizationReceipt,
  beforeSnapshot: serializeSnapshot(input.beforeSnapshot),
  afterProjectState: serializeSnapshot(input.afterProjectState),
}));

describe("period replan request transport", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const respondWithSuccess = () => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
    item: { id: "operation-1", status: "applied", summary: {}, warnings: [] },
  }), { headers: { "Content-Type": "application/json" } }));

  it("compresses large apply requests without losing snapshots, candidate proofs or receipt data", async () => {
    const input = buildInput(true);
    const expectedText = oldRequestText(input);
    respondWithSuccess();

    const result = await applyPeriodReplan(input, "transport-test");

    expect(result.id).toBe("operation-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, request] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/api/period-replans/apply?projectId=transport-test");
    expect(request?.method).toBe("POST");
    expect(request?.credentials).toBe("include");
    expect(new Headers(request?.headers).get("content-type")).toBe("application/json");
    expect(new Headers(request?.headers).get("content-encoding")).toBe("gzip");
    expect(request?.body).toBeInstanceOf(ArrayBuffer);
    const compressedBody = request?.body as ArrayBuffer;
    expect(new TextEncoder().encode(expectedText).byteLength).toBeGreaterThan(512 * 1024);
    expect(compressedBody.byteLength).toBeLessThan(new TextEncoder().encode(expectedText).byteLength);
    const actualText = await new Response(new Blob([compressedBody]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    expect(actualText).toBe(expectedText);
    const wire = JSON.parse(actualText);
    expect(wire.optimizationReceipt.checkpoint.periodExplanations).toBeUndefined();
    expect(wire.optimizationReceipt.periodExplanations.wireFormat).toBe("period-proof-rows-v1");
    const decoded = proofTransport.decodePlanningPayload(wire);
    expect(decoded.beforeSnapshot).toEqual(serializeSnapshot(input.beforeSnapshot));
    expect(decoded.afterProjectState).toEqual(serializeSnapshot(input.afterProjectState));
    expect(decoded.optimizationReceipt.periodExplanations).toEqual(input.optimizationReceipt?.periodExplanations);
    expect(input.optimizationReceipt?.checkpoint.periodExplanations).toBe(input.optimizationReceipt?.periodExplanations);
  });

  it("keeps small apply requests as the existing JSON payload", async () => {
    const input = buildInput();
    respondWithSuccess();

    await applyPeriodReplan(input, "transport-test");

    const request = fetchMock.mock.calls[0]?.[1];
    expect(request?.body).toBe(oldRequestText(input));
    expect(new Headers(request?.headers).get("content-encoding")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to the complete original JSON when CompressionStream is unavailable", async () => {
    const input = buildInput(true);
    vi.stubGlobal("CompressionStream", undefined);
    respondWithSuccess();

    await applyPeriodReplan(input, "transport-test");

    const request = fetchMock.mock.calls[0]?.[1];
    expect(request?.body).toBe(oldRequestText(input));
    expect(new Headers(request?.headers).get("content-encoding")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["HTML", "<html><body>413 Request Entity Too Large</body></html>", "text/html"],
    ["JSON", JSON.stringify({ error: "Proxy-specific response", code: "BODY_TOO_LARGE" }), "application/json"],
  ])("normalizes %s 413 before parsing the body and never retries apply", async (_format, body, contentType) => {
    const response = new Response(body, { status: 413, headers: { "Content-Type": contentType } });
    const jsonSpy = vi.spyOn(response, "json");
    fetchMock.mockResolvedValueOnce(response);

    await expect(applyPeriodReplan(buildInput(), "transport-test")).rejects.toMatchObject({
      name: "PeriodReplanClientError", status: 413, code: "PERIOD_REPLAN_REQUEST_TOO_LARGE",
      message: "Не удалось применить replan.",
    });

    expect(jsonSpy).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
