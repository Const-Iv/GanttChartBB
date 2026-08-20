import { findEffectiveEntry } from "@/lib/dateUtils";
import {
  getProjectCalendarDayOfWeek,
  normalizeProjectDate,
} from "@/lib/schedule/projectTimeZone";
import type {
  AdministrativeWorkloadCategory,
  AdministrativeWorkloadFact,
  AdministrativeWorkloadNorm,
  ProjectSnapshot,
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ResourceRateEntry,
} from "@/lib/types";

const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5];
const HOURS_PRECISION = 4;
const MONEY_PRECISION = 2;

export const ADMINISTRATIVE_WORKLOAD_CATEGORIES: AdministrativeWorkloadCategory[] = [
  "daily",
  "weekly",
  "other",
];

export const ADMINISTRATIVE_WORKLOAD_CATEGORY_LABELS: Record<
  AdministrativeWorkloadCategory,
  string
> = {
  daily: "Daily",
  weekly: "Weekly",
  other: "Прочая админка",
};

const round = (value: number, precision: number) => {
  const multiplier = 10 ** precision;
  return Math.round((value + Number.EPSILON) * multiplier) / multiplier;
};

const toNonNegative = (value: number | null | undefined) =>
  Number.isFinite(value) ? Math.max(0, Number(value)) : 0;

const isInsideException = (
  date: Date,
  exception: ResourceCalendar["exceptions"][number],
) => {
  const target = normalizeProjectDate(date)?.getTime() ?? Number.NaN;
  const start = normalizeProjectDate(new Date(exception.startDate))?.getTime() ?? Number.NaN;
  const end = normalizeProjectDate(new Date(exception.endDate))?.getTime() ?? Number.NaN;
  return Number.isFinite(target) && Number.isFinite(start) && Number.isFinite(end)
    ? target >= start && target <= end
    : false;
};

export const resolveAdministrativeWorkloadNorm = (
  norms: readonly AdministrativeWorkloadNorm[],
  resourceId: string,
  date: Date,
) =>
  findEffectiveEntry(
    norms.filter((norm) => norm.resourceId === resourceId),
    date,
    (norm) => norm.effectiveDate,
  ) ?? null;

export const resolveEffectiveWeeklyCapacity = ({
  resource,
  resourceLoads,
  date,
  defaultWeeklyHours = 40,
}: {
  resource: Pick<Resource, "id" | "maxUnits"> | null | undefined;
  resourceLoads: readonly ResourceLoadEntry[];
  date: Date;
  defaultWeeklyHours?: number;
}) => {
  const load = findEffectiveEntry(
    resourceLoads.filter((entry) => entry.resourceId === resource?.id),
    date,
    (entry) => entry.effectiveDate,
  );
  return toNonNegative(load?.maxUnits ?? resource?.maxUnits ?? defaultWeeklyHours);
};

export type AdministrativeWeeklyHours = Record<AdministrativeWorkloadCategory, number>;

export const normalizeAdministrativeWeeklyHours = (
  norm: AdministrativeWorkloadNorm | null | undefined,
  effectiveWeeklyCapacity: number,
  workingDayCount = DEFAULT_WORKING_DAYS.length,
): AdministrativeWeeklyHours => {
  const empty = { daily: 0, weekly: 0, other: 0 };
  if (!norm) return empty;
  if (norm.mode === "percent") {
    return {
      ...empty,
      other: round(
        effectiveWeeklyCapacity * Math.min(100, toNonNegative(norm.capacityPercent)) / 100,
        HOURS_PRECISION,
      ),
    };
  }
  if (norm.mode === "hours") {
    return {
      ...empty,
      other: round(toNonNegative(norm.fixedWeeklyHours), HOURS_PRECISION),
    };
  }
  return {
    daily: round(
      toNonNegative(norm.dailyHoursPerWorkingDay) * Math.max(0, workingDayCount),
      HOURS_PRECISION,
    ),
    weekly: round(toNonNegative(norm.weeklyCategoryHours), HOURS_PRECISION),
    other: round(toNonNegative(norm.otherWeeklyHours), HOURS_PRECISION),
  };
};

type AdministrativeCapacityContext = {
  resources: readonly Pick<Resource, "id" | "maxUnits">[];
  resourceLoads: readonly ResourceLoadEntry[];
  resourceCalendars: readonly ResourceCalendar[];
  administrativeWorkloadNorms: readonly AdministrativeWorkloadNorm[];
};

