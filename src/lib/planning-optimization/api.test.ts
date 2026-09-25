import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { savePlanningOptimizationCheckpoint } from "@/lib/planning-optimization/api";
import { runPlanningOptimization } from "@/lib/planning-optimization/protocol";
import type { PlanningCandidateEvaluation } from "@/lib/planning-optimization/types";
import { PERIOD_EXPLANATION_VERSION } from "@/lib/period-planning/candidateExplanations";
import proofTransport from "../../../backend/src/lib/planningProofTransport";

const jsonResponse = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const buildLargeReceipt = () => {
  const baseline: PlanningCandidateEvaluation<{ payload: string }, null> = {
    candidateId: "baseline",
    semanticStateHash: "baseline-state",
    metrics: {
      durationDays: 10,
      totalBudget: 1000,
      finishDate: "2026-09-10",
      balanceScore: 2,
    },
    valid: true,
    result: { payload: "" },
    continuation: null,
    needsContinuation: false,
    stopCode: null,
    counters: {
      repairAttemptsUsed: 0,
      repairAttemptsLimit: 50,
      compactionPassesUsed: 0,
      compactionPassesLimit: 8,
    },
    progress: {
      version: 1,
      errorsBefore: 0,
      errorsAfter: 0,
      movedSlots: 0,
      finishDeltaDays: 0,
      costDelta: 0,
      frontierDelta: 0,
    },
    risk: [],
    contribution: [],
    diagnostics: [],
  };

  return runPlanningOptimization({
    problem: {
      kind: "period",
      projectId: "project-large-checkpoint",
      projectRevision: 7,
      input: { oversizedInput: "input-that-must-not-be-persisted" },
      scopeFingerprint: "scope",
      allowedLeverCodes: ["wip"],
    },
    baseline,
    candidates: [{
      id: "candidate-large",
      label: "Large candidate",
      layer: 0,
      leverCodes: ["wip"],
      scopeFingerprint: "scope",
      payload: null,
    }],
    evaluate: ({ candidate }) => ({
      ...baseline,
      candidateId: candidate.id,
      semanticStateHash: "candidate-state",
      metrics: {
        durationDays: 9,
        totalBudget: 900,
        finishDate: "2026-09-09",
        balanceScore: 1.8,
      },
      result: { payload: "x".repeat(1024 * 1024) },
    }),
    policy: { candidateBlocksPerRun: 1 },
    generatedAt: "2026-08-25T00:00:00.000Z",
  }).receipt;
};

describe("planning optimization checkpoint API", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("compresses a large checkpoint and sends a compact final receipt", async () => {
    const receipt = buildLargeReceipt();
    receipt.periodExplanations = { version: PERIOD_EXPLANATION_VERSION, inputFingerprint: receipt.inputFingerprint,
      candidates: {}, explanations: {}, states: {}, taskPatchSets: {}, taskChangeSets: {}, profileSets: {}, solverCalls: 0 };
    receipt.checkpoint.periodExplanations = receipt.periodExplanations;
    const storedReceipt = Object.fromEntries(
      Object.entries(receipt).filter(([key]) => key !== "checkpoint" && key !== "periodExplanations"),
    );
    fetchMock.mockResolvedValueOnce(jsonResponse({
      item: {
        projectId: receipt.projectId,
        runId: receipt.runId,
        inputFingerprint: receipt.inputFingerprint,
        projectRevision: receipt.projectRevision,
        methodologyVersion: receipt.methodologyVersion,
        registryVersion: receipt.registryVersion,
        policyVersion: receipt.policyVersion,
        checkpointRevision: 1,
        writerId: "writer-1",
        writerLeaseUntil: null,
        executionState: receipt.executionState,
        validity: receipt.validity,
        completeness: receipt.completeness,
        checkpoint: receipt.checkpoint,
        receipt: storedReceipt,
        createdAt: "2026-08-25T00:00:00.000Z",
        updatedAt: "2026-08-25T00:00:00.000Z",
      },
    }));

    const stored = await savePlanningOptimizationCheckpoint({
      projectId: receipt.projectId,
      writerId: "writer-1",
      expectedCheckpointRevision: 0,
      receipt,
    });

    const request = fetchMock.mock.calls[0]?.[1];
    const headers = new Headers(request?.headers);
    expect(headers.get("content-encoding")).toBe("gzip");
    expect(request?.body).toBeInstanceOf(ArrayBuffer);
    const compressedBody = request?.body as ArrayBuffer;
    expect(compressedBody.byteLength).toBeLessThan(128 * 1024);
    const decompressedText = await new Response(
      new Blob([compressedBody]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).text();
    const wirePayload = JSON.parse(decompressedText);
    expect(new TextEncoder().encode(decompressedText).byteLength).toBeGreaterThan(1024 * 1024);
    expect(wirePayload.checkpoint.problemInput).toBeUndefined();
    expect(wirePayload.receipt.checkpoint).toBeUndefined();
    expect(wirePayload.receipt.periodExplanations).toBeUndefined();
    expect(proofTransport.decodePlanningPayload(wirePayload).checkpoint.periodExplanations).toEqual(receipt.periodExplanations);
    expect(stored.receipt?.checkpoint).toEqual(stored.checkpoint);
    expect(stored.receipt?.periodExplanations).toBe(stored.checkpoint.periodExplanations);
    expect(receipt.checkpoint.periodExplanations).toBe(receipt.periodExplanations);
  });
});
