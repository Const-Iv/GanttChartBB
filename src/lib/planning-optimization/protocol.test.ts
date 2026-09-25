import { describe, expect, it, vi } from "vitest";

import { runPlanningOptimization } from "@/lib/planning-optimization/protocol";
import type {
  PlanningCandidateEvaluation,
  PlanningCandidateSpec,
  PlanningProgressVector,
} from "@/lib/planning-optimization/types";

const progress = (frontierDelta: number): PlanningProgressVector => ({
  version: 1,
  errorsBefore: 0,
  errorsAfter: 0,
  movedSlots: frontierDelta,
  finishDeltaDays: frontierDelta > 0 ? -1 : 0,
  costDelta: 0,
  frontierDelta,
});

const evaluation = (
  candidateId: string,
  durationDays: number,
  totalBudget: number,
  options: { needsContinuation?: boolean; continuation?: number | null; state?: string } = {}
): PlanningCandidateEvaluation<{ candidateId: string }, number> => ({
  candidateId,
  semanticStateHash: options.state ?? `state-${candidateId}-${options.continuation ?? 0}`,
  metrics: {
    durationDays,
    totalBudget,
    finishDate: `2026-09-${String(durationDays).padStart(2, "0")}`,
    balanceScore: durationDays / 10 + totalBudget / 1000,
  },
  valid: true,
  result: { candidateId },
  continuation: options.continuation ?? null,
  needsContinuation: options.needsContinuation ?? false,
  stopCode: null,
  counters: {
    repairAttemptsUsed: options.continuation ?? 1,
    repairAttemptsLimit: 50,
    compactionPassesUsed: 1,
    compactionPassesLimit: 10,
  },
  progress: progress(1),
  risk: [],
  contribution: [],
  diagnostics: [],
});

const baseline = evaluation("baseline", 10, 1000);
const candidates: Array<PlanningCandidateSpec<{ durationDays: number; totalBudget: number }>> = [
  {
    id: "fast",
    label: "Быстрый",
    layer: 0,
    leverCodes: ["wip"],
    scopeFingerprint: "scope",
    payload: { durationDays: 8, totalBudget: 1200 },
  },
  {
    id: "cheap",
    label: "Экономный",
    layer: 0,
    leverCodes: ["assignment"],
    scopeFingerprint: "scope",
    payload: { durationDays: 12, totalBudget: 800 },
  },
  {
    id: "worse",
    label: "Хуже baseline",
    layer: 1,
    leverCodes: ["wip"],
    scopeFingerprint: "scope",
    payload: { durationDays: 15, totalBudget: 1300 },
  },
];

const problem = {
  kind: "scenario" as const,
  projectId: "project-1",
  projectRevision: 7,
  input: { lines: [1, 2, 3] },
  scopeFingerprint: "scope",
  allowedLeverCodes: ["wip", "assignment"],
};

