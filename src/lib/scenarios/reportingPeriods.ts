import type { ReportingPeriod } from "@/lib/types";

const hasCyclePeriods = (periods: ReportingPeriod[]): boolean =>
  periods.some((period) => period.kind === "cycle");

export const resolveScenarioPlanningReportingPeriods = ({
  reportingPeriods,
  canonicalReportingPeriods,
}: {
  reportingPeriods: ReportingPeriod[];
  canonicalReportingPeriods: ReportingPeriod[];
}): ReportingPeriod[] => {
  if (hasCyclePeriods(canonicalReportingPeriods)) {
    return canonicalReportingPeriods;
  }
  return reportingPeriods;
};
