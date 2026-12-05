import { createResourceCalendarResolver } from "@/lib/resources/resourceCalendar";
import {
  deserializePlannedResourceAllocation,
  serializePlannedResourceAllocation,
  type SerializedPlannedResourceAllocation,
} from "@/lib/schedule/plannedResourceLoadSnapshot";
import { recalculateProject, type RecalculateProjectResult } from "@/lib/schedule/recalculateProject";
import { calculatePlannedResourceAllocationFromSnapshot } from "@/lib/schedule/plannedResourceLoadSnapshot";
import { getProjectCalendarDayOfWeek, normalizeProjectDate } from "@/lib/schedule/projectTimeZone";
import { getTaskWorkHours } from "@/lib/schedule/taskWorkHours";
import type {
  AdministrativeWorkloadNorm,
  Group,
  ProjectPlanningPolicy,
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  Task,
  TaskAssignment,
  WorkNorm,
} from "@/lib/types";

export const LARGE_PROJECT_CALCULATION_TASK_THRESHOLD = 500;
const DEFAULT_HOURS_PER_DAY = 8;

export type ProjectCalculationInputSnapshot = {
  tasksData: Task[];
  projectStartDate: Date;
  planningPolicy: ProjectPlanningPolicy;
  groups: Group[];
  assignments: TaskAssignment[];
  resources: Resource[];
  resourceCalendars: ResourceCalendar[];
  resourceLoads: ResourceLoadEntry[];
  administrativeWorkloadNorms: AdministrativeWorkloadNorm[];
  workNorms: WorkNorm[];
  shouldUseLightweightResourceCalcs: boolean;
  maxLevelingIterations: number;
  maxAllocationDays: number;
};

export type ProjectCalculationRequest = {
  requestId: string;
  sourceRevision: number;
  snapshot: ProjectCalculationInputSnapshot;
};

export type ProjectCalculationResult = {
  schedule: RecalculateProjectResult;
  plannedResourceLoad: ReturnType<typeof deserializePlannedResourceAllocation>;
};

export type ProjectCalculationWorkerStats = {
  tasks: number;
  assignments: number;
  resources: number;
};

export type ProjectCalculationWorkerResponse =
  | {
      requestId: string;
      sourceRevision: number;
      ok: true;
      result: {
        schedule: RecalculateProjectResult;
        plannedResourceLoad: SerializedPlannedResourceAllocation;
      };
      computeMs: number;
      stats: ProjectCalculationWorkerStats;
    }
  | {
      requestId: string;
      sourceRevision: number;
      ok: false;
      error: string;
      computeMs: number;
      stats: ProjectCalculationWorkerStats;
    };

const groupAssignments = (
  assignments: TaskAssignment[],
  key: "taskId" | "resourceId",
) => {
  const map = new Map<string, TaskAssignment[]>();
  assignments.forEach((assignment) => {
    const id = assignment[key];
    const items = map.get(id) ?? [];
    items.push(assignment);
    map.set(id, items);
  });
  return map;
};

const isDateInRange = (date: Date, start: Date, end: Date) => {
  const target = normalizeProjectDate(date)?.getTime() ?? Number.NaN;
  const rangeStart = normalizeProjectDate(start)?.getTime() ?? Number.NaN;
  const rangeEnd = normalizeProjectDate(end)?.getTime() ?? Number.NaN;
  return target >= rangeStart && target <= rangeEnd;
};

export const shouldUseProjectCalculationWorker = (
  snapshot: Pick<ProjectCalculationInputSnapshot, "tasksData" | "assignments">,
) =>
  snapshot.tasksData.length >= LARGE_PROJECT_CALCULATION_TASK_THRESHOLD ||
  snapshot.tasksData.length * Math.max(1, snapshot.assignments.length) > 8000;

