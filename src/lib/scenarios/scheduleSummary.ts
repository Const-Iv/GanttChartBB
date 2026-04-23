import { getCalendarDaySpanInclusive, normalizeToLocalMidnight } from "@/lib/dateUtils";
import {
  addCalendarDays,
  countTaskWorkingDaysBetween,
  formatDateKey,
  isWorkingDay,
  parseDateKey,
} from "@/lib/schedule/dates";
import type { ScenarioCalculatedSlot } from "@/lib/types";

export type ScenarioScheduleSummary = {
  totalDurationDays: number;
  totalCalendarDays: number;
  forecastStart: string;
  forecastFinish: string;
};

const normalizeDate = normalizeToLocalMidnight;

const collectExplicitScheduleDateKeys = (slots: ScenarioCalculatedSlot[]): string[] =>
  Array.from(
    new Set(
      slots.flatMap((slot) => [
        slot.startDate,
        slot.endDate,
        ...Object.entries(slot.hoursPerDay ?? {})
          .filter(([, hours]) => Number.isFinite(hours) && hours > 0)
          .map(([dateKey]) => dateKey),
      ])
    )
  ).sort();

export const summarizeScenarioSchedule = ({
  startDate,
  slots,
}: {
  startDate: Date;
  slots: ScenarioCalculatedSlot[];
}): ScenarioScheduleSummary => {
  const normalizedStart = normalizeDate(startDate);
  if (slots.length === 0) {
    const startKey = formatDateKey(normalizedStart);
    return {
      totalDurationDays: 0,
      totalCalendarDays: 0,
      forecastStart: startKey,
      forecastFinish: startKey,
    };
  }

  let finish = new Date(normalizedStart);
  slots.forEach((slot) => {
    const slotEnd = parseDateKey(slot.endDate);
    if (slotEnd.getTime() > finish.getTime()) {
      finish = slotEnd;
    }
  });

  const explicitDateKeys = collectExplicitScheduleDateKeys(slots);
  const manualWorkingDates = new Set(
    explicitDateKeys.filter((dateKey) => !isWorkingDay(parseDateKey(dateKey)))
  );

  return {
    totalDurationDays: Math.max(
      1,
      countTaskWorkingDaysBetween(
        normalizedStart,
        addCalendarDays(finish, 1),
        new Set<string>(),
        manualWorkingDates
      )
    ),
    totalCalendarDays: getCalendarDaySpanInclusive(normalizedStart, finish),
    forecastStart: formatDateKey(normalizedStart),
    forecastFinish: formatDateKey(finish),
  };
};
