import type { ActualWorkSourceRef, AdministrativeWorkloadCategory, AdministrativeWorkloadFact, TaskAssignment } from "@/lib/types";
import type { TimeDoctorImportPreview, TimeDoctorSourceRowRef } from "./timeDoctorImportPlanner";

export type TimeTrackerReviewPrevious = {
  taskId: string | null;
  resourceId: string;
  dateKey: string;
  category?: AdministrativeWorkloadCategory;
  reference: ActualWorkSourceRef;
};
export type TimeTrackerReviewSource = {
  reference: ActualWorkSourceRef | null;
  previous?: TimeTrackerReviewPrevious;
};
export type TimeTrackerReviewRowIdentity = {
  rowNumber: number;
  resourceIdentityKey: string;
  targetIdentityKey: string;
  resourceId?: string;
  sourceRow: TimeDoctorSourceRowRef;
};

const round = (value: number) => Math.round((value + Number.EPSILON) * 1e8) / 1e8;
const canonical = (ref: ActualWorkSourceRef) => JSON.stringify([
  ref.sourceCompanyId, ref.sourceProjectId, ref.sourceTimezone, ref.sourceMemberId, ref.sourceTaskId, ref.seconds,
  [...(ref.sourceSlices ?? [])].sort((a, b) => a.id.localeCompare(b.id)).map(slice => [slice.id, slice.sourceId, slice.startSec, slice.endSec, slice.originalStartSec, slice.originalEndSec, slice.seconds, slice.timeSource, slice.platformOrigin, slice.revision ?? null]),
]);
export const sameTimeTrackerReviewReference = (left: ActualWorkSourceRef, right: ActualWorkSourceRef) =>
  left.sourceRowId === right.sourceRowId && canonical(left) === canonical(right);

const trackerSeconds = (refs: ActualWorkSourceRef[]) => refs.filter(ref => ref.source === "time-tracker")
  .reduce((sum, ref) => sum + ref.seconds, 0);
const foreignResidual = (hours: number, refs: ActualWorkSourceRef[]) => {
  const residual = round(hours - round(trackerSeconds(refs) / 3600));
  if (!Number.isFinite(residual) || residual < 0) throw new Error("Прежний вклад Time Tracker превышает факт дня. Обновите проект перед импортом.");
  return residual;
};

export function getTimeTrackerReviewCellHours(existingHours: number, existingRefs: ActualWorkSourceRef[], rows: TimeDoctorSourceRowRef[], policy: "sum" | "replace" | null): number {
  const remaining = new Map(existingRefs.filter(ref => ref.source === "time-tracker").map(ref => [ref.sourceRowId, ref]));
  for (const row of rows) {
    if (!row.timeTracker) continue;
    remaining.delete(row.sourceRowId);
    const incoming = row.timeTracker.reference;
    if (incoming && incoming.seconds > 0) remaining.set(incoming.sourceRowId, incoming);
  }
  const residual = foreignResidual(existingHours, existingRefs);
  return round((policy === "replace" ? 0 : residual) + round(trackerSeconds([...remaining.values()]) / 3600));
}

const getAssignmentHoursTotals = (assignment: TaskAssignment) => {
  let explained = true;
  let seconds = 0;
  let dailyHours = 0;
  for (const [date, hours] of Object.entries(assignment.actualDaily ?? {})) {
    if (!Number.isFinite(hours) || hours < 0) throw new Error("Фактические часы дня повреждены. Обновите проект перед импортом.");
    const refs = assignment.actualProvenance?.[date] ?? [];
    const valid = Array.isArray(refs) && refs.every(ref => Number.isSafeInteger(ref.seconds) && ref.seconds > 0);
    const cellSeconds = valid ? refs.reduce((sum, ref) => sum + ref.seconds, 0) : 0;
    if (!Number.isSafeInteger(cellSeconds)) throw new Error("Фактические секунды дня повреждены. Обновите проект перед импортом.");
    explained = explained && valid && round(hours) === round(cellSeconds / 3600);
    seconds += cellSeconds;
    dailyHours += hours;
  }
  if (!Number.isSafeInteger(seconds)) throw new Error("Фактические секунды назначения повреждены. Обновите проект перед импортом.");
  const roundedDailyHours = round(dailyHours);
  return {
    canonicalHours: explained ? round(seconds / 3600) : roundedDailyHours,
    roundedDailyHours,
  };
};

export const getTimeTrackerReviewAssignmentHours = (assignment: TaskAssignment): number =>
  getAssignmentHoursTotals(assignment).canonicalHours;

export const getTimeTrackerReviewAssignmentResidualHours = (assignment: TaskAssignment): number => {
  const { canonicalHours, roundedDailyHours } = getAssignmentHoursTotals(assignment);
  const storedHours = round(assignment.actualHours ?? canonicalHours);
  // Older imports stored the sum of the individually rounded daily entries.
  return storedHours === roundedDailyHours ? 0 : round(storedHours - canonicalHours);
};

