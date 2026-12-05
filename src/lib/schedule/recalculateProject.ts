import type {
  Group,
  ProjectPlanningPolicy,
  ProjectRollup,
  Resource,
  ResourceCalendar,
  Task,
  TaskAssignment,
} from "@/lib/types";
import { getCalendarDaySpanInclusive, normalizeToLocalMidnight } from "@/lib/dateUtils";
import { calculateSchedule } from "@/lib/schedule/calculateSchedule";
import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";
import { collectProjectActiveBlocks, validateActiveBlockIntervals, type ActiveBlockViolation, type ActiveBlockInterval } from "./activeBlockPolicy";
import {
  getTaskBreakDateSet,
  getTaskFinishDateByDuration,
  getTaskManualWorkingDateSet,
  getTaskWorkingDates,
  shiftTaskWorkingDaysWithBreaks,
} from "@/lib/schedule/dates";
import {
  clampTaskDurationForLeveling,
  createLevelingProgressState,
  evaluateLevelingProgress,
} from "@/lib/schedule/levelingGuard";
import { calculatePlannedResourceAllocation } from "@/lib/schedule/resourceAllocation";
import {
  hasExplicitSegmentLoadProfile,
  hasTaskPlannedDailyProfile,
} from "@/lib/schedule/segmentProfiles";
import { syncTaskToCanonicalSchedule } from "@/lib/schedule/taskCanonical";
import { applyPlanningDeadlineBuffer, normalizeProjectPlanningPolicy } from "@/lib/projectPlanningPolicy";
import { calculateResourceCriticalPath } from "@/lib/schedule/resourceCriticalPath";

import { buildWorkingSchedule } from "./workingSchedule";

export type RecalculateProjectParams = {
  workingPlacement?: boolean;
  includeActiveBlocks?: boolean;
  tasksData: Task[];
  projectStartDate: Date;
  planningPolicy?: ProjectPlanningPolicy;
  activeResources: Resource[];
  groups: Group[];
  assignmentsByResourceIdMap: Map<string, TaskAssignment[]>;
  assignmentsByTaskIdMap: Map<string, TaskAssignment[]>;
  resourceByIdMap: Map<string, Resource>;
  shouldUseLightweightResourceCalcs: boolean;
  maxLevelingIterations: number;
  maxAllocationDays: number;
  getTaskWorkHours: (task: Task) => number;
  getTaskDailyCapacityHours: (taskId: string, date?: Date) => number;
  getResourceCalendar: (resourceId: string, date: Date) => ResourceCalendar;
  isResourceAvailableOnDate: (resourceId: string, date: Date) => boolean;
};

export type RecalculateProjectResult = {
  forecastStartDays?: Record<string, string>;
  planningErrors?: ActiveBlockViolation[];
  activeBlocks?: ActiveBlockInterval[];
  tasksForSchedule: Task[];
  scheduledTasks: Task[];
  projectRollup: ProjectRollup;
};

const toCanonicalTask = (task: Task) => syncTaskToCanonicalSchedule(task).task;


export const applyDeadlineBufferToRollup = (
  projectRollup: ProjectRollup,
  planningPolicy: ProjectPlanningPolicy
) => {
  const baseDeadlineDate = projectRollup.baseDeadlineDate;
  if (baseDeadlineDate === null) return projectRollup;

  return {
    ...projectRollup,
    deadlineDate: applyPlanningDeadlineBuffer(baseDeadlineDate, projectRollup.projectDaysCalendar ?? 0, planningPolicy),
  };
};

const getTaskRollupDeadlineDate = (task: Task) => {
  const finishExclusive = task.earlyFinish ?? getTaskFinishDateByDuration(task);
  return shiftTaskWorkingDaysWithBreaks(
    finishExclusive,
    -1,
    getTaskBreakDateSet(task),
    getTaskManualWorkingDateSet(task)
  );
};

