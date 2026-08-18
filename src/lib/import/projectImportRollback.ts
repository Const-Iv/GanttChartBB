import type { AssignmentKey, EntityPatch, ProjectChangesInput } from "@/lib/api";
import type {
  Group,
  AdministrativeWorkloadFact,
  ProjectImportHistoryEntry,
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  ResourceRateEntry,
  Task,
  TaskAssignment,
} from "@/lib/types";

export type TimeDoctorImportDomainState = {
  tasks: readonly Task[];
  groups: readonly Group[];
  resources: readonly Resource[];
  resourceRates: readonly ResourceRateEntry[];
  resourceLoads: readonly ResourceLoadEntry[];
  administrativeWorkloadFacts: readonly AdministrativeWorkloadFact[];
  assignments: readonly TaskAssignment[];
  resourceCalendars: readonly ResourceCalendar[];
};

const normalizeStableValue = (value: unknown): unknown => {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(normalizeStableValue);
  if (value && typeof value === "object") {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((result, key) => {
        const item = (value as Record<string, unknown>)[key];
        if (item !== undefined) result[key] = normalizeStableValue(item);
        return result;
      }, {});
  }
  return value;
};

const stableStringify = (value: unknown) => JSON.stringify(normalizeStableValue(value));

export const buildImportEntityPatch = <T, D = string>(
  before: readonly T[],
  after: readonly T[],
  getKey: (item: T) => string,
  toDelete: (item: T) => D = getKey as unknown as (item: T) => D,
): EntityPatch<T, D> | undefined => {
  const beforeByKey = new Map(before.map(item => [getKey(item), item]));
  const afterByKey = new Map(after.map(item => [getKey(item), item]));
  const upsert = after.filter(item => {
    const previous = beforeByKey.get(getKey(item));
    return previous === undefined || stableStringify(previous) !== stableStringify(item);
  });
  const remove = before.filter(item => !afterByKey.has(getKey(item))).map(toDelete);
  if (upsert.length === 0 && remove.length === 0) return undefined;
  return {
    ...(upsert.length > 0 ? { upsert } : {}),
    ...(remove.length > 0 ? { delete: remove } : {}),
  };
};

export const buildTimeDoctorImportChanges = (params: {
  before: TimeDoctorImportDomainState;
  after: TimeDoctorImportDomainState;
}): ProjectChangesInput["changes"] => ({
  tasks: buildImportEntityPatch(params.before.tasks ?? [], params.after.tasks ?? [], item => item.id),
  groups: buildImportEntityPatch(params.before.groups ?? [], params.after.groups ?? [], item => item.id),
  resources: buildImportEntityPatch(params.before.resources ?? [], params.after.resources ?? [], item => item.id),
  resourceRates: buildImportEntityPatch(
    params.before.resourceRates ?? [],
    params.after.resourceRates ?? [],
    item => item.id,
  ),
  resourceLoads: buildImportEntityPatch(
    params.before.resourceLoads ?? [],
    params.after.resourceLoads ?? [],
    item => item.id,
  ),
  administrativeWorkloadFacts: buildImportEntityPatch(
    params.before.administrativeWorkloadFacts ?? [],
    params.after.administrativeWorkloadFacts ?? [],
    item => item.id,
  ),
  assignments: buildImportEntityPatch(
    params.before.assignments ?? [],
    params.after.assignments ?? [],
    item => `${item.taskId}\u0000${item.resourceId}`,
    (item): AssignmentKey => ({ taskId: item.taskId, resourceId: item.resourceId }),
  ),
  resourceCalendars: buildImportEntityPatch(
    params.before.resourceCalendars ?? [],
    params.after.resourceCalendars ?? [],
    item => item.resourceId,
    item => item.resourceId,
  ),
});

export const compareProjectImportHistoryEntriesDesc = (
  left: ProjectImportHistoryEntry,
  right: ProjectImportHistoryEntry,
) => {
  const leftRevision = left.appliedRevision ?? -1;
  const rightRevision = right.appliedRevision ?? -1;
  const byRevision = rightRevision - leftRevision;
  if (byRevision !== 0) return byRevision;
  const byDate = right.importedAt.getTime() - left.importedAt.getTime();
  return byDate || right.id.localeCompare(left.id);
};

export const selectLatestImportHistoryEntry = (
  entries: readonly ProjectImportHistoryEntry[],
): ProjectImportHistoryEntry | null => entries
  .slice()
  .sort(compareProjectImportHistoryEntriesDesc)[0] ?? null;

export const selectLatestReversibleImport = (
  entries: readonly ProjectImportHistoryEntry[],
): ProjectImportHistoryEntry | null => {
  const latest = selectLatestImportHistoryEntry(entries);
  return latest?.rollbackAvailable ? latest : null;
};
