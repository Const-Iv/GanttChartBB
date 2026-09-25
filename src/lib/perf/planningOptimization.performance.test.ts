import { describe, expect, it } from "vitest";

import { calculatePeriodPlanScenarioSchedule } from "@/lib/period-planning/calculatePeriodPlanScenarioSchedule";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";
import { runPlanningOptimization } from "@/lib/planning-optimization/protocol";
import { PLANNING_COMPACTION_PASSES_PER_CANDIDATE } from "@/lib/planning-optimization/limits";
import type {
  PlanningCandidateEvaluation,
  PlanningCandidateSpec,
} from "@/lib/planning-optimization/types";
import type { ProjectSnapshot, Resource, Task } from "@/lib/types";

const perfGuardDescribe = process.env.PERF_GUARD === "1" ? describe : describe.skip;
const scopeBuckets = [100, 500, 1500, 3000] as const;
const sampleCount = 5;

const percentile = (values: number[], quantile: number): number => {
  const ordered = [...values].sort((left, right) => left - right);
  const index = Math.max(0, Math.ceil(ordered.length * quantile) - 1);
  return Number((ordered[index] ?? 0).toFixed(3));
};

const summarize = (values: number[]) => ({
  samples: values.map(value => Number(value.toFixed(3))),
  p50: percentile(values, 0.5),
  p95: percentile(values, 0.95),
  p99: percentile(values, 0.99),
});

const resources: Resource[] = Array.from({ length: 32 }, (_, index) => ({
  id: `resource-${index + 1}`,
  firstName: "Resource",
  lastName: String(index + 1),
  roleId: "role-1",
  color: "#000000",
  maxUnits: 40,
  hourlyRate: 100,
  isActive: true,
}));

const buildTask = (index: number): Task => ({
  id: `task-${index + 1}`,
  name: `Task ${index + 1}`,
  startDate: new Date("2026-01-05T00:00:00.000Z"),
  duration: 1,
  dependencies: [],
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: index + 1,
  taskTypeId: null,
  work: 8,
  assignedResources: [resources[index % resources.length].id],
  progress: 0,
});

const buildSnapshot = (scopeSize: number): ProjectSnapshot => {
  const tasksData = Array.from({ length: scopeSize }, (_, index) => buildTask(index));
  return {
    tasksData,
    groups: [{ id: "group-1", name: "Group", color: "#000000", isCollapsed: false, order: 1 }],
    roles: [{ id: "role-1", name: "Role", color: "#000000" }],
    taskTypes: [],
    workNorms: [],
    epicTemplates: [],
    resources,
    resourceRates: [],
    resourceLoads: [],
    resourcePayments: [],
    serviceExpenses: [],
    assignments: tasksData.map((task, index) => ({
      taskId: task.id,
      resourceId: resources[index % resources.length].id,
      units: 100,
      actualHours: 0,
    })),
    resourceCalendars: [],
    reportingPeriods: [],
    weeklyProfile: null,
    weeklyReportHistory: [],
    weeklyReportLineConfig: [],
    projectStartDate: new Date("2026-01-05T00:00:00.000Z"),
    projectName: `Planning perf ${scopeSize}`,
  };
};

const request: PeriodPlanningRequest = {
  kind: "custom",
  range: {
    kind: "custom",
    id: "planning-perf",
    label: "Planning performance",
    startDate: "2026-01-05",
    endDate: "2027-12-31",
  },
  freezeMode: "status",
  freezeBoundary: "2026-01-05",
  activeBlockLimitPerResource: 3,
  budgetRows: [],
  availabilityDrafts: [],
};

