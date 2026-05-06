import { describe, expect, it } from "vitest";

import { resolveTaskTimingChangeFlow } from "@/lib/gantt/taskTimingChangeFlow";
import type { TaskViolation } from "@/lib/types";

type ResourceOverloadViolation = Extract<TaskViolation, { kind: "resource_overload" }>;

const createDependencyViolation = (): TaskViolation => ({
  kind: "dependency",
  predecessorId: "pred-1",
  dependencyType: "FS",
  lag: 0,
  requiredStart: new Date("2026-04-03T00:00:00.000Z"),
  actualStart: new Date("2026-04-01T00:00:00.000Z"),
});

const createOverloadViolation = (): ResourceOverloadViolation => ({
  kind: "resource_overload",
  date: new Date("2026-04-01T00:00:00.000Z"),
  isBlocking: false,
  details: [
    {
      resourceId: "res-1",
      name: "Полина",
      requiredHours: 5,
      availableHours: 2,
    },
  ],
});

describe("resolveTaskTimingChangeFlow", () => {
  it("blocks backward move when hard violations exist", () => {
    const result = resolveTaskTimingChangeFlow({
      mode: "move",
      startDeltaDays: -2,
      successorCount: 1,
      violations: [createDependencyViolation(), createOverloadViolation()],
    });

    expect(result).toEqual({
      kind: "blocked",
      reasons: [createDependencyViolation()],
    });
  });

  it("keeps whole-chain confirmation after overload acknowledgment when successors exist", () => {
    const result = resolveTaskTimingChangeFlow({
      mode: "move",
      startDeltaDays: -1,
      successorCount: 2,
      violations: [createOverloadViolation()],
    });

    expect(result).toEqual({
      kind: "warn-overload",
      details: createOverloadViolation().details,
      followUp: {
        kind: "confirm-chain",
        deltaDays: -1,
      },
    });
  });

  it("warns and applies immediately when overload exists without successors", () => {
    const result = resolveTaskTimingChangeFlow({
      mode: "move",
      startDeltaDays: -1,
      successorCount: 0,
      violations: [createOverloadViolation()],
    });

    expect(result).toEqual({
      kind: "warn-overload",
      details: createOverloadViolation().details,
      followUp: {
        kind: "apply-now",
      },
    });
  });

  it("opens chain confirmation for backward move without overload", () => {
    const result = resolveTaskTimingChangeFlow({
      mode: "manual-start",
      startDeltaDays: -3,
      successorCount: 1,
      violations: [],
    });

    expect(result).toEqual({
      kind: "confirm-chain",
      deltaDays: -3,
    });
  });

  it("opens chain confirmation for forward move with successors", () => {
    const result = resolveTaskTimingChangeFlow({
      mode: "move",
      startDeltaDays: 2,
      successorCount: 3,
      violations: [],
    });

    expect(result).toEqual({
      kind: "confirm-chain",
      deltaDays: 2,
    });
  });

  it("keeps drawer manual start chain confirmation equal to gantt move in both directions", () => {
    const manualStartResult = resolveTaskTimingChangeFlow({
      mode: "manual-start",
      startDeltaDays: -3,
      successorCount: 1,
      violations: [],
    });
    const ganttMoveResult = resolveTaskTimingChangeFlow({
      mode: "move",
      startDeltaDays: -3,
      successorCount: 1,
      violations: [],
    });

    expect(manualStartResult).toEqual(ganttMoveResult);

    const forwardManualStartResult = resolveTaskTimingChangeFlow({
      mode: "manual-start",
      startDeltaDays: 3,
      successorCount: 1,
      violations: [],
    });
    const forwardGanttMoveResult = resolveTaskTimingChangeFlow({
      mode: "move",
      startDeltaDays: 3,
      successorCount: 1,
      violations: [],
    });

    expect(forwardManualStartResult).toEqual(forwardGanttMoveResult);
  });

  it("applies immediately for forward move without successors", () => {
    const result = resolveTaskTimingChangeFlow({
      mode: "move",
      startDeltaDays: 2,
      successorCount: 0,
      violations: [createOverloadViolation()],
    });

    expect(result).toEqual({ kind: "apply-now" });
  });
});
