import type { Task, TaskAssignment } from "@/lib/types";

export type PlannedResourceLoadMap = Map<string, Record<string, number>>;
export type DailyLoadByDate = Record<string, number>;

type ResourceCalendarLike = {
  workingHoursPerDay: number;
};

type BuildPlannedResourceLoadParams = {
  tasks: Task[];
  assignments: TaskAssignment[];
  resourceIds?: string[];
  getTaskWorkHours: (task: Task) => number;
  getTaskWorkingDates: (task: Task) => Date[];
  getResourceCalendar: (resourceId: string, date: Date) => ResourceCalendarLike;
  isResourceAvailableOnDate: (resourceId: string, date: Date) => boolean;
  formatDateKey: (date: Date) => string;
};

type ResolveResourceLoadHoursForDateParams = {
  dateKey: string;
  actualLoad: DailyLoadByDate;
  plannedLoad: DailyLoadByDate;
};

const hasOwnDateEntry = (loadByDate: DailyLoadByDate, dateKey: string) =>
  Object.prototype.hasOwnProperty.call(loadByDate, dateKey);

export const resolveResourceLoadHoursForDate = ({
  dateKey,
  actualLoad,
  plannedLoad,
}: ResolveResourceLoadHoursForDateParams): number => {
  if (hasOwnDateEntry(actualLoad, dateKey)) {
    const actualHours = actualLoad[dateKey];
    return Number.isFinite(actualHours) ? actualHours : 0;
  }
  const plannedHours = plannedLoad[dateKey];
  return Number.isFinite(plannedHours) ? plannedHours : 0;
};

const getAssignmentDailyCapacity = (
  assignment: TaskAssignment,
  resourceId: string,
  date: Date,
  getResourceCalendar: BuildPlannedResourceLoadParams["getResourceCalendar"]
) => {
  const calendar = getResourceCalendar(resourceId, date);
  const workingHoursPerDay = Number.isFinite(calendar.workingHoursPerDay)
    ? calendar.workingHoursPerDay
    : 0;
  return Math.max(0, (assignment.units / 100) * workingHoursPerDay);
};

export const buildPlannedResourceLoadMap = ({
  tasks,
  assignments,
  resourceIds,
  getTaskWorkHours,
  getTaskWorkingDates,
  getResourceCalendar,
  isResourceAvailableOnDate,
  formatDateKey,
}: BuildPlannedResourceLoadParams): PlannedResourceLoadMap => {
  const result: PlannedResourceLoadMap = new Map();

  (resourceIds || []).forEach(resourceId => {
    result.set(resourceId, {});
  });

  const assignmentsByTaskId = new Map<string, TaskAssignment[]>();
  assignments.forEach(assignment => {
    if (!assignmentsByTaskId.has(assignment.taskId)) {
      assignmentsByTaskId.set(assignment.taskId, []);
    }
    assignmentsByTaskId.get(assignment.taskId)?.push(assignment);
  });

  tasks.forEach(task => {
    if (task.isParent) return;

    const taskAssignments = assignmentsByTaskId.get(task.id) || [];
    if (taskAssignments.length === 0) return;

    const taskWorkingDates = getTaskWorkingDates(task);
    if (taskWorkingDates.length === 0) return;

    const taskWorkHours = getTaskWorkHours(task);
    const dailyCapacities = taskAssignments.map(assignment =>
      getAssignmentDailyCapacity(assignment, assignment.resourceId, task.startDate, getResourceCalendar)
    );
    const totalDailyCapacity = dailyCapacities.reduce((sum, value) => sum + value, 0);

    taskAssignments.forEach((assignment, index) => {
      const taskDailyCapacity = dailyCapacities[index] || 0;
      if (taskDailyCapacity <= 0) return;

      let totalHours = 0;
      if (taskWorkHours > 0 && totalDailyCapacity > 0) {
        totalHours = taskWorkHours * (taskDailyCapacity / totalDailyCapacity);
      } else if (taskWorkHours <= 0) {
        totalHours = task.duration * taskDailyCapacity;
      }
      if (totalHours <= 0) return;

      let remainingHours = totalHours;
      const resourceLoad = result.get(assignment.resourceId) || {};

      // Intentionally does not subtract already-used day capacity by other tasks.
      taskWorkingDates.forEach(workDate => {
        if (remainingHours <= 0) return;
        if (!isResourceAvailableOnDate(assignment.resourceId, workDate)) return;

        const dailyCapacity = getAssignmentDailyCapacity(
          assignment,
          assignment.resourceId,
          workDate,
          getResourceCalendar
        );
        if (dailyCapacity <= 0) return;

        const allocation = Math.min(remainingHours, dailyCapacity);
        if (allocation <= 0) return;

        const dateKey = formatDateKey(workDate);
        resourceLoad[dateKey] = (resourceLoad[dateKey] || 0) + allocation;
        remainingHours -= allocation;
      });

      result.set(assignment.resourceId, resourceLoad);
    });
  });

  return result;
};
