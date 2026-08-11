import { adaptProjectSliceToScenarioInput } from "@/lib/period-planning/projectSliceAdapter";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";
import {
  calculateScenarioScheduleIteratively,
  calculateScenarioScheduleWithValidation,
} from "@/lib/scenarios/scenarioPageSeams";
import type { ScenarioPlanningContext } from "@/lib/scenarios/planningConstraints";
import { normalizeScenarioActiveBlockLimit } from "@/lib/scenarios/scenarioSchedulingOrder";
import type { ProjectSnapshot, ScenarioCalculatedSchedule, ScheduleValidationError } from "@/lib/types";
import { parseProjectDateKey } from "@/lib/schedule/projectTimeZone";

export const PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT = 500;

export type PeriodPlanningCalculationMode = "empty" | "standard" | "large_slice";

export interface PeriodPlanningScenarioScheduleResult {
  slice: ReturnType<typeof adaptProjectSliceToScenarioInput>;
  result: { schedule: ScenarioCalculatedSchedule; unfixableErrors: ScheduleValidationError[] } | null;
  calculationMode: PeriodPlanningCalculationMode;
  activeBlockLimitPerResource: number;
}

const parseDateKey = parseProjectDateKey;

const buildPeriodPlanningContext = ({
  snapshot,
  request,
}: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
}): ScenarioPlanningContext => {
  const hasBudgetConstraint = request.budgetRows.some((row) => row.budget > 0);
  const activeBlockLimitPerResource = normalizeScenarioActiveBlockLimit(
    request.activeBlockLimitPerResource ?? snapshot.planningPolicy?.activeBlockLimitPerResource
  );

  return {
    planningConstraint: {
      mode: hasBudgetConstraint ? "cycle_budget" : "none",
      cycleBudget: null,
      budgetLimits: hasBudgetConstraint
        ? request.budgetRows.map((row) => ({
            id: row.id,
            label: row.label,
            startDate: row.startDate,
            endDate: row.endDate,
            budget: row.budget,
          }))
        : [],
      cycleSource: "project_reporting_periods",
      includeServices: true,
      activeBlockLimitPerResource,
      interchangeableRoleIds: [],
    },
    reportingPeriods: snapshot.reportingPeriods,
    serviceExpenses: snapshot.serviceExpenses,
  };
};

export const calculatePeriodPlanScenarioSchedule = ({
  snapshot,
  request,
}: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
}): PeriodPlanningScenarioScheduleResult => {
  const slice = adaptProjectSliceToScenarioInput({ snapshot, request });
  const planningContext = buildPeriodPlanningContext({ snapshot, request });
  const activeBlockLimitPerResource = normalizeScenarioActiveBlockLimit(
    planningContext.planningConstraint?.activeBlockLimitPerResource
  );
  if (slice.lines.length === 0) {
    return {
      slice,
      result: null,
      calculationMode: "empty",
      activeBlockLimitPerResource,
    };
  }

  const startDate = parseDateKey(request.range.startDate);
  if (slice.lines.length > PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT) {
    return {
      slice,
      result: calculateScenarioScheduleWithValidation(slice.lines, startDate, slice.catalog, null, planningContext),
      calculationMode: "large_slice",
      activeBlockLimitPerResource,
    };
  }

  return {
    slice,
    result: calculateScenarioScheduleIteratively(slice.lines, startDate, slice.catalog, null, planningContext),
    calculationMode: "standard",
    activeBlockLimitPerResource,
  };
};
