import type { PeriodPlanningProjectSlice } from "@/lib/period-planning/projectSliceAdapter";
import type { ProjectSnapshot, ScenarioCalculatedSchedule, ScenarioCalculatedSlot, Task, TaskSegment } from "@/lib/types";

export type ApplyPeriodPlanResult =
  | { ok: true; snapshot: ProjectSnapshot; changedTaskIds: string[] }
  | { ok: false; reason: string };

const parseDateKey = (value: string): Date => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const formatDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const getDurationDays = (startDate: Date, endDate: Date): number => {
  const start = Date.UTC(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const end = Date.UTC(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  return Math.max(1, Math.floor((end - start) / (24 * 60 * 60 * 1000)) + 1);
};

const cloneTask = (task: Task): Task => ({
  ...task,
  startDate: new Date(task.startDate),
  constraintDate: task.constraintDate ? new Date(task.constraintDate) : task.constraintDate,
  actualStart: task.actualStart ? new Date(task.actualStart) : task.actualStart,
  actualFinish: task.actualFinish ? new Date(task.actualFinish) : task.actualFinish,
  earlyStart: task.earlyStart ? new Date(task.earlyStart) : task.earlyStart,
  earlyFinish: task.earlyFinish ? new Date(task.earlyFinish) : task.earlyFinish,
  lateStart: task.lateStart ? new Date(task.lateStart) : task.lateStart,
  lateFinish: task.lateFinish ? new Date(task.lateFinish) : task.lateFinish,
  breakDates: task.breakDates ? [...task.breakDates] : task.breakDates,
  manualWorkingDates: task.manualWorkingDates ? [...task.manualWorkingDates] : task.manualWorkingDates,
  plannedDailyHours: task.plannedDailyHours ? { ...task.plannedDailyHours } : task.plannedDailyHours,
  assignedResources: task.assignedResources ? [...task.assignedResources] : task.assignedResources,
  dependencies: task.dependencies.map((dependency) => ({ ...dependency })),
  segments: task.segments?.map((segment) => ({
    ...segment,
    startDate: new Date(segment.startDate),
  })),
});

const getSlotByLineId = (schedule: ScenarioCalculatedSchedule): Map<string, ScenarioCalculatedSlot> =>
  new Map(schedule.slots.map((slot) => [slot.lineId, slot]));

const buildSegmentFromSlot = (taskId: string, slot: ScenarioCalculatedSlot): TaskSegment => {
  const startDate = parseDateKey(slot.startDate);
  const endDate = parseDateKey(slot.endDate);
  return {
    id: `period-plan-${taskId}-${slot.startDate}`,
    startDate,
    duration: getDurationDays(startDate, endDate),
    status: "todo",
    loadHours: slot.totalHours,
  };
};

const keepPastSegments = (task: Task, freezeBoundary: string): TaskSegment[] => {
  const boundary = parseDateKey(freezeBoundary).getTime();
  return (task.segments ?? []).filter((segment) => segment.startDate.getTime() < boundary);
};

const keepPastPlannedDailyHours = (task: Task, freezeBoundary: string): Record<string, number> => {
  const result: Record<string, number> = {};
  Object.entries(task.plannedDailyHours ?? {}).forEach(([dateKey, hours]) => {
    if (parseDateKey(dateKey).getTime() < parseDateKey(freezeBoundary).getTime()) {
      result[dateKey] = hours;
    }
  });
  return result;
};

export const applyPeriodPlanScheduleToSnapshot = ({
  snapshot,
  slice,
  schedule,
  freezeBoundary,
}: {
  snapshot: ProjectSnapshot;
  slice: PeriodPlanningProjectSlice;
  schedule: ScenarioCalculatedSchedule;
  freezeBoundary: string;
}): ApplyPeriodPlanResult => {
  const slotsByLineId = getSlotByLineId(schedule);
  const changedTaskIds: string[] = [];
  const nextTasks = snapshot.tasksData.map(cloneTask);

  for (const item of slice.taskMap) {
    const slot = slotsByLineId.get(item.lineId);
    if (!slot) {
      return { ok: false, reason: `Нет расчетного слота для задачи ${item.taskId}.` };
    }
    const taskIndex = nextTasks.findIndex((task) => task.id === item.taskId);
    if (taskIndex < 0) {
      return { ok: false, reason: `Задача ${item.taskId} не найдена перед применением.` };
    }
    const current = nextTasks[taskIndex];
    const nextStart = parseDateKey(slot.startDate);
    const nextEnd = parseDateKey(slot.endDate);
    const plannedDailyHours = item.scope === "remainder"
      ? {
          ...keepPastPlannedDailyHours(current, freezeBoundary),
          ...slot.hoursPerDay,
        }
      : { ...slot.hoursPerDay };
    const segments = item.scope === "remainder"
      ? [...keepPastSegments(current, freezeBoundary), buildSegmentFromSlot(item.taskId, slot)]
      : [buildSegmentFromSlot(item.taskId, slot)];
    nextTasks[taskIndex] = {
      ...current,
      startDate: nextStart,
      duration: getDurationDays(nextStart, nextEnd),
      plannedDailyHours,
      segments,
      assignedResources: slot.resourceId ? [slot.resourceId] : current.assignedResources,
    };
    changedTaskIds.push(item.taskId);
  }

  const nextAssignments = snapshot.assignments
    .filter((assignment) => !changedTaskIds.includes(assignment.taskId))
    .concat(
      slice.taskMap.flatMap((item) => {
        const slot = slotsByLineId.get(item.lineId);
        if (!slot?.resourceId) return [];
        return [{
          taskId: item.taskId,
          resourceId: slot.resourceId,
          units: 100,
          actualHours: snapshot.assignments.find(
            (assignment) => assignment.taskId === item.taskId && assignment.resourceId === slot.resourceId
          )?.actualHours ?? 0,
          actualDaily: snapshot.assignments.find(
            (assignment) => assignment.taskId === item.taskId && assignment.resourceId === slot.resourceId
          )?.actualDaily,
        }];
      })
    );

  return {
    ok: true,
    changedTaskIds,
    snapshot: {
      ...snapshot,
      tasksData: nextTasks,
      assignments: nextAssignments,
      resourceCalendars: slice.catalog.resourceCalendars,
    },
  };
};

export const summarizeTaskDateChange = (task: Task, nextTask: Task): string | null => {
  const previousStart = formatDateKey(task.startDate);
  const nextStart = formatDateKey(nextTask.startDate);
  if (previousStart === nextStart && task.duration === nextTask.duration) return null;
  return `${previousStart} -> ${nextStart}`;
};
