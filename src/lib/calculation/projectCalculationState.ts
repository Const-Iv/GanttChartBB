export type ProjectCalculationStatus = "stale" | "computing" | "fresh" | "error";

export type ProjectCalculationState<TSnapshot> = {
  inputRevision: number;
  calculatedRevision: number | null;
  sourceRevision: number | null;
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
): ProjectCalculationState<TSnapshot> => {
  if (state.status === "computing") return state;
  return {
    ...state,
    sourceRevision: state.inputRevision,
    status: "computing",
    error: null,
  };
};

export const completeProjectCalculation = <TSnapshot>({
  state,
  sourceRevision,
  snapshot,
}: {
  state: ProjectCalculationState<TSnapshot>;
  sourceRevision: number;
  snapshot: TSnapshot;
}): ProjectCalculationCompletion<TSnapshot> => {
  if (sourceRevision !== state.inputRevision) {
    return {
      accepted: false,
      state: {
        ...state,
        sourceRevision: null,
        status: "stale",
      },
    };
  }

  return {
    accepted: true,
    state: {
      inputRevision: state.inputRevision,
      calculatedRevision: sourceRevision,
      sourceRevision: null,
      status: "fresh",
      snapshot,
      error: null,
    },
  };
};

export const failProjectCalculation = <TSnapshot>({
  state,
  sourceRevision,
  error,
}: {
  state: ProjectCalculationState<TSnapshot>;
  sourceRevision: number;
  error: string;
}): ProjectCalculationState<TSnapshot> => ({
  ...state,
  sourceRevision: null,
  status: sourceRevision === state.inputRevision ? "error" : "stale",
  error: sourceRevision === state.inputRevision ? error : null,
});

export const isProjectCalculationCurrent = <TSnapshot>(state: ProjectCalculationState<TSnapshot>) =>
  state.status === "fresh" &&
  state.calculatedRevision !== null &&
  state.calculatedRevision === state.inputRevision;
