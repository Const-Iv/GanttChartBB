import { planningAnchor } from "@/lib/schedule/taskConstraintPolicy";
import type { Task, TaskSegment } from "@/lib/types";

const cloneDate = (date: Date) => new Date(date);

const cloneDateKeys = (items: string[] | undefined) => (items ? [...items] : items);

const cloneSegments = (segments: TaskSegment[] | undefined) =>
  segments?.map(segment => ({
    ...segment,
    startDate: cloneDate(segment.startDate),
  }));

export const pinTasksToCurrentSchedule = (
  tasksData: Task[],
  taskIds: Set<string>,
  scheduledTasks: Task[]
) => {
  if (taskIds.size === 0) return tasksData;

  const scheduledById = new Map(scheduledTasks.map(task => [task.id, task]));

  return tasksData.map(task => {
    if (!taskIds.has(task.id) || task.isParent) return task;

    const scheduled = scheduledById.get(task.id) ?? task;
    const pinnedStartDate = cloneDate(scheduled.startDate);

    return {
      ...task,
      startDate: pinnedStartDate,
      duration: scheduled.duration,
      breakDates: cloneDateKeys(scheduled.breakDates),
      manualWorkingDates: cloneDateKeys(scheduled.manualWorkingDates),
      segments: cloneSegments(scheduled.segments),
      ...planningAnchor(task, cloneDate(pinnedStartDate), "task_move"),
    };
  });
};

export const pinTasksToOwnStartDates = (tasksData: Task[], taskIds: Set<string>) => {
  if (taskIds.size === 0) return tasksData;

  return tasksData.map(task => {
    if (!taskIds.has(task.id) || task.isParent) return task;

    const pinnedStartDate = cloneDate(task.startDate);

    return {
      ...task,
      ...planningAnchor(task, pinnedStartDate, "task_move"),
    };
  });
};
