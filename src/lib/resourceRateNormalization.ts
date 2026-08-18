import resourceRateNormalization from "../../backend/src/lib/resourceRateNormalization";
import type { ResourceRateEntry } from "@/lib/types";

export type ResourceRateNormalizationNotice = {
  resourceId: string;
  resourceName?: string;
  dateKey: string;
  keptEntryId: string;
  keptRate: number;
  keptTimestamp: string;
  removedCount: number;
};

type NormalizationResult<T> = {
  entries: T[];
  notices: ResourceRateNormalizationNotice[];
};

export const normalizeResourceRatesByCalendarDay = <T extends Pick<ResourceRateEntry, "id" | "resourceId" | "effectiveDate" | "hourlyRate">>(
  entries: T[],
): NormalizationResult<T> => resourceRateNormalization.normalizeResourceRatesByCalendarDay(entries) as NormalizationResult<T>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export const inspectWorkspaceResourceRateNormalization = (payload: unknown) => {
  if (!isRecord(payload)) return { notices: [] as ResourceRateNormalizationNotice[] };
  const state = isRecord(payload.state) ? payload.state : payload;
  const entries = Array.isArray(state.resourceRates) ? state.resourceRates : [];
  const resources = Array.isArray(state.resources) ? state.resources : [];
  const resourceNameById = new Map(
    resources
      .filter(isRecord)
      .map(resource => {
        const resourceId = typeof resource.id === "string" ? resource.id : "";
        const fullName = `${typeof resource.firstName === "string" ? resource.firstName : ""} ${typeof resource.lastName === "string" ? resource.lastName : ""}`.trim();
        const nickname = typeof resource.nickname === "string" ? resource.nickname.trim() : "";
        return [resourceId, fullName || nickname || resourceId] as const;
      })
  );
  const result = resourceRateNormalization.normalizeResourceRatesByCalendarDay(entries) as {
    notices: ResourceRateNormalizationNotice[];
  };
  return {
    notices: result.notices.map(notice => ({
      ...notice,
      resourceName: resourceNameById.get(notice.resourceId) || notice.resourceId,
    })),
  };
};
