export const MAX_LEVELING_ITERATIONS = 12;
export const MAX_LEVELING_STAGNATION_ITERATIONS = 3;
export const MAX_LEVELING_TASK_DURATION_DAYS = 730;
export const MAX_LEVELING_ALLOCATION_DAYS = 730;
export const MIN_LEVELING_IMPROVEMENT_HOURS = 0.01;

export type LevelingProgressState = {
  previousTotalSpillHours: number;
  stagnantIterations: number;
  shouldStop: boolean;
};

export const createLevelingProgressState = (): LevelingProgressState => ({
  previousTotalSpillHours: Number.POSITIVE_INFINITY,
  stagnantIterations: 0,
  shouldStop: false,
});

export const evaluateLevelingProgress = (
  state: LevelingProgressState,
  totalSpillHours: number
): LevelingProgressState => {
  const improvement = state.previousTotalSpillHours - totalSpillHours;
  const hasMaterialImprovement = improvement > MIN_LEVELING_IMPROVEMENT_HOURS;
  const stagnantIterations = hasMaterialImprovement ? 0 : state.stagnantIterations + 1;

  return {
    previousTotalSpillHours: totalSpillHours,
    stagnantIterations,
    shouldStop: stagnantIterations >= MAX_LEVELING_STAGNATION_ITERATIONS,
  };
};

export const clampTaskDurationForLeveling = (
  duration: number,
  extraDays: number,
  maxDurationDays = MAX_LEVELING_TASK_DURATION_DAYS
) => {
  const safeDuration = Number.isFinite(duration) ? duration : 1;
  const safeExtraDays = Number.isFinite(extraDays) ? Math.max(0, extraDays) : 0;
  const nextDuration = Math.max(1, Math.ceil(safeDuration + safeExtraDays));
  return Math.min(nextDuration, maxDurationDays);
};
