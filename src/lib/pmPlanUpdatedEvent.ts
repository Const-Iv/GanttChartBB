import type { PmPlanScopeKind } from "@/lib/types";

export const PM_PLAN_UPDATED_EVENT = "gantt-bb:pm-plan-updated";

export type PmPlanUpdatedDetail = {
  versionId: string;
  scopeKind: PmPlanScopeKind;
  scopeKey: string;
};

const SCOPE_KINDS = new Set<PmPlanScopeKind>([
  "project",
  "day",
  "week",
  "cycle",
  "quarter",
  "custom",
]);

export const readPmPlanUpdatedDetail = (event: Event): PmPlanUpdatedDetail | null => {
  const detail = (event as CustomEvent<unknown>).detail;
  if (!detail || typeof detail !== "object") return null;
  const candidate = detail as Partial<PmPlanUpdatedDetail>;
  if (
    typeof candidate.versionId !== "string" || !candidate.versionId ||
    typeof candidate.scopeKind !== "string" || !SCOPE_KINDS.has(candidate.scopeKind as PmPlanScopeKind) ||
    typeof candidate.scopeKey !== "string" || !candidate.scopeKey
  ) return null;
  return candidate as PmPlanUpdatedDetail;
};

export const dispatchPmPlanUpdated = (detail: PmPlanUpdatedDetail) => {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<PmPlanUpdatedDetail>(PM_PLAN_UPDATED_EVENT, { detail }));
};
