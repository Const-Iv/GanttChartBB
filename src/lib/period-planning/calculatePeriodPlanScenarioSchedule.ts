import { adaptProjectSliceToScenarioInput } from "@/lib/period-planning/projectSliceAdapter";
import type { PeriodPlanningRequest } from "@/lib/period-planning/types";
import {
  calculateScenarioScheduleIteratively,
  calculateScenarioScheduleWithValidation,
} from "@/lib/scenarios/scenarioPageSeams";
import type { ProjectSnapshot, ScenarioCalculatedSchedule, ScheduleValidationError } from "@/lib/types";

export const PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT = 500;

export type PeriodPlanningOptimizationMode = "empty" | "iterative" | "single_pass_large_slice";

export interface PeriodPlanningScenarioScheduleResult {
  slice: ReturnType<typeof adaptProjectSliceToScenarioInput>;
  result: { schedule: ScenarioCalculatedSchedule; unfixableErrors: ScheduleValidationError[] } | null;
  optimizationMode: PeriodPlanningOptimizationMode;
}

const parseDateKey = (value: string): Date => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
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
      optimizationMode: "empty",
    };
  }

  const startDate = parseDateKey(request.range.startDate);

  if (slice.lines.length > PERIOD_PLANNING_ITERATIVE_OPTIMIZATION_LINE_LIMIT) {
    return {
      slice,
      result: calculateScenarioScheduleWithValidation(slice.lines, startDate, slice.catalog),
      optimizationMode: "single_pass_large_slice",
    };
  }

  return {
    slice,
    result: calculateScenarioScheduleIteratively(slice.lines, startDate, slice.catalog),
    optimizationMode: "iterative",
  };
};
