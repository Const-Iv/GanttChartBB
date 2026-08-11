import type { PmKpiResponse } from "@/lib/types";

export type TrustedProjectProgress = {
  available: boolean;
  progressPercent: number | null;
};

export const resolveTrustedProjectProgress = (
  response: PmKpiResponse | null,
  currentProjectRevision: number
): TrustedProjectProgress => {
  if (
    !response?.available ||
    response.scope.scopeKind !== "project" ||
    response.scope.scopeKey !== "project" ||
    response.revision.projectRevision !== currentProjectRevision ||
    response.metrics.formulaVersion !== "pm-kpi/v3" ||
    response.metrics.progress.attributionMethod !== "completion_events" ||
    response.metrics.progress.historicalFactAvailable !== true ||
    response.metrics.progress.fact === null ||
    !response.sources.projectPlan.baselineId ||
    !response.sources.projectPlan.scopeHash ||
    response.sources.projectPlan.formulaVersion !== "pm-kpi/v1"
  ) {
    return { available: false, progressPercent: null };
  }

  return {
    available: true,
    progressPercent: response.metrics.progress.fact,
  };
};
