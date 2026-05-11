import type { DependencyType, Task } from "@/lib/types";
import {
  buildTaskScheduleFromSegments,
  normalizeTaskSegments,
  shiftSegmentsByDays,
} from "@/lib/gantt/segments";
import {
  addCalendarDays,
  alignToTaskWorkingDayForward,
  alignToWorkingDayForward,
  countTaskWorkingDaysBetween,
  formatDateKey,
  getTaskBreakDateSet,
  getTaskManualWorkingDateSet,
  getTaskWorkingDates,
  isWorkingDay,
  shiftTaskWorkingDaysWithBreaks,
  shiftWorkingDays,
} from "@/lib/schedule/dates";
import { getFsRequiredStart } from "@/lib/schedule/dependencyRules";

const DAY_MS = 24 * 60 * 60 * 1000;
const createSegmentId = (taskId: string, index: number) => `segment-${taskId}-${index + 1}`;
const normalizeToMidnight = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());
const getCalendarDayDiff = (dateA: Date, dateB: Date) =>
  Math.round(
    (normalizeToMidnight(dateA).getTime() - normalizeToMidnight(dateB).getTime()) / DAY_MS
  );

const syncShiftedTaskSegments = (task: Task, nextStartDate: Date) => {
  if (!task.segments || task.segments.length === 0) {
    return {
      ...task,
      startDate: new Date(nextStartDate),
    };
  }
  const normalizedSegments = normalizeTaskSegments(task.id, task.segments, createSegmentId);
  const currentSchedule = buildTaskScheduleFromSegments(normalizedSegments, task.manualWorkingDates);
  const deltaDays = getCalendarDayDiff(nextStartDate, currentSchedule.startDate);
  const shiftedSegments =
    deltaDays === 0 ? currentSchedule.segments : shiftSegmentsByDays(currentSchedule.segments, deltaDays);
  const shiftedSchedule = buildTaskScheduleFromSegments(shiftedSegments, currentSchedule.manualWorkingDates);
  return {
    ...task,
    startDate: shiftedSchedule.startDate,
    duration: shiftedSchedule.duration,
    breakDates: shiftedSchedule.breakDates,
    manualWorkingDates: shiftedSchedule.manualWorkingDates,
    segments: shiftedSchedule.segments,
  };
};

const buildParentWindowFromChildren = (children: Task[]) => {
  const workingDatesByKey = new Map<string, Date>();

  children.forEach((child) => {
    const childWorkingDates = getTaskWorkingDates(child);
    if (childWorkingDates.length === 0) {
      const fallback = alignToTaskWorkingDayForward(
        child.startDate,
        getTaskBreakDateSet(child),
        getTaskManualWorkingDateSet(child)
      );
      const fallbackKey = formatDateKey(fallback);
      if (!workingDatesByKey.has(fallbackKey)) {
        workingDatesByKey.set(fallbackKey, fallback);
      }
      return;
    }

    childWorkingDates.forEach((date) => {
      const key = formatDateKey(date);
      if (!workingDatesByKey.has(key)) {
        workingDatesByKey.set(key, new Date(date));
      }
    });
  });

  const workingDates = Array.from(workingDatesByKey.values()).sort(
    (left, right) => left.getTime() - right.getTime()
  );
  if (workingDates.length === 0) {
    return null;
  }

  const startDate = new Date(workingDates[0]);
  const finishDate = new Date(workingDates[workingDates.length - 1]);
  const workingDateKeys = new Set(workingDates.map((date) => formatDateKey(date)));
  const breakDates: string[] = [];
  const manualWorkingDates: string[] = [];

  for (
    let cursor = new Date(startDate);
    cursor.getTime() <= finishDate.getTime();
    cursor = addCalendarDays(cursor, 1)
  ) {
    const key = formatDateKey(cursor);
    if (!workingDateKeys.has(key)) {
      breakDates.push(key);
      continue;
    }
    if (!isWorkingDay(cursor)) {
      manualWorkingDates.push(key);
    }
  }

  return {
    startDate,
    duration: workingDates.length,
    breakDates,
    manualWorkingDates,
  };
};

