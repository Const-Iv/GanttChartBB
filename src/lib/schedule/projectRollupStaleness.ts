export type ProjectRollupStaleSuppressionResult = {
  pendingCount: number;
  shouldSuppress: boolean;
};

export const enqueueProjectRollupStaleSuppression = (pendingCount: number): number =>
  Math.max(0, pendingCount) + 1;

export const consumeProjectRollupStaleSuppression = (
  pendingCount: number
): ProjectRollupStaleSuppressionResult => {
  if (pendingCount <= 0) {
    return {
      pendingCount: 0,
      shouldSuppress: false,
    };
  }

  return {
    pendingCount: pendingCount - 1,
    shouldSuppress: true,
  };
};