export const resolveAdministrativePlanForDate = (
  resourceId: string,
  date: Date,
  context: AdministrativeCapacityContext,
): AdministrativeWeeklyHours => {
  const calendar = context.resourceCalendars.find((item) => item.resourceId === resourceId);
  const workingDays = calendar?.workingDays ?? DEFAULT_WORKING_DAYS;
  const dayOfWeek = getProjectCalendarDayOfWeek(date);
  if (
    dayOfWeek === null ||
    !workingDays.includes(dayOfWeek) ||
    (calendar?.exceptions ?? []).some((exception) => isInsideException(date, exception))
  ) {
    return { daily: 0, weekly: 0, other: 0 };
  }

  const resource = context.resources.find((item) => item.id === resourceId);
  const weeklyCapacity = resolveEffectiveWeeklyCapacity({
    resource,
    resourceLoads: context.resourceLoads,
    date,
  });
  const norm = resolveAdministrativeWorkloadNorm(
    context.administrativeWorkloadNorms,
    resourceId,
    date,
  );
  const weekly = normalizeAdministrativeWeeklyHours(norm, weeklyCapacity, workingDays.length);
  const divisor = Math.max(1, workingDays.length);
  return {
    daily: round(weekly.daily / divisor, HOURS_PRECISION),
    weekly: round(weekly.weekly / divisor, HOURS_PRECISION),
    other: round(weekly.other / divisor, HOURS_PRECISION),
  };
};

export const resolveAdministrativeHoursForDate = (
  resourceId: string,
  date: Date,
  context: AdministrativeCapacityContext,
) => {
  const plan = resolveAdministrativePlanForDate(resourceId, date, context);
  return round(plan.daily + plan.weekly + plan.other, HOURS_PRECISION);
};

const createEmptyCategoryTotals = (): Record<
  AdministrativeWorkloadCategory,
  AdministrativeAnalyticsTotals
> => ({
  daily: createEmptyTotals(),
  weekly: createEmptyTotals(),
  other: createEmptyTotals(),
});

export type AdministrativeAnalyticsTotals = {
  plannedHours: number;
  actualHours: number;
  varianceHours: number;
  plannedCost: number;
  actualCost: number;
  varianceCost: number;
};

export type AdministrativeAnalyticsResourceRow = AdministrativeAnalyticsTotals & {
  resourceId: string;
  resourceName: string;
  categories: Record<AdministrativeWorkloadCategory, AdministrativeAnalyticsTotals>;
};

export type AdministrativeAnalytics = AdministrativeAnalyticsTotals & {
  resources: AdministrativeAnalyticsResourceRow[];
};

const createEmptyTotals = (): AdministrativeAnalyticsTotals => ({
  plannedHours: 0,
  actualHours: 0,
  varianceHours: 0,
  plannedCost: 0,
  actualCost: 0,
  varianceCost: 0,
});

const finalizeTotals = (totals: AdministrativeAnalyticsTotals) => ({
  plannedHours: round(totals.plannedHours, HOURS_PRECISION),
  actualHours: round(totals.actualHours, HOURS_PRECISION),
  varianceHours: round(totals.actualHours - totals.plannedHours, HOURS_PRECISION),
  plannedCost: round(totals.plannedCost, MONEY_PRECISION),
  actualCost: round(totals.actualCost, MONEY_PRECISION),
  varianceCost: round(totals.actualCost - totals.plannedCost, MONEY_PRECISION),
});

const getResourceName = (resource: Resource) =>
  [resource.firstName, resource.lastName].filter(Boolean).join(" ").trim() || resource.nickname || "Без имени";

const createRateResolver = (
  resources: readonly Resource[],
  resourceRates: readonly ResourceRateEntry[],
) => {
  const resourceById = new Map(resources.map((resource) => [resource.id, resource]));
  const ratesByResource = new Map<string, ResourceRateEntry[]>();
  resourceRates.forEach((entry) => {
    const entries = ratesByResource.get(entry.resourceId) ?? [];
    entries.push(entry);
    ratesByResource.set(entry.resourceId, entries);
  });
  return (resourceId: string, date: Date) => {
    const rate = findEffectiveEntry(
      ratesByResource.get(resourceId) ?? [],
      date,
      (entry) => entry.effectiveDate,
    );
    return toNonNegative(rate?.hourlyRate ?? resourceById.get(resourceId)?.hourlyRate);
  };
};

const addTotals = (
  target: AdministrativeAnalyticsTotals,
  values: { plannedHours?: number; actualHours?: number; plannedCost?: number; actualCost?: number },
) => {
  target.plannedHours += values.plannedHours ?? 0;
  target.actualHours += values.actualHours ?? 0;
  target.plannedCost += values.plannedCost ?? 0;
  target.actualCost += values.actualCost ?? 0;
};

