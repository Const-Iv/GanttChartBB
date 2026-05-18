import type { TaskAssignment } from "@/lib/types";

const buildTaskAssignmentKey = (assignment: Pick<TaskAssignment, "taskId" | "resourceId">) =>
  `${assignment.taskId}::${assignment.resourceId}`;

export const normalizeTaskAssignments = (nextAssignments: TaskAssignment[]) => {
  const lastIndexByAssignment = new Map<string, number>();
  nextAssignments.forEach((assignment, index) => {
    lastIndexByAssignment.set(buildTaskAssignmentKey(assignment), index);
  });
  return nextAssignments.filter(
    (assignment, index) => lastIndexByAssignment.get(buildTaskAssignmentKey(assignment)) === index
  );
};
