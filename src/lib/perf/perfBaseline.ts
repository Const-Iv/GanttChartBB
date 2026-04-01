export type PerfBaselineProfile = {
  baselineMs: number;
};

export type PerfTargetBaseline = PerfBaselineProfile & {
  environmentOverrides?: Record<string, PerfBaselineProfile>;
};

export type PerfBaselineConfig = {
  thresholdPercent: number;
  absoluteSlackMs: number;
  targets: {
    calculateSchedule: PerfTargetBaseline;
    calculateScenarioMetrics: PerfTargetBaseline;
  };
};

export const resolvePerfEnvironmentKey = ({
  platform = process.platform,
  arch = process.arch,
  githubActions = process.env.GITHUB_ACTIONS,
}: {
  platform?: string;
  arch?: string;
  githubActions?: boolean | string | undefined;
} = {}) => {
  const isGithubActions = githubActions === true || githubActions === "true";
  return isGithubActions ? `${platform}-${arch}-gha` : `${platform}-${arch}`;
};

export const resolvePerfTargetBaselineMs = (
  target: PerfTargetBaseline,
  environmentKey: string,
) => target.environmentOverrides?.[environmentKey]?.baselineMs ?? target.baselineMs;
