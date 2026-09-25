import type {
  PlanningExecutionState,
  PlanningProgressVector,
  PlanningStopCode,
} from "@/lib/planning-optimization/types";

export const hasMeasurablePlanningProgress = (progress: PlanningProgressVector): boolean =>
  progress.errorsAfter < progress.errorsBefore ||
  progress.movedSlots > 0 ||
  progress.finishDeltaDays < 0 ||
  (progress.costDelta !== null && progress.costDelta < -0.01) ||
  progress.frontierDelta > 0;

export const classifyPlanningTermination = (params: {
  valid: boolean;
  workRemaining: boolean;
  progress: PlanningProgressVector;
  repeatedState: boolean;
  interrupted: boolean;
  exhaustedSpace: boolean;
  stopCode?: PlanningStopCode | null;
}): {
  executionState: PlanningExecutionState;
  capWasPauseReason: boolean;
  stopCode: PlanningStopCode | null;
} => {
  if (params.interrupted) {
    return {
      executionState: hasMeasurablePlanningProgress(params.progress) ? "paused_progress" : "interrupted",
      capWasPauseReason: false,
      stopCode: params.stopCode ?? null,
    };
  }
  if (params.repeatedState) {
    return {
      executionState: "repeated_state",
      capWasPauseReason: false,
      stopCode: params.stopCode ?? "objective_plateau",
    };
  }
  if (params.exhaustedSpace || (!params.workRemaining && params.valid)) {
    return {
      executionState: "complete",
      capWasPauseReason: false,
      stopCode: params.stopCode ?? "objective_plateau",
    };
  }
  if (params.workRemaining && hasMeasurablePlanningProgress(params.progress)) {
    return {
      executionState: "paused_progress",
      capWasPauseReason: true,
      stopCode: params.stopCode ?? null,
    };
  }
  return {
    executionState: "stalled_no_progress",
    capWasPauseReason: false,
    stopCode: params.stopCode ?? "objective_plateau",
  };
};
