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

const BACKWARD_START_GUARD_MODES = new Set<TaskTimingChangeMode>([
  "move",
  "resize-start",
  "manual-start",
]);

const WHOLE_CHAIN_START_MOVE_MODES = new Set<TaskTimingChangeMode>([
  "move",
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
  const needsBackwardStartGuard =
    startDeltaDays < 0 && BACKWARD_START_GUARD_MODES.has(mode);

  if (needsBackwardStartGuard) {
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
  }

  const needsWholeChainChoice =
    startDeltaDays !== 0 &&
    successorCount > 0 &&
    (WHOLE_CHAIN_START_MOVE_MODES.has(mode) || (mode === "resize-start" && startDeltaDays < 0));

  if (needsWholeChainChoice) {
    return {
      kind: "confirm-chain",
      deltaDays: startDeltaDays,
    };
  }

  return { kind: "apply-now" };
};
