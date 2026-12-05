import { collectSegmentWorkingDates } from "@/lib/gantt/segments";
import { formatDateKey, getTaskWorkingDates, isWorkingDay, parseDateKey } from "@/lib/schedule/dates";
import taskLoadModel from "@/lib/schedule/taskLoadModel";
import { allocatePlannedAssignmentHours, getSelectedAssignmentHours } from "./plannedAssignmentAllocation";
import type { Group, Resource, Task, TaskAssignment, WorkNorm } from "@/lib/types";

const { resolveTaskLoadModel: resolveTaskLoadModelModel } = taskLoadModel;
type TaskLoadModelOptions = NonNullable<Parameters<typeof resolveTaskLoadModelModel>[1]>;

type CalendarInfo = { workingHoursPerDay: number };

type ResourceAllocationParams = {
  activeResources: Resource[];
  tasks: Task[];
  groups: Group[];
  assignmentsByResourceIdMap: Map<string, TaskAssignment[]>;
  assignmentsByTaskIdMap: Map<string, TaskAssignment[]>;
  resourceByIdMap: Map<string, Resource>;
  preserveDatedHours?: boolean;
  getTaskLoadModel?: (task: Task) => {
    totalHours: number;
    dailyHoursByDate: Record<string, number>;
    explicitProfile: boolean;
    overflowHours: number;
  };
  getTaskWorkHours?: (task: Task) => number;
  getResourceCalendar: (resourceId: string, date: Date) => CalendarInfo;
  isResourceAvailableOnDate: (resourceId: string, date: Date) => boolean;
  maxAllocationDays: number;
  skipParentTasks?: boolean;
};

export type PlannedResourceAllocation = {
  resourceLoadMap: Map<string, Record<string, number>>;
  taskResourceLoadMap: Map<string, Map<string, Record<string, number>>>;
  spilloverByTaskId: Map<string, number>;
};

type AssignmentWithTask = { assignment: TaskAssignment; task: Task };

const getTaskWorkingDateKeys: TaskLoadModelOptions["getWorkingDateKeys"] = (task) =>
  getTaskWorkingDates(task as Task).map((date) => formatDateKey(date));

const getTaskSegmentWorkingDateKeys: NonNullable<TaskLoadModelOptions["getSegmentWorkingDateKeys"]> = (task, segment) =>
  collectSegmentWorkingDates(
    segment as NonNullable<Task["segments"]>[number],
    new Set(task.manualWorkingDates || []),
    !isWorkingDay(
      segment.startDate instanceof Date ? segment.startDate : new Date(segment.startDate ?? new Date())
    )
  ).map((date) => formatDateKey(date));

export const buildTaskLoadModelForAllocation = (
  task: Task,
  maxAllocationDays: number,
  norm?: WorkNorm | null
) =>
  resolveTaskLoadModelModel(task, {
    norm: norm ?? null,
    getWorkingDateKeys: getTaskWorkingDateKeys,
    getSegmentWorkingDateKeys: getTaskSegmentWorkingDateKeys,
    maxWorkingDays: maxAllocationDays,
  });

const toAssignmentWithTask = (
  assignment: TaskAssignment,
  tasksById: Map<string, Task>
): AssignmentWithTask | null => {
  const task = tasksById.get(assignment.taskId);
  if (!task) return null;
  return { assignment, task };
};

