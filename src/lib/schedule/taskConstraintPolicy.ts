import policy from "../../../backend/src/lib/taskConstraintPolicy";
import type { Task } from "@/lib/types";

export const planningAnchor = (
  task: Pick<Task, "constraintType" | "constraintDate" | "constraintMetadata">,
  date: Date,
  origin: string,
) => policy.planningAnchor(task, date, origin) as Pick<Task, "constraintType" | "constraintDate" | "constraintMetadata">;
