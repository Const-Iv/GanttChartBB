import type { Resource, Task, TaskAssignment } from "@/lib/types";

export type TimeDoctorParentActualRepairBlockReason =
  | "no-target"
  | "ambiguous-target"
  | "target-date-conflict"
  | "target-legacy-undated";

export type TimeDoctorParentActualRepairIssue = {
  id: string;
  parentTaskId: string;
  parentTaskName: string;
  resourceId: string;
  resourceName: string;
  dateKey: string;
  hours: number;
  targetTaskId: string | null;
  candidateTaskIds: string[];
  reason: TimeDoctorParentActualRepairBlockReason | null;
};

export type TimeDoctorParentActualRepairPlan = {
  issues: TimeDoctorParentActualRepairIssue[];
  repairableIssues: TimeDoctorParentActualRepairIssue[];
  blockedIssues: TimeDoctorParentActualRepairIssue[];
};

const TIME_DOCTOR_REPAIR_HOURS_PRECISION = 8;

const roundHoursValue = (value: number, precision = TIME_DOCTOR_REPAIR_HOURS_PRECISION) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

const normalizeRepairKey = (value: string) =>
  value
    .trim()
    .toLocaleLowerCase("ru")
    .replace(/\s+/g, " ");

const formatDateKey = (date: Date) => {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const isDateKey = (value: string) => /^\d{4}-\d{2}-\d{2}$/u.test(value);

const sortDaily = (daily: Record<string, number>) =>
  Object.keys(daily)
    .sort()
    .reduce<Record<string, number>>((result, dateKey) => {
      const hours = daily[dateKey];
      if (Number.isFinite(hours) && hours > 0) {
        result[dateKey] = roundHoursValue(hours);
      }
      return result;
    }, {});

const sumDaily = (daily: Record<string, number>) =>
  roundHoursValue(Object.values(daily).reduce((sum, hours) => sum + (Number.isFinite(hours) ? hours : 0), 0));

const getResourceDisplayName = (resource: Resource | undefined, fallback: string) => {
  if (!resource) return fallback || "Без имени";
  const fullName = `${resource.firstName} ${resource.lastName}`.trim();
  return fullName || resource.nickname || fallback || "Без имени";
};

const getAssignmentKey = (taskId: string, resourceId: string) => `${taskId}|${resourceId}`;

const buildAssignmentMap = (assignments: TaskAssignment[]) => {
  const map = new Map<string, TaskAssignment>();
  assignments.forEach(assignment => {
    map.set(getAssignmentKey(assignment.taskId, assignment.resourceId), assignment);
  });
  return map;
};

const getPositiveActualEntries = (assignment: TaskAssignment, task: Task) => {
  const daily = assignment.actualDaily && Object.keys(assignment.actualDaily).length > 0 ? assignment.actualDaily : null;
  if (daily) {
    return Object.entries(daily)
      .filter(([dateKey, hours]) => isDateKey(dateKey) && Number.isFinite(hours) && hours > 0)
      .map(([dateKey, hours]) => ({ dateKey, hours: roundHoursValue(hours) }));
  }

  if (!Number.isFinite(assignment.actualHours) || assignment.actualHours <= 0) return [];
  const fallbackDate = new Date(task.startDate);
  if (Number.isNaN(fallbackDate.getTime())) return [];
  return [{ dateKey: formatDateKey(fallbackDate), hours: roundHoursValue(assignment.actualHours) }];
};

const taskHasResource = (
  task: Task,
  resourceId: string,
  assignmentByKey: Map<string, TaskAssignment>
) =>
  Boolean(task.assignedResources?.includes(resourceId)) ||
  assignmentByKey.has(getAssignmentKey(task.id, resourceId));

const findDirectLeafCandidates = (
  parent: Task,
  resourceId: string,
  tasks: Task[],
  assignmentByKey: Map<string, TaskAssignment>
) => {
  const parentNameKey = normalizeRepairKey(parent.name);
  return tasks
    .filter(task => !task.isParent)
    .filter(task => task.parentId === parent.id)
    .filter(task => normalizeRepairKey(task.name) === parentNameKey)
    .filter(task => taskHasResource(task, resourceId, assignmentByKey))
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));
};

const getTargetBlockReason = (
  targetAssignment: TaskAssignment | undefined,
  dateKey: string
): TimeDoctorParentActualRepairBlockReason | null => {
  if (!targetAssignment) return null;
  const daily = targetAssignment.actualDaily && Object.keys(targetAssignment.actualDaily).length > 0
    ? targetAssignment.actualDaily
    : null;
  if (daily) {
    const existing = daily[dateKey];
    return Number.isFinite(existing) && (existing || 0) > 0 ? "target-date-conflict" : null;
  }
  return targetAssignment.actualHours > 0 ? "target-legacy-undated" : null;
};

