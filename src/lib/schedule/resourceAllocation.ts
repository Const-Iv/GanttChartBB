import { collectSegmentWorkingDates, normalizeSegmentMetricValue } from "@/lib/gantt/segments";
import { formatDateKey, getTaskWorkingDates, isWorkingDay, parseDateKey } from "@/lib/schedule/dates";
import { normalizePlannedDailyHours } from "@/lib/schedule/segmentProfiles";
import type { Group, Resource, Task, TaskAssignment } from "@/lib/types";

type CalendarInfo = { workingHoursPerDay: number };

type ResourceAllocationParams = {
  activeResources: Resource[];
  tasks: Task[];
  groups: Group[];
  assignmentsByResourceIdMap: Map<string, TaskAssignment[]>;
  assignmentsByTaskIdMap: Map<string, TaskAssignment[]>;
  resourceByIdMap: Map<string, Resource>;
  getTaskWorkHours: (task: Task) => number;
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

type PlannedDailyLoadProfile = {
  dailyLoadByDate: Record<string, number>;
  overflowHours: number;
};

const buildTaskPlannedDailyLoadByDate = (
  task: Task,
  maxAllocationDays: number
): PlannedDailyLoadProfile | null => {
  const normalized = normalizePlannedDailyHours(task.plannedDailyHours);
  if (!normalized) return null;

  const hoursSequence = Object.keys(normalized)
    .sort()
    .map((dateKey) => normalized[dateKey])
    .filter((hours) => Number.isFinite(hours) && hours > 0);
  if (hoursSequence.length === 0) return null;

  const workingDates = getTaskWorkingDates(task);
  const cappedWorkingDays = Math.min(workingDates.length, maxAllocationDays);
  const dailyLoadByDate: Record<string, number> = {};
  let overflowHours = 0;

  hoursSequence.forEach((hours, index) => {
    if (index >= cappedWorkingDays) {
      overflowHours += hours;
      return;
    }
    const dateKey = formatDateKey(workingDates[index]);
    dailyLoadByDate[dateKey] = (dailyLoadByDate[dateKey] || 0) + hours;
  });

  if (Object.keys(dailyLoadByDate).length === 0 && overflowHours <= 0) return null;
  return { dailyLoadByDate, overflowHours };
};

const buildTaskSegmentLoadByDate = (task: Task): Record<string, number> | null => {
  if (!task.segments || task.segments.length === 0) return null;

  // Use explicit per-segment load only when every segment has a defined metric.
  const normalizedLoads = task.segments.map(segment => normalizeSegmentMetricValue(segment.loadHours));
  if (normalizedLoads.some(value => value === undefined)) return null;

  const manualSet = new Set(task.manualWorkingDates || []);
  const dailyLoad: Record<string, number> = {};

  task.segments.forEach((segment, index) => {
    const segmentLoad = normalizedLoads[index];
    if (!segmentLoad || segmentLoad <= 0) return;

    const dates = collectSegmentWorkingDates(
      segment,
      manualSet,
      !isWorkingDay(segment.startDate)
    );
    if (dates.length === 0) return;

    const perDay = segmentLoad / dates.length;
    dates.forEach((date) => {
      const dateKey = formatDateKey(date);
      dailyLoad[dateKey] = (dailyLoad[dateKey] || 0) + perDay;
    });
  });

  if (Object.keys(dailyLoad).length === 0) return null;
  return dailyLoad;
};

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

      const taskWorkHours = getTaskWorkHours(task);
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
      if (taskDailyCapacity <= 0) return;

      let totalHours = 0;
      if (taskWorkHours > 0 && totalDailyCapacity > 0) {
        totalHours = taskWorkHours * (taskDailyCapacity / totalDailyCapacity);
      } else if (taskWorkHours <= 0) {
        totalHours = task.duration * taskDailyCapacity;
      }
      if (totalHours <= 0) return;

      const taskLoadByResource = taskResourceLoadMap.get(task.id) ?? new Map<string, Record<string, number>>();
      if (!taskResourceLoadMap.has(task.id)) {
        taskResourceLoadMap.set(task.id, taskLoadByResource);
      }
      const taskLoadByDate = taskLoadByResource.get(resource.id) ?? {};
      if (!taskLoadByResource.has(resource.id)) {
        taskLoadByResource.set(resource.id, taskLoadByDate);
      }

      const plannedDailyLoadProfile = buildTaskPlannedDailyLoadByDate(task, maxAllocationDays);
      const segmentLoadByDate = plannedDailyLoadProfile ? null : buildTaskSegmentLoadByDate(task);
      const explicitDailyLoadByDate = plannedDailyLoadProfile?.dailyLoadByDate || segmentLoadByDate;
      if (explicitDailyLoadByDate) {
        const fallbackAssignmentShare =
          totalDailyCapacity > 0 ? taskDailyCapacity / totalDailyCapacity : 0;
        let explicitProfileSpillover = (plannedDailyLoadProfile?.overflowHours || 0) * fallbackAssignmentShare;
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

          const assignmentShare =
            totalCapacityForDate > 0
              ? assignmentDailyCapacity / totalCapacityForDate
              : fallbackAssignmentShare;
          const assignmentHoursForDate = plannedTaskHours * assignmentShare;
          if (assignmentHoursForDate <= 0) continue;

          if (
            (!isManualTaskWorkingDate && !isResourceAvailableOnDate(resource.id, workDate)) ||
            assignmentDailyCapacity <= 0 ||
            totalCapacityForDate <= 0
          ) {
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
