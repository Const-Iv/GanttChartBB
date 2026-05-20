import { adaptProjectSliceToScenarioInput } from "@/lib/period-planning/projectSliceAdapter";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";
import {
  calculateScenarioScheduleIteratively,
  calculateScenarioScheduleWithValidation,
} from "@/lib/scenarios/scenarioPageSeams";
import type { ScenarioPlanningContext } from "@/lib/scenarios/planningConstraints";
import type { ProjectSnapshot, ScenarioCalculatedSchedule, ScheduleValidationError } from "@/lib/types";

export const PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT = 500;

export type PeriodPlanningCalculationMode = "empty" | "standard" | "large_slice";

export interface PeriodPlanningScenarioScheduleResult {
  slice: ReturnType<typeof adaptProjectSliceToScenarioInput>;
  result: { schedule: ScenarioCalculatedSchedule; unfixableErrors: ScheduleValidationError[] } | null;
  calculationMode: PeriodPlanningCalculationMode;
}

const parseDateKey = (value: string): Date => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const buildPeriodPlanningContext = ({
  snapshot,
  request,
}: {
  snapshot: ProjectSnapshot;
  request: PeriodPlanningRequest;
}): ScenarioPlanningContext | undefined => {
  if (request.budgetRows.length === 0) return undefined;
  if (!request.budgetRows.some((row) => row.budget > 0)) return undefined;

  return {
    planningConstraint: {
      mode: "cycle_budget",
      cycleBudget: null,
      budgetLimits: request.budgetRows.map((row) => ({
        id: row.id,
        label: row.label,
        startDate: row.startDate,
        endDate: row.endDate,
        budget: row.budget,
      })),
      cycleSource: "project_reporting_periods",
      includeServices: true,
      activeBlockLimitPerResource: null,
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
  if (slice.lines.length === 0) {
    return {
      slice,
      result: null,
      calculationMode: "empty",
    };
  }

  const startDate = parseDateKey(request.range.startDate);
  const planningContext = buildPeriodPlanningContext({ snapshot, request });

  if (slice.lines.length > PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT) {
    return {
      slice,
      result: calculateScenarioScheduleWithValidation(slice.lines, startDate, slice.catalog, null, planningContext),
      calculationMode: "large_slice",
    };
  }

  return {
    slice,
    result: calculateScenarioScheduleIteratively(slice.lines, startDate, slice.catalog, null, planningContext),
    calculationMode: "standard",
  };
};