const buildEmptyProjectRollup = (): ProjectRollup => ({
  startDate: null,
  deadlineDate: null,
  baseDeadlineDate: null,
  taskCountLeaf: 0,
  projectDaysCalendar: null,
  criticalCountLeaf: 0,
  criticalPercentLeaf: 0,
  calculatedAt: new Date(),
  isStale: false,
  projectRevision: null,
  scheduleRevision: null,
});

export const buildProjectRollupFromTasks = (tasks: Task[]): ProjectRollup => {
  const leafTasks = tasks.filter(task => !task.isParent);
  if (leafTasks.length === 0) {
    return buildEmptyProjectRollup();
  }

  const startMs = Math.min(...leafTasks.map(task => task.startDate.getTime()));
  const deadlineMs = Math.max(
    ...leafTasks.map(task => {
      return getTaskRollupDeadlineDate(task).getTime();
    })
  );
  const startDate = new Date(startMs);
  const deadlineDate = new Date(deadlineMs);
  const projectDaysCalendar = Math.max(
    0,
    getCalendarDaySpanInclusive(
      normalizeToLocalMidnight(startDate),
      normalizeToLocalMidnight(deadlineDate)
    )
  );
  const criticalCountLeaf = leafTasks.filter(task => task.isCritical).length;
  const taskCountLeaf = leafTasks.length;
  const criticalPercentLeaf = taskCountLeaf > 0 ? Math.round((criticalCountLeaf / taskCountLeaf) * 100) : 0;

  return {
    startDate,
    deadlineDate,
    baseDeadlineDate: deadlineDate,
    taskCountLeaf,
    projectDaysCalendar,
    criticalCountLeaf,
    criticalPercentLeaf,
    calculatedAt: new Date(),
    isStale: false,
    projectRevision: null,
    scheduleRevision: null,
  };
};