perfGuardDescribe("planning optimization performance", () => {
  it("keeps one semantic path and observable counters across 100/500/1500/3000", () => {
    const measurements = scopeBuckets.map(scopeSize => {
      const samples = Array.from({ length: sampleCount }, () => {
        const startedAt = performance.now();
        const result = calculatePeriodPlanScenarioSchedule({
          snapshot: buildSnapshot(scopeSize),
          request,
          projectId: `planning-perf-${scopeSize}`,
          projectRevision: 1,
          optimizationScope: "current-only",
        });
        const elapsedMs = performance.now() - startedAt;
        const evaluation = result.optimizationReceipt?.checkpoint.evaluations[0] ?? null;
        expect(result.result?.schedule.slots).toHaveLength(scopeSize);
        expect(result.optimizationReceipt).toMatchObject({
          executionState: "complete",
          validity: "complete_valid",
          completeness: "complete",
        });
        expect(evaluation?.counters.repairAttemptsUsed).toBe(0);
        expect(evaluation?.valid).toBe(true);
        expect(result.optimizationReceipt?.searchQuality?.checked[0].strategy).toBe("whole-project");
        expect(evaluation?.counters.repairAttemptsLimit).toBe(50);
        expect(evaluation?.counters.compactionPassesLimit).toBe(
          PLANNING_COMPACTION_PASSES_PER_CANDIDATE,
        );
        return { result, evaluation, elapsedMs };
      });
      return {
        scopeSize,
        elapsedMs: summarize(samples.map(sample => sample.elapsedMs)),
        repairAttempts: summarize(samples.map(sample => sample.evaluation?.counters.repairAttemptsUsed ?? 0)),
        compactionPasses: summarize(samples.map(sample => sample.evaluation?.counters.compactionPassesUsed ?? 0)),
        capHitRate: samples.filter(sample => sample.result.optimizationReceipt?.capWasPauseReason).length / sampleCount,
        continuationCount: summarize(samples.map(sample => sample.result.optimizationReceipt?.runCounters.continuationCount ?? 0)),
        semanticResultHashes: [...new Set(samples.map(sample => sample.result.optimizationReceipt?.semanticResultHash ?? null))],
      };
    });

    console.info(`[planning-optimizer-perf] ${JSON.stringify(measurements)}`);
  }, 180_000);

  it("records a read-only raised-budget replay without restarting the candidate", () => {
    type ReplayPayload = { durationDays: number; totalBudget: number };
    type ReplayContinuation = { repairAttemptsUsed: number; compactionPassesUsed: number };
    const candidate: PlanningCandidateSpec<ReplayPayload> = {
      id: "raised-budget",
      label: "Контрольный вариант",
      layer: 0,
      leverCodes: ["wip"],
      scopeFingerprint: "raised-budget-scope",
      payload: { durationDays: 9, totalBudget: 900 },
    };
    const makeEvaluation = ({
      previous,
      repairLimit,
      compactionLimit,
    }: {
      previous: ReplayContinuation | null;
      repairLimit: number;
      compactionLimit: number;
    }): PlanningCandidateEvaluation<ReplayPayload, ReplayContinuation> => {
      const complete = previous !== null;
      const repairAttemptsUsed = complete ? 68 : 50;
      const compactionPassesUsed = complete ? 11 : 8;
      return {
        candidateId: candidate.id,
        semanticStateHash: complete ? "raised-budget-complete" : "raised-budget-paused",
        metrics: {
          durationDays: complete ? 8 : 9,
          totalBudget: complete ? 850 : 900,
          finishDate: complete ? "2026-09-08" : "2026-09-09",
          balanceScore: complete ? 1.65 : 1.8,
        },
        valid: true,
        result: complete ? { durationDays: 8, totalBudget: 850 } : candidate.payload,
        continuation: complete ? null : { repairAttemptsUsed, compactionPassesUsed },
        needsContinuation: !complete,
        stopCode: complete ? "objective_plateau" : null,
        counters: {
          repairAttemptsUsed,
          repairAttemptsLimit: repairLimit,
          compactionPassesUsed,
          compactionPassesLimit: compactionLimit,
        },
        progress: {
          version: 1,
          errorsBefore: 1,
          errorsAfter: 0,
          movedSlots: complete ? 2 : 1,
          finishDeltaDays: complete ? -2 : -1,
          costDelta: complete ? -150 : -100,
          frontierDelta: 1,
        },
        risk: [],
        contribution: [],
        diagnostics: [],
      };
    };
    const problem = {
      kind: "period" as const,
      projectId: "raised-budget-project",
      projectRevision: 4,
      input: { fixedPast: true },
      scopeFingerprint: "raised-budget-scope",
      allowedLeverCodes: ["wip"],
    };
    const baseline = makeEvaluation({ previous: { repairAttemptsUsed: 68, compactionPassesUsed: 11 }, repairLimit: 100, compactionLimit: 16 });
    const inputBefore = JSON.stringify(problem);
    const initial = runPlanningOptimization({
      problem,
      baseline: { ...baseline, candidateId: "baseline", semanticStateHash: "baseline", metrics: { ...baseline.metrics, durationDays: 10, totalBudget: 1000, finishDate: "2026-09-10", balanceScore: 2 } },
      candidates: [candidate],
      evaluate: ({ previous, policy }) => makeEvaluation({
        previous,
        repairLimit: policy.repairAttemptsPerCandidate,
        compactionLimit: policy.compactionPassesPerCandidate,
      }),
      policy: { repairAttemptsPerCandidate: 50, compactionPassesPerCandidate: 8, candidateBlocksPerRun: 1 },
      generatedAt: "2026-08-24T00:00:00.000Z",
    });
    const replay = runPlanningOptimization({
      problem,
      baseline: { ...baseline, candidateId: "baseline", semanticStateHash: "baseline", metrics: { ...baseline.metrics, durationDays: 10, totalBudget: 1000, finishDate: "2026-09-10", balanceScore: 2 } },
      candidates: [candidate],
      evaluate: ({ previous, policy }) => makeEvaluation({
        previous,
        repairLimit: policy.repairAttemptsPerCandidate,
        compactionLimit: policy.compactionPassesPerCandidate,
      }),
      checkpoint: initial.receipt.checkpoint,
      policy: { repairAttemptsPerCandidate: 100, compactionPassesPerCandidate: 16, candidateBlocksPerRun: 1 },
      generatedAt: "2026-08-24T00:00:00.000Z",
    });

    expect(initial.receipt).toMatchObject({
      executionState: "paused_progress",
      validity: "partial_valid",
      capWasPauseReason: true,
      activeCandidateCounters: { repairAttemptsUsed: 50, repairAttemptsLimit: 50, compactionPassesUsed: 8, compactionPassesLimit: 8 },
    });
    expect(replay.receipt).toMatchObject({
      runId: initial.receipt.runId,
      executionState: "complete",
      validity: "complete_valid",
      capWasPauseReason: false,
      activeCandidateCounters: { repairAttemptsUsed: 68, repairAttemptsLimit: 100, compactionPassesUsed: 11, compactionPassesLimit: 16 },
      runCounters: { continuationCount: 1 },
    });
    expect(replay.receipt.checkpoint.activeContinuation).toBeNull();
    expect(JSON.stringify(problem)).toBe(inputBefore);
    console.info(`[planning-optimizer-raised-budget-replay] ${JSON.stringify({
      runId: replay.receipt.runId,
      before: {
        validity: initial.receipt.validity,
        frontier: initial.receipt.frontierIds,
        finishDate: initial.frontier.find(item => item.candidateId === candidate.id)?.metrics.finishDate,
        totalBudget: initial.frontier.find(item => item.candidateId === candidate.id)?.metrics.totalBudget,
        repairAttempts: initial.receipt.activeCandidateCounters?.repairAttemptsUsed,
        compactionPasses: initial.receipt.activeCandidateCounters?.compactionPassesUsed,
      },
      after: {
        validity: replay.receipt.validity,
        frontier: replay.receipt.frontierIds,
        finishDate: replay.frontier.find(item => item.candidateId === candidate.id)?.metrics.finishDate,
        totalBudget: replay.frontier.find(item => item.candidateId === candidate.id)?.metrics.totalBudget,
        repairAttempts: replay.receipt.activeCandidateCounters?.repairAttemptsUsed,
        compactionPasses: replay.receipt.activeCandidateCounters?.compactionPassesUsed,
      },
    })}`);
  });
});
