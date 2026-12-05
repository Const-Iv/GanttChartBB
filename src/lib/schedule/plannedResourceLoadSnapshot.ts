import { createResourceCalendarResolver } from "@/lib/resources/resourceCalendar";
import {
  buildTaskLoadModelForAllocation,
  calculatePlannedResourceAllocation,
  type PlannedResourceAllocation,
} from "@/lib/schedule/resourceAllocation";
import { findWorkNormForTask } from "@/lib/schedule/taskWorkHours";
import {
  getProjectCalendarDayOfWeek,
  normalizeProjectDate,
} from "@/lib/schedule/projectTimeZone";
import type {
  Group,
  AdministrativeWorkloadNorm,
  Resource,
  ResourceCalendar,
  ResourceLoadEntry,
  Task,
  TaskAssignment,
  WorkNorm,
} from "@/lib/types";

export type PlannedResourceLoadSnapshot = {
  tasks: Task[];
  groups: Group[];
  assignments: TaskAssignment[];
  resources: Resource[];
  resourceCalendars: ResourceCalendar[];
  resourceLoads: ResourceLoadEntry[];
  administrativeWorkloadNorms?: AdministrativeWorkloadNorm[];
  workNorms: WorkNorm[];
  maxAllocationDays: number;
  defaultHoursPerDay?: number;
};

export type SerializedPlannedResourceAllocation = {
  resourceLoadMap: Record<string, Record<string, number>>;
  taskResourceLoadMap: Record<string, Record<string, Record<string, number>>>;
  spilloverByTaskId: Record<string, number>;
};

const buildAssignmentsByTaskIdMap = (assignments: TaskAssignment[]) => {
  const map = new Map<string, TaskAssignment[]>();
  assignments.forEach((assignment) => {
    if (!map.has(assignment.taskId)) {
      map.set(assignment.taskId, []);
    }
    map.get(assignment.taskId)!.push(assignment);
  });
  return map;
};

const buildAssignmentsByResourceIdMap = (assignments: TaskAssignment[]) => {
  const map = new Map<string, TaskAssignment[]>();
  assignments.forEach((assignment) => {
    if (!map.has(assignment.resourceId)) {
      map.set(assignment.resourceId, []);
    }
    map.get(assignment.resourceId)!.push(assignment);
  });
  return map;
};

const isDateInRange = (date: Date, start: Date, end: Date) => {
  const target = normalizeProjectDate(date)?.getTime() ?? Number.NaN;
  const rangeStart = normalizeProjectDate(start)?.getTime() ?? Number.NaN;
  const rangeEnd = normalizeProjectDate(end)?.getTime() ?? Number.NaN;
  return target >= rangeStart && target <= rangeEnd;
};

export const buildEmptyPlannedResourceAllocation = (
  resources: Array<Pick<Resource, "id">> = []
): PlannedResourceAllocation => {
  const resourceLoadMap = new Map<string, Record<string, number>>();
  resources.forEach((resource) => resourceLoadMap.set(resource.id, {}));
  return {
    resourceLoadMap,
    taskResourceLoadMap: new Map<string, Map<string, Record<string, number>>>(),
    spilloverByTaskId: new Map<string, number>(),
  };
};

export const calculatePlannedResourceAllocationFromSnapshot = (
  snapshot: PlannedResourceLoadSnapshot,
  getResourceCalendar = createResourceCalendarResolver(snapshot),
): PlannedResourceAllocation => {
  const resourceByIdMap = new Map(snapshot.resources.map((resource) => [resource.id, resource]));
  const activeResources = snapshot.resources.filter((resource) => resource.isActive !== false);

  return calculatePlannedResourceAllocation({
    preserveDatedHours: true,
    activeResources,
    tasks: snapshot.tasks,
    groups: snapshot.groups,
    assignmentsByResourceIdMap: buildAssignmentsByResourceIdMap(snapshot.assignments),
    assignmentsByTaskIdMap: buildAssignmentsByTaskIdMap(snapshot.assignments),
    resourceByIdMap,
    getTaskLoadModel: (task) =>
      buildTaskLoadModelForAllocation(
        task,
        snapshot.maxAllocationDays,
        findWorkNormForTask(task, snapshot.workNorms)
      ),
    getResourceCalendar,
    isResourceAvailableOnDate: (resourceId, date) => {
      const resource = resourceByIdMap.get(resourceId);
      if (!resource || resource.isActive === false) return false;
      const calendar = getResourceCalendar(resourceId, date);
      const dayOfWeek = getProjectCalendarDayOfWeek(date);
      return dayOfWeek !== null && calendar.workingDays.includes(dayOfWeek) &&
        !calendar.exceptions.some(exception => isDateInRange(date, exception.startDate, exception.endDate));
    },
    maxAllocationDays: snapshot.maxAllocationDays,
    skipParentTasks: true,
  });
};

export const serializePlannedResourceAllocation = (
  allocation: PlannedResourceAllocation
): SerializedPlannedResourceAllocation => {
  const resourceLoadMap: Record<string, Record<string, number>> = {};
  allocation.resourceLoadMap.forEach((dailyMap, resourceId) => {
    resourceLoadMap[resourceId] = { ...dailyMap };
  });

  const taskResourceLoadMap: Record<string, Record<string, Record<string, number>>> = {};
  allocation.taskResourceLoadMap.forEach((resourceMap, taskId) => {
    taskResourceLoadMap[taskId] = {};
    resourceMap.forEach((dailyMap, resourceId) => {
      taskResourceLoadMap[taskId][resourceId] = { ...dailyMap };
    });
  });

  const spilloverByTaskId: Record<string, number> = {};
  allocation.spilloverByTaskId.forEach((hours, taskId) => {
    spilloverByTaskId[taskId] = hours;
  });

  return {
    resourceLoadMap,
    taskResourceLoadMap,
    spilloverByTaskId,
  };
};

export const deserializePlannedResourceAllocation = (
  serialized: SerializedPlannedResourceAllocation,
  resources: Array<Pick<Resource, "id">> = []
): PlannedResourceAllocation => {
  const allocation = buildEmptyPlannedResourceAllocation(resources);

  Object.entries(serialized.resourceLoadMap).forEach(([resourceId, dailyMap]) => {
    allocation.resourceLoadMap.set(resourceId, { ...dailyMap });
  });

  Object.entries(serialized.taskResourceLoadMap).forEach(([taskId, resourceMap]) => {
    const taskMap = new Map<string, Record<string, number>>();
    Object.entries(resourceMap).forEach(([resourceId, dailyMap]) => {
      taskMap.set(resourceId, { ...dailyMap });
    });
    allocation.taskResourceLoadMap.set(taskId, taskMap);
  });

  Object.entries(serialized.spilloverByTaskId).forEach(([taskId, hours]) => {
    allocation.spilloverByTaskId.set(taskId, hours);
  });

  return allocation;
};
