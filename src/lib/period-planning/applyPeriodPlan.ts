import type { PeriodPlanningProjectSlice } from "@/lib/period-planning/projectSliceAdapter";
import {
  deriveActualHoursFromDaily,
  hasAssignmentActualFact,
} from "@/lib/assignments/assignmentFactSafety";
import { createProjectPlanningPolicyFromPeriodReplan } from "@/lib/projectPlanningPolicy";
import {
  addProjectCalendarDays,
  formatProjectDateKey,
  getProjectCalendarDayDiff,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";
import type { ProjectSnapshot, ScenarioCalculatedSchedule, ScenarioCalculatedSlot, Task, TaskSegment } from "@/lib/types";

export type ApplyPeriodPlanResult =
  | { ok: true; snapshot: ProjectSnapshot; changedTaskIds: string[] }
  | { ok: false; reason: string };

const parseDateKey = parseProjectDateKey;

const formatDateKey = formatProjectDateKey;

const addDays = (date: Date, days: number): Date =>
  addProjectCalendarDays(date, days) ?? date;

const getDurationDays = (startDate: Date, endDate: Date): number =>
  Math.max(1, getProjectCalendarDayDiff(startDate, endDate) + 1);

const getTaskWorkHours = (task: Task): number => {
  if (typeof task.work === "number" && Number.isFinite(task.work)) return Math.max(0, task.work);
  if (typeof task.workUnits === "number" && Number.isFinite(task.workUnits)) return Math.max(0, task.workUnits);
  return (task.segments ?? []).reduce(
    (sum, segment) => sum + (typeof segment.loadHours === "number" && Number.isFinite(segment.loadHours) ? Math.max(0, segment.loadHours) : 0),
    0
  );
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
  if (task.segments?.length) {
    return task.segments.flatMap((segment) => {
      const duration = Math.max(1, Math.round(segment.duration || 1));
      const loadHours = typeof segment.loadHours === "number" && Number.isFinite(segment.loadHours)
        ? Math.max(0, segment.loadHours)
        : 0;
      const dailyHours = loadHours / duration;
      let daysBeforeBoundary = 0;
      for (let dayIndex = 0; dayIndex < duration; dayIndex += 1) {
        if (addDays(segment.startDate, dayIndex).getTime() < boundary) {
          daysBeforeBoundary += 1;
        }
      }
      if (daysBeforeBoundary <= 0) return [];
      return [{
        ...segment,
        duration: daysBeforeBoundary,
        loadHours: dailyHours * daysBeforeBoundary,
      }];
    });
  }

  const duration = Math.max(1, Math.round(task.duration || 1));
  const dailyHours = getTaskWorkHours(task) / duration;
  let daysBeforeBoundary = 0;
  for (let dayIndex = 0; dayIndex < duration; dayIndex += 1) {
    if (addDays(task.startDate, dayIndex).getTime() < boundary) {
      daysBeforeBoundary += 1;
    }
  }
  if (daysBeforeBoundary <= 0) return [];
  return [{
    id: `period-plan-fixed-${task.id}-${formatDateKey(task.startDate)}`,
    startDate: new Date(task.startDate),
    duration: daysBeforeBoundary,
    status: task.status === "done" ? "done" : task.status === "in-progress" ? "in-progress" : "todo",
    loadHours: dailyHours * daysBeforeBoundary,
  }];
};

const keepPastPlannedDailyHours = (task: Task, freezeBoundary: string): Record<string, number> => {
  if (!task.plannedDailyHours || Object.keys(task.plannedDailyHours).length === 0) {
    const fromSegments: Record<string, number> = {};
    const segments = task.segments?.length ? task.segments : keepPastSegments(task, freezeBoundary);
    const boundary = parseDateKey(freezeBoundary).getTime();
    segments.forEach((segment) => {
      const duration = Math.max(1, Math.round(segment.duration || 1));
      const loadHours = typeof segment.loadHours === "number" && Number.isFinite(segment.loadHours)
        ? Math.max(0, segment.loadHours)
        : 0;
      const dailyHours = loadHours / duration;
      for (let dayIndex = 0; dayIndex < duration; dayIndex += 1) {
        const day = addDays(segment.startDate, dayIndex);
        if (day.getTime() < boundary) {
          fromSegments[formatDateKey(day)] = (fromSegments[formatDateKey(day)] ?? 0) + dailyHours;
        }
      }
    });
    return fromSegments;
  }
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
  activeBlockLimitPerResource,
}: {
  snapshot: ProjectSnapshot;
  slice: PeriodPlanningProjectSlice;
  schedule: ScenarioCalculatedSchedule;
  freezeBoundary: string;
  activeBlockLimitPerResource?: number | null;
}): ApplyPeriodPlanResult => {
  const slotsByLineId = getSlotByLineId(schedule);
  const plannedTaskIdSet = new Set(slice.taskMap.map(item => item.taskId));
  if (plannedTaskIdSet.size !== slice.taskMap.length) {
    return { ok: false, reason: "План периода содержит одну задачу несколько раз и не применён." };
  }
  const seenAssignmentKeys = new Set<string>();
  for (const assignment of snapshot.assignments) {
    if (!plannedTaskIdSet.has(assignment.taskId)) continue;
    const key = `${assignment.taskId}|${assignment.resourceId}`;
    if (seenAssignmentKeys.has(key)) {
      return {
        ok: false,
        reason: `Найдены дубли назначений для задачи ${assignment.taskId}. План периода не применён.`,
      };
    }
    seenAssignmentKeys.add(key);
  }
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

  const changedTaskIdSet = new Set(changedTaskIds);
  const currentResourceIdByTaskId = new Map(
    slice.taskMap.flatMap(item => {
      const resourceId = slotsByLineId.get(item.lineId)?.resourceId;
      return resourceId ? [[item.taskId, resourceId] as const] : [];
    })
  );
  const nextAssignments = snapshot.assignments
    .flatMap(assignment => {
      if (!changedTaskIdSet.has(assignment.taskId)) return [assignment];
      const currentResourceId = currentResourceIdByTaskId.get(assignment.taskId);
      if (!currentResourceId) return [assignment];
      if (assignment.resourceId === currentResourceId) return [];
      return hasAssignmentActualFact(assignment)
        ? [{ ...assignment, units: 0 }]
        : [];
    })
    .concat(
      slice.taskMap.flatMap((item) => {
        const slot = slotsByLineId.get(item.lineId);
        if (!slot?.resourceId) return [];
        const existingAssignment = snapshot.assignments.find(
          assignment => assignment.taskId === item.taskId && assignment.resourceId === slot.resourceId
        );
        return [{
          ...existingAssignment,
          taskId: item.taskId,
          resourceId: slot.resourceId,
          units: 100,
          actualHours:
            existingAssignment?.actualHours ??
            deriveActualHoursFromDaily(existingAssignment?.actualDaily),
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
      planningPolicy: activeBlockLimitPerResource == null
        ? snapshot.planningPolicy
        : createProjectPlanningPolicyFromPeriodReplan(activeBlockLimitPerResource),
    },
  };
};

export const summarizeTaskDateChange = (task: Task, nextTask: Task): string | null => {
  const previousStart = formatDateKey(task.startDate);
  const nextStart = formatDateKey(nextTask.startDate);
  if (previousStart === nextStart && task.duration === nextTask.duration) return null;
  return `${previousStart} -> ${nextStart}`;
};
