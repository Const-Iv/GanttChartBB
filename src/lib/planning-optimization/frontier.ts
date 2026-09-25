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

const getComparableBudget = (
  evaluation: PlanningCandidateEvaluation,
): number | null => {
  const metrics = evaluation.metrics;
  if (Object.hasOwn(metrics, "forecastAtCompletion")) {
    return typeof metrics.forecastAtCompletion === "number" && Number.isFinite(metrics.forecastAtCompletion)
      ? metrics.forecastAtCompletion : null;
  }
  if (Object.prototype.hasOwnProperty.call(metrics, "projectPlannedCost")) {
    return typeof metrics.projectPlannedCost === "number" &&
      Number.isFinite(metrics.projectPlannedCost)
      ? metrics.projectPlannedCost
      : null;
  }
  return Number.isFinite(metrics.totalBudget) ? metrics.totalBudget : null;
};

const dominates = (
  left: PlanningCandidateEvaluation,
  right: PlanningCandidateEvaluation
): boolean => {
  if (!left.valid || !right.valid) return false;
  const leftBudget = getComparableBudget(left);
  const rightBudget = getComparableBudget(right);
  if (leftBudget === null || rightBudget === null) return false;
  const pairs: Array<[number, number]> = [
    [left.metrics.durationDays, right.metrics.durationDays],
    [leftBudget, rightBudget],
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
  const leftBudget = getComparableBudget(left) ?? Number.POSITIVE_INFINITY;
  const rightBudget = getComparableBudget(right) ?? Number.POSITIVE_INFINITY;
  if (mode === "duration") {
    return finishTime(left.metrics.finishDate) - finishTime(right.metrics.finishDate) ||
      left.metrics.durationDays - right.metrics.durationDays ||
      leftBudget - rightBudget ||
      left.candidateId.localeCompare(right.candidateId);
  }
  if (mode === "budget") {
    return leftBudget - rightBudget ||
      finishTime(left.metrics.finishDate) - finishTime(right.metrics.finishDate) ||
      left.candidateId.localeCompare(right.candidateId);
  }
  return (left.metrics.balanceScore ?? Number.POSITIVE_INFINITY) -
    (right.metrics.balanceScore ?? Number.POSITIVE_INFINITY) ||
    leftBudget - rightBudget ||
    finishTime(left.metrics.finishDate) - finishTime(right.metrics.finishDate) ||
    left.candidateId.localeCompare(right.candidateId);
};

const isEligibleForMode = <TResult, TContinuation>(
  mode: PlanningOptimizationMode,
  decision: PlanningFrontierDecision<TResult, TContinuation>,
): boolean => {
  if (
    decision.isBaseline ||
    !decision.valid ||
    !Number.isFinite(decision.metrics.durationDays) ||
    !Number.isFinite(finishTime(decision.metrics.finishDate))
  ) {
    return false;
  }
  if (mode === "duration") return true;
  if (getComparableBudget(decision) === null) return false;
  return mode === "budget" || (
    typeof decision.metrics.balanceScore === "number" &&
    Number.isFinite(decision.metrics.balanceScore)
  );
};

const selectForMode = <TResult, TContinuation>(
  mode: PlanningOptimizationMode,
  frontier: Array<PlanningFrontierDecision<TResult, TContinuation>>,
): string | null =>
  [...frontier]
    .filter((decision) => isEligibleForMode(mode, decision))
    .sort((left, right) => compareForMode(mode, left, right))[0]?.candidateId ?? null;

export const selectPlanningFrontierByMode = <TResult, TContinuation>(
  frontier: Array<PlanningFrontierDecision<TResult, TContinuation>>
): Record<PlanningOptimizationMode, string | null> => ({
  duration: selectForMode("duration", frontier),
  budget: selectForMode("budget", frontier),
  balance: selectForMode("balance", frontier),
});
