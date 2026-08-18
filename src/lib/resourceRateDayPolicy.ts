import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";
import type { ResourceRateEntry } from "@/lib/types";

export const findResourceRateDayConflict = ({
  entries,
  resourceId,
  effectiveDate,
  excludeEntryId,
}: {
  entries: ResourceRateEntry[];
  resourceId: string;
  effectiveDate: Date;
  excludeEntryId?: string;
}) => {
  const dateKey = formatProjectDateKey(effectiveDate);
  return entries.find(entry =>
    entry.resourceId === resourceId &&
    entry.id !== excludeEntryId &&
    formatProjectDateKey(entry.effectiveDate) === dateKey
  ) ?? null;
};