export const calculatePlannedResourceAllocation = (
  params: ResourceAllocationParams
): PlannedResourceAllocation => {
  const {
    activeResources,
    tasks,
    groups,
    assignmentsByResourceIdMap,
    assignmentsByTaskIdMap,
    resourceByIdMap,
    getTaskLoadModel, preserveDatedHours = false,
    getTaskWorkHours,
    getResourceCalendar,
    isResourceAvailableOnDate,
    maxAllocationDays,
    skipParentTasks = false,
  } = params;

  const load = new Map<string, Record<string, number>>();
  activeResources.forEach((resource) => load.set(resource.id, {}));
  const taskResourceLoadMap = new Map<string, Map<string, Record<string, number>>>();
  const spilloverByTaskId = new Map<string, number>();
  const explicitAllocationCache = new Map<string, number[]>();

  const groupOrder = new Map(groups.map((group) => [group.id, group.order]));
  const taskOrderIndex = new Map(
    [...tasks]
      .sort((a, b) => {
        const groupDiff = (groupOrder.get(a.groupId) ?? 0) - (groupOrder.get(b.groupId) ?? 0);
        if (groupDiff !== 0) return groupDiff;
        if (a.order !== b.order) return a.order - b.order;
        return a.level - b.level;
      })
      .map((task, index) => [task.id, index])
  );

  const tasksById = new Map(tasks.map((task) => [task.id, task]));

  activeResources.forEach((resource) => {
    const resourceAssignments = (assignmentsByResourceIdMap.get(resource.id) || [])
      .map((assignment) => toAssignmentWithTask(assignment, tasksById))
      .filter((item): item is AssignmentWithTask => Boolean(item));

    resourceAssignments.sort((a, b) => {
      const aIndex = taskOrderIndex.get(a.task.id) ?? 0;
      const bIndex = taskOrderIndex.get(b.task.id) ?? 0;
      return aIndex - bIndex;
    });

    const resourceLoad = load.get(resource.id) ?? {};

    resourceAssignments.forEach(({ assignment, task }) => {
      if (skipParentTasks && task.isParent) return;

      const taskAssignments = assignmentsByTaskIdMap.get(task.id) || [];
      if (taskAssignments.length === 0) return;
      const taskManualWorkingDateSet = new Set(task.manualWorkingDates || []);

      const taskLoadModel =
        getTaskLoadModel?.(task) ??
        buildTaskLoadModelForAllocation(
          {
            ...task,
            work: getTaskWorkHours ? getTaskWorkHours(task) : task.work,
          },
          maxAllocationDays
        );
      const taskWorkHours = taskLoadModel.totalHours;
      const taskDailyCapacities = taskAssignments.map((item) => {
        const taskResource = resourceByIdMap.get(item.resourceId);
        if (!taskResource || taskResource.isActive === false) return 0;
        const taskCalendar = getResourceCalendar(taskResource.id, task.startDate);
        return (item.units / 100) * taskCalendar.workingHoursPerDay;
      });

      const totalDailyCapacity = taskDailyCapacities.reduce((sum, value) => sum + value, 0);
      const baseResourceCalendar = getResourceCalendar(resource.id, task.startDate);
      const baseResourceDailyCapacity = baseResourceCalendar.workingHoursPerDay;
      const taskDailyCapacity = (assignment.units / 100) * baseResourceDailyCapacity;
      if (taskDailyCapacity <= 0 && !((preserveDatedHours || task.manualStartDay) && taskLoadModel.explicitProfile)) return;

      let totalHours = 0;
      if (taskWorkHours > 0 && totalDailyCapacity > 0) {
        totalHours = taskWorkHours * (taskDailyCapacity / totalDailyCapacity);
      }
      if (totalHours <= 0 && !taskLoadModel.explicitProfile) return;

      const taskLoadByResource = taskResourceLoadMap.get(task.id) ?? new Map<string, Record<string, number>>();
      if (!taskResourceLoadMap.has(task.id)) {
        taskResourceLoadMap.set(task.id, taskLoadByResource);
      }
      const taskLoadByDate = taskLoadByResource.get(resource.id) ?? {};
      if (!taskLoadByResource.has(resource.id)) {
        taskLoadByResource.set(resource.id, taskLoadByDate);
      }

      const explicitDailyLoadByDate = taskLoadModel.explicitProfile
        ? taskLoadModel.dailyHoursByDate
        : null;
      if (explicitDailyLoadByDate) {
        const fallbackAssignmentShare =
          totalDailyCapacity > 0 ? taskDailyCapacity / totalDailyCapacity : 0;
        let explicitProfileSpillover = taskLoadModel.overflowHours * fallbackAssignmentShare;
        const dateKeys = Object.keys(explicitDailyLoadByDate).sort();

        for (const dateKey of dateKeys) {
          const plannedTaskHours = explicitDailyLoadByDate[dateKey];
          if (!plannedTaskHours || plannedTaskHours <= 0) continue;

          const workDate = parseDateKey(dateKey);
          const isManualTaskWorkingDate = taskManualWorkingDateSet.has(dateKey);
          const assignmentDailyCapacity = (assignment.units / 100) * getResourceCalendar(resource.id, workDate).workingHoursPerDay;
          const totalCapacityForDate = taskAssignments.reduce((sum, item) => {
            const taskResource = resourceByIdMap.get(item.resourceId);
            if (!taskResource || taskResource.isActive === false) return sum;
            const calendar = getResourceCalendar(item.resourceId, workDate);
            return sum + (item.units / 100) * calendar.workingHoursPerDay;
          }, 0);

          const allocationKey = JSON.stringify([task.id, dateKey]);
          if (!explicitAllocationCache.has(allocationKey)) {
            explicitAllocationCache.set(allocationKey, getSelectedAssignmentHours(task, taskAssignments, dateKey, plannedTaskHours,
              id => resourceByIdMap.has(id) && resourceByIdMap.get(id)?.isActive !== false) ?? allocatePlannedAssignmentHours(plannedTaskHours, taskAssignments, dateKey, (resourceId) =>
              !resourceByIdMap.has(resourceId) || resourceByIdMap.get(resourceId)?.isActive === false ? 0 : getResourceCalendar(resourceId, workDate).workingHoursPerDay));
          }
          const assignmentHoursForDate = explicitAllocationCache.get(allocationKey)![taskAssignments.findIndex((item) => item.resourceId === resource.id)];
          if (assignmentHoursForDate <= 0) continue;

          if (!preserveDatedHours && !task.manualStartDay && (
            (!isManualTaskWorkingDate && !isResourceAvailableOnDate(resource.id, workDate)) ||
            assignmentDailyCapacity <= 0 ||
            totalCapacityForDate <= 0
          )) {
            explicitProfileSpillover += assignmentHoursForDate;
            continue;
          }

          const allocation = assignmentHoursForDate;

          const usedHours = resourceLoad[dateKey] || 0;
          resourceLoad[dateKey] = usedHours + allocation;
          taskLoadByDate[dateKey] = (taskLoadByDate[dateKey] || 0) + allocation;
        }

        if (explicitProfileSpillover > 0) {
          spilloverByTaskId.set(task.id, (spilloverByTaskId.get(task.id) || 0) + explicitProfileSpillover);
        }
        return;
      }

      const taskWorkingDates = getTaskWorkingDates(task);
      let remainingHours = totalHours;
      const cappedWorkingDays = Math.min(taskWorkingDates.length, maxAllocationDays);

      for (let dayIndex = 0; dayIndex < cappedWorkingDays; dayIndex += 1) {
        const workDate = taskWorkingDates[dayIndex];
        if (remainingHours <= 0) break;

        const dateKey = formatDateKey(workDate);
        const isManualTaskWorkingDate = taskManualWorkingDateSet.has(dateKey);
        if (!isManualTaskWorkingDate && !isResourceAvailableOnDate(resource.id, workDate)) continue;
        const usedHours = resourceLoad[dateKey] || 0;
        const resourceDailyCapacity = getResourceCalendar(resource.id, workDate).workingHoursPerDay;
        if (resourceDailyCapacity <= 0) continue;

        const taskDailyCapacityForDate = (assignment.units / 100) * resourceDailyCapacity;
        if (taskDailyCapacityForDate <= 0) continue;

        // Plan load is an intent model: tasks may overlap and exceed daily capacity.
        // Overload is surfaced separately via warning/violation logic.
        const allocation = Math.min(remainingHours, taskDailyCapacityForDate);
        if (allocation <= 0) continue;
        resourceLoad[dateKey] = usedHours + allocation;
        taskLoadByDate[dateKey] = (taskLoadByDate[dateKey] || 0) + allocation;
        remainingHours -= allocation;
      }

      if (remainingHours > 0) {
        spilloverByTaskId.set(task.id, (spilloverByTaskId.get(task.id) || 0) + remainingHours);
      }
    });

    load.set(resource.id, resourceLoad);
  });

  return { resourceLoadMap: load, taskResourceLoadMap, spilloverByTaskId };
};
