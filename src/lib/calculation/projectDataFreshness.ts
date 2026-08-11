export type WorkspaceFreshnessStatus = "saved" | "dirty" | "saving" | "error" | "conflict";
export type CalculationFreshnessStatus = "stale" | "computing" | "fresh" | "error";

export type ProjectDataFreshness = {
  status: "fresh" | "stale-server" | "stale-calculation" | "missing-source";
  serverRevisionFresh: boolean;
  calculationFresh: boolean;
  kpiFresh: boolean;
  progressFresh: boolean;
  canRecalculate: boolean;
  label: string;
};

export const resolveProjectDataFreshness = ({
  workspaceSaveStatus,
  calculationStatus,
  metricEnvelopeFresh,
  trustedProgressAvailable,
  serverRevisionMatches = true,
}: {
  workspaceSaveStatus: WorkspaceFreshnessStatus;
  calculationStatus: CalculationFreshnessStatus;
  metricEnvelopeFresh: boolean;
  trustedProgressAvailable: boolean;
  serverRevisionMatches?: boolean;
}): ProjectDataFreshness => {
  const serverRevisionFresh = workspaceSaveStatus !== "conflict" && serverRevisionMatches;
  const calculationFresh = calculationStatus === "fresh" && metricEnvelopeFresh;

  if (!serverRevisionFresh) {
    return {
      status: "stale-server",
      serverRevisionFresh,
      calculationFresh,
      kpiFresh: false,
      progressFresh: false,
      canRecalculate: false,
      label: "Данные устарели",
    };
  }
  if (!calculationFresh) {
    return {
      status: "stale-calculation",
      serverRevisionFresh,
      calculationFresh,
      kpiFresh: false,
      progressFresh: false,
      canRecalculate: true,
      label: "Расчёт нужно обновить",
    };
  }
  if (!trustedProgressAvailable) {
    return {
      status: "missing-source",
      serverRevisionFresh,
      calculationFresh,
      kpiFresh: true,
      progressFresh: false,
      canRecalculate: true,
      label: "Корректный план не выбран",
    };
  }
  return {
    status: "fresh",
    serverRevisionFresh,
    calculationFresh,
    kpiFresh: true,
    progressFresh: true,
    canRecalculate: true,
    label: "Расчёт актуален",
  };
};
