import type { Task, TaskViolation } from "@/lib/types";

type ResourceOverloadViolation = Extract<TaskViolation, { kind: "resource_overload" }>;

export interface TaskViolationVisibilityInput {
  isParent?: boolean;
  status: Task["status"];
  baseViolations: TaskViolation[];
  overloadViolation?: ResourceOverloadViolation | null;
}

export interface TaskViolationVisibilityState {
  taskViolations: TaskViolation[];
  hasViolations: boolean;
  hasBlockingViolations: boolean;
  hasOverloadViolation: boolean;
  hasCriticalViolations: boolean;
  violationsTitle: string;
}

export const getTaskViolationVisibility = ({
  isParent = false,
  status,
  baseViolations,
  overloadViolation,
}: TaskViolationVisibilityInput): TaskViolationVisibilityState => {
  const taskViolations =
    isParent || status === "done"
      ? []
      : overloadViolation
      ? [...baseViolations, overloadViolation]
      : baseViolations;

  const hasViolations = taskViolations.length > 0;
  const hasBlockingViolations = taskViolations.some(
    (violation) =>
      violation.kind === "dependency" ||
      violation.kind === "constraint" ||
      violation.kind === "calendar"
  );
  const hasOverloadViolation = taskViolations.some(
    (violation) => violation.kind === "resource_overload"
  );

  return {
    taskViolations,
    hasViolations,
    hasBlockingViolations,
    hasOverloadViolation,
    hasCriticalViolations: hasBlockingViolations || hasOverloadViolation,
    violationsTitle:
      hasOverloadViolation && !hasBlockingViolations
        ? "Перегрузка ресурсов"
        : "Критические нарушения",
  };
};
