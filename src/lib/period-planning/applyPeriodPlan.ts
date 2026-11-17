import constraintPolicy from "../../../backend/src/lib/taskConstraintPolicy";
import type { PeriodPlanningProjectSlice } from "@/lib/period-planning/projectSliceAdapter";
import { reconcilePeriodWork } from "./workLedger";
import { createProjectPlanningPolicyFromPeriodReplan } from "@/lib/projectPlanningPolicy";
import {
  buildSegmentsFromWorkingDates,
  buildTaskScheduleFromSegments,
  collectSegmentWorkingDates,
} from "@/lib/gantt/segments";
import { buildScenarioTransferTaskWindow } from "@/lib/scenarios/transferUnits";
import { getTaskWorkingDates, isWorkingDay } from "@/lib/schedule/dates";
import { syncTaskToCanonicalSchedule } from "@/lib/schedule/taskCanonical";
import {
  formatProjectDateKey,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";
import type { ProjectSnapshot, ScenarioCalculatedSchedule, ScenarioCalculatedSlot, Task, TaskSegment } from "@/lib/types";
import planningHistory from "../../../backend/src/lib/taskPlanningHistory";
import workEstimate from "../../../backend/src/lib/taskWorkEstimate";

export type ApplyPeriodPlanResult =
  | { ok: true; snapshot: ProjectSnapshot; changedTaskIds: string[] }
  | { ok: false; reason: string };

const formatDateKey = formatProjectDateKey;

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

const getSegmentDates = (segment: TaskSegment, manualWorkingDates?: string[]): Date[] =>
  collectSegmentWorkingDates(segment, new Set(manualWorkingDates), !isWorkingDay(segment.startDate));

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
  const workByTask = new Map(slice.workLedger.entries.map(entry => [entry.taskId, entry]));
  const taskIndexById = new Map(snapshot.tasksData.map((task, index) => [task.id, index]));
  const resourceByLineId = new Map(slice.lines.map((line) => [line.id, line.assignments?.[0]?.resourceId]));
  const assignmentsByTask = new Map<string, ProjectSnapshot["assignments"]>();
  for (const assignment of snapshot.assignments) {
    const assignments = assignmentsByTask.get(assignment.taskId) ?? [];
    assignments.push(assignment);
    assignmentsByTask.set(assignment.taskId, assignments);
  }
  const plannedTaskIdSet = new Set(slice.taskMap.map(item => item.taskId));
  if (plannedTaskIdSet.size !== slice.taskMap.length) {
    return { ok: false, reason: "План периода содержит одну задачу несколько раз и не применён." };
  }
  if (slotsByLineId.size !== schedule.slots.length || schedule.slots.length !== slice.taskMap.length) {
    return { ok: false, reason: "Набор слотов не совпадает с переносимыми работами." };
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
    const taskIndex = taskIndexById.get(item.taskId);
    if (taskIndex === undefined) {
      return { ok: false, reason: `Задача ${item.taskId} не найдена перед применением.` };
    }
    const current = nextTasks[taskIndex];
    const assignments = assignmentsByTask.get(item.taskId) ?? [];
    if (slot.resourceId !== resourceByLineId.get(item.lineId)
      || !assignments.some((assignment) => assignment.resourceId === slot.resourceId)) {
      return { ok: false, reason: `Перепланирование не может менять назначения задачи ${item.taskId}.` };
    }
    const futureWindow = buildScenarioTransferTaskWindow(slot)!;
    const futureSegments = buildSegmentsFromWorkingDates(
      current.id,
      getTaskWorkingDates({ ...current, ...futureWindow }),
      (taskId, index) => `period-plan-${taskId}-${slot.startDate}-${index}`,
    ).map((segment) => ({
      ...segment,
      ...(workByTask.get(current.id)?.remainingSource === "segments" ? {
        remainingHours: getSegmentDates(segment, futureWindow.manualWorkingDates)
          .reduce((sum, date) => sum + (slot.hoursPerDay[formatDateKey(date)] ?? 0), 0),
      } : {}),
      loadHours: getSegmentDates(segment, futureWindow.manualWorkingDates)
        .reduce((sum, date) => sum + (slot.hoursPerDay[formatDateKey(date)] ?? 0), 0),
    }));
    const completedSegments = current.segments?.filter(segment => segment.status === "done") ?? [];
    const work = workByTask.get(current.id)!;
    const protectedDailyHours = work.protectedDailyHours;
    const completedDates = new Set(completedSegments.flatMap(segment => getSegmentDates(segment, current.manualWorkingDates).map(formatDateKey)));
    const unclaimedProtectedDates = new Set(Object.keys(protectedDailyHours).filter(date => !completedDates.has(date)));
    const protectedSegments = (current.segments ?? []).filter(segment => segment.status !== "done").flatMap(original => {
      const dates = getSegmentDates(original, current.manualWorkingDates).filter(date => unclaimedProtectedDates.has(formatDateKey(date)));
      dates.forEach(date => unclaimedProtectedDates.delete(formatDateKey(date)));
      return buildSegmentsFromWorkingDates(current.id, dates,
        (taskId, index) => `period-protected-${taskId}-${original.id}-${freezeBoundary}-${index}`,
      ).map(segment => ({ ...segment, status: original.status,
        ...(original.remainingHours != null ? { remainingHours: original.remainingHours } : {}) }));
    });
    protectedSegments.push(...buildSegmentsFromWorkingDates(current.id,
      [...unclaimedProtectedDates].sort().map(parseProjectDateKey),
      (taskId, index) => `period-protected-${taskId}-${freezeBoundary}-${index}`));
    const protectedLoads = protectedSegments.map(segment => workEstimate.sumWorkHours(
      getSegmentDates(segment, current.manualWorkingDates).map(date => protectedDailyHours[formatDateKey(date)] ?? 0)));
    const protectedRemainders = workEstimate.distributeWorkHours(work.protectedRemainingHours ?? 0,
      protectedSegments.map((segment, index) => segment.remainingHours ?? protectedLoads[index]));
    protectedSegments.forEach((segment, index) => {
      segment.loadHours = protectedLoads[index];
      if (work.remainingSource === "segments") segment.remainingHours = protectedRemainders[index];
    });
    const plannedDailyHours = { ...protectedDailyHours, ...slot.hoursPerDay };
    const window = buildTaskScheduleFromSegments(
      [...completedSegments, ...protectedSegments, ...futureSegments],
      [...(current.manualWorkingDates ?? []).filter(date => Object.hasOwn(protectedDailyHours, date)
        || completedDates.has(date)), ...futureWindow.manualWorkingDates],
    );
    const storedConstraintType = constraintPolicy.isPlanningAnchor(current) ? "ASAP" : current.constraintType || "ASAP";
    nextTasks[taskIndex] = syncTaskToCanonicalSchedule({
      ...current,
      planningHistory: planningHistory.captureTaskPlanningHistory(current, freezeBoundary),
      ...window,
      // ASAP already supports a saved leveling anchor. Keep manual constraints
      // distinct so a later replan does not mistake this result for a user lock.
      constraintType: storedConstraintType as Task["constraintType"],
      constraintDate: storedConstraintType === "ASAP"
        ? new Date(window.startDate) : current.constraintDate,
      earlyStart: undefined,
      earlyFinish: undefined,
      lateStart: undefined,
      lateFinish: undefined,
      float: undefined,
      isCritical: false,
      plannedDailyHours,
      assignedResources: current.assignedResources,
    }).task;
    changedTaskIds.push(item.taskId);
  }

  const nextAssignments = snapshot.assignments.map((assignment) => ({ ...assignment }));

  const candidate: ProjectSnapshot = {
    ...snapshot,
    tasksData: nextTasks,
    assignments: nextAssignments,
    resourceCalendars: slice.catalog.resourceCalendars,
    planningPolicy: activeBlockLimitPerResource == null
      ? snapshot.planningPolicy
      : createProjectPlanningPolicyFromPeriodReplan(activeBlockLimitPerResource, snapshot.planningPolicy),
  };
  const reconciliation = reconcilePeriodWork({ source: snapshot, candidate, request: slice.request });
  if (!reconciliation.consistent) {
    const first = reconciliation.violations[0];
    return { ok: false, reason: `Сверка работ не пройдена: ${first.code}${first.taskId ? ` (${first.taskId})` : ""}.` };
  }

  return {
    ok: true,
    changedTaskIds,
    snapshot: candidate,
  };
};

export const summarizeTaskDateChange = (task: Task, nextTask: Task): string | null => {
  const previousStart = formatDateKey(task.startDate);
  const nextStart = formatDateKey(nextTask.startDate);
  if (previousStart === nextStart && task.duration === nextTask.duration) return null;
  return `${previousStart} -> ${nextStart}`;
};
