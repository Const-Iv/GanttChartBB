import { buildPeriodObjectiveSummary, PERIOD_OBJECTIVE_VERSION } from "./periodObjectives";
import type { PlanningCandidateSpec, PlanningFrontierDecision, PlanningOptimizationMode, PlanningOptimizationPolicy } from "./types";

export interface PeriodSearchQuality {
  version: "period-search-quality-v1";
  status: "best_in_checked_space" | "feasible_not_exhaustive";
  globalOptimumProven: false;
  infeasibilityProven: false;
  inputFingerprint: string;
  candidateSpaceFingerprint: string;
  algorithmVersions: string[];
  seed: number;
  budget: PlanningOptimizationPolicy;
  objectiveVersion: string;
  costMetric: "forecastAtCompletion" | "projectPlannedCost";
  plannedCandidateCount: number;
  // Optional only for receipts saved before the complete search manifest was recorded.
  plannedCandidates?: Array<{ candidateId: string; activeBlockLimitPerResource: number | null }>;
  checkedCandidateCount: number;
  complete: boolean;
  stopReason: "checked_space_exhausted" | "work_remaining";
  checked: Array<{ candidateId: string; semanticStateHash: string; valid: boolean; complete: boolean;
    queueId: string | null; activeBlockLimitPerResource: number | null; strategy: string | null }>;
  objectiveSet: Array<{ candidateId: string; finishDate: string; cost: number | null; movedTaskCount: number | null }>;
  balanceScale: { minimumFinish: string | null; maximumFinish: string | null; minimumCost: number | null; maximumCost: number | null };
  selectedByMode: Record<PlanningOptimizationMode, string | null>;
  lowerBounds: { finishDate: null; cost: null; reason: "no_bound_for_full_model" };
}

export const buildPeriodSearchQuality = <TResult, TContinuation>(input: {
  inputFingerprint: string; candidateSpaceFingerprint: string;
  algorithmVersions: string[]; seed: number; policy: PlanningOptimizationPolicy;
  specs: PlanningCandidateSpec[]; decisions: PlanningFrontierDecision<TResult, TContinuation>[];
  frontier: PlanningFrontierDecision<TResult, TContinuation>[];
  selectedByMode: Record<PlanningOptimizationMode, string | null>; complete: boolean;
}): PeriodSearchQuality => {
  const specs = new Map(input.specs.map(spec => [spec.id, spec]));
  const checked = input.decisions.filter(item => !item.isBaseline).map(item => {
    const payload = specs.get(item.candidateId)?.payload;
    const data = payload !== null && typeof payload === "object" ? payload as Record<string, unknown> : {};
    return { candidateId: item.candidateId, semanticStateHash: item.semanticStateHash, valid: item.valid,
      complete: !item.needsContinuation, queueId: typeof data.queueId === "string" ? data.queueId : null,
      activeBlockLimitPerResource: typeof data.activeBlockLimitPerResource === "number" ? data.activeBlockLimitPerResource : null,
      strategy: typeof data.strategy === "string" ? data.strategy : null };
  });
  const objectiveSummary = buildPeriodObjectiveSummary(input.frontier);
  const complete = input.complete && checked.length === input.specs.length && checked.every(item => item.complete);
  return { version: "period-search-quality-v1", status: complete ? "best_in_checked_space" : "feasible_not_exhaustive",
    globalOptimumProven: false, infeasibilityProven: false,
    inputFingerprint: input.inputFingerprint, candidateSpaceFingerprint: input.candidateSpaceFingerprint,
    algorithmVersions: input.algorithmVersions, seed: input.seed, budget: input.policy,
    objectiveVersion: PERIOD_OBJECTIVE_VERSION,
    costMetric: input.decisions.some(item => Object.hasOwn(item.metrics, "forecastAtCompletion")) ? "forecastAtCompletion" : "projectPlannedCost",
    plannedCandidateCount: input.specs.length,
    plannedCandidates: input.specs.map(spec => {
      const payload = spec.payload as { activeBlockLimitPerResource?: unknown } | null;
      return { candidateId: spec.id, activeBlockLimitPerResource:
        typeof payload?.activeBlockLimitPerResource === "number" ? payload.activeBlockLimitPerResource : null };
    }),
    // Preserve the stored evidence contract; completed UI checks are derived separately.
    checkedCandidateCount: checked.length, complete,
    stopReason: complete ? "checked_space_exhausted" : "work_remaining", checked, ...objectiveSummary,
    lowerBounds: { finishDate: null, cost: null, reason: "no_bound_for_full_model" },
  };
};