export const buildAdministrativeWorkloadAnalytics = ({
  snapshot,
  startDate,
  endDate,
}: {
  snapshot: ProjectSnapshot;
  startDate: Date;
  endDate: Date;
}): AdministrativeAnalytics => {
  const normalizedStart = normalizeProjectDate(startDate);
  const normalizedEnd = normalizeProjectDate(endDate);
  if (!normalizedStart || !normalizedEnd || normalizedStart > normalizedEnd) {
    return { ...createEmptyTotals(), resources: [] };
  }

  const norms = snapshot.administrativeWorkloadNorms ?? [];
  const facts = snapshot.administrativeWorkloadFacts ?? [];
  if (norms.length === 0 && facts.length === 0) {
    return { ...createEmptyTotals(), resources: [] };
  }
  const rates = createRateResolver(snapshot.resources, snapshot.resourceRates ?? []);
  const rows = new Map<string, AdministrativeAnalyticsResourceRow>();
  snapshot.resources.forEach((resource) => {
    rows.set(resource.id, {
      resourceId: resource.id,
      resourceName: getResourceName(resource),
      ...createEmptyTotals(),
      categories: createEmptyCategoryTotals(),
    });
  });

  const capacityContext: AdministrativeCapacityContext = {
    resources: snapshot.resources,
    resourceLoads: snapshot.resourceLoads ?? [],
    resourceCalendars: snapshot.resourceCalendars ?? [],
    administrativeWorkloadNorms: norms,
  };
  const cursor = new Date(normalizedStart);
  while (cursor <= normalizedEnd) {
    snapshot.resources.forEach((resource) => {
      const row = rows.get(resource.id);
      if (!row) return;
      const plan = resolveAdministrativePlanForDate(resource.id, cursor, capacityContext);
      const rate = rates(resource.id, cursor);
      ADMINISTRATIVE_WORKLOAD_CATEGORIES.forEach((category) => {
        const hours = plan[category];
        if (hours <= 0) return;
        addTotals(row, { plannedHours: hours, plannedCost: hours * rate });
        addTotals(row.categories[category], { plannedHours: hours, plannedCost: hours * rate });
      });
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  facts.forEach((fact) => {
    const date = normalizeProjectDate(new Date(fact.date));
    if (!date || date < normalizedStart || date > normalizedEnd) return;
    const row = rows.get(fact.resourceId);
    if (!row || !ADMINISTRATIVE_WORKLOAD_CATEGORIES.includes(fact.category)) return;
    const hours = toNonNegative(fact.hours);
    const cost = hours * rates(fact.resourceId, date);
    addTotals(row, { actualHours: hours, actualCost: cost });
    addTotals(row.categories[fact.category], { actualHours: hours, actualCost: cost });
  });

  const resources = Array.from(rows.values())
    .map((row) => ({
      ...row,
      ...finalizeTotals(row),
      categories: Object.fromEntries(
        ADMINISTRATIVE_WORKLOAD_CATEGORIES.map((category) => [
          category,
          finalizeTotals(row.categories[category]),
        ]),
      ) as AdministrativeAnalyticsResourceRow["categories"],
    }))
    .filter((row) => row.plannedHours > 0 || row.actualHours > 0)
    .sort((left, right) => left.resourceName.localeCompare(right.resourceName, "ru"));
  const totals = resources.reduce<AdministrativeAnalyticsTotals>((result, row) => {
    addTotals(result, row);
    return result;
  }, createEmptyTotals());
  return { ...finalizeTotals(totals), resources };
};

export const buildAdministrativeFactId = (
  resourceId: string,
  dateKey: string,
  category: AdministrativeWorkloadCategory,
) => `admin-fact:${resourceId}:${dateKey}:${category}`;

export const mergeAdministrativeWorkloadFact = (
  facts: readonly AdministrativeWorkloadFact[],
  incoming: AdministrativeWorkloadFact,
): AdministrativeWorkloadFact[] => {
  const existing = facts.find((fact) => fact.id === incoming.id);
  const incomingRefs = incoming.provenance ?? [];
  const existingSourceRowIds = new Set(
    (existing?.provenance ?? []).map((ref) => ref.sourceRowId),
  );
  if (
    existing &&
    incomingRefs.length > 0 &&
    incomingRefs.every((ref) => existingSourceRowIds.has(ref.sourceRowId))
  ) {
    return facts.map((fact) => ({
      ...fact,
      date: new Date(fact.date),
      provenance: fact.provenance?.map((ref) => ({ ...ref })),
    }));
  }
  const next = existing
    ? {
        ...existing,
        hours: round(toNonNegative(existing.hours) + toNonNegative(incoming.hours), HOURS_PRECISION),
        provenance: [
          ...(existing.provenance ?? []),
          ...incomingRefs.filter((ref) => !existingSourceRowIds.has(ref.sourceRowId)),
        ],
      }
    : { ...incoming, hours: round(toNonNegative(incoming.hours), HOURS_PRECISION) };
  return [...facts.filter((fact) => fact.id !== incoming.id), next];
};
