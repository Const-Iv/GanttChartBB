import sharedPolicy from "../../../backend/src/lib/activeBlockPolicy";
import type { Task, TaskAssignment } from "@/lib/types";

export interface ActiveBlockInterval {
  resourceId: string;
  blockId: string;
  start: string;
  end: string;
}
export interface ActiveBlockViolation {
  code: "invalid_wip" | "wip_exceeded";
  taskId: null;
  resourceId?: string;
  date?: string;
  expected?: number;
  actual?: number;
}

const policy = sharedPolicy as unknown as {
  collectProjectActiveBlocks: (input: { tasks: Task[]; assignments: TaskAssignment[];
    getDailyHours: (task: Task) => Record<string, number> }) => ActiveBlockInterval[];
  validateActiveBlockIntervals: (intervals: ActiveBlockInterval[], limit: number, boundary?: string | null) => ActiveBlockViolation[];
};

export const collectProjectActiveBlocks = policy.collectProjectActiveBlocks;
export const validateActiveBlockIntervals = policy.validateActiveBlockIntervals;
