import type { TaskAssignment } from "@/lib/types";

export const hasAssignmentActualFact = (assignment: Pick<TaskAssignment, "actualHours" | "actualDaily" | "actualProvenance">) =>
  Number.isFinite(assignment.actualHours) && assignment.actualHours > 0 ||
  Object.values(assignment.actualDaily ?? {}).some((hours) => Number.isFinite(hours) && hours > 0) ||
  Object.values(assignment.actualProvenance ?? {}).some((refs) => refs.length > 0);

export const canRemoveAssignment = (assignment: TaskAssignment | null | undefined) =>
  !assignment || !hasAssignmentActualFact(assignment);

export const isPlannedTaskAssignment = (assignment: Pick<TaskAssignment, "units">) =>
  Number.isFinite(assignment.units) && assignment.units > 0;

export const deriveActualHoursFromDaily = (actualDaily: Record<string, number> | undefined) =>
  Object.values(actualDaily ?? {}).reduce(
    (total, hours) => total + (Number.isFinite(hours) && hours > 0 ? hours : 0),
    0,
  );

export const normalizeActualDaily = (actualDaily: Record<string, number> | undefined) => {
  const next = Object.fromEntries(
    Object.entries(actualDaily ?? {})
      .filter(([dateKey, hours]) => /^\d{4}-\d{2}-\d{2}$/.test(dateKey) && Number.isFinite(hours) && hours > 0)
      .map(([dateKey, hours]) => [dateKey, Math.round(hours * 3600) / 3600]),
  );
  return Object.keys(next).length > 0 ? next : undefined;
};
