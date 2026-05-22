import { describe, expect, it } from "vitest";

import type { Dependency, Task } from "@/lib/types";
import {
  analyzeTaskRemovalDependencyImpact,
  analyzeTaskMoveContextDependencyImpact,
  applyTaskMoveContextDependencyDecision,
  applyTaskRemovalDependencyDecision,
} from "@/lib/gantt/dependencyTopology";

const task = (id: string, dependencies: Dependency[] = [], overrides: Partial<Task> = {}): Task => ({
  id,
  name: id,
  startDate: new Date("2026-05-18T00:00:00.000Z"),
  duration: 1,
  dependencies,
  status: "todo",
  groupId: "group-1",
  parentId: null,
  isParent: false,
  isCollapsed: false,
  level: 0,
  order: 0,
  constraintType: "ASAP",
  constraintDate: null,
  progress: 0,
  actualStart: null,
  actualFinish: null,
  breakDates: [],
  ...overrides,
});

const fs = (predecessorId: string, lag = 0): Dependency => ({
  predecessorId,
  type: "FS",
  lag,
});

describe("gantt/dependencyTopology", () => {
  it("proposes a bridge when deleting the middle task in a simple chain", () => {
    const tasks = [task("A"), task("B", [fs("A")]), task("C", [fs("B")])];

    const impact = analyzeTaskRemovalDependencyImpact(tasks, ["B"]);

    expect(impact.hasRisk).toBe(true);
    expect(impact.canBridge).toBe(true);
    expect(impact.removedDependencyEdges).toMatchObject([
      { predecessorId: "B", successorId: "C" },
    ]);
    expect(impact.bridgeProposals).toMatchObject([
      { predecessorId: "A", successorId: "C", dependency: fs("A") },
    ]);
  });

  it("can either bridge the chain or remove the affected dependency", () => {
    const tasks = [task("A"), task("B", [fs("A")]), task("C", [fs("B")])];

    const bridged = applyTaskRemovalDependencyDecision(tasks, ["B"], "bridge");
    const removed = applyTaskRemovalDependencyDecision(tasks, ["B"], "remove");

    expect(bridged.map((item) => item.id)).toEqual(["A", "C"]);
    expect(bridged.find((item) => item.id === "C")?.dependencies).toEqual([fs("A")]);
    expect(removed.map((item) => item.id)).toEqual(["A", "C"]);
    expect(removed.find((item) => item.id === "C")?.dependencies).toEqual([]);
  });

  it("builds explicit bridge proposals for separate chains in a bulk deletion", () => {
    const tasks = [
      task("A"),
      task("B", [fs("A")]),
      task("C", [fs("B")]),
      task("X"),
      task("Y", [fs("X")]),
      task("Z", [fs("Y")]),
    ];

    const impact = analyzeTaskRemovalDependencyImpact(tasks, ["B", "Y"]);

    expect(impact.bridgeProposals).toMatchObject([
      { predecessorId: "A", successorId: "C", dependency: fs("A") },
      { predecessorId: "X", successorId: "Z", dependency: fs("X") },
    ]);
  });

  it("does not auto-bridge non-FS or lagged boundaries", () => {
    const tasks = [
      task("A"),
      task("B", [{ predecessorId: "A", type: "SS", lag: 0 }]),
      task("C", [fs("B")]),
      task("D", [fs("C", 2)]),
    ];

    const nonFsImpact = analyzeTaskRemovalDependencyImpact(tasks, ["B"]);
    const laggedImpact = analyzeTaskRemovalDependencyImpact(tasks, ["C"]);

    expect(nonFsImpact.hasRisk).toBe(true);
    expect(nonFsImpact.canBridge).toBe(false);
    expect(laggedImpact.hasRisk).toBe(true);
    expect(laggedImpact.canBridge).toBe(false);
  });

  it("does not propose a bridge that would create a cycle", () => {
    const tasks = [
      task("A", [fs("C")]),
      task("B", [fs("A")]),
      task("C", [fs("B")]),
    ];

    const impact = analyzeTaskRemovalDependencyImpact(tasks, ["B"]);

    expect(impact.hasRisk).toBe(true);
    expect(impact.bridgeProposals).toEqual([]);
  });

  it("detects dependencies that become cross-group or cross-epic after moving a task", () => {
    const beforeTasks = [
      task("A", [], { groupId: "group-1", parentId: "epic-1" }),
      task("B", [fs("A")], { groupId: "group-1", parentId: "epic-1" }),
      task("C", [fs("B")], { groupId: "group-1", parentId: "epic-1" }),
    ];
    const afterTasks = beforeTasks.map((item) =>
      item.id === "B"
        ? { ...item, groupId: "group-2", parentId: "epic-2" }
        : item
    );

    const impact = analyzeTaskMoveContextDependencyImpact(beforeTasks, afterTasks, ["B"]);

    expect(impact.hasRisk).toBe(true);
    expect(impact.crossContextEdges).toMatchObject([
      { predecessorId: "A", successorId: "B" },
      { predecessorId: "B", successorId: "C" },
    ]);
  });

  it("removes only dependencies that became cross-context after a move", () => {
    const beforeTasks = [
      task("A", [], { groupId: "group-1", parentId: "epic-1" }),
      task("B", [fs("A")], { groupId: "group-1", parentId: "epic-1" }),
      task("C", [fs("B"), fs("A")], { groupId: "group-1", parentId: "epic-1" }),
    ];
    const afterTasks = beforeTasks.map((item) =>
      item.id === "B"
        ? { ...item, groupId: "group-2", parentId: "epic-2" }
        : item
    );
    const impact = analyzeTaskMoveContextDependencyImpact(beforeTasks, afterTasks, ["B"]);

    const cleaned = applyTaskMoveContextDependencyDecision(afterTasks, impact, "remove");

    expect(cleaned.find((item) => item.id === "B")?.dependencies).toEqual([]);
    expect(cleaned.find((item) => item.id === "C")?.dependencies).toEqual([fs("A")]);
  });

  it("does not warn for dependencies that were already cross-context before the move", () => {
    const beforeTasks = [
      task("A", [], { groupId: "group-1", parentId: "epic-1" }),
      task("B", [fs("A")], { groupId: "group-2", parentId: "epic-2" }),
    ];
    const afterTasks = beforeTasks.map((item) =>
      item.id === "B"
        ? { ...item, groupId: "group-3", parentId: "epic-3" }
        : item
    );

    const impact = analyzeTaskMoveContextDependencyImpact(beforeTasks, afterTasks, ["B"]);

    expect(impact.hasRisk).toBe(false);
    expect(impact.crossContextEdges).toEqual([]);
  });
});
