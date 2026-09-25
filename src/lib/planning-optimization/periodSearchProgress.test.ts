import { describe, expect, it } from "vitest";
import { getPeriodSearchProgress } from "./periodSearchProgress";
import { runPlanningOptimization } from "./protocol";
import type { PlanningCandidateEvaluation, PlanningOptimizationReceipt } from "./types";

const plannedCandidates = [
  { candidateId: "a", activeBlockLimitPerResource: 1 },
  { candidateId: "b", activeBlockLimitPerResource: 1 },
  { candidateId: "c", activeBlockLimitPerResource: 2 },
  { candidateId: "d", activeBlockLimitPerResource: 2 },
  { candidateId: "control", activeBlockLimitPerResource: 1 },
];
const receipt = (ids: string[]): PlanningOptimizationReceipt => ({
  executionState: "complete", activeCandidateId: null,
  searchQuality: { plannedCandidates, plannedCandidateCount: plannedCandidates.length, complete: true },
  checkpoint: { evaluations: ids.map(candidateId => ({ candidateId, needsContinuation: false, valid: true,
    semanticStateHash: candidateId })), activeCandidateId: null, activeContinuation: null },
  periodExplanations: { candidates: Object.fromEntries(ids.map(id => [id, id])),
    explanations: Object.fromEntries(ids.map(id => [id, { status: "ready", candidateSemanticHash: id }])) },
} as unknown as PlanningOptimizationReceipt);

describe("period search progress", () => {
  it("counts all planned identities including controls before completing their WIP", () => {
    expect(getPeriodSearchProgress(receipt([]))).toMatchObject({ checked: 0, total: 5, valid: 0, completeWip: 0, totalWip: 2, complete: false });
    expect(getPeriodSearchProgress(receipt(["a", "c"]))).toMatchObject({ checked: 2, completeWip: 0, percent: 40, complete: false });
    expect(getPeriodSearchProgress(receipt(["a", "b", "c", "d"]))).toMatchObject({ checked: 4, valid: 4, completeWip: 1, percent: 80, complete: false });
    expect(getPeriodSearchProgress(receipt(plannedCandidates.map(item => item.candidateId)))).toMatchObject({ checked: 5, valid: 5, completeWip: 2, percent: 100, complete: true });
  });
  it("requires completed continuation and verified reasons; stopped and serialized receipts retain counters", () => {
    const pending = receipt(plannedCandidates.map(item => item.candidateId));
    pending.checkpoint.evaluations[4].needsContinuation = true;
    pending.checkpoint.evaluations[1].valid = false;
    pending.periodExplanations!.explanations.c.status = "blocked";
    pending.periodExplanations!.explanations.d.candidateSemanticHash = "stale";
    expect(getPeriodSearchProgress(pending)).toMatchObject({ checked: 4, valid: 1, completeWip: 1, percent: 80, complete: false });
    pending.executionState = "interrupted";
    expect(getPeriodSearchProgress(JSON.parse(JSON.stringify(pending)))).toEqual(getPeriodSearchProgress(pending));
    pending.checkpoint.evaluations[4].needsContinuation = false;
    pending.checkpoint.activeContinuation = { pending: true };
    expect(getPeriodSearchProgress(pending)).toMatchObject({ percent: 99, complete: false });
  });
  it("does not infer completion from legacy checkpoints, missing candidates, duplicates or unknown observations", () => {
    const legacy = receipt(["a", "b", "c", "d", "control"]);
    delete legacy.searchQuality!.plannedCandidates;
    expect(getPeriodSearchProgress(legacy, 2)).toMatchObject({ checked: 5, completeWip: 0, percent: 99, complete: false });
    const duplicate = receipt(["a", "a", "c", "d", "unknown"]);
    expect(getPeriodSearchProgress(duplicate)).toMatchObject({ checked: 3, completeWip: 1, complete: false });
  });
  it("rebuilds the full manifest from the same search after checkpoint restoration without evaluating again", () => {
    const evaluate = ({ candidate }: { candidate: { id: string } }): PlanningCandidateEvaluation<null, null> => ({
      candidateId: candidate.id, semanticStateHash: candidate.id, valid: true, result: null, continuation: null,
      needsContinuation: false, stopCode: null, metrics: { durationDays: 1, totalBudget: 1, finishDate: "2026-09-21", balanceScore: 1 },
      counters: { repairAttemptsUsed: 0, repairAttemptsLimit: 50, compactionPassesUsed: 0, compactionPassesLimit: 10 },
      progress: { version: 1, errorsBefore: 0, errorsAfter: 0, movedSlots: 0, finishDeltaDays: 0, costDelta: 0, frontierDelta: 0 },
      risk: [], contribution: [], diagnostics: [],
    });
    const params = {
      problem: { kind: "period" as const, projectId: "qa", projectRevision: 1, input: {}, scopeFingerprint: "qa", allowedLeverCodes: ["wip"] },
      candidates: plannedCandidates.map(item => ({ id: item.candidateId, label: item.candidateId, layer: 0, leverCodes: ["wip"], scopeFingerprint: "qa", payload: item })),
      baseline: evaluate({ candidate: { id: "baseline" } }), evaluate,
    };
    const first = runPlanningOptimization({ ...params, policy: { candidateBlocksPerRun: 2 } });
    const pending = runPlanningOptimization({ ...params, policy: { candidateBlocksPerRun: 1 },
      evaluate: input => ({ ...evaluate(input), needsContinuation: true }) });
    // The persisted evidence contract counts observations; the UI counts completed checks separately.
    expect(pending.receipt.searchQuality?.checkedCandidateCount).toBe(pending.receipt.checkpoint.evaluations.length);
    expect(getPeriodSearchProgress(pending.receipt).checked).toBe(0);
    expect(first.receipt.searchQuality?.plannedCandidates).toEqual([...plannedCandidates].sort((a, b) => a.candidateId.localeCompare(b.candidateId)));
    const restored = runPlanningOptimization({ ...params, checkpoint: JSON.parse(JSON.stringify(first.receipt.checkpoint)),
      policy: { candidateBlocksPerRun: 0 }, evaluate: () => { throw new Error("Inspection must not evaluate"); } });
    expect(getPeriodSearchProgress(restored.receipt)).toEqual(getPeriodSearchProgress(first.receipt));
    const resumed = runPlanningOptimization({ ...params, checkpoint: restored.receipt.checkpoint, policy: { candidateBlocksPerRun: 20 } });
    expect(getPeriodSearchProgress(resumed.receipt)).toMatchObject({ checked: 5, completeWip: 2, complete: true });
  });
});
