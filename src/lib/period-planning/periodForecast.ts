import sharedForecast from "../../../backend/src/lib/periodForecast";
import type { ProjectSnapshot } from "@/lib/types";
import type { PeriodPlanningRequest } from "./types";
import type { PeriodCostIssue, PeriodCostTotals } from "./periodCosts";

export interface PeriodForecast {
  version: string;
  planned: PeriodCostTotals | null;
  actual: PeriodCostTotals | null;
  remainingForecast: PeriodCostTotals | null;
  forecastAtCompletion: PeriodCostTotals | null;
  issues: Array<Omit<PeriodCostIssue, "kind"> & { kind: PeriodCostIssue["kind"] | "forecast";
    actualServiceIds?: string[]; workIssueCode?: string }>;
}
export type PeriodForecastInput = { source: ProjectSnapshot; snapshot?: ProjectSnapshot; request: PeriodPlanningRequest;
  startDate: Date | string; endDate: Date | string; administrativeForecastEndDate?: Date | string | null };
export interface ProjectForecast extends PeriodForecast {
  deadline: string | null;
  ranges: { planned: { startDate: string | null; endDate: string | null };
    actualAndRemaining: { startDate: string; endDate: string }; administrativeForecastEndDate: string | null };
}
const forecast = sharedForecast as unknown as {
  FORECAST_MODEL_VERSION: string;
  calculatePeriodForecast: (input: PeriodForecastInput) => PeriodForecast;
  calculateProjectForecast: (input: Pick<PeriodForecastInput, "source" | "snapshot" | "request">) => ProjectForecast;
};
export const PERIOD_FORECAST_VERSION = forecast.FORECAST_MODEL_VERSION;
export const calculatePeriodForecast = forecast.calculatePeriodForecast;
export const calculateProjectForecast = forecast.calculateProjectForecast;
