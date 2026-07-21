export type PlannedResourceLoadComputationStatus = "fresh" | "stale" | "computing" | "error";

export type PlannedResourceLoadPresentationState = "ready" | "pending" | "refreshing" | "error";

type ResolvePlannedResourceLoadPresentationStateParams = {
  isConsumerActive: boolean;
  hasAllocation: boolean;
  status: PlannedResourceLoadComputationStatus;
};

export const resolvePlannedResourceLoadPresentationState = ({
  isConsumerActive,
  hasAllocation,
  status,
}: ResolvePlannedResourceLoadPresentationStateParams): PlannedResourceLoadPresentationState => {
  if (!isConsumerActive) return "ready";
  if (!hasAllocation) return status === "error" ? "error" : "pending";
  if (status === "fresh") return "ready";
  if (status === "error") return "error";
  return "refreshing";
};
