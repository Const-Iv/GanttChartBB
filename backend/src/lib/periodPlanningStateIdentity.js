"use strict";

const { normalizeProjectPlanningPolicy } = require("./projectPlanningPolicy");

const canonicalizeJsonValue = (value) => {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalizeJsonValue);
  if (!value || typeof value !== "object") return value;
  return Object.keys(value)
    .sort()
    .reduce((result, key) => {
      const normalized = canonicalizeJsonValue(value[key]);
      if (normalized !== undefined) result[key] = normalized;
      return result;
    }, {});
};


const sortForPlanningHash = (items, getKey) =>
  (Array.isArray(items) ? items : [])
    .map((item) => canonicalizeJsonValue(item))
    .sort((left, right) => String(getKey(left)).localeCompare(String(getKey(right))));

const periodPlanningStateIdentity = (snapshot) => ({
  projectStartDate: snapshot?.projectStartDate ?? null,
  planningPolicy: normalizeProjectPlanningPolicy(snapshot?.planningPolicy),
  groups: sortForPlanningHash((snapshot?.groups || []).map((group) => ({
    id: group?.id ?? null,
    name: group?.name ?? null,
    order: group?.order ?? null,
  })), (group) => group.id),
  workNorms: sortForPlanningHash(snapshot?.workNorms, (norm) => norm.id || norm.taskTypeId),
  resources: sortForPlanningHash((snapshot?.resources || []).map((resource) => ({
    id: resource?.id ?? null,
    maxUnits: resource?.maxUnits ?? null,
    hourlyRate: resource?.hourlyRate ?? null,
    isActive: resource?.isActive !== false,
  })), (resource) => resource.id),
  resourceRates: sortForPlanningHash(snapshot?.resourceRates, (entry) => `${entry.resourceId}:${entry.effectiveDate}:${entry.id}`),
  resourceLoads: sortForPlanningHash(snapshot?.resourceLoads, (entry) => `${entry.resourceId}:${entry.effectiveDate}:${entry.id}`),
  serviceExpenses: sortForPlanningHash(snapshot?.serviceExpenses, (expense) => `${expense.date}:${expense.id}`),
  assignments: sortForPlanningHash((snapshot?.assignments || []).map((assignment) => ({
    taskId: assignment?.taskId ?? null,
    resourceId: assignment?.resourceId ?? null,
    units: assignment?.units ?? null,
    actualHours: assignment?.actualHours ?? 0,
    actualDaily: assignment?.actualDaily ?? null,
  })), (assignment) => `${assignment.taskId}:${assignment.resourceId}`),
  resourceCalendars: sortForPlanningHash(snapshot?.resourceCalendars, (calendar) => calendar.resourceId),
  tasksData: sortForPlanningHash((snapshot?.tasksData || []).map((task) => ({
    id: task?.id ?? null,
    name: task?.name ?? null,
    startDate: task?.startDate ?? null,
    duration: task?.duration ?? null,
    dependencies: task?.dependencies ?? [],
    status: task?.status ?? null,
    groupId: task?.groupId ?? null,
    parentId: task?.parentId ?? null,
    isParent: task?.isParent === true,
    isMilestone: task?.isMilestone === true,
    order: task?.order ?? null,
    taskTypeId: task?.taskTypeId ?? null,
    workUnits: task?.workUnits ?? null,
    work: task?.work ?? null,
    assignedResources: task?.assignedResources ?? [],
    constraintType: task?.constraintType ?? null,
    constraintMetadata: task?.constraintMetadata ?? null,
    ...(task?.manualStartDay ? { manualStartDay: task.manualStartDay } : {}),
    constraintDate: task?.constraintDate ?? null,
    progress: task?.progress ?? 0,
    actualStart: task?.actualStart ?? null,
    actualFinish: task?.actualFinish ?? null,
    breakDates: task?.breakDates ?? [],
    manualWorkingDates: task?.manualWorkingDates ?? [],
    plannedDailyHours: task?.plannedDailyHours ?? {},
    segments: (task?.segments || []).map((segment) => ({
      id: segment?.id ?? null,
      startDate: segment?.startDate ?? null,
      duration: segment?.duration ?? null,
      status: segment?.status ?? "todo",
      loadHours: segment?.loadHours ?? null,
    })),
    earlyStart: task?.earlyStart ?? null,
    earlyFinish: task?.earlyFinish ?? null,
    lateStart: task?.lateStart ?? null,
    lateFinish: task?.lateFinish ?? null,
    float: task?.float ?? null,
    isCritical: task?.isCritical === true,
  })), (task) => task.id),
});

module.exports = { periodPlanningStateIdentity };