describe("planning optimization protocol", () => {
  it.each(["period", "scenario"] as const)("keeps identical fresh %s attempts separate while resume retains its identity", (kind) => {
    const params = {
      problem: { ...problem, kind },
      baseline,
      candidates,
      evaluate: ({ candidate }: { candidate: PlanningCandidateSpec }) => evaluation(candidate.id, 8, 900),
      policy: { candidateBlocksPerRun: 1 },
      generatedAt: "2026-09-21T00:00:00.000Z",
    };
    const first = runPlanningOptimization(params);
    const repeated = runPlanningOptimization(params);
    const resumed = runPlanningOptimization({ ...params, checkpoint: first.receipt.checkpoint });

    expect(repeated.receipt.runId).not.toBe(first.receipt.runId);
    expect(repeated.receipt.checkpoint.runId).toBe(repeated.receipt.runId);
    expect(repeated.receipt.inputFingerprint).toBe(first.receipt.inputFingerprint);
    expect(repeated.receipt.candidateSpaceFingerprint).toBe(first.receipt.candidateSpaceFingerprint);
    expect(repeated.receipt.semanticResultHash).toBe(first.receipt.semanticResultHash);
    expect(resumed.receipt.runId).toBe(first.receipt.runId);
    expect(resumed.receipt.checkpoint.runId).toBe(first.receipt.runId);
    expect(resumed.receipt.checkpoint.evaluations).toHaveLength(2);
  });

  it("records measured period frontier changes, complete search scope, and immutable inspection", () => {
    const periodProblem = { ...problem, kind: "period" as const,
      searchMethod: { seed: 0, algorithmVersions: ["fixture-v1"] } };
    const evaluator = vi.fn(({ candidate }: { candidate: typeof candidates[number] }) =>
      evaluation(candidate.id, candidate.payload.durationDays, candidate.payload.totalBudget));
    const first = runPlanningOptimization({ problem: periodProblem, baseline, candidates, evaluate: evaluator,
      policy: { candidateBlocksPerRun: 1 } });
    expect(first.receipt.searchQuality).toMatchObject({ status: "feasible_not_exhaustive", complete: false,
      checkedCandidateCount: 1, plannedCandidateCount: 3, globalOptimumProven: false });
    expect(first.receipt.checkpoint.evaluations[0].progress.frontierDelta).toBe(1);
    const complete = runPlanningOptimization({ problem: periodProblem, baseline, candidates, evaluate: evaluator,
      checkpoint: first.receipt.checkpoint, policy: { candidateBlocksPerRun: 10 } });
    expect(complete.receipt.searchQuality).toMatchObject({ status: "best_in_checked_space", complete: true,
      checkedCandidateCount: 3, globalOptimumProven: false, infeasibilityProven: false,
      lowerBounds: { finishDate: null, cost: null, reason: "no_bound_for_full_model" } });
    expect(complete.receipt.checkpoint.evaluations.find(item => item.candidateId === "worse")?.progress.frontierDelta).toBe(0);
    expect(complete.receipt.searchQuality?.budget.candidateBlocksPerRun).toBe(10);
    const calls = evaluator.mock.calls.length;
    const inspected = runPlanningOptimization({ problem: periodProblem, baseline, candidates, evaluate: evaluator,
      checkpoint: complete.receipt.checkpoint, policy: { candidateBlocksPerRun: 0 } });
    expect(evaluator).toHaveBeenCalledTimes(calls);
    expect(inspected.receipt.searchQuality).toEqual(complete.receipt.searchQuality);
    expect(inspected.receipt.semanticResultHash).toBe(complete.receipt.semanticResultHash);
  });
  it("builds one mode-independent frontier with baseline before choosing a mode", () => {
    const result = runPlanningOptimization({
      problem,
      baseline,
      candidates,
      evaluate: ({ candidate }) => evaluation(
        candidate.id,
        candidate.payload.durationDays,
        candidate.payload.totalBudget
      ),
      policy: { candidateBlocksPerRun: 10 },
      generatedAt: "2026-08-24T00:00:00.000Z",
    });

    expect(result.frontier.map(item => item.candidateId)).toEqual(["baseline", "cheap", "fast"]);
    expect(result.checkedCandidates.find(item => item.candidateId === "worse")).toMatchObject({
      isParetoOptimal: false,
      dominatedById: "baseline",
    });
    expect(result.selectedByMode).toEqual({ duration: "fast", budget: "cheap", balance: "cheap" });
    expect(result.receipt.frontierIds).toEqual(["baseline", "cheap", "fast"]);
    expect(result.receipt.checkpoint).not.toHaveProperty("problemInput");
    expect(result.receipt.selectedByMode).toEqual(result.selectedByMode);
  });

  it("does not select an unknown project cost for budget or balance", () => {
    const unknownCost = {
      ...evaluation("unknown-cost", 7, 700),
      metrics: {
        ...evaluation("unknown-cost", 7, 700).metrics,
        projectPlannedCost: null,
        balanceScore: null,
      },
    };
    const result = runPlanningOptimization({
      problem,
      baseline,
      candidates: [{
        id: "unknown-cost",
        label: "Без сравнения",
        layer: 0,
        leverCodes: ["wip"],
        scopeFingerprint: "scope",
        payload: {},
      }],
      evaluate: () => unknownCost,
      policy: { candidateBlocksPerRun: 1 },
    });

    expect(result.selectedByMode).toEqual({
      duration: "unknown-cost",
      budget: null,
      balance: null,
    });
  });

  it("resumes the same candidate without resetting its continuation or run counters", () => {
    const evaluator = vi.fn(({ candidate, previous }: { candidate: PlanningCandidateSpec; previous: number | null }) =>
      previous === null
        ? evaluation(candidate.id, 9, 900, { needsContinuation: true, continuation: 25 })
        : evaluation(candidate.id, 8, 850, { continuation: 50 })
    );
    const first = runPlanningOptimization({
      problem,
      baseline,
      candidates: candidates.slice(0, 1),
      evaluate: evaluator,
      policy: { candidateBlocksPerRun: 1 },
    });
    expect(first.receipt).toMatchObject({
      executionState: "paused_progress",
      validity: "partial_valid",
      capWasPauseReason: true,
      activeCandidateId: "fast",
    });
    expect(first.receipt.checkpoint.activeContinuation).toBe(25);

    const second = runPlanningOptimization({
      problem,
      baseline,
      candidates: candidates.slice(0, 1),
      evaluate: evaluator,
      checkpoint: first.receipt.checkpoint,
      policy: { candidateBlocksPerRun: 1 },
    });

    expect(evaluator.mock.calls.map(call => call[0].previous)).toEqual([null, 25]);
    expect(second.receipt.runCounters.continuationCount).toBe(1);
    expect(second.receipt.runCounters.totalRepairAttempts).toBe(50);
    expect(second.receipt).toMatchObject({
      executionState: "complete",
      validity: "complete_valid",
      completeness: "complete",
    });
  });

  it("separates fresh candidate spaces while preserving a compatible checkpoint run id", () => {
    const first = runPlanningOptimization({
      problem,
      baseline,
      candidates: candidates.slice(0, 1),
      evaluate: ({ candidate }) => evaluation(candidate.id, 8, 900),
      policy: { candidateBlocksPerRun: 1 },
    });
    const changedSpace = runPlanningOptimization({
      problem,
      baseline,
      candidates: candidates.slice(0, 2),
      evaluate: ({ candidate }) => evaluation(candidate.id, 8, 900),
      policy: { candidateBlocksPerRun: 2 },
    });
    const legacyRunId = "planning-compatible-legacy-run";
    const compatibleCheckpoint = {
      ...first.receipt.checkpoint,
      runId: legacyRunId,
    };
    const resumed = runPlanningOptimization({
      problem,
      baseline,
      candidates: candidates.slice(0, 1),
      evaluate: ({ candidate }) => evaluation(candidate.id, 8, 900),
      checkpoint: compatibleCheckpoint,
      policy: { candidateBlocksPerRun: 1 },
    });

    expect(changedSpace.receipt.inputFingerprint).toBe(first.receipt.inputFingerprint);
    expect(changedSpace.receipt.candidateSpaceFingerprint).not.toBe(
      first.receipt.candidateSpaceFingerprint,
    );
    expect(changedSpace.receipt.runId).not.toBe(first.receipt.runId);
    expect(resumed.receipt.runId).toBe(legacyRunId);
    expect(resumed.receipt.checkpoint.runId).toBe(legacyRunId);
  });

  it("fails closed when a checkpoint belongs to another candidate space", () => {
    const first = runPlanningOptimization({
      problem,
      baseline,
      candidates: candidates.slice(0, 1),
      evaluate: ({ candidate }) => evaluation(candidate.id, 8, 900),
      policy: { candidateBlocksPerRun: 1 },
    });

    expect(() => runPlanningOptimization({
      problem,
      baseline,
      candidates: candidates.slice(0, 2),
      evaluate: ({ candidate }) => evaluation(candidate.id, 8, 900),
      checkpoint: first.receipt.checkpoint,
      policy: { candidateBlocksPerRun: 2 },
    })).toThrow(/stale or incompatible/i);
  });

  it("fails closed instead of restarting from zero with an incompatible checkpoint", () => {
    const evaluator = vi.fn(({ candidate }: { candidate: PlanningCandidateSpec; previous: number | null }) =>
      evaluation(candidate.id, 8, 900)
    );
    const first = runPlanningOptimization({
      problem,
      baseline,
      candidates: candidates.slice(0, 1),
      evaluate: evaluator,
      policy: { candidateBlocksPerRun: 10 },
    });
    expect(() => runPlanningOptimization({
        problem: { ...problem, projectRevision: 8 },
        baseline,
        candidates: candidates.slice(0, 1),
        evaluate: evaluator,
        checkpoint: first.receipt.checkpoint,
        policy: { candidateBlocksPerRun: 10 },
      })).toThrow(/stale or incompatible/i);
    expect(evaluator).toHaveBeenCalledTimes(1);
  });

  it("keeps exact boundary counters complete when the candidate has no remaining work", () => {
    const result = runPlanningOptimization({
      problem,
      baseline,
      candidates: candidates.slice(0, 1),
      evaluate: ({ candidate }) => ({
        ...evaluation(candidate.id, 8, 900),
        counters: {
          repairAttemptsUsed: 50,
          repairAttemptsLimit: 50,
          compactionPassesUsed: 10,
          compactionPassesLimit: 10,
        },
        progress: {
          ...progress(0),
          errorsBefore: 1,
          errorsAfter: 0,
          movedSlots: 0,
        },
      }),
      policy: { candidateBlocksPerRun: 1 },
    });

    expect(result.receipt).toMatchObject({
      executionState: "complete",
      validity: "complete_valid",
      completeness: "complete",
      capWasPauseReason: false,
      activeCandidateCounters: {
        repairAttemptsUsed: 50,
        compactionPassesUsed: 10,
      },
    });
  });

  it("inspects a fresh checkpoint without advancing or calling the evaluator", () => {
    const firstEvaluator = vi.fn(({ candidate }: { candidate: PlanningCandidateSpec }) =>
      evaluation(candidate.id, 8, 900)
    );
    const first = runPlanningOptimization({
      problem,
      baseline,
      candidates,
      evaluate: firstEvaluator,
      policy: { candidateBlocksPerRun: 1 },
    });
    const inspectEvaluator = vi.fn();
    const inspected = runPlanningOptimization({
      problem,
      baseline,
      candidates,
      evaluate: inspectEvaluator,
      checkpoint: first.receipt.checkpoint,
      policy: { candidateBlocksPerRun: 0 },
    });

    expect(inspectEvaluator).not.toHaveBeenCalled();
    expect(inspected.receipt.checkpoint).toEqual(first.receipt.checkpoint);
    expect(inspected.receipt.semanticResultHash).toBe(first.receipt.semanticResultHash);
  });

  it("matches a full exhaustive Pareto oracle on a small candidate space", () => {
    const exhaustiveCandidates = [8, 10, 12].flatMap(durationDays =>
      [800, 1000, 1200].map(totalBudget => ({
        id: `candidate-${durationDays}-${totalBudget}`,
        label: `${durationDays} / ${totalBudget}`,
        layer: 0,
        leverCodes: ["wip"],
        scopeFingerprint: "scope",
        payload: { durationDays, totalBudget },
      }))
    );
    const exhaustiveBaseline = evaluation("baseline", 11, 1100);
    const result = runPlanningOptimization({
      problem: { ...problem, allowedLeverCodes: ["wip"] },
      baseline: exhaustiveBaseline,
      candidates: exhaustiveCandidates,
      evaluate: ({ candidate }) => evaluation(
        candidate.id,
        candidate.payload.durationDays,
        candidate.payload.totalBudget,
      ),
      policy: { candidateBlocksPerRun: exhaustiveCandidates.length },
      generatedAt: "2026-08-24T00:00:00.000Z",
    });
    const allEvaluations = [
      exhaustiveBaseline,
      ...exhaustiveCandidates.map(candidate => evaluation(
        candidate.id,
        candidate.payload.durationDays,
        candidate.payload.totalBudget,
      )),
    ];
    const expected = allEvaluations
      .filter(candidate => !allEvaluations.some(other =>
        other.candidateId !== candidate.candidateId &&
        other.metrics.durationDays <= candidate.metrics.durationDays &&
        other.metrics.totalBudget <= candidate.metrics.totalBudget &&
        (
          other.metrics.durationDays < candidate.metrics.durationDays ||
          other.metrics.totalBudget < candidate.metrics.totalBudget
        )
      ))
      .map(candidate => candidate.candidateId)
      .sort();

    expect(result.frontier.map(candidate => candidate.candidateId).sort()).toEqual(expected);
  });

  it.each([
    {
      scope: "mba-rus-630",
      points: [
        { id: "mba-630-wip-3", durationDays: 102, totalBudget: 21_789.5 },
        { id: "mba-630-wip-2", durationDays: 105, totalBudget: 21_776 },
      ],
    },
    {
      scope: "mba-rus-672",
      points: [
        { id: "mba-672-wip-10", durationDays: 107, totalBudget: 22_433.25 },
        { id: "mba-672-wip-12", durationDays: 97, totalBudget: 24_397.42 },
      ],
    },
  ])("keeps the previously proven $scope speed/cost WIP points on the frontier", ({ scope, points }) => {
    const mbaCandidates = points.map(point => ({
      id: point.id,
      label: point.id,
      layer: 0,
      leverCodes: ["wip"],
      scopeFingerprint: scope,
      payload: point,
    }));
    const result = runPlanningOptimization({
      problem: {
        ...problem,
        input: { scope },
        scopeFingerprint: scope,
        allowedLeverCodes: ["wip"],
      },
      baseline: evaluation("baseline", 200, 50_000),
      candidates: mbaCandidates,
      evaluate: ({ candidate }) => evaluation(
        candidate.id,
        candidate.payload.durationDays,
        candidate.payload.totalBudget,
      ),
      policy: { candidateBlocksPerRun: mbaCandidates.length },
      generatedAt: "2026-08-24T00:00:00.000Z",
    });

    expect(result.frontier.map(candidate => candidate.candidateId).sort()).toEqual(
      points.map(point => point.id).sort(),
    );
  });
});
