import type { Task, WorkNorm } from "@/lib/types";
import { addCalendarDays, formatDateKey, parseDateKey, isWorkingDay, getTaskWorkingDates } from "./dates";
import { getProjectCalendarDayDiff } from "./projectTimeZone";
import { buildTaskScheduleFromSegments, collectSegmentWorkingDates, buildSegmentsFromWorkingDates, shiftSegmentsByDays } from "@/lib/gantt/segments";
import workEstimate from "../../../backend/src/lib/taskWorkEstimate";
import history from "../../../backend/src/lib/taskPlanningHistory";

type MoveWork = { actualHours: number; actualDays?: string[]; norm?: WorkNorm | null };

export function getMovableWork(task: Task, options: MoveWork) {
  const completed = (task.segments ?? []).filter(segment => segment.status === "done");
  const fixedDays = new Set([...options.actualDays ?? [], ...completed.flatMap(segment =>
    collectSegmentWorkingDates(segment, new Set(task.manualWorkingDates), !isWorkingDay(segment.startDate)).map(formatDateKey))]);
  if (task.actualStart) fixedDays.add(formatDateKey(task.actualStart));
  const remaining = workEstimate.resolveRemainingWork(task, workEstimate.resolveWorkEstimate(task, options.norm), options.actualHours);
  const daily = Object.entries(task.plannedDailyHours ?? {}).filter(([, hours]) => hours > 0).sort(([a], [b]) => a.localeCompare(b));
  const sourceDays = daily.length ? daily.map(([day]) => day) : getTaskWorkingDates(task).map(formatDateKey);
  const pending = sourceDays.filter(day => !fixedDays.has(day));
  // A partially worked day can contain all the remaining work.
  const days = pending.length ? pending : [sourceDays.at(-1) ?? formatDateKey(task.startDate)];
  return { completed, fixedDays, remaining, days, firstDay: parseDateKey(days[0]) };
}

// Moving a schedule is explicit. Reading its profile never calls this operation.
export const moveTaskSchedule = (task: Task, nextStartDate: Date, options?: MoveWork): Task => {
  if (task.status === "done") return task;
  const delta = getProjectCalendarDayDiff(task.startDate, nextStartDate);
  if (!options && !delta) return task;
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
    const profile = task.planningHistory?.assignedDays;
    const planningHistory = task.planningHistory && profile ? { ...task.planningHistory, assignedDays: {
      ...profile, hours: Object.fromEntries(Object.entries(profile.hours).map(([key, value]) => [moveDate(key), value])),
    } } : task.planningHistory;
    return { ...task, ...window, plannedDailyHours, planningHistory };
  }
  const { completed, fixedDays, remaining, days, firstDay } = getMovableWork(task, options);
  const hours = remaining.hours;
  if (hours == null || hours === 0) return task;
  const offset = getProjectCalendarDayDiff(firstDay, nextStartDate);
  const movedDates = days.map(day => formatDateKey(addCalendarDays(parseDateKey(day), offset)));
  if (movedDates.some(day => fixedDays.has(day))) return task;
  const allocated = workEstimate.distributeWorkHours(hours, days.map(day => task.plannedDailyHours?.[day] ?? 1));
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
