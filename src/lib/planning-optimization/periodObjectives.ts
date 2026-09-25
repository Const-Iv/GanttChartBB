import type { PlanningFrontierDecision, PlanningOptimizationMode } from "./types";
import sharedObjectives from "../../../backend/src/lib/periodObjectives";
import type { PeriodSearchQuality } from "./periodSearchQuality";

const objectives = sharedObjectives as unknown as {
  PERIOD_OBJECTIVE_VERSION: string;
  getPeriodComparableCost: (decision: PlanningFrontierDecision) => number | null;
  selectPeriodPlanningFrontier: (frontier: PlanningFrontierDecision[]) => Record<PlanningOptimizationMode, string | null>;
  buildPeriodObjectiveSummary: (frontier: PlanningFrontierDecision[]) => Pick<PeriodSearchQuality, "objectiveSet" | "balanceScale" | "selectedByMode">;
};
export const PERIOD_OBJECTIVE_VERSION = objectives.PERIOD_OBJECTIVE_VERSION;

export const getPeriodComparableCost = objectives.getPeriodComparableCost;
export const buildPeriodObjectiveSummary = objectives.buildPeriodObjectiveSummary;

export const selectPeriodPlanningFrontier = <TResult, TContinuation>(
  frontier: PlanningFrontierDecision<TResult, TContinuation>[],
): Record<PlanningOptimizationMode, string | null> => objectives.selectPeriodPlanningFrontier(frontier);
