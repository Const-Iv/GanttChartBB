export type ProjectCalculationStatus = "stale" | "computing" | "fresh" | "error";

export type ProjectCalculationState<TSnapshot> = {
  inputRevision: number;
  calculatedRevision: number | null;
  sourceRevision: number | null;
  requestId: string | null;
  status: ProjectCalculationStatus;
  snapshot: TSnapshot | null;
  error: string | null;
};

export type ProjectCalculationCompletion<TSnapshot> = {
  state: ProjectCalculationState<TSnapshot>;
  accepted: boolean;
};

export const createProjectCalculationState = <TSnapshot>(): ProjectCalculationState<TSnapshot> => ({
  inputRevision: 0,
  calculatedRevision: null,
  sourceRevision: null,
  requestId: null,
  status: "stale",
  snapshot: null,
  error: null,
});

export const invalidateProjectCalculation = <TSnapshot>(
  state: ProjectCalculationState<TSnapshot>,
): ProjectCalculationState<TSnapshot> => ({
  ...state,
  inputRevision: state.inputRevision + 1,
  status: state.status === "computing" ? "computing" : "stale",
  error: null,
});

export const startProjectCalculation = <TSnapshot>(
  state: ProjectCalculationState<TSnapshot>,
  requestId = `project-calculation-${state.inputRevision}`,
): ProjectCalculationState<TSnapshot> => {
  if (state.status === "computing" && state.sourceRevision === state.inputRevision) return state;
  return {
    ...state,
    sourceRevision: state.inputRevision,
    requestId,
    status: "computing",
    error: null,
  };
};

export const isProjectCalculationRequestCurrent = <TSnapshot>(
  state: ProjectCalculationState<TSnapshot>, requestId: string, sourceRevision: number,
) => requestId === state.requestId && sourceRevision === state.sourceRevision && sourceRevision === state.inputRevision;

export const completeProjectCalculation = <TSnapshot>({
  state,
  requestId,
  sourceRevision,
  snapshot,
}: {
  state: ProjectCalculationState<TSnapshot>;
  requestId: string;
  sourceRevision: number;
  snapshot: TSnapshot;
}): ProjectCalculationCompletion<TSnapshot> => {
  if (!isProjectCalculationRequestCurrent(state, requestId, sourceRevision)) {
    return {
      accepted: false,
      state,
    };
  }

  return {
    accepted: true,
    state: {
      inputRevision: state.inputRevision,
      calculatedRevision: sourceRevision,
      sourceRevision: null,
      requestId: null,
      status: "fresh",
      snapshot,
      error: null,
    },
  };
};

export const failProjectCalculation = <TSnapshot>({
  state,
  requestId,
  sourceRevision,
  error,
}: {
  state: ProjectCalculationState<TSnapshot>;
  requestId: string;
  sourceRevision: number;
  error: string;
}): ProjectCalculationState<TSnapshot> => {
  if (requestId !== state.requestId || sourceRevision !== state.sourceRevision) return state;
  return {
    ...state,
    sourceRevision: null,
    requestId: null,
    status: sourceRevision === state.inputRevision ? "error" : "stale",
    error: sourceRevision === state.inputRevision ? error : null,
  };
};

export const isProjectCalculationCurrent = <TSnapshot>(state: ProjectCalculationState<TSnapshot>) =>
  state.status === "fresh" &&
  state.calculatedRevision !== null &&
  state.calculatedRevision === state.inputRevision;
