import type { Task, WorkNorm } from "@/lib/types";
import { addCalendarDays, formatDateKey, parseDateKey, isWorkingDay, getTaskWorkingDates } from "./dates";
import { getProjectCalendarDayDiff } from "./projectTimeZone";
import { buildTaskScheduleFromSegments, collectSegmentWorkingDates, buildSegmentsFromWorkingDates, shiftSegmentsByDays } from "@/lib/gantt/segments";
import workEstimate from "../../../backend/src/lib/taskWorkEstimate";
import history from "../../../backend/src/lib/taskPlanningHistory";

// Moving a schedule is explicit. Reading its profile never calls this operation.
export const moveTaskSchedule = (task: Task, nextStartDate: Date, options?: { actualHours: number; norm?: WorkNorm | null }): Task => {
  if (task.status === "done") return task;
  const delta = getProjectCalendarDayDiff(task.startDate, nextStartDate);
  if (!delta) return task;
  const fixedDates = new Set((task.segments ?? []).filter(segment => segment.status === "done").flatMap(segment =>
    collectSegmentWorkingDates(segment, new Set(task.manualWorkingDates), !isWorkingDay(segment.startDate)).map(formatDateKey)));
  if (!options) {
    const moveDate = (key: string) => fixedDates.has(key) ? key : formatDateKey(addCalendarDays(parseDateKey(key), delta));
    const plannedDailyHours = task.plannedDailyHours ? {} as Record<string, number> : undefined;
    for (const [date, hours] of Object.entries(task.plannedDailyHours ?? {})) {
      const target = moveDate(date);
      plannedDailyHours![target] = workEstimate.sumWorkHours([plannedDailyHours![target] ?? 0, hours]);
    }
    const manualWorkingDates = task.manualWorkingDates?.map(moveDate);
    const segments = task.segments?.length ? shiftSegmentsByDays(task.segments, delta) : undefined;
    const window = segments ? buildTaskScheduleFromSegments(segments, manualWorkingDates) : {
      startDate: new Date(nextStartDate), duration: task.duration,
      breakDates: task.breakDates?.map(moveDate), manualWorkingDates,
    };
    return { ...task, ...window, plannedDailyHours };
  }
  const completed = task.segments?.filter(segment => segment.status === "done") ?? [];
  const estimate = workEstimate.resolveWorkEstimate(task, options?.norm);
  const remaining = workEstimate.resolveRemainingWork(task, estimate, options?.actualHours ?? (task.status === "todo" ? 0 : null));
  const hours = remaining.hours;
  if (hours == null || hours === 0) return task;
  const pending = Object.entries(task.plannedDailyHours ?? {}).filter(([date]) => !fixedDates.has(date));
  const dates = pending.length ? pending.map(([date]) => date)
    : getTaskWorkingDates(task).map(formatDateKey).filter(date => !fixedDates.has(date));
  if (!dates.length) return task;
  const movedDates = dates.map(date => formatDateKey(addCalendarDays(parseDateKey(date), delta)));
  if (movedDates.some(date => fixedDates.has(date))) return task;
  const allocated = workEstimate.distributeWorkHours(hours, pending.length ? pending.map(([, value]) => value) : dates.map(() => 1));
  const plannedDailyHours = Object.fromEntries(movedDates.map((date, index) => [date, allocated[index]]));
  const manualWorkingDates = [...new Set([...(task.manualWorkingDates ?? []), ...movedDates.filter(date => !isWorkingDay(parseDateKey(date)))])];
  const segments = buildSegmentsFromWorkingDates(task.id, movedDates.map(parseDateKey).sort((a, b) => a.getTime() - b.getTime()),
    (id, index) => `move-${id}-${formatDateKey(nextStartDate)}-${index}`)
    .map(segment => ({ ...segment, status: task.status,
      ...(remaining.source === "segments" ? { remainingHours: workEstimate.sumWorkHours(
        collectSegmentWorkingDates(segment, new Set(manualWorkingDates), !isWorkingDay(segment.startDate))
          .map(date => plannedDailyHours[formatDateKey(date)] ?? 0)) } : {}),
      loadHours: workEstimate.sumWorkHours(collectSegmentWorkingDates(segment, new Set(manualWorkingDates), !isWorkingDay(segment.startDate))
        .map(date => plannedDailyHours[formatDateKey(date)] ?? 0)) }));
  const window = buildTaskScheduleFromSegments([...completed, ...segments], manualWorkingDates);
  return { ...task, ...window, plannedDailyHours,
    planningHistory: history.captureTaskPlanningHistory(task, formatDateKey(nextStartDate)) };
};
