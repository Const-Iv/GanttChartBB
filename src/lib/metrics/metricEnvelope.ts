import { getMetricRegistryEntry, type MetricNature, type MetricUnit } from "@/lib/metrics/metricRegistry";

export type MetricCompleteness = "complete" | "partial" | "missing";

export type MetricEnvelope<TValue> = {
  metricId: string;
  value: TValue | null;
  nature: MetricNature;
  unit: MetricUnit;
  formulaVersion: string;
  baseline: string;
  scope: string;
  range: string;
  completeness: MetricCompleteness;
  projectRevision: number;
  scheduleRevision: number | null;
  asOf: string;
  sourceHash: string | null;
  provenance: string[];
};

export const createMetricEnvelope = <TValue>({
  metricId,
  value,
  completeness,
  projectRevision,
  scheduleRevision = null,
  asOf,
  sourceHash = null,
  provenance = [],
  baseline,
  scope,
  range,
}: {
  metricId: string;
  value: TValue | null;
  completeness: MetricCompleteness;
  projectRevision: number;
  scheduleRevision?: number | null;
  asOf: string;
  sourceHash?: string | null;
  provenance?: string[];
  baseline?: string;
  scope?: string;
  range?: string;
}): MetricEnvelope<TValue> => {
  const contract = getMetricRegistryEntry(metricId);
  if (!contract) {
    throw new Error(`Metric contract is not registered: ${metricId}`);
  }
  return {
    metricId,
    value,
    nature: contract.nature,
    unit: contract.unit,
    formulaVersion: contract.formulaVersion,
    baseline: baseline ?? contract.baseline,
    scope: scope ?? contract.scope,
    range: range ?? contract.range,
    completeness,
    projectRevision,
    scheduleRevision,
    asOf,
    sourceHash,
    provenance,
  };
};
