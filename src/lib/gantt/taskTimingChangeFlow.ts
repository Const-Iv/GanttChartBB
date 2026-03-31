import type { ResourceOverloadDetail, Task, TaskViolation } from "@/lib/types";

export type TaskTimingChangeMode =
  | "move"
  | "resize-start"
  | "resize-end"
  | "manual-start"
  | "manual-duration";

export type TaskTimingChangeChanges = Partial<
  Pick<
    Task,
    "startDate" | "duration" | "constraintType" | "constraintDate" | "breakDates" | "manualWorkingDates"
  >
>;

export type TaskTimingChangeFlowDecision =
  | { kind: "apply-now" }
  | { kind: "blocked"; reasons: TaskViolation[] }
  | {
      kind: "warn-overload";
      details: ResourceOverloadDetail[];
      followUp:
        | { kind: "apply-now" }
        | {
            kind: "confirm-chain";
            deltaDays: number;
          };
    }
  | {
      kind: "confirm-chain";
      deltaDays: number;
    };

interface ResolveTaskTimingChangeFlowInput {
  mode: TaskTimingChangeMode;
  startDeltaDays: number;
  successorCount: number;
  violations: TaskViolation[];
}

const PRE_APPLY_CHAIN_CONFIRMATION_MODES = new Set<TaskTimingChangeMode>([
  "move",
  "resize-start",
  "manual-start",
]);

const isResourceOverloadViolation = (
  violation: TaskViolation
): violation is Extract<TaskViolation, { kind: "resource_overload" }> =>
  violation.kind === "resource_overload";

export const resolveTaskTimingChangeFlow = ({
  mode,
  startDeltaDays,
  successorCount,
  violations,
}: ResolveTaskTimingChangeFlowInput): TaskTimingChangeFlowDecision => {
  const needsPreApplyConfirmation =
    startDeltaDays < 0 && PRE_APPLY_CHAIN_CONFIRMATION_MODES.has(mode);

  if (!needsPreApplyConfirmation) {
    return { kind: "apply-now" };
  }

  const blockingViolations = violations.filter(violation => !isResourceOverloadViolation(violation));
  if (blockingViolations.length > 0) {
    return {
      kind: "blocked",
      reasons: blockingViolations,
    };
  }

  const overloadViolation = violations.find(isResourceOverloadViolation);
  if (overloadViolation) {
    return {
      kind: "warn-overload",
      details: overloadViolation.details,
      followUp:
        successorCount > 0
          ? {
              kind: "confirm-chain",
              deltaDays: startDeltaDays,
            }
          : { kind: "apply-now" },
    };
  }

  if (successorCount > 0) {
    return {
      kind: "confirm-chain",
      deltaDays: startDeltaDays,
    };
  }

  return { kind: "apply-now" };
};
