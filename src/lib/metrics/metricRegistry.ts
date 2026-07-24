import registryData from "@/lib/metrics/registry.json";

export type MetricNature =
  | "plan"
  | "actual"
  | "forecast"
  | "readiness"
  | "calendar"
  | "capacity"
  | "labor_cost"
  | "service_cost"
  | "payment";

export type MetricUnit = "seconds" | "hours" | "currency" | "percent" | "days" | "count";

export type MetricRegistrySourceRef = {
  file: string;
  pattern: string;
};

export type MetricRegistryEntry = {
  metricId: string;
  definition: string;
  nature: MetricNature;
  unit: MetricUnit;
  writers: string[];
  readers: string[];
  facts: string[];
  formulaVersion: string;
  baseline: string;
  scope: string;
  range: string;
  fallbacks: string[];
  persistence: string[];
  viewDependencies: string[];
  completeness: string;
  regressionGuard: string;
  evidence: string[];
  sourceRefs: MetricRegistrySourceRef[];
  recommendations: string[];
};

export const metricRegistry = registryData as MetricRegistryEntry[];

export const metricRegistryById = new Map(metricRegistry.map((entry) => [entry.metricId, entry]));

export const getMetricRegistryEntry = (metricId: string): MetricRegistryEntry | null =>
  metricRegistryById.get(metricId) ?? null;
