import {
  calculatePlannedResourceAllocationFromSnapshot,
  serializePlannedResourceAllocation,
  type PlannedResourceLoadSnapshot,
  type SerializedPlannedResourceAllocation,
} from "@/lib/schedule/plannedResourceLoadSnapshot";

export type PlannedResourceLoadWorkerRequest = {
  requestId: string;
  snapshot: PlannedResourceLoadSnapshot;
};

type PlannedResourceLoadWorkerStats = {
  tasks: number;
  assignments: number;
  resources: number;
};

export type PlannedResourceLoadWorkerResponse =
  | {
      requestId: string;
      ok: true;
      result: SerializedPlannedResourceAllocation;
      computeMs: number;
      stats: PlannedResourceLoadWorkerStats;
    }
  | {
      requestId: string;
      ok: false;
      error: string;
      computeMs: number;
      stats: PlannedResourceLoadWorkerStats;
    };

const buildStats = (
  snapshot: PlannedResourceLoadSnapshot
): PlannedResourceLoadWorkerStats => ({
  tasks: snapshot.tasks.length,
  assignments: snapshot.assignments.length,
  resources: snapshot.resources.length,
});

export const processPlannedResourceLoadWorkerRequest = (
  request: PlannedResourceLoadWorkerRequest
): PlannedResourceLoadWorkerResponse => {
  const startedAt = Date.now();
  const stats = buildStats(request.snapshot);

  try {
    const allocation = calculatePlannedResourceAllocationFromSnapshot(request.snapshot);
    return {
      requestId: request.requestId,
      ok: true,
      result: serializePlannedResourceAllocation(allocation),
      computeMs: Date.now() - startedAt,
      stats,
    };
  } catch (error) {
    return {
      requestId: request.requestId,
      ok: false,
      error: error instanceof Error ? error.message : "Unknown planned load worker error",
      computeMs: Date.now() - startedAt,
      stats,
    };
  }
};
