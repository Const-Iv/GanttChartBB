import { getMetricRegistryEntry, type MetricRegistryEntry } from "@/lib/metrics/metricRegistry";

export const metricIdsByProjectTab = {
  gantt: [
    "readiness.work.project",
    "readiness.work.group",
    "calendar.elapsed.project",
    "schedule.delta.project",
    "critical_path.tasks",
    "critical_path.duration",
    "plan.hours.task",
    "capacity.resource.period",
    "load.hybrid.resource_period",
  ],
  timeline: [
    "readiness.work.group",
    "plan.hours.project",
    "plan.labor_cost.project",
    "plan.throughput.period",
    "report.plan_fact.hours",
  ],
  budget: [
    "plan.hours.project",
    "actual.hours.project",
    "plan.labor_cost.project",
    "actual.labor_cost.project",
    "payment.paid.project",
    "payment.balance.project",
    "service.plan.period",
    "service.actual.period",
  ],
  planning: [
    "schedule.period_planning",
    "plan.hours.period",
    "actual.hours.period",
    "report.plan_fact.hours",
  ],
  analytics: [
    "readiness.work.project",
    "calendar.elapsed.project",
    "schedule.delta.project",
    "plan.throughput.period",
    "plan.hours.period",
    "plan.labor_cost.period",
    "plan.cost_per_percent.period",
    "plan.average_rate.period",
    "reporting.calendar",
  ],
  scenarios: [
    "forecast.finish.scenario",
    "forecast.hours.scenario",
    "forecast.labor_cost.scenario",
    "forecast.service_cost.scenario",
    "forecast.total_cost.scenario",
    "forecast.cost_per_percent.scenario",
    "forecast.team.scenario",
  ],
} as const;

export type MetricProvenanceTab = keyof typeof metricIdsByProjectTab;

export const getMetricProvenanceEntries = (tab: string): MetricRegistryEntry[] => {
  const metricIds = metricIdsByProjectTab[tab as MetricProvenanceTab] ?? [];
  return metricIds
    .map((metricId) => getMetricRegistryEntry(metricId))
    .filter((entry): entry is MetricRegistryEntry => entry !== null);
};