export const recalculateProject = ({
  workingPlacement = false,
  tasksData,
  projectStartDate,
  planningPolicy,
  activeResources,
  groups,
  assignmentsByResourceIdMap,
  assignmentsByTaskIdMap,
  resourceByIdMap,
  shouldUseLightweightResourceCalcs,
  maxLevelingIterations,
  maxAllocationDays,
  getTaskWorkHours,
  getTaskDailyCapacityHours,
  getResourceCalendar,
  isResourceAvailableOnDate,
  includeActiveBlocks = false,
}: RecalculateProjectParams): RecalculateProjectResult => {
  const normalizedPlanningPolicy = normalizeProjectPlanningPolicy(planningPolicy);
  const hasFixedDailyProfile = (task: Task) =>
    hasTaskPlannedDailyProfile(task) || hasExplicitSegmentLoadProfile(task);

  const applyAutoDurations = (taskList: Task[]) =>
    taskList.map(task => {
      if (task.isParent || task.status === "done") return task;
      const workHours = getTaskWorkHours(task);
      if (workHours <= 0) return toCanonicalTask(task);
      if (hasFixedDailyProfile(task)) {
        return toCanonicalTask({ ...task, work: workHours });
      }
      const dailyCapacity = getTaskDailyCapacityHours(task.id, task.startDate);
      if (dailyCapacity <= 0) {
        return toCanonicalTask({ ...task, work: workHours });
      }
      const computedDuration = Math.max(1, Math.ceil(workHours / dailyCapacity));
      if (task.duration >= computedDuration) {
        return toCanonicalTask({ ...task, work: workHours });
      }
      return toCanonicalTask({ ...task, duration: computedDuration, work: workHours });
    });

  const forecastInput = workingPlacement ? tasksData.map(task => {
    if (task.status !== "todo") return task;
    if (task.constraintMetadata?.kind === "planning") {
      return { ...task, manualStartDay: null, constraintType: "ASAP" as const, constraintDate: null, constraintMetadata: null };
    }
    return task.manualStartDay ? { ...task, manualStartDay: null } : task;
  }) : tasksData;
  const base = applyAutoDurations(forecastInput);
  let tasksForSchedule = base;

  if (!shouldUseLightweightResourceCalcs) {
    let current = base;
    let lastSpillJson = "";
    let progress = createLevelingProgressState();

    for (let iteration = 0; iteration < maxLevelingIterations; iteration += 1) {
      const scheduled = calculateSchedule(current, projectStartDate).map(toCanonicalTask);
      const plannedAllocation = calculatePlannedResourceAllocation({
        activeResources,
        tasks: scheduled,
        groups,
        assignmentsByResourceIdMap,
        assignmentsByTaskIdMap,
        resourceByIdMap,
        getTaskWorkHours,
        getResourceCalendar,
        isResourceAvailableOnDate,
        maxAllocationDays,
        skipParentTasks: true,
      });
      const spillover = plannedAllocation.spilloverByTaskId;
      if (spillover.size === 0) {
        current = scheduled;
        break;
      }

      const spillJson = JSON.stringify([...spillover.entries()].sort(([a], [b]) => a.localeCompare(b)));
      if (spillJson === lastSpillJson) {
        current = scheduled;
        break;
      }
      lastSpillJson = spillJson;
      const totalSpillHours = Array.from(spillover.values()).reduce((sum, value) => sum + value, 0);
      progress = evaluateLevelingProgress(progress, totalSpillHours);
      if (progress.shouldStop) {
        current = scheduled;
        break;
      }

      current = current
        .map(task => {
          if (task.isParent || task.status === "done") return task;
          if (hasFixedDailyProfile(task)) return task;
          const spillHours = spillover.get(task.id) || 0;
          if (spillHours <= 0.001) return task;
          const dailyCapacity = getTaskDailyCapacityHours(task.id, task.startDate);
          const safeCapacity = dailyCapacity > 0 ? dailyCapacity : 8;
          const extraDays = Math.max(1, Math.ceil(spillHours / safeCapacity));
          return {
            ...task,
            duration: clampTaskDurationForLeveling(task.duration, extraDays),
          };
        })
        .map(toCanonicalTask);
    }

    tasksForSchedule = current.map(toCanonicalTask);
  }

  const dependencySchedule = calculateSchedule(tasksForSchedule, projectStartDate).map(toCanonicalTask);
  const allocation = calculatePlannedResourceAllocation({
    activeResources, tasks: dependencySchedule, groups, assignmentsByResourceIdMap,
    assignmentsByTaskIdMap, resourceByIdMap, getTaskWorkHours, getResourceCalendar,
    isResourceAvailableOnDate, maxAllocationDays, skipParentTasks: true,
  });
  const forecast = calculateResourceCriticalPath({
    tasks: dependencySchedule, projectStartDate, allocation,
    getCapacity: (resourceId, date) => getResourceCalendar(resourceId, date).workingHoursPerDay,
    isAvailable: isResourceAvailableOnDate, maxAllocationDays,
  });
  const scheduledTasks = workingPlacement ? buildWorkingSchedule(tasksData, forecast, projectStartDate) : forecast;
  const forecastStartDays = workingPlacement
    ? Object.fromEntries(forecast.map(task => [task.id, formatProjectDateKey(task.startDate)]))
    : undefined;
  const projectRollup = applyDeadlineBufferToRollup(
    buildProjectRollupFromTasks(scheduledTasks),
    normalizedPlanningPolicy
  );

  const activeBlocks = collectProjectActiveBlocks({
    tasks: scheduledTasks,
    assignments: [...assignmentsByTaskIdMap.values()].flat(),
    getDailyHours: task => task.plannedDailyHours ?? Object.fromEntries(
      getTaskWorkingDates(task).map(date => [formatProjectDateKey(date), getTaskWorkHours(task)])
    ),
  });
  return { tasksForSchedule, scheduledTasks, forecastStartDays, projectRollup, ...(includeActiveBlocks ? {activeBlocks} : {}),
    planningErrors: validateActiveBlockIntervals(activeBlocks, normalizedPlanningPolicy.activeBlockLimitPerResource) };
};
