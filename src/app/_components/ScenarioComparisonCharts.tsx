import type {
  ScenarioComparisonRow,
  TopMetric,
} from "@/lib/scenarios/comparisonAnalysis";

type ScenarioComparisonChartsProps = {
  rows: ScenarioComparisonRow[];
  metric: TopMetric;
  formatMoney: (value: number) => string;
};

type FlowPoint = {
  monthKey: string;
  monthLabel: string;
  totalsByScenarioId: Record<string, number>;
};

const getMetricLabel = (metric: TopMetric): string => {
  switch (metric) {
    case "duration":
      return "срок";
    case "budget":
      return "бюджет";
    case "cost_per_percent":
      return "стоимость 1%";
    case "balance":
    default:
      return "баланс";
  }
};

const buildConicGradient = (row: ScenarioComparisonRow): string => {
  const total = row.roleBreakdown.reduce((sum, role) => sum + role.capacityCost, 0);
  if (total <= 0 || row.roleBreakdown.length === 0) {
    return "conic-gradient(#E5E7EB 0% 100%)";
  }
  let cursor = 0;
  const segments: string[] = [];
  row.roleBreakdown.forEach(role => {
    const ratio = role.capacityCost / total;
    const start = cursor * 100;
    cursor += ratio;
    const end = Math.min(100, cursor * 100);
    segments.push(`${role.roleColor} ${start.toFixed(2)}% ${end.toFixed(2)}%`);
  });
  if (cursor < 1) {
    segments.push(`#E5E7EB ${(cursor * 100).toFixed(2)}% 100%`);
  }
  return `conic-gradient(${segments.join(", ")})`;
};

const buildCashFlowPoints = (rows: ScenarioComparisonRow[]): FlowPoint[] => {
  const map = new Map<string, FlowPoint>();
  rows.forEach(row => {
    row.cashFlow.forEach(month => {
      const existing = map.get(month.monthKey);
      if (existing) {
        existing.totalsByScenarioId[row.scenarioId] = month.totalCost;
        return;
      }
      map.set(month.monthKey, {
        monthKey: month.monthKey,
        monthLabel: month.monthLabel,
        totalsByScenarioId: { [row.scenarioId]: month.totalCost },
      });
    });
  });
  return [...map.values()].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
};

const BAR_COLORS = ["#111827", "#FBBF24"];

export default function ScenarioComparisonCharts({
  rows,
  metric,
  formatMoney,
}: ScenarioComparisonChartsProps) {
  if (rows.length === 0) {
    return (
      <div className="rounded-md border border-brand-gray/70 bg-surface-muted px-3 py-3 text-[11px] text-brand-black/60">
        Для визуализации выберите сценарии.
      </div>
    );
  }

  const pieOuter = rows[0];
  const pieInner = rows[1] ?? null;
  const flowPoints = buildCashFlowPoints(rows);
  const maxFlow = Math.max(
    1,
    ...flowPoints.flatMap(point =>
      rows.map(row => point.totalsByScenarioId[row.scenarioId] ?? 0)
    )
  );

  return (
    <div className="space-y-3">
      <div className="rounded-md border border-brand-gray/70 bg-white p-3">
        <div className="flex items-center justify-between">
          <h5 className="text-[11px] font-semibold text-brand-black">
            Pie overlay по ролям (стоимость труда)
          </h5>
          <span className="text-[10px] text-brand-black/60">
            top-2 по метрике: {getMetricLabel(metric)}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-start gap-4">
          <div className="relative h-44 w-44 shrink-0">
            <div
              className="absolute inset-0 rounded-full border border-brand-gray/60"
              style={{ background: buildConicGradient(pieOuter) }}
              title={pieOuter.scenarioName}
            />
            {pieInner && (
              <div
                className="absolute left-6 top-6 h-32 w-32 rounded-full border border-white/90"
                style={{ background: buildConicGradient(pieInner), boxShadow: "0 0 0 2px rgba(255,255,255,0.9)" }}
                title={pieInner.scenarioName}
              />
            )}
            <div className="absolute left-[38%] top-[42%] rounded bg-white/85 px-2 py-1 text-[9px] text-brand-black/80">
              {pieInner ? "outer vs inner" : "single"}
            </div>
          </div>

          <div className="min-w-[220px] flex-1 space-y-2 text-[10px]">
            {rows.map((row, index) => (
              <div key={`chart-row-${row.scenarioId}`} className="rounded border border-brand-gray/60 p-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-brand-black">
                    {index === 0 ? "Outer" : "Inner"}: {row.scenarioName}
                  </span>
                  <span className="text-brand-black/60">{formatMoney(row.teamCapacityCost)}</span>
                </div>
                <div className="mt-1 grid grid-cols-1 gap-1">
                  {row.roleBreakdown.slice(0, 6).map(role => (
                    <div key={`${row.scenarioId}-${role.roleId}`} className="flex items-center justify-between">
                      <span className="flex items-center gap-1 text-brand-black/70">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: role.roleColor }}
                        />
                        {role.roleName}
                      </span>
                      <span className="text-brand-black/60">{formatMoney(role.capacityCost)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-md border border-brand-gray/70 bg-white p-3">
        <h5 className="text-[11px] font-semibold text-brand-black">Cash flow по месяцам (top-2)</h5>
        {flowPoints.length === 0 ? (
          <div className="mt-2 text-[10px] text-brand-black/60">Нет данных по cash flow.</div>
        ) : (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-3 text-[10px]">
              {rows.map((row, index) => (
                <span key={`flow-legend-${row.scenarioId}`} className="inline-flex items-center gap-1 text-brand-black/70">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm"
                    style={{ backgroundColor: BAR_COLORS[index] ?? "#9CA3AF" }}
                  />
                  {row.scenarioName}
                </span>
              ))}
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-[420px]">
                <div className="flex items-end gap-2 rounded border border-brand-gray/60 bg-surface-muted/50 px-2 pb-2 pt-6">
                  {flowPoints.map(point => (
                    <div key={point.monthKey} className="flex flex-1 min-w-[48px] flex-col items-center gap-1">
                      <div className="flex h-40 w-full items-end justify-center gap-1">
                        {rows.map((row, index) => {
                          const value = point.totalsByScenarioId[row.scenarioId] ?? 0;
                          const height = Math.max(2, Math.round((value / maxFlow) * 150));
                          return (
                            <div
                              key={`${point.monthKey}-${row.scenarioId}`}
                              className="w-3 rounded-t"
                              style={{
                                height: `${height}px`,
                                backgroundColor: BAR_COLORS[index] ?? "#9CA3AF",
                              }}
                              title={`${row.scenarioName}: ${formatMoney(value)}`}
                            />
                          );
                        })}
                      </div>
                      <span className="text-[9px] text-brand-black/70">{point.monthLabel}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
