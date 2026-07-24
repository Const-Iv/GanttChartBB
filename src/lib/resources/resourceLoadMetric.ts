export type ResourceLoadMetricMode = "plan" | "actual" | "hybrid";
export type ResourceLoadCompleteness = "complete" | "missing";

export type ResourceLoadMetricValue = {
  hours: number | null;
  source: "plan" | "actual";
  completeness: ResourceLoadCompleteness;
  formulaVersion: "load-plan/v1" | "load-actual/v1" | "load-hybrid/v2-boundary";
};

type ResolveResourceLoadMetricParams = {
  mode: ResourceLoadMetricMode;
  dateKey: string;
  dataBoundaryKey?: string | null;
  plannedHours?: number;
  actualHours?: number;
};

const resolvePlan = (plannedHours?: number): ResourceLoadMetricValue => ({
  hours: Number.isFinite(plannedHours) ? Math.max(0, plannedHours ?? 0) : 0,
  source: "plan",
  completeness: "complete",
  formulaVersion: "load-plan/v1",
});

const resolveActual = (actualHours?: number): ResourceLoadMetricValue => ({
  hours: Number.isFinite(actualHours) ? Math.max(0, actualHours ?? 0) : null,
  source: "actual",
  completeness: Number.isFinite(actualHours) ? "complete" : "missing",
  formulaVersion: "load-actual/v1",
});

export const resolveResourceLoadMetric = ({
  mode,
  dateKey,
  dataBoundaryKey,
  plannedHours,
  actualHours,
}: ResolveResourceLoadMetricParams): ResourceLoadMetricValue => {
  if (mode === "plan") return resolvePlan(plannedHours);
  if (mode === "actual") return resolveActual(actualHours);
  if (!dataBoundaryKey) {
    throw new Error("Hybrid resource load requires an explicit data boundary.");
  }
  const resolved = dateKey <= dataBoundaryKey ? resolveActual(actualHours) : resolvePlan(plannedHours);
  return { ...resolved, formulaVersion: "load-hybrid/v2-boundary" };
};
