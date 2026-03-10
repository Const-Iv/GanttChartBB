import { normalizeToLocalMidnight } from "@/lib/dateUtils";
import type { Task } from "@/lib/types";

export type TaskLevelOverloadVisibilityInput = Pick<
  Task,
  "isParent" | "status" | "isMilestone" | "progress" | "actualStart" | "startDate"
> & {
  taskWorkHours: number;
};

export const shouldShowTaskLevelResourceOverload = (
  task: TaskLevelOverloadVisibilityInput,
  today: Date = new Date()
) => {
  if (task.isParent) return false;
  if (task.status === "done" || task.status === "in-progress") return false;
  if (task.isMilestone === true) return false;
  if ((task.progress || 0) > 0) return false;
  if (task.actualStart) return false;
  if (task.taskWorkHours <= 0) return false;

  const taskStartTime = normalizeToLocalMidnight(task.startDate).getTime();
  const todayTime = normalizeToLocalMidnight(today).getTime();
  return taskStartTime >= todayTime;
};
