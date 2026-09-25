import sharedAllocation from "../../../backend/src/lib/plannedAssignmentAllocation";
import type { ProjectSnapshot, TaskAssignment } from "@/lib/types";

type Assignment = Pick<TaskAssignment, "resourceId" | "units">;
type Allocator = (hours: number, assignments: Assignment[], date: string) => number[];
const allocation = sharedAllocation as unknown as {
  createPlannedAssignmentAllocator: (snapshot: ProjectSnapshot) => Allocator;
  allocatePlannedAssignmentHours: (hours: number, assignments: Assignment[], date: string,
    getGrossCapacity: (resourceId: string, date: string) => number) => number[];
};
export const createPlannedAssignmentAllocator = allocation.createPlannedAssignmentAllocator;
export const allocatePlannedAssignmentHours = allocation.allocatePlannedAssignmentHours;
