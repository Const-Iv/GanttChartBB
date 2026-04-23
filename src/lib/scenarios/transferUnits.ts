import { formatDateKey, isWorkingDay, parseDateKey } from "@/lib/schedule/dates";
import type { ScenarioCalculatedSlot } from "@/lib/types";

const MIN_ASSIGNMENT_UNITS = 1;
const MAX_ASSIGNMENT_UNITS = 100;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const roundTo = (value: number, precision = 2) => {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
};

/**
 * При переносе слота сценария в проект подбираем units по стартовому дню слота.
 * Это позволяет сохранить безопасную дневную загрузку и избежать перегруза в первый день.
 */
export const resolveScenarioTransferAssignmentUnits = (
  slot: ScenarioCalculatedSlot | null | undefined,
  resourceDailyCapacityHours: number,
  fallbackUnits = 100
): number => {
  const normalizedFallback = clamp(
    Number.isFinite(fallbackUnits) ? fallbackUnits : 100,
    MIN_ASSIGNMENT_UNITS,
    MAX_ASSIGNMENT_UNITS
  );

  if (!slot) return normalizedFallback;
  if (!Number.isFinite(resourceDailyCapacityHours) || resourceDailyCapacityHours <= 0) {
    return normalizedFallback;
  }

  const dayKeys = Object.keys(slot.hoursPerDay || {}).sort();
  if (dayKeys.length === 0) return normalizedFallback;

  const firstDayKey = dayKeys[0];
  const firstDayHours = slot.hoursPerDay[firstDayKey];
  if (!Number.isFinite(firstDayHours) || firstDayHours <= 0) {
    return normalizedFallback;
  }

  const calculatedUnits = (firstDayHours / resourceDailyCapacityHours) * 100;
  if (!Number.isFinite(calculatedUnits) || calculatedUnits <= 0) {
    return normalizedFallback;
  }

  return roundTo(clamp(calculatedUnits, MIN_ASSIGNMENT_UNITS, MAX_ASSIGNMENT_UNITS), 2);
};

export const resolveScenarioTransferResourceId = (
  slot: ScenarioCalculatedSlot | null | undefined,
  fallbackResourceId: string | null
): string | null => slot?.resourceId ?? fallbackResourceId;

type ScenarioTransferTaskWindow = {
  startDate: Date;
  duration: number;
  breakDates: string[];
  manualWorkingDates: string[];
};

const getScenarioTransferDateKeys = (slot: ScenarioCalculatedSlot): string[] =>
  Array.from(
    new Set([
      slot.startDate,
      slot.endDate,
      ...Object.entries(slot.hoursPerDay || {})
        .filter(([, hours]) => Number.isFinite(hours) && hours > 0)
        .map(([dateKey]) => dateKey),
    ])
  ).sort();

export const buildScenarioTransferTaskWindow = (
  slot: ScenarioCalculatedSlot | null | undefined
): ScenarioTransferTaskWindow | null => {
  if (!slot) return null;

  const dateKeys = getScenarioTransferDateKeys(slot);
  if (dateKeys.length === 0) return null;

  const startDate = parseDateKey(dateKeys[0]);
  const finishDate = parseDateKey(dateKeys[dateKeys.length - 1]);
  const explicitWorkingDateKeys = new Set(dateKeys);
  const breakDates: string[] = [];
  const manualWorkingDates: string[] = [];

  for (
    let cursor = new Date(startDate);
    cursor.getTime() <= finishDate.getTime();
    cursor.setDate(cursor.getDate() + 1)
  ) {
    const dateKey = formatDateKey(cursor);
    if (explicitWorkingDateKeys.has(dateKey)) {
      if (!isWorkingDay(cursor)) {
        manualWorkingDates.push(dateKey);
      }
      continue;
    }

    if (isWorkingDay(cursor)) {
      breakDates.push(dateKey);
    }
  }

  return {
    startDate,
    duration: dateKeys.length,
    breakDates,
    manualWorkingDates,
  };
};

/**
 * Builds explicit day-by-day profile from scenario slot without creating visual split segments.
 */
export const buildScenarioTransferDailyLoad = (
  slot: ScenarioCalculatedSlot | null | undefined
): Record<string, number> | undefined => {
  if (!slot) return undefined;

  const entries = Object.entries(slot.hoursPerDay || {})
    .filter(([, hours]) => Number.isFinite(hours) && hours > 0)
    .sort(([left], [right]) => left.localeCompare(right));

  if (entries.length === 0) return undefined;

  const daily: Record<string, number> = {};
  entries.forEach(([dateKey, hours]) => {
    daily[dateKey] = roundTo(Math.max(0, hours), 2);
  });
  return daily;
};