// CPM schedule calculator (Forward + Backward pass + Critical path)
// Ported from previous inlined implementation in src/app/page.tsx
export function calculateSchedule(tasks: Task[], projectStartDate: Date): Task[] {
  const taskMap = new Map<string, Task>();
  const calculated = new Map<string, Task>();
  // Нормализуем projectStart до полуночи, чтобы корректно сравнивать с constraintDate
  const normalizedProjectStart = new Date(
    projectStartDate.getFullYear(),
    projectStartDate.getMonth(),
    projectStartDate.getDate()
  );
  const projectStart = alignToWorkingDayForward(normalizedProjectStart);

  // Clone tasks and reset CPM fields
  tasks.forEach(task => {
    taskMap.set(task.id, {
      ...task,
      earlyStart: undefined,
      earlyFinish: undefined,
      lateStart: undefined,
      lateFinish: undefined,
      float: undefined,
      isCritical: false,
    });
  });

  // === FORWARD PASS ===
  function calculateTaskDate(taskId: string): Task {
    if (calculated.has(taskId)) {
      return calculated.get(taskId)!;
    }

    const task = taskMap.get(taskId);
    if (!task) throw new Error(`Task ${taskId} not found`);
    const breakSet = getTaskBreakDateSet(task);
    const manualSet = getTaskManualWorkingDateSet(task);

    let earliestStartDate = new Date(projectStart);

    if (task.dependencies && task.dependencies.length > 0) {
      for (const dep of task.dependencies) {
        const depTask = calculateTaskDate(dep.predecessorId);
        const depES = new Date(depTask.earlyStart!);
        const depEF = new Date(depTask.earlyFinish!);
        const lagDays = dep.lag || 0;

        let constraintStartDate: Date;

        switch (dep.type) {
          case "FS":
            constraintStartDate = getFsRequiredStart(depTask, lagDays);
            break;
          case "SS":
            constraintStartDate = shiftWorkingDays(depES, lagDays);
            break;
          case "FF": {
            const finishConstraint = shiftWorkingDays(depEF, lagDays);
            constraintStartDate = shiftTaskWorkingDaysWithBreaks(
              finishConstraint,
              -task.duration,
              breakSet,
              manualSet
            );
            break;
          }
          case "SF": {
            const finishConstraint = shiftWorkingDays(depES, lagDays);
            constraintStartDate = shiftTaskWorkingDaysWithBreaks(
              finishConstraint,
              -task.duration,
              breakSet,
              manualSet
            );
            break;
          }
          default:
            constraintStartDate = shiftWorkingDays(depEF, lagDays);
        }

        if (constraintStartDate.getTime() > earliestStartDate.getTime()) {
          earliestStartDate = constraintStartDate;
        }
      }
    }

    // Apply date constraints (forward)
    const constraintType = task.constraintType || "ASAP";
    const constraintDate = task.constraintDate ? new Date(task.constraintDate) : null;

    switch (constraintType) {
      case "ASAP":
        // Для ASAP с constraintDate используем её как минимальную дату (resource leveling)
        // Это позволяет учитывать результаты resource-based расчёта
        if (constraintDate && constraintDate.getTime() > earliestStartDate.getTime()) {
          earliestStartDate = constraintDate;
        }
        break;
      case "SNET":
        if (constraintDate && constraintDate.getTime() > earliestStartDate.getTime()) {
          earliestStartDate = constraintDate;
        }
        break;
      case "MSO":
        if (constraintDate) {
          earliestStartDate = constraintDate;
        }
        break;
      case "FNET":
        if (constraintDate) {
          const minStart = shiftTaskWorkingDaysWithBreaks(
            constraintDate,
            -task.duration,
            breakSet,
            manualSet
          );
          if (minStart.getTime() > earliestStartDate.getTime()) {
            earliestStartDate = minStart;
          }
        }
        break;
      case "MFO":
        if (constraintDate) {
          earliestStartDate = shiftTaskWorkingDaysWithBreaks(
            constraintDate,
            -task.duration,
            breakSet,
            manualSet
          );
        }
        break;
      case "SNLT":
      case "FNLT":
      case "ALAP":
        break;
    }

    if (projectStart.getTime() > earliestStartDate.getTime()) {
      earliestStartDate = new Date(projectStart);
    }

    const originalStart = task.startDate ? new Date(task.startDate) : null;
    const earliestBeforeOriginal = new Date(earliestStartDate);
    // FIX: Для ASAP не используем originalStart, чтобы задача начиналась как можно раньше
    // Только для других типов ограничений (SNET, MSO и т.д.) применяем originalStart
    if (constraintType !== "ASAP" && originalStart && originalStart.getTime() > earliestStartDate.getTime()) {
      earliestStartDate = new Date(originalStart);
    }
    const earliestBeforeAlign = new Date(earliestStartDate);

    earliestStartDate = alignToTaskWorkingDayForward(earliestStartDate, breakSet, manualSet);

    const nextTask = syncShiftedTaskSegments(task, earliestStartDate);
    task.startDate = new Date(nextTask.startDate);
    task.duration = nextTask.duration;
    task.breakDates = nextTask.breakDates;
    task.manualWorkingDates = nextTask.manualWorkingDates;
    task.segments = nextTask.segments;
    const nextBreakSet = getTaskBreakDateSet(task);
    const nextManualSet = getTaskManualWorkingDateSet(task);
    task.earlyStart = new Date(earliestStartDate);
    task.earlyFinish = shiftTaskWorkingDaysWithBreaks(
      task.earlyStart,
      task.duration,
      nextBreakSet,
      nextManualSet
    );
    calculated.set(taskId, task);
    return task;
  }

  const result: Task[] = [];
  tasks.forEach(task => {
    result.push(calculateTaskDate(task.id));
  });

  // === BACKWARD PASS ===
  const projectEndTime = Math.max(...result.map(t => t.earlyFinish!.getTime()));

  const successors = new Map<string, { succId: string; type: DependencyType; lag: number }[]>();
  result.forEach(task => {
    if (!successors.has(task.id)) {
      successors.set(task.id, []);
    }

    task.dependencies.forEach(dep => {
      if (!successors.has(dep.predecessorId)) {
        successors.set(dep.predecessorId, []);
      }
      successors.get(dep.predecessorId)!.push({
        succId: task.id,
        type: dep.type,
        lag: dep.lag || 0,
      });
    });
  });

  const lateCalculated = new Map<string, boolean>();

  function calculateLateDates(taskId: string) {
    if (lateCalculated.has(taskId)) {
      return;
    }

    const task = taskMap.get(taskId);
    if (!task) return;
    const breakSet = getTaskBreakDateSet(task);
    const manualSet = getTaskManualWorkingDateSet(task);

    const taskSuccessors = successors.get(taskId) || [];
    let latestFinish = new Date(projectEndTime);

    if (taskSuccessors.length > 0) {
      let minFinish: Date | null = null;

      for (const succ of taskSuccessors) {
        calculateLateDates(succ.succId);
        const succTask = taskMap.get(succ.succId);
        if (!succTask || !succTask.lateStart || !succTask.lateFinish) continue;

        const succLS = new Date(succTask.lateStart);
        const succLF = new Date(succTask.lateFinish);
        const lagDays = succ.lag || 0;

        let constraintLF: Date;

        switch (succ.type) {
          case "FS": {
            // Mirror of forward FS semantics:
            // successorStart >= predecessorCompletionDay + lag
            // => predecessorCompletionDay <= successorStart - lag
            // lateFinish keeps exclusive boundary, so shift completion day by +1 task working day.
            const latestCompletionDay = shiftWorkingDays(succLS, -lagDays);
            constraintLF = shiftTaskWorkingDaysWithBreaks(
              latestCompletionDay,
              1,
              breakSet,
              manualSet
            );
            break;
          }
          case "SS":
            constraintLF = shiftTaskWorkingDaysWithBreaks(
              shiftWorkingDays(succLS, -lagDays),
              task.duration,
              breakSet,
              manualSet
            );
            break;
          case "FF":
            constraintLF = shiftWorkingDays(succLF, -lagDays);
            break;
          case "SF":
            constraintLF = shiftTaskWorkingDaysWithBreaks(
              shiftWorkingDays(succLF, -lagDays),
              task.duration,
              breakSet,
              manualSet
            );
            break;
          default:
            constraintLF = shiftWorkingDays(succLS, -lagDays);
        }

        if (!minFinish || constraintLF.getTime() < minFinish.getTime()) {
          minFinish = constraintLF;
        }
      }

      if (minFinish) {
        latestFinish = minFinish;
      }
    }

    // Apply date constraints (backward)
    const constraintType = task.constraintType || "ASAP";
    const constraintDate = task.constraintDate ? new Date(task.constraintDate) : null;

    switch (constraintType) {
      case "SNLT":
        if (constraintDate) {
          const maxLF = shiftTaskWorkingDaysWithBreaks(
            constraintDate,
            task.duration,
            breakSet,
            manualSet
          );
          if (maxLF.getTime() < latestFinish.getTime()) {
            latestFinish = maxLF;
          }
        }
        break;
      case "FNLT":
        if (constraintDate && constraintDate.getTime() < latestFinish.getTime()) {
          latestFinish = constraintDate;
        }
        break;
      case "ALAP":
        break;
      case "MSO":
        if (constraintDate) {
          latestFinish = shiftTaskWorkingDaysWithBreaks(
            constraintDate,
            task.duration,
            breakSet,
            manualSet
          );
        }
        break;
      case "MFO":
        if (constraintDate) {
          latestFinish = constraintDate;
        }
        break;
    }

    task.lateFinish = new Date(latestFinish);
    task.lateStart = shiftTaskWorkingDaysWithBreaks(
      task.lateFinish,
      -task.duration,
      breakSet,
      manualSet
    );

    if (constraintType === "ALAP") {
      task.earlyStart = new Date(task.lateStart);
      task.earlyFinish = new Date(task.lateFinish);
    }

    lateCalculated.set(taskId, true);
  }

  result.forEach(task => {
    calculateLateDates(task.id);
  });

  // === CRITICAL PATH ===
  // Float-based CPM: tasks with no total float are critical. This includes hard
  // constraints that create a zero-float branch even when it is not the final
  // dependency chain. A finish-driving path is a separate, narrower metric.
  result.forEach(task => {
    if (task.earlyStart && task.lateStart) {
      const breakSet = getTaskBreakDateSet(task);
      const manualSet = getTaskManualWorkingDateSet(task);
      const floatDays = countTaskWorkingDaysBetween(task.earlyStart, task.lateStart, breakSet, manualSet);
      task.float = floatDays;
      task.isCritical = task.float === 0;
    }
  });

  // === PARENT TASKS ===
  result.forEach(task => {
    if (task.isParent) {
      const children = result.filter(t => t.parentId === task.id);
      if (children.length > 0) {
        const minEarlyStart = Math.min(...children.map(c => c.earlyStart!.getTime()));
        const maxEarlyEnd = Math.max(...children.map(c => c.earlyFinish!.getTime()));
        const parentWindow = buildParentWindowFromChildren(children);

        if (parentWindow) {
          task.startDate = new Date(parentWindow.startDate);
          task.duration = Math.max(1, parentWindow.duration);
          task.breakDates = parentWindow.breakDates;
          task.manualWorkingDates = parentWindow.manualWorkingDates;
        }
        task.earlyStart = new Date(minEarlyStart);
        task.earlyFinish = new Date(maxEarlyEnd);
        task.segments = undefined;
      }
    }
  });

  return result;
}
