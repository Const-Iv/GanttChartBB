"use client";

import type { MetricRegistryEntry } from "@/lib/metrics/metricRegistry";

type MetricProvenancePanelProps = {
  entries: MetricRegistryEntry[];
  baselineLabel: string;
  rangeLabel: string;
  completeness: string;
  projectRevision: number | null;
  scheduleRevision: number | null;
  asOf: string;
  timezone: string;
  activationNote?: string | null;
};

export default function MetricProvenancePanel({
  entries,
  baselineLabel,
  rangeLabel,
  completeness,
  projectRevision,
  scheduleRevision,
  asOf,
  timezone,
  activationNote,
}: MetricProvenancePanelProps) {
  if (entries.length === 0) return null;

  return (
    <details
      className="order-30 border-b border-brand-gray/70 bg-slate-50 px-4 py-2 text-[11px] text-brand-black/75"
      data-testid="metric-provenance-panel"
    >
      <summary className="cursor-pointer select-none font-medium text-brand-black">
        Источник и определения метрик · {entries.length} · r{projectRevision ?? "—"}/s{scheduleRevision ?? "—"}
      </summary>
      <div className="mt-2 space-y-2" data-testid="metric-provenance-content">
        <div className="grid gap-1 rounded border border-brand-gray/70 bg-white p-2 md:grid-cols-2 xl:grid-cols-4">
          <div><span className="text-brand-black/45">Baseline:</span> {baselineLabel}</div>
          <div><span className="text-brand-black/45">Range:</span> {rangeLabel}</div>
          <div><span className="text-brand-black/45">Completeness:</span> {completeness}</div>
          <div><span className="text-brand-black/45">As of:</span> {asOf} · {timezone}</div>
        </div>
        {activationNote && (
          <div className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-amber-800">
            {activationNote}
          </div>
        )}
        <div className="grid gap-2 lg:grid-cols-2">
          {entries.map((entry) => (
            <div key={entry.metricId} className="rounded border border-brand-gray/70 bg-white p-2">
              <div className="font-mono text-[10px] font-semibold text-brand-black">{entry.metricId}</div>
              <div className="mt-1 text-brand-black/70">{entry.definition}</div>
              <div className="mt-1 grid gap-x-3 gap-y-0.5 text-[10px] text-brand-black/55 sm:grid-cols-2">
                <div>Scope: {entry.scope}</div>
                <div>Contract range: {entry.range}</div>
                <div>Formula: {entry.formulaVersion}</div>
                <div>Facts: {entry.facts.join(", ")}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}