export const calculateProjectFromSnapshot = (
  snapshot: ProjectCalculationInputSnapshot,
  {includeActiveBlocks = false} = {},
): ProjectCalculationResult => {
  const assignmentsByTaskIdMap = groupAssignments(snapshot.assignments, "taskId");
  const assignmentsByResourceIdMap = groupAssignments(snapshot.assignments, "resourceId");
  const taskByIdMap = new Map(snapshot.tasksData.map((task) => [task.id, task]));
  const resourceByIdMap = new Map(snapshot.resources.map((resource) => [resource.id, resource]));
  const activeResources = snapshot.resources.filter((resource) => resource.isActive !== false);
  const getResourceCalendar = createResourceCalendarResolver({
    resourceCalendars: snapshot.resourceCalendars,
    resources: snapshot.resources,
    resourceLoads: snapshot.resourceLoads,
    administrativeWorkloadNorms: snapshot.administrativeWorkloadNorms,
    defaultHoursPerDay: DEFAULT_HOURS_PER_DAY,
  });
  const isResourceAvailableOnDate = (resourceId: string, date: Date) => {
    const resource = resourceByIdMap.get(resourceId);
    if (!resource || resource.isActive === false) return false;
    const calendar = getResourceCalendar(resourceId, date);
    const dayOfWeek = getProjectCalendarDayOfWeek(date);
    if (dayOfWeek === null || !calendar.workingDays.includes(dayOfWeek)) return false;
    return !calendar.exceptions.some((exception) =>
      isDateInRange(date, exception.startDate, exception.endDate)
    );
  };
  const getTaskDailyCapacityHours = (taskId: string, date?: Date) => {
    const task = taskByIdMap.get(taskId);
    const targetDate = date ?? task?.startDate ?? new Date();
    return (assignmentsByTaskIdMap.get(taskId) ?? []).reduce((sum, assignment) => {
      const resource = resourceByIdMap.get(assignment.resourceId);
      if (!resource || resource.isActive === false) return sum;
      return sum + (assignment.units / 100) * getResourceCalendar(resource.id, targetDate).workingHoursPerDay;
    }, 0);
  };
  const schedule = recalculateProject({
    workingPlacement: true,
    includeActiveBlocks,
    tasksData: snapshot.tasksData,
    projectStartDate: snapshot.projectStartDate,
    planningPolicy: snapshot.planningPolicy,
    activeResources,
    groups: snapshot.groups,
    assignmentsByResourceIdMap,
    assignmentsByTaskIdMap,
    resourceByIdMap,
    shouldUseLightweightResourceCalcs: snapshot.shouldUseLightweightResourceCalcs,
    maxLevelingIterations: snapshot.maxLevelingIterations,
    maxAllocationDays: snapshot.maxAllocationDays,
    getTaskWorkHours: (task) => getTaskWorkHours(task, snapshot.workNorms),
    getTaskDailyCapacityHours,
    getResourceCalendar,
    isResourceAvailableOnDate,
  });
  const plannedResourceLoad = calculatePlannedResourceAllocationFromSnapshot({
    tasks: schedule.scheduledTasks,
    groups: snapshot.groups,
    assignments: snapshot.assignments,
    resources: snapshot.resources,
    resourceCalendars: snapshot.resourceCalendars,
    resourceLoads: snapshot.resourceLoads,
    administrativeWorkloadNorms: snapshot.administrativeWorkloadNorms,
    workNorms: snapshot.workNorms,
    maxAllocationDays: snapshot.maxAllocationDays,
  }, getResourceCalendar);

  return { schedule, plannedResourceLoad };
};

export const processProjectCalculationRequest = (
  request: ProjectCalculationRequest,
): ProjectCalculationWorkerResponse => {
  const startedAt = performance.now();
  const stats = {
    tasks: request.snapshot.tasksData.length,
    assignments: request.snapshot.assignments.length,
    resources: request.snapshot.resources.length,
  };
  try {
    const result = calculateProjectFromSnapshot(request.snapshot, {includeActiveBlocks:true});
    return {
      requestId: request.requestId,
      sourceRevision: request.sourceRevision,
      ok: true,
      result: {
        schedule: result.schedule,
        plannedResourceLoad: serializePlannedResourceAllocation(result.plannedResourceLoad),
      },
      computeMs: performance.now() - startedAt,
      stats,
    };
  } catch (error) {
    return {
      requestId: request.requestId,
      sourceRevision: request.sourceRevision,
      ok: false,
      error: error instanceof Error ? error.message : "Unknown project calculation error",
      computeMs: performance.now() - startedAt,
      stats,
    };
  }
};

export const deserializeProjectCalculationResult = (
  response: Extract<ProjectCalculationWorkerResponse, { ok: true }>,
  resources: Array<Pick<Resource, "id">>,
): ProjectCalculationResult => ({
  schedule: response.result.schedule,
  plannedResourceLoad: deserializePlannedResourceAllocation(
    response.result.plannedResourceLoad,
    resources,
  ),
});
