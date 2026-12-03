import sharedAllocation from "../../../backend/src/lib/plannedAssignmentAllocation";
import type { ProjectSnapshot, Task, TaskAssignment } from "@/lib/types";

type Assignment = Pick<TaskAssignment, "resourceId" | "units">;
type Allocator = (hours: number, assignments: Assignment[], date: string) => number[];
const allocation = sharedAllocation as unknown as {
  getSelectedAssignmentHours: (task: Task, assignments: Assignment[], date: string, total: number, isActive?: (id: string) => boolean) => number[] | null;
  createPlannedAssignmentAllocator: (snapshot: ProjectSnapshot) => Allocator;
  allocatePlannedAssignmentHours: (hours: number, assignments: Assignment[], date: string,
    getGrossCapacity: (resourceId: string, date: string) => number) => number[];
};
export const createPlannedAssignmentAllocator = allocation.createPlannedAssignmentAllocator;
export const allocatePlannedAssignmentHours = allocation.allocatePlannedAssignmentHours;

export const getSelectedAssignmentHours = allocation.getSelectedAssignmentHours;
