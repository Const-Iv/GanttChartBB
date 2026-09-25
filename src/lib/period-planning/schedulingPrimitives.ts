import sharedCapacity from "../../../backend/src/lib/resourceCapacity";
import sharedPricing from "../../../backend/src/lib/periodPricing";
import type { ProjectSnapshot } from "@/lib/types";

const capacity = sharedCapacity as unknown as {
  createResourceDailyCapacityResolver: (input: ProjectSnapshot & { ignoreAvailability?: boolean }) =>
    (resourceId: string, date: string, manual?: boolean) => number;
};
const pricing = sharedPricing as unknown as {
  createPeriodRateResolver: (snapshot: ProjectSnapshot) => (resourceId: string, date: string) => number | null;
};

export const createPeriodSchedulingPrimitives = (snapshot: ProjectSnapshot) => {
  const available = capacity.createResourceDailyCapacityResolver(snapshot);
  const gross = capacity.createResourceDailyCapacityResolver({ ...snapshot, ignoreAvailability: true });
  const capacityCache = new Map<string, number>();
  const resources = new Map(snapshot.resources.map(resource => [resource.id, resource]));
  return {
    capacity: (id: string, date: string, manual = false, grossOnly = false): number => {
      const key = JSON.stringify([id, date, manual, grossOnly]);
      if (!capacityCache.has(key)) capacityCache.set(key, resources.get(id)?.isActive === false ? 0
        : (grossOnly ? gross : available)(id, date, manual));
      return capacityCache.get(key)!;
    },
    rate: pricing.createPeriodRateResolver(snapshot),
  };
};
