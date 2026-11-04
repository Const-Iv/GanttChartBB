import {
  ADMINISTRATIVE_WORKLOAD_CATEGORIES,
  resolveAdministrativePlanForDate,
} from "@/lib/administrativeWorkload";
import { normalizeProjectDate } from "@/lib/schedule/projectTimeZone";
import type { AdministrativeWorkloadCategory, ProjectSnapshot } from "@/lib/types";

type AdministrativeLoadInput = Pick<ProjectSnapshot,
  "resources" | "resourceLoads" | "resourceCalendars" |
  "administrativeWorkloadNorms" | "administrativeWorkloadFacts"
> & { projectStartDate: Date; projectDeadline: Date };

const nonNegativeHours = (hours: number | undefined) =>
  Number.isFinite(hours) ? Math.max(0, hours ?? 0) : 0;

const indexByResource = <T extends { resourceId: string }>(rows: readonly T[]) => {
  const index = new Map<string, T[]>();
  for (const row of rows) {
    const entries = index.get(row.resourceId) ?? [];
    entries.push(row);
    index.set(row.resourceId, entries);
  }
  return index;
};

export const createAdministrativeLoadHoursResolver = (input: AdministrativeLoadInput) => {
  const loads = indexByResource(input.resourceLoads);
  const calendars = indexByResource(input.resourceCalendars);
  const norms = indexByResource(input.administrativeWorkloadNorms ?? []);
  const contexts = new Map(input.resources.map((resource) => [resource.id, {
    resources: [resource],
    resourceLoads: loads.get(resource.id) ?? [],
    resourceCalendars: calendars.get(resource.id) ?? [],
    administrativeWorkloadNorms: norms.get(resource.id) ?? [],
  }]));
  const start = normalizeProjectDate(input.projectStartDate)?.getTime();
  const end = normalizeProjectDate(input.projectDeadline)?.getTime();
  const facts = new Map<string, Map<number, Partial<Record<AdministrativeWorkloadCategory, number>>>>();
  for (const fact of input.administrativeWorkloadFacts ?? []) {
    const day = normalizeProjectDate(fact.date)?.getTime();
    if (day === undefined || !ADMINISTRATIVE_WORKLOAD_CATEGORIES.includes(fact.category)) continue;
    const resourceFacts = facts.get(fact.resourceId)
      ?? new Map<number, Partial<Record<AdministrativeWorkloadCategory, number>>>();
    const categories = resourceFacts.get(day) ?? {};
    categories[fact.category] = (categories[fact.category] ?? 0) + nonNegativeHours(fact.hours);
    resourceFacts.set(day, categories);
    facts.set(fact.resourceId, resourceFacts);
  }
  const cache = new Map<string, Map<number, number>>();
  return (resourceId: string, date: Date): number => {
    const normalizedDate = normalizeProjectDate(date);
    const context = contexts.get(resourceId);
    if (!normalizedDate || !context) return 0;
    const day = normalizedDate.getTime();
    const resourceCache = cache.get(resourceId) ?? new Map<number, number>();
    const cached = resourceCache.get(day);
    if (cached !== undefined) return cached;
    const plan = start !== undefined && end !== undefined && day >= start && day <= end
      ? resolveAdministrativePlanForDate(resourceId, normalizedDate, context)
      : { daily: 0, weekly: 0, other: 0 };
    const actual = facts.get(resourceId)?.get(day);
    const hours = ADMINISTRATIVE_WORKLOAD_CATEGORIES.reduce(
      (total, category) => total + nonNegativeHours(actual?.[category] ?? plan[category]), 0,
    );
    resourceCache.set(day, hours);
    cache.set(resourceId, resourceCache);
    return hours;
  };
};

export const resolveResourceLoadHours = ({
  plannedTaskHours,
  actualTaskHours,
  administrativeHours,
  dailyCapacity,
}: {
  plannedTaskHours?: number;
  actualTaskHours?: number;
  administrativeHours: number;
  dailyCapacity: number;
}) => {
  const totalHours = nonNegativeHours(actualTaskHours ?? plannedTaskHours)
    + nonNegativeHours(administrativeHours);
  const percent = Number.isFinite(dailyCapacity) && dailyCapacity > 0
    ? totalHours / dailyCapacity * 100 : 0;
  return {
    totalHours,
    // Floating-point addition must not mark exact capacity as overloaded.
    percent: Math.abs(percent - 100) < 1e-9 ? 100 : percent,
  };
};
