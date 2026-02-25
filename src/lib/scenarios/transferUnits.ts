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
