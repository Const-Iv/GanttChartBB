import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { ResourceRateEntry } from "@/lib/types";
import resourceRateNormalization from "../../backend/src/lib/resourceRateNormalization";
import { normalizeToProjectDate } from "@/lib/dateUtils";

export const withChangedActiveRates = <T extends { id: string; hourlyRate?: number }>(
  resources: T[], before: readonly ResourceRateEntry[], after: readonly ResourceRateEntry[], today = new Date(),
): T[] => {
  if (before.length === after.length && before.every((entry, i) => entry === after[i])) return resources;
  const changes: Map<string, ResourceRateEntry> = resourceRateNormalization.changedActiveRates(before, after, today);
  if (!changes.size) return resources;
  return resources.map(resource => {
    const active = changes.get(resource.id);
    return active && active.hourlyRate !== resource.hourlyRate ? { ...resource, hourlyRate: active.hourlyRate } : resource;
  });
};

const rateDayKey = (entry: Pick<ResourceRateEntry, "resourceId" | "effectiveDate">) =>
  JSON.stringify([entry.resourceId, formatProjectDateKey(entry.effectiveDate)]);

export const upsertResourceRatesForDays = (
  entries: ResourceRateEntry[],
  assignments: ResourceRateEntry[],
): ResourceRateEntry[] => {
  const idByDay = new Map<string, string>();
  const dayById = new Map<string, string>();
  entries.forEach(entry => {
    const key = rateDayKey(entry);
    if (!idByDay.has(key)) idByDay.set(key, entry.id);
    dayById.set(entry.id, key);
  });
  const upsert = assignments.map(entry => {
    const effectiveDate = normalizeToProjectDate(entry.effectiveDate);
    const key = rateDayKey({ ...entry, effectiveDate });
    const id = idByDay.get(key) ?? entry.id;
    const previousDay = dayById.get(id);
    if (previousDay && previousDay !== key && idByDay.get(previousDay) === id) idByDay.delete(previousDay);
    idByDay.set(key, id);
    dayById.set(id, key);
    return { ...entry, id, effectiveDate };
  });
  return resourceRateNormalization.applyResourceRatePatchByCalendarDay(entries, { upsert });
};

export const getResourceRateAssignmentError = (entry: ResourceRateEntry): string | null => {
  try {
    resourceRateNormalization.applyResourceRatePatchByCalendarDay([], { upsert: [entry] });
    return null;
  } catch (error) {
    if (error instanceof resourceRateNormalization.ResourceRateNormalizationError) return error.message;
    throw error;
  }
};

export const upsertResourceRateForDay = ({
  entries,
  entry,
  sourceEntryId,
}: {
  entries: ResourceRateEntry[];
  entry: ResourceRateEntry;
  sourceEntryId?: string;
}): ResourceRateEntry[] => sourceEntryId
  ? resourceRateNormalization.applyResourceRatePatchByCalendarDay(entries, {
      upsert: [{ ...entry, id: sourceEntryId, effectiveDate: normalizeToProjectDate(entry.effectiveDate) }],
    })
  : upsertResourceRatesForDays(entries, [entry]);

export const findResourceRateDayConflict = ({
  entries,
  resourceId,
  effectiveDate,
  excludeEntryId,
}: {
  entries: ResourceRateEntry[];
  resourceId: string;
  effectiveDate: Date;
  excludeEntryId?: string;
}) => {
  const dateKey = formatProjectDateKey(effectiveDate);
  return entries.find(entry =>
    entry.resourceId === resourceId &&
    entry.id !== excludeEntryId &&
    formatProjectDateKey(entry.effectiveDate) === dateKey
  ) ?? null;
};