export const buildTimeDoctorParentActualRepairPlan = ({
  tasks,
  assignments,
  resources = [],
}: {
  tasks: Task[];
  assignments: TaskAssignment[];
  resources?: Resource[];
}): TimeDoctorParentActualRepairPlan => {
  const taskById = new Map(tasks.map(task => [task.id, task]));
  const resourceById = new Map(resources.map(resource => [resource.id, resource]));
  const assignmentByKey = buildAssignmentMap(assignments);
  const issues: TimeDoctorParentActualRepairIssue[] = [];

  assignments.forEach(assignment => {
    const parent = taskById.get(assignment.taskId);
    if (!parent?.isParent) return;
    const actualEntries = getPositiveActualEntries(assignment, parent);
    if (actualEntries.length === 0) return;

    const candidates = findDirectLeafCandidates(parent, assignment.resourceId, tasks, assignmentByKey);
    const candidateTaskIds = candidates.map(task => task.id);
    const resourceName = getResourceDisplayName(resourceById.get(assignment.resourceId), assignment.resourceId);

    actualEntries.forEach(entry => {
      let targetTaskId: string | null = null;
      let reason: TimeDoctorParentActualRepairBlockReason | null = null;
      if (candidates.length === 0) {
        reason = "no-target";
      } else if (candidates.length > 1) {
        reason = "ambiguous-target";
      } else {
        targetTaskId = candidates[0].id;
        reason = getTargetBlockReason(
          assignmentByKey.get(getAssignmentKey(targetTaskId, assignment.resourceId)),
          entry.dateKey
        );
        if (reason) targetTaskId = null;
      }

      issues.push({
        id: `${parent.id}|${assignment.resourceId}|${entry.dateKey}`,
        parentTaskId: parent.id,
        parentTaskName: parent.name,
        resourceId: assignment.resourceId,
        resourceName,
        dateKey: entry.dateKey,
        hours: entry.hours,
        targetTaskId,
        candidateTaskIds,
        reason,
      });
    });
  });

  const repairableIssues = issues.filter(issue => issue.targetTaskId && !issue.reason);
  const blockedIssues = issues.filter(issue => !issue.targetTaskId || issue.reason);
  return {
    issues,
    repairableIssues,
    blockedIssues,
  };
};

export const applyTimeDoctorParentActualRepairPlan = ({
  assignments,
  repairPlan,
}: {
  assignments: TaskAssignment[];
  repairPlan: TimeDoctorParentActualRepairPlan;
}): {
  assignments: TaskAssignment[];
  repairedIssueIds: string[];
} => {
  const nextAssignments: TaskAssignment[] = assignments.map(assignment => ({
    ...assignment,
    actualDaily: assignment.actualDaily ? { ...assignment.actualDaily } : undefined,
  }));
  const assignmentByKey = buildAssignmentMap(nextAssignments);
  const repairedIssueIds: string[] = [];

  repairPlan.repairableIssues.forEach(issue => {
    if (!issue.targetTaskId) return;
    const parentKey = getAssignmentKey(issue.parentTaskId, issue.resourceId);
    const parentAssignment = assignmentByKey.get(parentKey);
    if (!parentAssignment) return;

    if (parentAssignment.actualDaily && Object.keys(parentAssignment.actualDaily).length > 0) {
      const parentDaily = { ...parentAssignment.actualDaily };
      delete parentDaily[issue.dateKey];
      const normalizedParentDaily = sortDaily(parentDaily);
      parentAssignment.actualDaily =
        Object.keys(normalizedParentDaily).length > 0 ? normalizedParentDaily : undefined;
      parentAssignment.actualHours = parentAssignment.actualDaily ? sumDaily(parentAssignment.actualDaily) : 0;
    } else {
      parentAssignment.actualDaily = undefined;
      parentAssignment.actualHours = 0;
    }

    const targetKey = getAssignmentKey(issue.targetTaskId, issue.resourceId);
    let targetAssignment = assignmentByKey.get(targetKey);
    if (!targetAssignment) {
      targetAssignment = {
        taskId: issue.targetTaskId,
        resourceId: issue.resourceId,
        units: parentAssignment.units || 100,
        actualHours: 0,
        actualDaily: {},
      };
      assignmentByKey.set(targetKey, targetAssignment);
      nextAssignments.push(targetAssignment);
    }

    const targetDaily = { ...(targetAssignment.actualDaily || {}) };
    targetDaily[issue.dateKey] = roundHoursValue((targetDaily[issue.dateKey] || 0) + issue.hours);
    targetAssignment.actualDaily = sortDaily(targetDaily);
    targetAssignment.actualHours = sumDaily(targetAssignment.actualDaily);
    repairedIssueIds.push(issue.id);
  });

  return {
    assignments: nextAssignments,
    repairedIssueIds,
  };
};
