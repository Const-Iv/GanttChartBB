import type {
  PlanningCandidateEvaluation,
  PlanningCandidateSpec,
  PlanningFrontierDecision,
  PlanningOptimizationMode,
} from "@/lib/planning-optimization/types";

const finishTime = (value: string): number => {
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed;
};

const dominates = (
  left: PlanningCandidateEvaluation,
  right: PlanningCandidateEvaluation
): boolean => {
  if (!left.valid || !right.valid) return false;
  const pairs: Array<[number, number]> = [
    [left.metrics.durationDays, right.metrics.durationDays],
    [left.metrics.totalBudget, right.metrics.totalBudget],
    [finishTime(left.metrics.finishDate), finishTime(right.metrics.finishDate)],
  ];
  const noWorse = pairs.every(([leftValue, rightValue]) => leftValue <= rightValue);
  const strictlyBetter = pairs.some(([leftValue, rightValue]) => leftValue < rightValue);
  const baselineBreaksSemanticTie =
    left.candidateId === "baseline" && right.candidateId !== "baseline" &&
    pairs.every(([leftValue, rightValue]) => leftValue === rightValue);
  return noWorse && (strictlyBetter || baselineBreaksSemanticTie);
};

export const buildPlanningFrontier = <TResult, TContinuation>(params: {
  baseline: PlanningCandidateEvaluation<TResult, TContinuation>;
  candidates: Array<PlanningCandidateEvaluation<TResult, TContinuation>>;
  specs: Array<PlanningCandidateSpec>;
}): {
  baseline: PlanningFrontierDecision<TResult, TContinuation>;
  decisions: Array<PlanningFrontierDecision<TResult, TContinuation>>;
  frontier: Array<PlanningFrontierDecision<TResult, TContinuation>>;
} => {
  const labels = new Map(params.specs.map(spec => [spec.id, spec.label]));
  const all = [params.baseline, ...params.candidates];
  const decisions = all.map(evaluation => {
    const dominator = all
      .filter(candidate => candidate.candidateId !== evaluation.candidateId)
      .sort((left, right) => left.candidateId.localeCompare(right.candidateId))
      .find(candidate => dominates(candidate, evaluation));
    return {
      ...evaluation,
      label: evaluation.candidateId === "baseline"
        ? "Текущий план"
        : labels.get(evaluation.candidateId) ?? evaluation.candidateId,
      isBaseline: evaluation.candidateId === "baseline",
      isParetoOptimal: evaluation.valid && !dominator,
      dominatedById: dominator?.candidateId ?? null,
    };
  });
  return {
    baseline: decisions[0],
    decisions,
    frontier: decisions
      .filter(decision => decision.isParetoOptimal)
      .sort((left, right) => left.candidateId.localeCompare(right.candidateId)),
  };
};

const compareForMode = <TResult, TContinuation>(
  mode: PlanningOptimizationMode,
  left: PlanningFrontierDecision<TResult, TContinuation>,
  right: PlanningFrontierDecision<TResult, TContinuation>
): number => {
  if (mode === "duration") {
    return finishTime(left.metrics.finishDate) - finishTime(right.metrics.finishDate) ||
      left.metrics.durationDays - right.metrics.durationDays ||
      left.metrics.totalBudget - right.metrics.totalBudget ||
      left.candidateId.localeCompare(right.candidateId);
  }
  if (mode === "budget") {
    return left.metrics.totalBudget - right.metrics.totalBudget ||
      finishTime(left.metrics.finishDate) - finishTime(right.metrics.finishDate) ||
      left.candidateId.localeCompare(right.candidateId);
  }
  return left.metrics.balanceScore - right.metrics.balanceScore ||
    left.metrics.totalBudget - right.metrics.totalBudget ||
    finishTime(left.metrics.finishDate) - finishTime(right.metrics.finishDate) ||
    left.candidateId.localeCompare(right.candidateId);
};

export const selectPlanningFrontierByMode = <TResult, TContinuation>(
  frontier: Array<PlanningFrontierDecision<TResult, TContinuation>>
): Record<PlanningOptimizationMode, string> => ({
  duration: [...frontier].sort((left, right) => compareForMode("duration", left, right))[0]?.candidateId ?? "baseline",
  budget: [...frontier].sort((left, right) => compareForMode("budget", left, right))[0]?.candidateId ?? "baseline",
  balance: [...frontier].sort((left, right) => compareForMode("balance", left, right))[0]?.candidateId ?? "baseline",
});