type ReviewBase = Pick<TimeDoctorImportPreview, "assignmentsSnapshot" | "administrativeWorkloadFactsSnapshot"> &
  Partial<Pick<TimeDoctorImportPreview, "decisions" | "timeTracker" | "timeTrackerBasePrepared">>;

// Withdraw only explicitly included source rows in memory; excluded and foreign contributions stay intact.
export function prepareTimeTrackerReviewBase<T extends ReviewBase>(preview: T): T {
  if (!preview.timeTracker || preview.timeTrackerBasePrepared) return preview;
  const selected = new Set((preview.decisions ?? []).filter(decision => decision.include)
    .flatMap(decision => (decision.sourceRows ?? []).filter(row => row.timeTracker?.previous).map(row => row.sourceRowId)));
  if (!selected.size) return { ...preview, timeTrackerBasePrepared: true };
  const strip = (hours: number, refs: ActualWorkSourceRef[]) => {
    const removed = refs.filter(ref => ref.source === "time-tracker" && selected.has(ref.sourceRowId));
    if (!removed.length) return null;
    const remaining = refs.filter(ref => ref.source !== "time-tracker" || !selected.has(ref.sourceRowId));
    return { hours: round(foreignResidual(hours, refs) + round(trackerSeconds(remaining) / 3600)), refs: remaining };
  };
  const assignmentsSnapshot = preview.assignmentsSnapshot.map(assignment => {
    let next: TaskAssignment | null = null;
    for (const [date, refs] of Object.entries(assignment.actualProvenance ?? {})) {
      const result = strip(assignment.actualDaily?.[date] ?? 0, refs);
      if (!result) continue;
      next ??= { ...assignment, actualDaily: { ...assignment.actualDaily }, actualProvenance: { ...assignment.actualProvenance } };
      if (result.hours || result.refs.length) next.actualDaily![date] = result.hours;
      else delete next.actualDaily![date];
      if (result.refs.length) next.actualProvenance![date] = result.refs;
      else delete next.actualProvenance![date];
    }
    if (!next) return assignment;
    const undated = getTimeTrackerReviewAssignmentResidualHours(assignment);
    next.actualHours = round(undated + getTimeTrackerReviewAssignmentHours(next));
    return next;
  });
  const administrativeWorkloadFactsSnapshot = (preview.administrativeWorkloadFactsSnapshot ?? []).flatMap(fact => {
    const result = strip(fact.hours, fact.provenance ?? []);
    if (!result) return [fact];
    if (!result.hours && !result.refs.length) return [];
    return [{ ...fact, hours: result.hours, provenance: result.refs } as AdministrativeWorkloadFact];
  });
  return { ...preview, assignmentsSnapshot, administrativeWorkloadFactsSnapshot, timeTrackerBasePrepared: true };
}

export function hasForeignTimeTrackerReviewContribution(row: TimeDoctorSourceRowRef, assignment: TaskAssignment | null) {
  const source = row.timeTracker?.reference ?? row.timeTracker?.previous?.reference;
  if (!source || !assignment || !(assignment.actualDaily?.[row.dateKey] ?? 0)) return false;
  const refs = assignment.actualProvenance?.[row.dateKey] ?? [];
  return refs.some(ref => ref.source !== "time-tracker" || ref.sourceCompanyId !== source.sourceCompanyId || ref.sourceProjectId !== source.sourceProjectId || ref.sourceTimezone !== source.sourceTimezone)
    || round(assignment.actualDaily?.[row.dateKey] ?? 0) !== round(refs.reduce((sum, ref) => sum + ref.seconds, 0) / 3600);
}

export function appendTimeTrackerReviewReferences({ assignment, rows, policy, destination }: {
  assignment?: TaskAssignment;
  rows: TimeDoctorSourceRowRef[];
  policy: "sum" | "replace" | null;
  destination?: { taskId: string | null; resourceId: string };
}): TaskAssignment["actualProvenance"] {
  const next = Object.fromEntries(Object.entries(assignment?.actualProvenance ?? {}).map(([date, refs]) => [date, [...refs]]));
  for (const row of rows) {
    if (!row.timeTracker) continue;
    let refs = next[row.dateKey] ?? [];
    if (policy === "replace" && row.timeTracker.reference && row.timeTracker.reference.seconds > 0) refs = refs.filter(ref => ref.source === "time-tracker");
    refs = refs.filter(ref => ref.sourceRowId !== row.sourceRowId);
    const incoming = row.timeTracker.reference;
    if (!incoming || incoming.seconds <= 0) {
      if (refs.length) next[row.dateKey] = refs;
      else delete next[row.dateKey];
      continue;
    }
    const previous = row.timeTracker.previous;
    const unchanged = previous && previous.taskId === (destination ? destination.taskId : assignment?.taskId ?? null) && previous.resourceId === (destination?.resourceId ?? assignment?.resourceId)
      && sameTimeTrackerReviewReference(previous.reference, incoming);
    refs.push(unchanged ? previous.reference : { ...incoming, operation: previous ? "replace" : policy ?? "append" });
    next[row.dateKey] = refs;
  }
  return Object.keys(next).length ? next : undefined;
}
